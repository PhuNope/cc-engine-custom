import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { CAMERA_PROFILE } from '../managed-game/stage.mjs';
import { STACK_PROFILE, SPRITE_PROFILE } from '../managed-game/sprite-source.mjs';
import { samePathToHandle, sameSnapshot, readBounded } from './bounded-input.mjs';
import { planManagedScenes, MAX_SCENE_BYTES } from './managed-scene-feature-plan.mjs';

const cameraBytes = await readFile(new URL('../managed-game/fixtures/camera.scene.json', import.meta.url));
const camera = () => JSON.parse(cameraBytes);
const enc = v => Buffer.from(JSON.stringify(v));
const uuid = n => n.toString(16).padStart(8, '0') + '-0000-0000-0000-000000000000';
const ref = __id__ => ({ __id__ });
const scene = (id, table, profile = CAMERA_PROFILE) => ({ id, bytes: enc(table), profile });
const request = (scenes, options = {}) => ({ version: 1, target: 'web-webgl2', scenes, ...options });
const featureIds = row => row.roots.map(root => root.feature);
const rgba = { r: 255, g: 255, b: 255, a: 255 };
function sprite(table, name, texture) {
    const i = table.length, node = ref(i);
    table[1]._children.push(node);
    table.push({
        __type__: 'cc.Node', _id: name, _parent: ref(1), _active: true, _layer: table[11]._visibility,
        _components: [ref(i + 1), ref(i + 2)], _children: [],
        _euler: { x: 0, y: 0, z: 0 }, _lscale: { x: 1, y: 1, z: 1 },
    }, {
        __type__: 'cc.UITransform', _enabled: true, node,
        _contentSize: { __type__: 'cc.Size', width: 32, height: 32 },
        _anchorPoint: { __type__: 'cc.Vec2', x: 0.5, y: 0.5 },
    }, {
        __type__: 'cc.Sprite', _enabled: true, node, _type: 0, _sizeMode: 0,
        _color: { __type__: 'cc.Color', ...rgba },
        _spriteFrame: { __expectedType__: 'cc.SpriteFrame', __uuid__: uuid(texture) },
    });
}
function mixed() {
    const t = camera();
    t[0].meshV1 = {
        child: 0,
        mesh: { uuid: uuid(100), positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2], colors: Array(9).fill(255) },
        material: { uuid: uuid(101), tint: [120, 255, 255] },
    };
    t[0].animationV1 = {
        version: 1, start: 'Move', parameters: {}, transitions: [],
        clips: [{ name: 'Move', duration: 2, looping: true, markers: [],
            tracks: [{ target: t[2]._id, property: 'position', keys: [{ time: 0, value: { x: 0, y: 0, z: 0 }, interpolation: 'linear' }] }] }],
    };
    t[0].systemsV1 = { version: 1, actions: [{ name: 'Jump', dead_zone: .2, bindings: ['KeyJ'] }], services: [], navigation: null };
    t[0].audioV1 = {
        version: 1, mixer: { version: 1, buses: [{ id: 'Master', label: 'Master', parent: null, gain_db: 0, mute: false, solo: false, sends: [], effects: [] }], routes: { [uuid(5)]: 'Master' } },
        sources: [{ id: uuid(6), owner: null, clip: uuid(5), bus: 'Master', volume: 1, looping: false, autoplay: false }],
    };
    return t;
}
function uiScene() {
    const t = camera();
    sprite(t, 'text', 1);
    sprite(t, 'particles', 2);
    t[0].uiV1 = {
        version: 1, groups: [], slices: [],
        controls: [{ target: 'text', control: { kind: 'text_input', enabled: false, checked: false, tab_order: 0, value: 0, step: 1 } }],
        texts: [{ target: 'text', text: { kind: 'input', value: '', placeholder: 'Nhập', font_size: 16, family: 'sans', align: 0, wrap: false, max_chars: 32, translations: {} } }],
        particles: [{ target: 'particles', emitter: { seed: 2, capacity: 4, rate: 1, burst: 1, lifetime: 1, looped: true, radius: 0, direction: 0, spread: 0, speed_min: 1, speed_max: 1, gravity: 0, size_start: 4, size_end: 0, color_start: rgba, color_end: rgba } }],
    };
    return t;
}

test('actual camera fixture roots and exact byte digest, plan never qualified', () => {
    const p = planManagedScenes(request([{ id: 'main', profile: CAMERA_PROFILE, bytes: cameraBytes }]));
    assert.deepEqual(featureIds(p.scenes[0]), ['render-core']);
    assert.deepEqual(p.plan.included, ['content', 'core', 'render-core', 'serialization']);
    assert.equal(p.scenes[0].sha256, createHash('sha256').update(cameraBytes).digest('hex'));
    assert.equal(p.scenes[0].bytes, cameraBytes.length);
    assert.equal(p.complete, false);
    assert.equal(p.buildQualified, false);
    assert.equal(p.plan.buildQualified, false);
    assert.ok(p.limitations.some(l => l.includes('not inspected')));
});

test('managed actual geometry, animation, audio and input roots; disabled closure fails before a report', () => {
    const t = mixed();
    const p = planManagedScenes(request([scene('level', t)]));
    assert.deepEqual(featureIds(p.scenes[0]), ['animation', 'audio', 'input', 'render-core', 'renderer-3d']);
    assert.ok(p.plan.excluded.includes('physics-3d'));
    assert.ok(p.plan.excluded.includes('renderer-2d'));
    assert.ok(p.plan.reasons['render-core'].some(w => w.chain.join('>') === 'renderer-3d>render-core'));
    assert.throws(() => planManagedScenes(request([scene('level', t)], { disable: ['audio'] })), /Disabled required.*audio/);
    const malformed = structuredClone(t);
    malformed[0].meshV1.mesh.indices[2] = 10;
    assert.throws(() => planManagedScenes(request([scene('bad', malformed)])), /triangle mesh/);
});

test('Sprite controls, text, managed Sprite UI CPU particles and disabled Render Objects are conservative authored roots', () => {
    const t = uiScene();
    const ro = camera();
    sprite(ro, 'overlay', 3);
    ro[0].renderObjectsV2 = [{ name: 'Disabled', enabled: false, event: 'afterTransparent',
        settings: { filter: 2, writer: 4, material: 3, color: [255, 255, 255, 255], stencil: 1, materialUuid: uuid(4), passIndex: 0 } }];
    const p = planManagedScenes(request([scene('sprite', t, STACK_PROFILE), scene('render', ro, STACK_PROFILE)]));
    assert.deepEqual(featureIds(p.scenes[0]), ['render-core', 'renderer-2d', 'shader-custom', 'ui']);
    assert.deepEqual(featureIds(p.scenes[1]), ['input-ui', 'particle-ui', 'render-core', 'renderer-2d', 'text-input', 'text-ui', 'ui']);
    for (const f of ['input', 'particle-core', 'text-core']) assert.ok(p.plan.included.includes(f), f);
    for (const f of ['particle-cpu', 'particle-gpu', 'vfx-graph', 'renderer-3d']) assert.ok(p.plan.excluded.includes(f), f);
    assert.throws(() => planManagedScenes(request([scene('sprite', t, STACK_PROFILE)], { disable: ['text-core'] })), /Disabled required.*text-core/);
    const plainSprite = camera(); sprite(plainSprite, 'plain', 1);
    assert.deepEqual(featureIds(planManagedScenes(request([scene('plain', plainSprite, SPRITE_PROFILE)])).scenes[0]), ['render-core', 'renderer-2d', 'ui']);
});

test('canonical ordering, explicit preserve and raw byte changes affect independent report identity', () => {
    const a = scene('a', camera());
    const b = scene('b', mixed());
    const one = planManagedScenes(request([a, b], { preserve: ['physics-2d', 'light-2d', 'light-2d'] }));
    const two = planManagedScenes(request([b, a], { preserve: ['light-2d', 'physics-2d'] }));
    assert.deepEqual(one, two);
    assert.ok(one.plan.reasons['light-2d'].some(w => w.kind === 'preserve'));
    const spaced = { ...a, bytes: Buffer.concat([a.bytes, Buffer.from('\n')]) };
    const changed = planManagedScenes(request([spaced, b], { preserve: ['physics-2d', 'light-2d'] }));
    assert.equal(changed.plan.fingerprint, one.plan.fingerprint);
    assert.notEqual(changed.fingerprint, one.fingerprint);
    assert.equal(changed.scenes[1].sha256, one.scenes[1].sha256);
});

test('unknown scene packet fields, script, unsupported profiles and excessive inputs fail closed', () => {
    const t = camera(); t[0].scriptBindingsV9 = [];
    assert.throws(() => planManagedScenes(request([scene('bad', t)])), /Unknown managed SceneAsset/);
    delete t[0].scriptBindingsV9; t.push({ __type__: 'user.Script' });
    assert.throws(() => planManagedScenes(request([scene('bad', t)])), /Unsupported scene table/);
    const a = scene('a', camera());
    for (const options of [{ target: 'web-webgpu' }, { assumeQualified: true }]) {
        assert.throws(() => planManagedScenes(request([a], options)), /Invalid managed feature discovery request/);
    }
    assert.throws(() => planManagedScenes(request([{ ...a, profile: 'managed-game-webgl-scene-v1' }])), /Invalid managed feature discovery scene/);
    assert.throws(() => planManagedScenes(request([a, a])), /Duplicate managed scene ID/);
    assert.throws(() => planManagedScenes(request([{ ...a, bytes: new Uint8Array(MAX_SCENE_BYTES + 1) }])), /byte budget/);
    assert.throws(() => planManagedScenes(request([{ ...a, bytes: Buffer.from([0xff]) }])), /encoded data|encoding/);
    // Distinct IDs and individually valid byte budget, but >16 MiB aggregate.
    const large = Buffer.concat([a.bytes, Buffer.alloc(MAX_SCENE_BYTES - a.bytes.length, 32)]);
    assert.throws(() => planManagedScenes(request(Array.from({ length: 17 }, (_, i) => ({ ...a, id: String(i), bytes: large })))), /byte budget/);
});

test('CLI reads manifest-relative scene only, bytes unchanged and rejects escapes', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'feature-plan-scenes-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const manifest = join(dir, 'request.json'), p = join(dir, 'camera.json');
    await writeFile(p, cameraBytes);
    const options = { version: 1, target: 'web-webgl2', scenes: [{ id: 'camera', profile: CAMERA_PROFILE, scene: 'camera.json' }] };
    await writeFile(manifest, JSON.stringify(options));
    const cli = fileURLToPath(new URL('./plan-managed-scenes-cli.mjs', import.meta.url));
    const execute = () => execFileSync(process.execPath, [cli, manifest], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const result = JSON.parse(execute());
    assert.equal(result.scenes[0].sha256, createHash('sha256').update(cameraBytes).digest('hex'));
    assert.deepEqual(await readFile(p), cameraBytes);
    assert.deepEqual((await readdir(dir)).sort(), ['camera.json', 'request.json']);
    await writeFile(manifest, JSON.stringify({ ...options, scenes: [{ ...options.scenes[0], scene: '../camera.json' }] }));
    assert.throws(execute, /Invalid relative scene path/);
});

test('Windows cross-API volume representation never bypasses same-domain identity', () => {
    const path = { isFile: () => true, dev: 0n, ino: 9007199254740993n, size: 21n, mtimeNs: 5n, ctimeNs: 6n };
    const opened = { ...path, dev: 321n };
    assert.equal(samePathToHandle(path, opened, 'win32'), true);
    assert.equal(samePathToHandle(path, opened, 'linux'), false);
    assert.equal(sameSnapshot(path, opened), false);
    assert.equal(sameSnapshot(opened, { ...opened }), true);
    for (const changed of [{ ino: 9007199254740992n }, { size: 22n }, { ctimeNs: 8n }, { mtimeNs: 8n }, { isFile: () => false }]) {
        assert.equal(samePathToHandle(path, { ...opened, ...changed }, 'win32'), false);
        assert.equal(sameSnapshot(opened, { ...opened, ...changed }), false);
    }
    assert.equal(sameSnapshot(opened, { ...opened, dev: 322n }), false);
});

test('bounded reader checks actual bytes, canonical path, final symlink and size', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'feature-plan-input-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const p=join(dir,'source.json'), q=join(dir,'other.json');
    await writeFile(p,cameraBytes); await writeFile(q,cameraBytes);
    assert.deepEqual(await readBounded(p,cameraBytes.length,await realpath(p)),cameraBytes);
    await assert.rejects(readBounded(p,cameraBytes.length-1,await realpath(p)), /byte budget/);
    await assert.rejects(readBounded(p,cameraBytes.length,await realpath(q)), /path changed/);
    const link=join(dir,'alias.json');
    try { await symlink(p, link, 'file'); }
    catch(error) { if(process.platform==='win32' && ['EPERM','EACCES'].includes(error.code)) return; throw error; }
    await assert.rejects(readBounded(link,cameraBytes.length,await realpath(p)), /file type/);
});
