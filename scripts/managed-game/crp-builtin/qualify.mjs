import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect } from '../crp-probe/inspect.mjs';
import { gfx } from './layout-tools.mjs';
import { readAssets } from './serve.mjs';

assert.ok(process.argv[2], 'Pass the staged Builtin probe directory');
const assets = await readAssets(pathToFileURL(resolve(process.argv[2]) + sep));
const temp = await mkdtemp(join(tmpdir(), 'cocos-builtin-'));
const run = (inputs, id) => inspect(inputs, join(temp, id), 'globalThis.builtinProbe ?? null');
// Mutate in-memory copies and recompute their digests so semantic failures
// cannot be confused with the separate byte-mismatch test.
function changed(path, key, edit) {
    const inputs = new Map(assets);
    const value = JSON.parse(assets.get(path).bytes);
    edit(value);
    const bytes = Buffer.from(JSON.stringify(value));
    const manifest = JSON.parse(assets.get('/manifest.json').bytes);
    manifest[key] = createHash('sha256').update(bytes).digest('hex');
    inputs.set(path, { mime: 'application/json', bytes });
    inputs.set('/manifest.json', { mime: 'application/json', bytes: Buffer.from(JSON.stringify(manifest)) });
    return inputs;
}

function assertPixel(actual, expected, context) {
    assert.ok(actual?.length === 4 && actual.every((c, i) => Number.isInteger(c) && Math.abs(c - expected[i]) <= 1),
        context + ' got [' + actual + '] expected [' + expected + ']');
}

function verifyFrames({ frames, observations }) {
    const blue = [51, 102, 153, 255], red = [200, 32, 16, 255];
    const background = [22, 39, 61, 255], crystal = [54, 226, 182, 255];
    const amber = [255, 174, 50, 255], violet = [177, 119, 255, 255];
    const edges = { center: crystal, outerUpper: amber, outerLower: violet };
    const expected = [
        [blue, blue, blue, 0], [red, red, red, 0],
        [crystal, background, background, 1], [background, crystal, background, 1],
        [background, background, background, 0],
        [background, background, background, 3, { ...edges, upper: crystal, lower: violet }],
        [background, background, background, 3, { ...edges, upper: amber, lower: crystal }],
        [background, background, background, 1, { center: crystal, upper: crystal, lower: crystal,
            outerUpper: background, outerLower: background }],
    ];
    assert.equal(frames.length, expected.length);
    assert.equal(observations.length, expected.length);
    for (const [i, [left, right, bg, draws, markers]] of expected.entries()) {
        assert.ok(Number.isInteger(frames[i]) && (!i || frames[i] > frames[i - 1]));
        const sample = observations[i];
        assert.equal(sample.draws, draws);
        assert.equal(sample.triangles, draws === 3 ? 21 : draws * 17);
        for (const [point, target] of Object.entries({ left, right, background: bg, ...markers })) {
            assertPixel(sample[point], target, 'frame ' + i + ' / ' + point);
        }
    }
}

try {
    const result = await run(assets, 'valid');
    assert.equal(result.phase, 'verified', result.error ?? 'Builtin did not render');
    assert.deepEqual(result.classes, ['BuiltinPipelineSettings']);
    assert.equal(result.pipeline, 'Builtin');
    assert.equal(result.backend, 'WebGL2');
    assert.deepEqual(result.programs, [
        'pipeline/copy-pass|copy-pass-vs|copy-pass-fs',
        'pipeline/post-process/tone-mapping|vs|fs-tonemap',
        'pipeline/post-process/tone-mapping|vs|fs-copy',
        'probe/opaque-vertex-color|vs|fs',
        'probe/opaque-markers|amber',
        'probe/opaque-markers|violet',
    ]);
    verifyFrames(result);
    console.log(JSON.stringify(result));

    const wrongLayout = new Map(assets);
    wrongLayout.set('/effect-settings.bin', { mime: 'application/octet-stream', bytes: Buffer.alloc(8) });
    const mismatch = await run(wrongLayout, 'layout');
    assert.equal(mismatch.phase, 'failed');
    assert.match(mismatch.error, /Mismatched Builtin artifact: .*effect-settings.bin/);

    const badShader = changed('/effects.json', 'effectsSha256', effects => {
        effects[1].shaders[1].glsl3.frag = '#error invalid Builtin fragment';
    });
    const invalid = await run(badShader, 'shader');
    assert.equal(invalid.phase, 'failed');
    assert.match(invalid.error, /Could not link .*fs-copy/);

    const missingMesh = changed('/assets.json', 'assetsSha256', data => { data.mesh.uuid = 'unresolved'; });
    const unresolved = await run(missingMesh, 'mesh');
    assert.equal(unresolved.phase, 'failed');
    assert.match(unresolved.error, /Unexpected opaque asset reference/);

    // The last triangle sits behind the crystal. With ALWAYS it must overwrite
    // the front face in magenta although draw/triangle counts remain unchanged.
    const wrongDepth = changed('/effects.json', 'effectsSha256', effects => {
        effects[2].techniques[0].passes[0].depthStencilState.depthFunc = gfx.ComparisonFunc.ALWAYS;
    });
    const occlusion = await run(wrongDepth, 'depth');
    assert.equal(occlusion.phase, 'failed');
    const pixel = /left pixel \[([0-9,]+)\]/.exec(occlusion.error);
    assert.ok(pixel, occlusion.error);
    assertPixel(pixel[1].split(',').map(Number), [255, 0, 170, 255], occlusion.error);

    // Swap only the attachment points. The outer colors, geometry and counters still match.
    const wrongOrder = changed('/assets.json', 'assetsSha256', ({ markers }) => {
        [markers.beforeOpaque, markers.afterOpaque] = [markers.afterOpaque, markers.beforeOpaque];
    });
    const order = await run(wrongOrder, 'order');
    assert.equal(order.phase, 'failed');
    const upper = /upper pixel \[([0-9,]+)\] expected \[54,226,182,255\]/.exec(order.error);
    assert.ok(upper, order.error);
    assertPixel(upper[1].split(',').map(Number), [255, 174, 50, 255], order.error);
    console.log('Rejected stale layout, invalid shader, missing mesh, broken depth test and swapped marker order');
} finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
