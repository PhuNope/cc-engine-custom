// The original game is bound to the Rust receipt. Only the separate developer
// page changes draw priorities, node positions or the depth comparison.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import png from 'pngjs';
import { qualifyBoot } from './boot-oracle.mjs';
import { gfx } from './crp-builtin/layout-tools.mjs';
import { depthFiles } from './crp-builtin/serve-depth.mjs';
import { inspect } from './crp-probe/inspect.mjs';

assert.equal(process.argv.length, 5);
const [, , assetsPath, receiptSha256, sceneSha256] = process.argv;
const camera = { assetsPath, receiptSha256, sceneSha256, genericCamera: true };
process.env.COCOS_MANAGED_GAME_CHROME = process.env.COCOS_TEST_CHROME;

const blue = [54, 113, 182], jade = [54, 226, 182];
function checkPixels(pixels, center) {
    // Both outer facets must be visible, even when the center is occluded.
    const expected = [[46, 102, 201], center, [12, 159, 159]];
    assert.equal(pixels.length, expected.length);
    for (const [i, rgb] of pixels.entries()) {
        assert.ok(rgb.length === 3 && rgb.every((c, k) => Number.isInteger(c) && Math.abs(c - expected[i][k]) <= 1),
            'Sample ' + i + ' got ' + rgb + ' expected ' + expected[i]);
    }
}
function checkCapture(bytes) {
    const { data, width, height } = png.PNG.sync.read(bytes);
    checkPixels([-4.2, 0, 4.2].map(x => {
        const offset = 4 * ((height >> 1) * width + Math.floor(width / 2 + height * x / 20));
        return [...data.subarray(offset, offset + 3)];
    }), blue);
}

let initial = false;
await qualifyBoot(true, camera, async (live, pause, _terminate, capture) => {
    assert.ok(initial && await live() > 0);
    checkCapture(await capture());
    await pause();
}, undefined, { editorCI: true, editorFrame: bytes => { checkCapture(bytes); initial = true; } });

function withoutOcclusion(files) {
    const copy = new Map(files);
    const effects = JSON.parse(files.get('/effects.json').bytes);
    const pass = effects.find(effect => effect.name === 'managed/opaque-vertex-color').techniques[0].passes[0];
    assert.equal(pass.depthStencilState.depthFunc, gfx.ComparisonFunc.LESS);
    pass.depthStencilState.depthFunc = gfx.ComparisonFunc.ALWAYS;
    const bytes = Buffer.from(JSON.stringify(effects));
    const meta = JSON.parse(files.get('/builtin-meta.json').bytes);
    meta.effectsSha256 = createHash('sha256').update(bytes).digest('hex');
    copy.set('/effects.json', { mime: 'application/json', bytes });
    copy.set('/builtin-meta.json', { mime: 'application/json', bytes: Buffer.from(JSON.stringify(meta)) });
    return copy;
}

const files = await depthFiles(pathToFileURL(assetsPath + sep), true);
const temp = await mkdtemp(join(tmpdir(), 'opaque-depth-'));
const run = (inputs, name) => inspect(inputs, join(temp, name), 'globalThis.depthCheck ?? null');
try {
    const result = await run(files, 'order');
    assert.equal(result.phase, 'verified', result.error);
    const expected = [
        ['Blue', 'Blue', 'Jade'], ['Blue', 'Jade', 'Blue'],
        ['Jade', 'Jade', 'Blue'], ['Jade', 'Blue', 'Jade'],
    ];
    assert.equal(result.frames.length, expected.length);
    for (const [i, sample] of result.frames.entries()) {
        assert.deepEqual([sample.near, ...sample.order], expected[i]);
        assert.equal(sample.draws, 2);
        assert.equal(sample.triangles, 34);
        assert.ok(Number.isInteger(sample.frame) && (!i || sample.frame > result.frames[i - 1].frame));
        checkPixels(sample.pixels, i < 2 ? blue : jade);
    }
    const broken = await run(withoutOcclusion(files), 'always');
    assert.equal(broken.phase, 'failed');
    assert.match(broken.error, /Depth mismatch/);
    const [first] = broken.frames;
    assert.deepEqual([first.near, ...first.order], expected[0]);
    checkPixels(first.pixels, jade);
    console.log(JSON.stringify({ frames: result.frames, withoutOcclusion: first }));
} finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 5 });
}

const output = process.env.COCOS_DEPTH_DEMO_DIR;
if (output) {
    await mkdir(output);
    await cp(assetsPath, join(output, 'assets'), { recursive: true });
    for (const name of ['depth.html', 'depth.mjs', 'serve-depth.mjs', 'serve.mjs', 'trace-draws.mjs', 'mesh-viewer.mjs']) {
        await cp(new URL('./crp-builtin/' + name, import.meta.url), join(output, name));
    }
    await cp(new URL('../../LICENSE.md', import.meta.url), join(output, 'LICENSE.md'));
}
