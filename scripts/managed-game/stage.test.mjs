import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stageGame, validateScene } from './stage.mjs';

const scene = Buffer.from(JSON.stringify([
    { __type__: 'cc.SceneAsset', scene: { __id__: 1 } },
    { __type__: 'cc.Scene', _components: [], _prefab: null, _children: [] },
]));
async function fixture(t) {
    const root = await mkdtemp(join(tmpdir(), 'cocos-game-stage-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const scenePath = join(root, 'native.json'), assets = join(root, 'assets');
    await writeFile(scenePath, scene);
    await mkdir(assets);
    return { scenePath, assets, width: 640, height: 480 };
}
async function fakeCompiler(options) {
    assert.equal(options.moduleFormat, 'esm');
    assert.ok(!options.features.some(name => name.includes('physics')));
    await writeFile(join(options.out, 'cc.js'), '// compiler fixture');
    return { exports: { cc: 'cc.js' }, chunkAliases: {} };
}
test('bounded profile rejects components, external assets and invalid references', () => {
    validateScene(scene);
    for (const record of [
        { __type__: 'game.Script' },
        { __type__: 'cc.Node', _components: [{ __id__: 1 }] },
        { __type__: 'cc.Node', asset: { __uuid__: 'asset' } },
        { __type__: 'cc.Node', _prefab: { __id__: 1 } },
        { __type__: 'cc.Node', _children: [{ __id__: 999 }] },
    ]) {
        const table = JSON.parse(scene);
        table.push(record);
        assert.throws(() => validateScene(Buffer.from(JSON.stringify(table))));
    }
});
test('stage writes distinct game inputs without receipt or diagnostic hook', async t => {
    const request = await fixture(t);
    await stageGame(request, fakeCompiler);
    assert.deepEqual(await readFile(join(request.assets, 'scene.json')), scene);
    const config = JSON.parse(await readFile(join(request.assets, 'config.json'), 'utf8'));
    assert.equal(config.profile, 'managed-game-webgl-scene-v1');
    assert.equal(config.entry, '/engine/cc.js');
    const entry = await readFile(join(request.assets, 'game-entry.mjs'), 'utf8');
    assert.match(entry, /cc\.game\.init/);
    assert.match(entry, /cc\.director\.runSceneImmediate/);
    assert.doesNotMatch(entry, /PhysicsDebug|runtimeReady/);
    await assert.rejects(readFile(join(request.assets, 'game-receipt.json')), { code: 'ENOENT' });
    await assert.rejects(stageGame(request, () => assert.fail('Unexpected compiler call')), /fresh empty/);
});
test('critical warnings and missing module fail before publishing game entry', async t => {
    const request = await fixture(t);
    await assert.rejects(stageGame(request, async () => ({ hasCriticalWarns: true })), /critical warnings/);
    await assert.rejects(readFile(join(request.assets, 'index.html')), { code: 'ENOENT' });
    await rm(request.assets, { recursive: true });
    await mkdir(request.assets);
    await assert.rejects(stageGame(request, async options => {
        await writeFile(join(options.out, 'other.js'), '// missing entry');
        return { exports: { cc: 'cc.js' } };
    }), /Missing compiled module/);
    await assert.rejects(readFile(join(request.assets, 'index.html')), { code: 'ENOENT' });
});
test('invalid dimensions or scene never invoke compiler', async t => {
    const request = await fixture(t);
    await assert.rejects(stageGame({ ...request, width: 0 }, () => assert.fail()), /dimension/);
    await writeFile(request.scenePath, '[]');
    await assert.rejects(stageGame(request, () => assert.fail()), /SceneAsset/);
});
