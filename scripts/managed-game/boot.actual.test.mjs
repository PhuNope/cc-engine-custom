import test from 'node:test';

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { qualifyBoot, snapshot } from './boot-oracle.mjs';
import { artifactIdentity } from './artifact-identity.mjs';
import { stageGame, CAMERA_PROFILE } from './stage.mjs';
import { SPRITE_PROFILE } from './sprite-source.mjs';

test('actual game boot activates native scene and advances Director frames on WebGL', async () => qualifyBoot(false));
test('actual camera game completes render passes, queue submits and presents', async () => qualifyBoot(true));

test('compiled Sprite pass binds a native frame and produces both Camera captures', async t => {
    const root = await mkdtemp(join(tmpdir(), 'cocos-sprite-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const assets = join(root, 'assets'), scenePath = join(root, 'scene.json'), spritePath = join(root, 'sprite.rgba');
    const table = JSON.parse(await readFile(new URL('./fixtures/camera.scene.json', import.meta.url)));
    const uuid = '96147cf7-8132-48a0-8ee4-738e0f228439';
    const node = table[2];
    node._components = [{ __id__: table.length }, { __id__: table.length + 1 }];
    node._layer = table[11]._visibility;
    node._lpos.x = node._lpos.y = 0;
    table.push({ __type__: 'cc.UITransform', _enabled: true, node: { __id__: 2 },
        _contentSize: { __type__: 'cc.Size', width: 6, height: 6 }, _anchorPoint: { __type__: 'cc.Vec2', x: .5, y: .5 } },
    { __type__: 'cc.Sprite', _enabled: true, node: { __id__: 2 }, _type: 0, _sizeMode: 0,
        _color: { __type__: 'cc.Color', r: 255, g: 255, b: 255, a: 255 },
        _spriteFrame: { __uuid__: uuid, __expectedType__: 'cc.SpriteFrame' } });
    await mkdir(assets);
    await writeFile(scenePath, JSON.stringify(table));
    await writeFile(spritePath, Buffer.concat([Buffer.from(uuid), Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 22, 245, 193, 255])]));
    await stageGame({ scenePath, assets, width: 640, height: 480, spritePath, profile: SPRITE_PROFILE });
    const identity = artifactIdentity(await snapshot(assets));
    const saved = process.env.COCOS_MANAGED_GAME_CHROME;
    process.env.COCOS_MANAGED_GAME_CHROME = process.env.COCOS_TEST_CHROME;
    t.after(() => {
        if (saved === undefined) delete process.env.COCOS_MANAGED_GAME_CHROME;
        else process.env.COCOS_MANAGED_GAME_CHROME = saved;
    });
    let initial;
    await qualifyBoot(true, { ...identity, assetsPath: assets, genericCamera: true },
        async (live, pause, _terminate, capture) => {
            assert.ok(await live() > 0);
            const frame = await capture();
            assert.deepEqual(frame.subarray(16, 24), initial.subarray(16, 24));
            await pause();
        }, undefined, { editorCI: true, editorFrame: png => { initial = png; } });
    assert.ok(initial);
});

test('managed Builtin restarts, switches Camera ownership and rejects stale packages', async t => {
    const { stageManagedCheck } = await import('./crp-builtin/stage-managed.mjs');
    const { execFile } = await import('node:child_process');
    const { promisify } = await import('node:util');
    const { fileURLToPath } = await import('node:url');
    const output = await mkdtemp(join(tmpdir(), 'managed-camera-check-'));
    t.after(() => rm(output, { recursive: true, force: true }));
    await stageManagedCheck(output);
    const runner = fileURLToPath(new URL('./crp-builtin/qualify-managed.mjs', import.meta.url));
    const { stdout } = await promisify(execFile)(process.execPath, [runner, output]);
    assert.equal(JSON.parse(stdout).sessions, 2);
});

test('compiled CRP queues preserve authored Sprite order, stencil and project fragment', async t => {
    const { stageSpriteCheck } = await import('./crp-builtin/sprite-check.mjs');
    const { PNG } = await import('pngjs').then(module => module.default);
    const root = await mkdtemp(join(tmpdir(), 'cocos-crp-sprite-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const assetsPath = await stageSpriteCheck(root);
    const identity = artifactIdentity(await snapshot(assetsPath));
    const saved = process.env.COCOS_MANAGED_GAME_CHROME;
    process.env.COCOS_MANAGED_GAME_CHROME = process.env.COCOS_TEST_CHROME;
    t.after(() => {
        if (saved === undefined) delete process.env.COCOS_MANAGED_GAME_CHROME;
        else process.env.COCOS_MANAGED_GAME_CHROME = saved;
    });
    function check(frame) {
        const { data, width, height } = PNG.sync.read(frame);
        const pixel = (x, y) => {
            const i = 4 * (y * width + x);
            return [...data.subarray(i, i + 3)];
        };
        const x = width >> 1, y = height >> 1;
        assert.deepEqual(pixel(x, y), [52, 98, 236], 'Project pass must win inside stencil');
        assert.deepEqual(pixel(x + Math.round(height * 0.16), y), [22, 245, 193], 'Base outside stencil');
        assert.deepEqual(pixel(x, 2), [40, 80, 120], 'Camera clear outside geometry');
    }
    await qualifyBoot(true, { ...identity, assetsPath, genericCamera: true },
        async (live, pause, _terminate, capture) => {
            assert.ok(await live() > 0);
            check(await capture());
            await pause();
        }, undefined, { editorCI: true, editorFrame: check });
});

test('authored opaque Sprite events straddle real managed MeshRenderer draws', async t => {
    const { stageOverlap } = await import('./crp-builtin/stage-overlap.mjs');
    const { overlapAssets } = await import('./crp-builtin/serve-overlap.mjs');
    const { inspect } = await import('./crp-probe/inspect.mjs');
    const { pathToFileURL } = await import('node:url');
    const root = await mkdtemp(join(tmpdir(), 'managed-overlap-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    await stageOverlap(root);
    const files = await overlapAssets(pathToFileURL(root + '/'));
    const run = name => inspect(files, join(root, name), 'globalThis.overlapCheck ?? null');
    const result = await run('normal');
    assert.equal(result.phase, 'verified', result.error);
    assert.deepEqual(result.samples.map(s => [s.draws, s.triangles]), [[0, 0], [2, 34], [0, 0]]);
    const { left, right } = result.samples[1];
    assert.notDeepEqual(left, right);

    // Change only the authored events. The fixed left/right oracle must fail
    // and both measured pixels must exchange places.
    const scene = files.get('/scene.json');
    const table = JSON.parse(scene.bytes);
    const [a, b] = table[0].renderObjectsV2;
    [a.event, b.event] = [b.event, a.event];
    scene.bytes = Buffer.from(JSON.stringify(table));
    const reversed = await run('reversed');
    assert.match(reversed.error, /^left expected/);
    assert.deepEqual(reversed.samples[1].left, right);
    assert.deepEqual(reversed.samples[1].right, left);
});

test('managed scene binds a tinted opaque mesh before the first Camera capture', async t => {
    const { stageOpaqueScene } = await import('./crp-builtin/opaque-scene.mjs');
    const { default: { PNG } } = await import('pngjs');
    const root = await mkdtemp(join(tmpdir(), 'managed-mesh-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const table = JSON.parse(await readFile(new URL('./fixtures/camera.scene.json', import.meta.url)));
    const fixture = JSON.parse(await readFile(new URL('./crp-builtin/opaque.json', import.meta.url)));
    const { mesh, material } = stageOpaqueScene(table, fixture, { name: fixture.material.effectName }).assets;
    const { positions, indices, colors } = mesh.geometry;
    table[2]._lpos.x = table[2]._lpos.y = 0;
    table[0].meshV1 = { child: 0, mesh: { uuid: mesh.uuid, positions, indices,
        colors: colors.filter((_, i) => i % 4 !== 3).map(c => Math.round(c * 255)) },
        material: { uuid: material.uuid, tint: [255, 128, 255] } };
    const assetsPath = join(root, 'assets'), scenePath = join(root, 'scene.json');
    await mkdir(assetsPath);
    await writeFile(scenePath, JSON.stringify(table));
    await stageGame({ scenePath, assets: assetsPath, profile: CAMERA_PROFILE, width: 640, height: 480 });
    const identity = artifactIdentity(await snapshot(assetsPath));
    const previous = process.env.COCOS_MANAGED_GAME_CHROME;
    process.env.COCOS_MANAGED_GAME_CHROME = process.env.COCOS_TEST_CHROME;
    t.after(() => {
        if (previous === undefined) delete process.env.COCOS_MANAGED_GAME_CHROME;
        else process.env.COCOS_MANAGED_GAME_CHROME = previous;
    });
    function check(frame) {
        const { width, height, data } = PNG.sync.read(frame);
        const center = 4 * ((height >> 1) * width + (width >> 1));
        assert.deepEqual([...data.subarray(center, center + 3)], [54, 113, 182]);
        assert.deepEqual([...data.subarray(0, 3)], [40, 80, 120]);
    }
    await qualifyBoot(true, { ...identity, assetsPath, genericCamera: true },
        async (live, pause, _terminate, capture) => {
            assert.ok(await live() > 0);
            check(await capture());
            await pause();
        }, undefined, { editorCI: true, editorFrame: check });
});
