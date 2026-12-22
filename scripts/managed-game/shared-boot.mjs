import assert from 'node:assert/strict';
import png from 'pngjs';
import { qualifyBoot } from './boot-oracle.mjs';

function verify(bytes) {
    const { data, width, height } = png.PNG.sync.read(bytes);
    for (const x of [-7, 0, 7]) {
        const i = 4 * ((height >> 1) * width + Math.floor(width / 2 + height * x / 20));
        assert.deepEqual([...data.slice(i, i + 3)], [54, x === 0 ? 226 : 113, 182]);
    }
}
export async function verifySharedBoot(camera) {
    let initial = false;
    await qualifyBoot(true, camera, async (live, pause, _terminate, capture) => {
        assert.ok(initial && await live() > 0);
        verify(await capture());
        await pause();
    }, undefined, { editorCI: true, editorFrame: bytes => { verify(bytes); initial = true; } });
}
