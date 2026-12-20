import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stageCrpCameraProbe } from './stage.mjs';
import { clearProbeLayout } from './layout.mjs';
import { inspect } from './inspect.mjs';

test('real Chromium WebGL2 executes a CRP Camera clear graph with no Legacy pipeline', { timeout: 240000 }, async t => {
    const root = await mkdtemp(join(tmpdir(), 'cocos-crp-probe-'));
    t.after(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
    const output = join(root, 'assets');
    await mkdir(output);
    await stageCrpCameraProbe(output);
    const routes = [
        ['/', 'index.html', 'text/html'], ['/engine/cc.js', 'engine/cc.js', 'text/javascript'],
        ['/probe.mjs', 'probe.mjs', 'text/javascript'], ['/scene.json', 'scene.json', 'application/json'],
        ['/effect-settings.bin', 'effect-settings.bin', 'application/octet-stream'],
    ];
    const assets = new Map(await Promise.all(routes.map(async ([url, file, mime]) => [
        url, { mime, bytes: await readFile(join(output, file)) },
    ])));
    const result = await inspect(assets, join(root, 'chrome'));
    assert.ok(!result.error, result.error);
    assert.equal(result.phase, 'verified');
    assert.equal(result.pipeline, 'ManagedCameraClearProbe');
    assert.ok(result.frames[0] < result.frames[1] && result.scheduled >= 2);
    const expected = [[51, 102, 153, 255], [200, 32, 16, 255]];
    assert.equal(result.observations.length, expected.length);
    for (const [i, pixel] of result.observations.entries()) {
        assert.ok(pixel.length === 4 && pixel.every((value, j) => Math.abs(value - expected[i][j]) <= 1),
            `Unexpected WebGL2 readback: ${pixel}`);
    }
    console.log('CRP Camera pixels:', JSON.stringify(result.observations));
    // Removing one required layout resource must not fall back to legacy or
    // claim verified pixels. Original staged files are not mutated.
    const invalid = new Map(assets);
    invalid.set('/effect-settings.bin', { mime: 'application/octet-stream', bytes: clearProbeLayout({ withPassSet: false }) });
    const failed = await inspect(invalid, join(root, 'chrome-missing-pass-set'));
    assert.notEqual(failed.phase, 'verified');
    assert.match(failed.error, /descriptorSet/);
});
