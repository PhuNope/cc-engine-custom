import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import png from 'pngjs';
import { artifactIdentity } from '../artifact-identity.mjs';
import { qualifyBoot, snapshot } from '../boot-oracle.mjs';
import { inspect } from '../crp-probe/inspect.mjs';
import { managedAssets } from './serve-managed.mjs';

assert.equal(process.argv.length, 3, 'Pass a staged managed check directory');
const root = resolve(process.argv[2]);
const assetsPath = join(root, 'game');
const game = await snapshot(assetsPath);
const identity = artifactIdentity(game);
const camera = { ...identity, assetsPath, genericCamera: true };
const clear = [40, 80, 120, 255];

function center(frame) {
    const { width, height, data } = png.PNG.sync.read(frame);
    const offset = 4 * ((height >> 1) * width + (width >> 1));
    return [...data.subarray(offset, offset + 4)];
}

function verify(actual, expected) {
    assert.equal(actual.length, 4);
    assert.ok(actual.every((n, i) => Number.isInteger(n) && Math.abs(n - expected[i]) <= 1),
        'Unexpected RGBA [' + actual + '] expected [' + expected + ']');
}

// Start and stop the actual unchanged stage twice. Exercise the private Editor
// capture path and ensure a previous session's pilot does not survive restart.
process.env.COCOS_MANAGED_GAME_CHROME = process.env.COCOS_TEST_CHROME;
for (let i = 0; i < 2; ++i) {
    let first;
    await qualifyBoot(true, camera, async (live, pause, _terminate, capture, transport) => {
        assert.ok(await live() > 0);
        verify(center(first), clear);
        verify(center(await capture()), clear);
        await transport.pilot(true);
        assert.notDeepEqual(center(await capture()), clear);
        await transport.pilot(false);
        verify(center(await capture()), clear);
        await pause();
    }, undefined, { editorCI: true, editorFrame: frame => { first = frame; } });
}

// The diagnostic page adds a second Camera and a mesh to the same
// Engine and entry, without broadening the admitted scene or receipt.
const files = await managedAssets(pathToFileURL(root + sep));
const temp = await mkdtemp(join(tmpdir(), 'managed-camera-'));
const run = (inputs, id) => inspect(inputs, join(temp, id), 'globalThis.managedCheck ?? null');
try {
    const result = await run(files, 'order');
    assert.equal(result.phase, 'verified', result.error);
    const crystal = [54, 226, 182, 255], amber = [255, 174, 50, 255], violet = [177, 119, 255, 255];
    const expected = [
        ['A', 3, crystal, violet], ['B', 1, crystal, crystal], ['B', 3, amber, crystal],
        ['A', 1, crystal, crystal], ['B', 1, crystal, crystal],
    ];
    assert.equal(result.samples.length, expected.length);
    for (const [i, [owner, draws, upper, lower]] of expected.entries()) {
        const s = result.samples[i];
        assert.equal(s.camera, owner);
        assert.ok(Number.isInteger(s.frame) && (!i || s.frame > result.samples[i - 1].frame));
        assert.equal(s.draws, draws);
        assert.equal(s.triangles, draws === 3 ? 21 : 17);
        verify(s.upper, upper);
        verify(s.lower, lower);
    }
    for (const name of ['effects.json', 'effect-settings.bin']) {
        const invalid = new Map(files);
        invalid.set('/' + name, { ...files.get('/' + name), bytes: Buffer.alloc(8) });
        const failure = await run(invalid, name);
        assert.equal(failure.phase, 'failed');
        assert.match(failure.error, /Managed startup failed at camera-builtin/);
    }
    console.log(JSON.stringify({ sessions: 2, ...identity, ...result }));
} finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
