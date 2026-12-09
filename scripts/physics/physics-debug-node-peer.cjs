'use strict';
// Opt-in Node host adapter, deliberately outside the game's feature graph.
// Callers supply the compiled Engine framing functions, never load code
// specified by an incoming message. No automatic capture or retry.
const net = require('node:net');
const { createPhysicsDebugBootstrapReader } = require('./physics-debug-bootstrap.cjs');

const IO_TIMEOUT_MS = 2000;

function connectLoopback(port) {
    return new Promise((resolve, reject) => {
        const socket = net.createConnection({ host: '127.0.0.1', port, family: 4 });
        // Keep a permanent error handler: errors after admission are observed
        // as a closed socket, not uncaught EventEmitter errors.
        socket.on('error', () => socket.destroy());
        const timer = setTimeout(() => fail(), IO_TIMEOUT_MS);
        function cleanup() {
            clearTimeout(timer);
            socket.removeListener('connect', ready);
            socket.removeListener('close', fail);
        }
        function fail() {
            cleanup();
            socket.destroy();
            reject(new Error('Physics debug connection failed'));
        }
        function ready() {
            cleanup();
            socket.setNoDelay(true);
            resolve(socket);
        }
        socket.once('connect', ready);
        socket.once('close', fail);
    });
}

function writeBounded(socket, bytes) {
    return new Promise((resolve, reject) => {
        if (socket.destroyed || !socket.writable) {
            reject(new Error('Physics debug connection closed'));
            return;
        }
        const timer = setTimeout(fail, IO_TIMEOUT_MS);
        let done = false;
        function finish(error) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            socket.removeListener('close', fail);
            if (error) {
                socket.destroy();
                reject(new Error('Physics debug write failed'));
            } else resolve();
        }
        function fail() { finish(true); }
        socket.once('close', fail);
        try { socket.write(bytes, finish); } catch { fail(); }
    });
}

/** One private stdin bootstrap, one loopback connection, one in-flight write.
 * Successful send means local write completion, not receiver acknowledgement.
 * A concurrent send rejects without encoding/queueing another frame.
 * Caller owns frame sampling, rate policy and closing this peer. */
async function openPhysicsDebugNodePeer(input, codecs) {
    if (typeof codecs?.createPhysics2DDebugStreamPreamble !== 'function'
        || typeof codecs?.encodePhysics2DDebugStreamFrame !== 'function') {
        throw new Error('Physics debug framing codecs required');
    }
    const bootstrap = await createPhysicsDebugBootstrapReader(input);
    const preamble = codecs.createPhysics2DDebugStreamPreamble(bootstrap.tokenHex);
    const socket = await connectLoopback(bootstrap.port);
    try { await writeBounded(socket, preamble); }
    catch (error) { socket.destroy(); throw error; }
    let sequence = 0;
    let busy = false;
    let closed = false;
    return Object.freeze({
        async send(frame) {
            if (closed || socket.destroyed) throw new Error('Physics debug connection closed');
            if (busy) throw new Error('Physics debug write already in flight');
            if (sequence === 0xffffffff) {
                closed = true;
                socket.destroy();
                throw new Error('Physics debug sequence exhausted');
            }
            busy = true;
            try {
                // Encode before writing, so a malformed frame cannot send
                // partial bytes or consume a sequence number.
                const next = sequence + 1;
                const bytes = codecs.encodePhysics2DDebugStreamFrame(bootstrap.session, next, frame);
                await writeBounded(socket, bytes);
                sequence = next;
                return sequence;
            } finally { busy = false; }
        },
        close() {
            closed = true;
            socket.destroy();
        },
    });
}

module.exports = { openPhysicsDebugNodePeer };
