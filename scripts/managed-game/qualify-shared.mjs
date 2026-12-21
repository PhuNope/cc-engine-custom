// Verify the Rust receipt on the untouched game before running the developer page.
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import png from 'pngjs';
import { qualifyBoot } from './boot-oracle.mjs';
import { sharedFiles } from './crp-builtin/serve-shared.mjs';
import { inspect } from './crp-probe/inspect.mjs';

assert.equal(process.argv.length, 5);
const [, , assetsPath, receiptSha256, sceneSha256] = process.argv;
const camera = { assetsPath, receiptSha256, sceneSha256, genericCamera: true };
process.env.COCOS_MANAGED_GAME_CHROME = process.env.COCOS_TEST_CHROME;
function verify(bytes) {
    const { data, width, height } = png.PNG.sync.read(bytes);
    for (const x of [-7, 0, 7]) {
        const i = 4 * ((height >> 1) * width + Math.floor(width / 2 + height * x / 20));
        assert.deepEqual([...data.slice(i, i + 3)], [54, x === 0 ? 226 : 113, 182]);
    }
}
let initial = false;
await qualifyBoot(true, camera, async (live, pause, _terminate, capture) => {
    assert.ok(initial && await live() > 0);
    verify(await capture());
    await pause();
}, undefined, { editorCI: true, editorFrame: bytes => { verify(bytes); initial = true; } });

const files = await sharedFiles(pathToFileURL(assetsPath + sep), true);
const profile = await mkdtemp(join(tmpdir(), 'shared-camera-'));
try {
    const result = await inspect(files, profile, 'globalThis.sharedCheck ?? null');
    assert.equal(result.phase, 'verified', result.error);
    assert.deepEqual(result.frames.map(f => [f.draws, ...f.live]), [
        [3, true, true, true], [2, true, true, true],
        [1, true, true, false], [0, false, false, false],
    ]);
} finally {
    await rm(profile, { recursive: true, force: true });
}

const output = process.env.COCOS_SHARED_DEMO_DIR;
if (output) {
    await mkdir(output);
    await cp(assetsPath, join(output, 'assets'), { recursive: true });
    for (const name of ['shared.html', 'shared.mjs', 'serve-shared.mjs', 'serve.mjs']) {
        await cp(new URL('./crp-builtin/' + name, import.meta.url), join(output, name));
    }
    await cp(new URL('../../LICENSE.md', import.meta.url), join(output, 'LICENSE.md'));
}
