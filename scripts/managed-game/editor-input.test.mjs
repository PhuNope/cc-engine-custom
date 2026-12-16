import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EditorInput } from './editor-input.mjs';

const press = { type: 'button', x: 65535, y: 0, down: true };
const key = { type: 'key', code: 'KeyW', down: true };

async function fixture(t) {
    const dir = await mkdtemp(join(tmpdir(), 'editor-input-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const calls = [];
    let reads = 0;
    const input = new EditorInput(dir, 15n, {
        bounds: async () => { reads++; return { x: 20, y: 10, width: 360, height: 100 }; },
        pilot: async enabled => calls.push({ type: 'pilot', enabled }),
        mouse: async e => calls.push(e), key: async e => calls.push(e),
    });
    const send = async (events, sequence = 1, session = '15') => {
        await writeFile(join(dir, 'editor-input.json'), JSON.stringify({ session, sequence, events }));
        await input.poll(async () => false);
    };
    return { calls, input, send, reads: () => reads };
}

test('maps clipped image edges, filters held repeats and releases on blur', async t => {
    const { calls, input, send } = await fixture(t);
    await send([press, key, key, { type: 'move', x: 0, y: 65535 }]);
    await send([{ type: 'reset' }], 2);
    await input.release();
    assert.deepEqual(calls.map(c => c.type), ['mousePressed', 'rawKeyDown', 'mouseMoved', 'keyUp', 'mouseReleased']);
    assert.deepEqual([calls[0].x, calls[0].y], [379, 10]);
    assert.equal(calls[1].code, 'KeyW');
    assert.deepEqual([calls[2].x, calls[2].y, calls[2].buttons], [20, 109, 1]);
    assert.equal(calls[4].buttons, 0);
});

test('foreign sessions, replay, oversized batches and invalid tails never dispatch', async t => {
    const { calls, send } = await fixture(t);
    await assert.rejects(send([press], 1, '16'));
    await assert.rejects(send([press], 2));
    await assert.rejects(send(Array(17).fill(press)));
    for (const bad of [null, { ...press, x: -1 }, { ...press, down: 1 }, { ...press, y: 65536 },
        { type: 'eval' }, { ...key, code: 'MetaLeft' }, { ...key, text: 'x' }]) {
        await assert.rejects(send([press, bad]));
    }
    assert.equal(calls.length, 0);
    await send([press, { ...press, down: false }, key, { ...key, down: false }]);
    await assert.rejects(send([press]));
    assert.deepEqual(calls.map(c => c.type), ['mousePressed', 'mouseReleased', 'rawKeyDown', 'keyUp']);
});

test('pilot is a boolean-only opt-in and changing it releases held controls', async t => {
    const { calls, send } = await fixture(t);
    const pilot = { type: 'pilot', enabled: true };
    await assert.rejects(send([{ ...pilot, enabled: 1 }]));
    await assert.rejects(send([{ ...pilot, module: 'other' }]));
    await send([press, key, pilot]);
    assert.deepEqual(calls.map(c => c.type), ['mousePressed', 'rawKeyDown', 'keyUp', 'mouseReleased', 'pilot']);
    assert.equal(calls[4].enabled, true);
    await send([{ ...pilot, enabled: false }], 2);
    assert.equal(calls[5].enabled, false);
});

test('only pointer batches query bounds and held state ends at reset', async t => {
    const { input, send, reads } = await fixture(t);
    await send([key]);
    assert.equal(input.held, true);
    await send([{ type: 'reset' }], 2);
    assert.equal(input.held, false);
    assert.equal(reads(), 0);
    await send([press, { type: 'move', x: 10, y: 15 }], 3);
    assert.equal(input.held, true);
    assert.equal(reads(), 1);
    await send([{ type: 'reset' }], 4);
    assert.equal(input.held, false);
    assert.equal(reads(), 1);
});
