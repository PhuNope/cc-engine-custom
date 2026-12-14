// The live qualification host owns stdout exclusively as a private pipe.
// Node stream.end() does not guarantee OS-pipe EOF while the process lives.
import { writeSync, closeSync } from 'node:fs';
import { createConnection } from 'node:net';

let consumed = false;
function consume(response) {
    if (consumed || !Buffer.isBuffer(response) || response.length !== 172
        || response.subarray(0, 4).toString('latin1') !== 'GRR1') {
        throw new Error('Invalid private readiness output');
    }
    consumed = true;
}
export function writeReadyAndClose(response) {
    consume(response);
    try {
        let offset = 0;
        while (offset < response.length) {
            const count = writeSync(1, response, offset, response.length - offset);
            if (count <= 0) throw new Error('Private readiness write incomplete');
            offset += count;
        }
    } finally {
        closeSync(1);
    }
    // Never access process.stdout or fd 1 again in this host.
}

const WINDOWS_PREFIX = '\\\\.\\pipe\\cocos-game-ready-';
export function isWindowsReadyPipeName(name) {
    return typeof name === 'string' && name.length === WINDOWS_PREFIX.length + 32
        && name.startsWith(WINDOWS_PREFIX)
        && /^[a-f0-9]{32}$/.test(name.slice(WINDOWS_PREFIX.length));
}

// Node 22/libuv Windows fs.closeSync deliberately skips CRT fd 0..2.
// Dedicated one-shot connection: wait for the owner's peer check, then
// flush exactly one frame and destroy the socket. No stdout fallback.
export async function writeWindowsReadyAndClose(response, name) {
    if (process.platform !== 'win32' || !isWindowsReadyPipeName(name)) {
        throw new Error('Invalid Windows readiness pipe');
    }
    consume(response);
    await writeOneShot(response, name);
}

// Exported only for deterministic transport tests with a local socket.
// Production entry always validates Windows platform and exact name.
export function writeOneShot(response, endpoint) {
    return new Promise((resolve, reject) => {
        const socket = createConnection(endpoint);
        let wrote = false;
        let flushed = false;
        let failure;
        let timer;
        const fail = error => {
            failure ??= error;
            socket.destroy();
        };
        socket.on('error', fail);
        socket.on('data', token => {
            if (wrote || token.length !== 1 || token[0] !== 82) {
                fail(new Error('Invalid readiness admission byte'));
                return;
            }
            wrote = true;
            socket.write(response, error => {
                if (error) fail(error);
                else { flushed = true; socket.destroy(); }
            });
        });
        socket.once('close', () => {
            clearTimeout(timer);
            if (failure || !flushed) reject(failure ?? new Error('Readiness connection closed before complete write'));
            else resolve();
        });
        timer = setTimeout(() => fail(new Error('Windows readiness write deadline')), 5000);
    });
}
