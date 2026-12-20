import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect } from '../crp-probe/inspect.mjs';
import { readAssets } from './serve.mjs';

assert.ok(process.argv[2], 'Pass the staged Builtin probe directory');
const assets = await readAssets(pathToFileURL(resolve(process.argv[2]) + sep));
const temp = await mkdtemp(join(tmpdir(), 'cocos-builtin-'));
const run = (inputs, id) => inspect(inputs, join(temp, id), 'globalThis.builtinProbe ?? null');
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
    ]);
    assert.ok(result.frames.length === 2 && result.frames[0] < result.frames[1]);
    const expected = [[51, 102, 153, 255], [200, 32, 16, 255]];
    assert.equal(result.observations.length, 2);
    for (const [i, pixel] of result.observations.entries()) {
        assert.ok(pixel.length === 4 && pixel.every((c, j) => Math.abs(c - expected[i][j]) <= 1));
    }
    console.log(JSON.stringify(result));

    // Change only in-memory copies. Validate both byte identity and actual
    // driver failure when corrupt shader text has a self-consistent digest.
    const wrongLayout = new Map(assets);
    wrongLayout.set('/effect-settings.bin', { mime: 'application/octet-stream', bytes: Buffer.alloc(8) });
    const mismatch = await run(wrongLayout, 'layout');
    assert.equal(mismatch.phase, 'failed');
    assert.match(mismatch.error, /Mismatched Builtin artifact: .*effect-settings.bin/);

    const badShader = new Map(assets);
    const effects = JSON.parse(assets.get('/effects.json').bytes);
    effects[1].shaders[1].glsl3.frag = '#error invalid Builtin fragment';
    const bytes = Buffer.from(JSON.stringify(effects));
    const manifest = JSON.parse(assets.get('/manifest.json').bytes);
    manifest.effectsSha256 = createHash('sha256').update(bytes).digest('hex');
    badShader.set('/effects.json', { mime: 'application/json', bytes });
    badShader.set('/manifest.json', { mime: 'application/json', bytes: Buffer.from(JSON.stringify(manifest)) });
    const invalid = await run(badShader, 'shader');
    assert.equal(invalid.phase, 'failed');
    assert.match(invalid.error, /Could not link .*fs-copy/);
    console.log('Rejected mismatched layout and invalid WebGL2 shader');
} finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
