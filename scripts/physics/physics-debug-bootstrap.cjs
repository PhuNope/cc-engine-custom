'use strict';
// Node-only CDB1 private stdin reader. Credentials are never formatted
// into errors, logged or written to disk. No secure memory wipe guarantee.
const BOOTSTRAP_BYTES = 54;
const BOOTSTRAP_TIMEOUT_MS = 2000;

function decodePhysicsDebugBootstrap(bytes) {
    if (!Buffer.isBuffer(bytes) || bytes.length !== BOOTSTRAP_BYTES
        || bytes.subarray(0, 4).toString('ascii') !== 'CDB1') {
        throw new Error('Invalid physics debug bootstrap');
    }
    const port = bytes.readUInt16BE(4);
    const token = bytes.subarray(22);
    if (port === 0 || token.every(byte => byte === 0)) {
        throw new Error('Invalid physics debug bootstrap');
    }
    return Object.freeze({
        port,
        session: bytes.subarray(6, 22).toString('hex'),
        tokenHex: token.toString('hex'),
    });
}

/** Own a fresh binary input stream through EOF. Reject oversized input
 * before copying it. One absolute deadline includes the EOF boundary. */
function createPhysicsDebugBootstrapReader(input) {
    return new Promise((resolve, reject) => {
        const bytes = Buffer.alloc(BOOTSTRAP_BYTES);
        let offset = 0;
        let done = false;
        const timer = setTimeout(() => fail(), BOOTSTRAP_TIMEOUT_MS);
        function cleanup() {
            clearTimeout(timer);
            input.removeListener('data', data);
            input.removeListener('end', end);
            input.removeListener('error', fail);
            input.removeListener('close', fail);
        }
        function fail() {
            if (done) return;
            done = true;
            cleanup();
            input.destroy();
            reject(new Error('Invalid or incomplete physics debug bootstrap'));
        }
        function data(chunk) {
            if (!Buffer.isBuffer(chunk) || chunk.length > BOOTSTRAP_BYTES - offset) {
                fail();
                return;
            }
            chunk.copy(bytes, offset);
            offset += chunk.length;
        }
        function end() {
            if (done) return;
            if (offset !== BOOTSTRAP_BYTES) { fail(); return; }
            let result;
            try { result = decodePhysicsDebugBootstrap(bytes); }
            catch { fail(); return; }
            done = true;
            cleanup();
            resolve(result);
        }
        input.once('error', fail);
        input.once('close', fail);
        input.once('end', end);
        input.on('data', data);
    });
}

module.exports = { decodePhysicsDebugBootstrap, createPhysicsDebugBootstrapReader };
