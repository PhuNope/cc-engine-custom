import test from 'node:test';
import assert from 'node:assert/strict';
import { captureEditorFrame } from './editor-frame.mjs';

const bounds = { x: 0, y: 12, width: 1920, height: 1080 };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

test('camera capture clips only the selected CDP canvas and scales large surfaces', async () => {
    const pipe = { command: async (method, params, session, timeout) => {
        assert.equal(method, 'Page.captureScreenshot');
        assert.deepEqual(params.clip, { ...bounds, scale: 0.5 });
        assert.equal(session, 'private-target');
        assert.equal(params.format, 'png');
        assert.equal(timeout, 4000);
        return { data: png.toString('base64') };
    } };
    assert.deepEqual(await captureEditorFrame(pipe, 'private-target', bounds), png);
});

test('invalid canvas bounds never request a frame and malformed replies fail', async () => {
    let calls = 0;
    const pipe = { command: async () => { calls++; return {}; } };
    for (const bad of [null, { ...bounds, x: -1 }, { ...bounds, width: NaN }, { ...bounds, height: 0 }]) {
        await assert.rejects(captureEditorFrame(pipe, 'tab', bad), /visible game canvas/);
    }
    assert.equal(calls, 0);
    const large = Buffer.from(png);
    large.writeUInt32BE(1025, 16);
    for (const data of [null, 'a'.repeat(699053), 'b'.repeat(100), large.toString('base64'), png.toString('base64') + '!']) {
        await assert.rejects(captureEditorFrame({ command: async () => ({ data }) }, 'tab', bounds), /Camera/);
    }
});
