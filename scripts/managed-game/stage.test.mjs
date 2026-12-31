import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stageGame, validateScene, CAMERA_PROFILE } from './stage.mjs';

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
    await assert.rejects(readFile(join(request.assets, 'builtin.mjs')), { code: 'ENOENT' });
    await assert.rejects(readFile(join(request.assets, 'camera-pilot.mjs')), { code: 'ENOENT' });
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

test('camera profile is explicit and checks exact component ownership and target', async t => {
    const request = await fixture(t);
    const camera = { __type__: 'cc.Camera', node: { __id__: 2 }, _enabled: true,
        _projection: 0, _near: 1, _far: 1000, _clearFlags: 7, _visibility: 1,
        _color: { __type__: 'cc.Color', r: 40, g: 80, b: 120, a: 255 } };
    const table = JSON.parse(scene);
    table[1]._children = [{ __id__: 2 }];
    table.push({ __type__: 'cc.Node', _active: true, _components: [{ __id__: 3 }], _prefab: null }, camera);
    const encode = value => Buffer.from(JSON.stringify(value));
    assert.throws(() => validateScene(encode(table)));
    assert.throws(() => validateScene(scene, CAMERA_PROFILE));
    validateScene(encode(table), CAMERA_PROFILE);
    for (const change of [
        value => value[2]._components.push({ __id__: 3 }),
        value => value[2]._components = [],
        value => value[3].node = { __id__: 1 },
        value => value[3]._targetTexture = { __id__: 2 },
        value => value[3]._enabled = false,
        value => value[3]._clearFlags = 0,
        value => value[3]._usePostProcess = true,
        value => value[3]._far = 0,
        value => value[3]._color.r = 256,
        value => value[3].arbitraryField = true,
        value => value.push({ __type__: 'game.Script' }),
    ]) {
        const invalid = structuredClone(table);
        change(invalid);
        assert.throws(() => validateScene(encode(invalid), CAMERA_PROFILE));
    }
    await writeFile(request.scenePath, encode(table));
    await stageGame({ ...request, profile: CAMERA_PROFILE }, options => {
        assert.deepEqual(options.features, ['base', '2d', 'ui', 'custom-pipeline', 'gfx-webgl2', '3d']);
        return fakeCompiler(options);
    }, async output => {
        assert.equal(output, request.assets);
        await writeFile(join(output, 'builtin.mjs'), '// staged camera builder');
    });
    assert.deepEqual(await readFile(join(request.assets, 'scene.json')), encode(table));
    assert.equal(await readFile(join(request.assets, 'builtin.mjs'), 'utf8'), '// staged camera builder');
    const config = JSON.parse(await readFile(join(request.assets, 'config.json'), 'utf8'));
    assert.equal(config.profile, CAMERA_PROFILE);
    assert.deepEqual(await readFile(join(request.assets, 'camera-readback.mjs')),
        await readFile(new URL('./camera-readback.mjs', import.meta.url)));
    assert.deepEqual(await readFile(join(request.assets, 'camera-pilot.mjs')),
        await readFile(new URL('./camera-pilot.mjs', import.meta.url)));
});

test('Camera rejects a split Engine before publishing an incompatible Builtin entry', async t => {
    const request = await fixture(t);
    await writeFile(request.scenePath, await readFile(new URL('./fixtures/camera.scene.json', import.meta.url)));
    await assert.rejects(stageGame({ ...request, profile: CAMERA_PROFILE }, async options => {
        const result = await fakeCompiler(options);
        await writeFile(join(options.out, 'chunk.js'), '// split');
        return result;
    }), /single Engine module/);
    await assert.rejects(readFile(join(request.assets, 'index.html')), { code: 'ENOENT' });
});

test('mesh binding is closed, bounded and owned by one visible root child', async () => {
    const source = JSON.parse(await readFile(new URL('./fixtures/camera.scene.json', import.meta.url)));
    source[0].meshV1 = {
        child: 0,
        mesh: { uuid: 'a0000000-0000-0000-0000-000000000001',
            positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2], colors: Array(9).fill(255) },
        material: { uuid: 'b0000000-0000-0000-0000-000000000002', tint: [120, 255, 255] },
    };
    const validate = table => validateScene(Buffer.from(JSON.stringify(table)), CAMERA_PROFILE);
    validate(source);
    assert.throws(() => validateScene(Buffer.from(JSON.stringify(source))), /Mesh requires Camera/);
    for (const edit of [
        m => m.child = 1, m => m.child = -1, m => m.mesh.indices[2] = 3,
        m => m.mesh.indices.pop(), m => m.mesh.positions[0] = 10001, m => m.mesh.colors.pop(),
        m => m.material.tint[0] = 256, m => m.material.uuid = m.mesh.uuid,
        m => m.material.shader = 'custom', m => m.mesh.uuid = '../mesh',
        (_, t) => t[1]._children.push({ __id__: 2 }), (_, t) => t[2]._active = false,
        (_, t) => t[11]._visibility = 0,
    ]) {
        const table = structuredClone(source);
        edit(table[0].meshV1, table);
        assert.throws(() => validate(table), /managed|mesh|Material/);
    }
});

test('camera stage accepts canonical nested mesh table and rejects inactive parent',async()=>{
    const table=JSON.parse(await readFile(new URL('./fixtures/camera.scene.json',import.meta.url)));
    const child=table[1]._children[0].__id__;const groupId=table.length;
    const group=structuredClone(table[child]);group._name='Group';group._id='group-fixture';group._children=[{__id__:child}];group._components=[];
    table.push(group);table[1]._children[0]={__id__:groupId};table[child]._parent={__id__:groupId};
    const mesh={uuid:'a0000000-0000-0000-0000-000000000001',positions:[0,0,0,1,0,0,0,1,0],indices:[0,1,2],colors:Array(9).fill(255)};
    const material={uuid:'b0000000-0000-0000-0000-000000000002',tint:[120,255,255]};
    table[0].meshV3={bindings:[{path:[0,0],mesh:mesh.uuid,material:material.uuid}],meshes:[mesh],materials:[material]};
    validateScene(Buffer.from(JSON.stringify(table)),CAMERA_PROFILE);
    group._active=false;assert.throws(()=>validateScene(Buffer.from(JSON.stringify(table)),CAMERA_PROFILE),/mesh hierarchy/);
});

test('only animation-bearing scene compiles native animation feature and seals runtime adapter',async t=>{
    const request=await fixture(t);const table=JSON.parse(scene);
    table[1]._children=[{__id__:2}];table.push({__type__:'cc.Node',_id:'child',_components:[],_prefab:null});
    table[0].animationV1={version:1,start:'Move',parameters:{},transitions:[],clips:[{name:'Move',duration:2,looping:true,markers:[],tracks:[{target:'child',property:'position',keys:[{time:0,value:{x:0,y:0,z:0},interpolation:'linear'}]}]}]};
    const bytes=Buffer.from(JSON.stringify(table));await writeFile(request.scenePath,bytes);
    await stageGame(request,opts=>{assert.ok(opts.features.includes('animation'));return fakeCompiler(opts);});
    assert.deepEqual(await readFile(join(request.assets,'scene.json')),bytes);
    assert.match(await readFile(join(request.assets,'animation.mjs'),'utf8'),/new cc.AnimationClip/);
});


test('managed project systems sealed only for Camera, reject duplicate action bindings before compiler',async t=>{
    const request=await fixture(t);
    const table=JSON.parse(await readFile(new URL('./fixtures/camera.scene.json',import.meta.url),'utf8'));
    table[0].systemsV1={version:1,actions:[{name:'Jump',dead_zone:.2,bindings:['KeyJ']}],services:[{name:'Score',initial:7}],navigation:null};
    const data=Buffer.from(JSON.stringify(table));await writeFile(request.scenePath,data);
    assert.throws(()=>validateScene(data),/require Camera|requires Sprite|Unsupported/);
    const bad=structuredClone(table);bad[0].systemsV1.actions.push({name:'Other',dead_zone:0,bindings:['KeyJ']});
    assert.throws(()=>validateScene(Buffer.from(JSON.stringify(bad)),CAMERA_PROFILE),/runtime systems/);
    await stageGame({...request,profile:CAMERA_PROFILE},fakeCompiler,async out=>writeFile(join(out,'builtin.mjs'),'// compiler fixture'));
    assert.deepEqual(await readFile(join(request.assets,'scene.json')),data);
    assert.match(await readFile(join(request.assets,'runtime-systems.mjs'),'utf8'),/addPersistRootNode/);
});

test('managed audio packet verified before compiler and sealed with companion Web Audio runtime',async t=>{
    const request=await fixture(t);const table=JSON.parse(await readFile(new URL('./fixtures/camera.scene.json',import.meta.url),'utf8'));
    const id='12345678-1234-1234-1234-123456789abc',source='12345678-1234-1234-1234-123456789abd';
    table[0].audioV1={version:1,mixer:{version:1,buses:[{id:'Master',label:'Master',parent:null,gain_db:0,mute:false,solo:false,sends:[],effects:[]}],routes:{[id]:'Master'}},sources:[{id:source,owner:null,clip:id,bus:'Master',volume:1,looping:false,autoplay:false}]};
    const bytes=Buffer.from(JSON.stringify(table));await writeFile(request.scenePath,bytes);assert.throws(()=>validateScene(bytes),/Audio requires Camera/);
    const audioPath=join(request.assets,'..','audio.wavpack');await writeFile(audioPath,Buffer.from('bad'));
    await assert.rejects(stageGame({...request,profile:CAMERA_PROFILE,audioPath},()=>assert.fail()),/audio packet/);
    const wav=Buffer.alloc(46);wav.write('RIFF');wav.writeUInt32LE(38,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(2,40);
    const h=Buffer.alloc(46);h.write('AUV1');h.writeUInt16LE(1,4);h.write(id,6);h.writeUInt32LE(wav.length,42);const packet=Buffer.concat([h,wav]);await writeFile(audioPath,packet);
    await stageGame({...request,profile:CAMERA_PROFILE,audioPath},fakeCompiler,async out=>writeFile(join(out,'builtin.mjs'),'// fixture'));
    assert.deepEqual(await readFile(join(request.assets,'audio.wavpack')),packet);
    assert.match(await readFile(join(request.assets,'runtime-audio.mjs'),'utf8'),/createAnalyser/);
});

test('GD15 release option reaches trusted compiler without changing native packet',async t=>{
    const request=await fixture(t);
    await stageGame({...request,exportRelease:true},async o=>{assert.equal(o.compress,true);return fakeCompiler(o);});
    assert.deepEqual(await readFile(join(request.assets,'scene.json')),scene);
});
