import test from 'node:test';
import assert from 'node:assert/strict';
import { readCamera } from './camera-readback.mjs';

test('readback waits for a render, clips in backing pixels and reuses a bounded surface', async t => {
    let callback, created = 0, data = 'data:image/png;base64,QUJD';
    const source = {
        width: 1600, height: 900,
        getBoundingClientRect: () => ({ left: -40, top: -20, width: 800, height: 450, right: 760, bottom: 430 }),
    };
    const draws = [];
    const ctx = { drawImage: (...args) => draws.push(args) };
    const cc = { Director: { EVENT_AFTER_RENDER: 'done' }, director: {
        once(type, fn) { assert.equal(type, 'done'); callback = fn; },
    } };
    Object.assign(globalThis, { innerWidth: 640, innerHeight: 360, document: {
        getElementById: id => id === 'GameCanvas' && source,
        createElement: () => { created++; return { getContext: () => ctx, toDataURL: () => data }; },
    } });
    t.after(() => { delete globalThis.innerWidth; delete globalThis.innerHeight; delete globalThis.document; });
    assert.throws(() => readCamera(cc, 1025, 360), /dimensions/);
    const first = readCamera(cc, 640, 360);
    assert.equal(draws.length, 0);
    callback();
    assert.equal(await first, 'QUJD');
    assert.deepEqual(draws[0], [source, 80, 40, 1280, 720, 0, 0, 640, 360]);
    assert.equal(ctx.globalCompositeOperation, 'copy');
    data = 'data:image/png;base64,' + 'a'.repeat(699053);
    const large = readCamera(cc, 640, 360);
    callback();
    await assert.rejects(large, /budget/);
    assert.equal(created, 1);
    globalThis.innerWidth = 0;
    const hidden = readCamera(cc, 640, 360);
    callback();
    await assert.rejects(hidden, /Empty/);
});
