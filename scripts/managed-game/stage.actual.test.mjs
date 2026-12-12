// Mandatory real ccbuild oracle, not a browser boot test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stageGame } from './stage.mjs';
test('actual game profile compiles Engine ESM and stages native scene unchanged', async t => {
    const root = await mkdtemp(join(tmpdir(), 'cocos-actual-game-stage-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const scenePath = join(root, 'scene.json'), assets = join(root, 'assets');
    const scene = Buffer.from(JSON.stringify([
        { __type__: 'cc.SceneAsset', scene: { __id__: 1 } },
        { __type__: 'cc.Scene', _components: [], _prefab: null, _children: [] },
    ]));
    await writeFile(scenePath, scene);
    await mkdir(assets);
    await stageGame({ scenePath, assets, width: 640, height: 480 });
    assert.deepEqual(await readFile(join(assets, 'scene.json')), scene);
    const config = JSON.parse(await readFile(join(assets, 'config.json'), 'utf8'));
    assert.ok(config.entry.startsWith('/engine/'));
    const bytes = await readFile(join(assets, config.entry.slice(1)));
    assert.ok(bytes.length > 1024, 'Actual compiled Engine module missing');
    assert.equal(config.profile, 'managed-game-webgl-scene-v1');
});
