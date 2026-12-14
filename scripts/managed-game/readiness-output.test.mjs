import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { isWindowsReadyPipeName, writeOneShot, writeWindowsReadyAndClose } from './readiness-output.mjs';

test('Windows readiness pipe names have exactly one fixed local prefix and 128-bit lowercase identity', () => {
    const good = '\\\\.\\pipe\\cocos-game-ready-' + 'a'.repeat(32);
    assert.equal(isWindowsReadyPipeName(good), true);
    for (const bad of [undefined, '', good + '0', good.slice(0, -1), good.toUpperCase(),
        '\\\\other\\pipe\\cocos-game-ready-' + 'a'.repeat(32), good + '\n']) {
        assert.equal(isWindowsReadyPipeName(bad), false);
    }
    if (process.platform !== 'win32') {
        return assert.rejects(writeWindowsReadyAndClose(Buffer.alloc(172), good), /Invalid Windows/);
    }
});

async function exchange(token) {
    const frame = Buffer.alloc(172, 0x5a);
    frame.write('GRR1');
    const received = [];
    const server = createServer(socket => {
        socket.on('data', bytes => received.push(bytes));
        socket.on('error', () => {});
        socket.write(token);
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
        const endpoint = { host: '127.0.0.1', port: server.address().port };
        // Same one-shot socket semantics; Windows actual Node/Job test
        // separately proves OS named-pipe EOF and peer PID binding.
        if (token === 'R') await writeOneShot(frame, endpoint);
        else await assert.rejects(writeOneShot(frame, endpoint), /Invalid readiness admission/);
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
    return { frame, actual: Buffer.concat(received) };
}

test('one-shot writer emits full frame only after admission and closes connection', async () => {
    const { frame, actual } = await exchange('R');
    assert.deepEqual(actual, frame);
});
test('one-shot writer rejects invalid admission without emitting response', async () => {
    const { actual } = await exchange('X');
    assert.equal(actual.length, 0);
});
