import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CAMERA_PROFILE, stageGame, validateScene } from './stage.mjs';
import { STACK_PROFILE, SPRITE_PROFILE } from './sprite-source.mjs';
import { spriteGroups, projectFeatures, spritePasses, decodeTextures, spriteLayout, textureRuns } from './sprite-layout.mjs';
import { prepareSprite } from './camera-sprite.mjs';

const camera = JSON.parse(await readFile(new URL('./fixtures/camera.scene.json', import.meta.url)));
const id = n => n.toString(16).padStart(8, '0') + '-0000-0000-0000-000000000000';
const ref = __id__ => ({ __id__ });
const bytes = table => Buffer.from(JSON.stringify(table));
const packet = n => Buffer.concat([Buffer.from(id(n)), Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, n, 2, 3, 255])]);
const pair = Buffer.concat([packet(1), packet(2)]);

function stack(entries = [[2, 2, -10], [1, 0, 10], [1, 0, -10], [1, 1, 100]]) {
    const table = structuredClone(camera);
    for (const [texture, layer, order] of entries) {
        const i = table.length, node = ref(i);
        table[1]._children.push(node);
        table.push({ __type__: 'cc.Node', _parent: ref(1), _active: true, _layer: table[11]._visibility,
            _components: [ref(i + 1), ref(i + 2)] },
        { __type__: 'cc.UITransform', _enabled: true, node, _contentSize: { __type__: 'cc.Size', width: 4, height: 4 },
            _anchorPoint: { __type__: 'cc.Vec2', x: 0.5, y: 0.5 } },
        { __type__: 'cc.Sprite', _enabled: true, node, _type: 0, _sizeMode: 0,
            _color: { __type__: 'cc.Color', r: 100, g: 130, b: 240, a: 255 },
            _spriteFrame: { __expectedType__: 'cc.SpriteFrame', __uuid__: id(texture) } });
        if (layer !== undefined) {
            table[i]._components.push(ref(i + 3));
            table.push({ __type__: 'cc.Sorting2D', node, _enabled: true, _sortingLayer: layer, _sortingOrder: order });
        }
    }
    return table;
}

test('layer rank precedes signed order, shared panels form one ordered run', () => {
    const table = stack();
    assert.deepEqual(validateScene(bytes(table), STACK_PROFILE), [id(1), id(2)]);
    for (const mode of [CAMERA_PROFILE, SPRITE_PROFILE]) assert.throws(() => validateScene(bytes(table), mode));
    const draws = spriteLayout(table);
    assert.deepEqual(draws.map(d => d.child), [5, 4, 3, 2]);
    assert.deepEqual(textureRuns(draws).map(r => r.items.length), [3, 1]);
    table[23]._sortingOrder = 20;
    assert.deepEqual(spriteLayout(table).map(d => d.child), [5, 3, 4, 2]);
});

test('equal orders use scene children even when table order differs, no regroup across textures', () => {
    const table = stack([[1], [1, 0, 0], [2]]);
    table[1]._children = [ref(2), ref(10), ref(15), ref(19), ref(12)];
    validateScene(bytes(table), STACK_PROFILE);
    const draws = spriteLayout(table);
    assert.deepEqual(draws.map(d => d.record.node.__id__), [15, 19, 12]);
    assert.deepEqual(textureRuns(draws).map(r => r.uuid), [id(1), id(2), id(1)]);
});

test('64 instances split at 32, extra owners and textures fail', () => {
    const table = stack(Array(64).fill([1]));
    assert.deepEqual(validateScene(bytes(table), STACK_PROFILE), [id(1)]);
    assert.deepEqual(textureRuns(spriteLayout(table)).map(r => r.items.length), [32, 32]);
    assert.throws(() => validateScene(bytes(stack(Array(65).fill([1]))), STACK_PROFILE), /count/);
    assert.throws(() => validateScene(bytes(stack(Array.from({ length: 17 }, (_, i) => [i]))), STACK_PROFILE), /texture/);
    assert.throws(() => validateScene(bytes(stack([[1]])), STACK_PROFILE));
    validateScene(bytes(stack([[1, 2, -32768]])), STACK_PROFILE);
});

test('malformed sorting, duplicate references and foreign components fail admission', () => {
    for (const mutate of [
        t => t[15]._sortingLayer = 3, t => t[15]._sortingOrder = 32768,
        t => t[15]._sortingOrder = 0.5, t => t[15]._enabled = false, t => t[15].node = ref(16),
        t => t[12]._components.push(ref(15)), t => t[2]._components.push(ref(13)),
        t => t.push(t[15]), t => t[1]._children.push(ref(12)),
        t => t[14]._material = {}, t => t[2].other = t[18]._spriteFrame,
    ]) {
        const table = stack();
        mutate(table);
        assert.throws(() => validateScene(bytes(table), STACK_PROFILE));
    }
});

test('packet has exact canonical records and uploads each unique texture once', () => {
    const ids = [id(2), id(1), id(1)];
    const decoded = decodeTextures(pair, ids);
    assert.equal(decoded.size, 2);
    assert.equal(decoded.get(id(2)).pixels[0], 2);
    for (const bad of [pair.subarray(0, -1), packet(1), Buffer.concat([packet(2), packet(1)]),
        Buffer.concat([packet(1), pair]), Buffer.concat([pair, packet(3)]), new Uint8Array(16777217)]) {
        assert.throws(() => decodeTextures(bad, ids));
    }
    const uploads = [], sprites = [];
    const cc = {
        director: { root: { device: { gfxAPI: 1 } } }, gfx: { API: { WEBGL2: 1 } },
        SpriteFrame: class {}, Details: class {}, Sprite: class { get spriteFrame() { return this._spriteFrame; } },
        Texture2D: class { reset() {} uploadData(pixels) { uploads.push(pixels[0]); } },
        deserialize(record, details) {
            const sprite = new this.Sprite();
            sprites.push(sprite);
            Object.assign(details, { uuidObjList: [sprite], uuidList: [record._spriteFrame.__uuid__], uuidPropList: ['_spriteFrame'] });
            return sprite;
        },
    };
    const table = stack();
    prepareSprite(cc, table, pair.buffer.slice(pair.byteOffset, pair.byteOffset + pair.byteLength));
    assert.deepEqual(uploads, [1, 2]);
    assert.equal(sprites.length, 4);
    assert.equal(sprites[0].spriteFrame, sprites[2].spriteFrame);
    assert.notEqual(sprites[2].spriteFrame, sprites[3].spriteFrame);
    assert.deepEqual(table[12]._components, [ref(13)]);
});

test('staging rejects wrong packet before compilation and seals the two-image inventory', async t => {
    const root = await mkdtemp(join(tmpdir(), 'sprite-stack-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const request = { profile: STACK_PROFILE, width: 640, height: 480, assets: join(root, 'assets'),
        scenePath: join(root, 'scene.json'), spritePath: join(root, 'input') };
    await mkdir(request.assets);
    const scene = bytes(stack());
    await writeFile(request.scenePath, scene);
    await writeFile(request.spritePath, packet(1));
    await assert.rejects(stageGame(request, () => assert.fail('compiler called')), /packet/);
    await writeFile(request.spritePath, pair);
    await stageGame(request, async ({ out }) => {
        await writeFile(join(out, 'cc.js'), '// test');
        return { exports: { cc: 'cc.js' } };
    });
    assert.deepEqual(await readFile(join(request.assets, 'sprite.rgba')), pair);
    assert.deepEqual(await readFile(join(request.assets, 'scene.json')), scene);
    assert.equal(JSON.parse(await readFile(join(request.assets, 'config.json'))).profile, STACK_PROFILE);
    for (const name of ['sprite-layout.mjs', 'sprite-resources.mjs', 'sprite-events.mjs', 'runtime-ui.mjs'])
        assert.deepEqual(await readFile(join(request.assets, name)),
            await readFile(new URL('./' + name, import.meta.url)));
});

const feature = { filter: 2, writer: 4, material: 1, color: [130, 255, 67, 255], stencil: 1 };

test('Render Objects keeps ordered transparent draws and splits writer and redraw even with a shared texture', () => {
    const table = stack();
    table[11]._visibility = 7;
    [12, 16, 20, 24].forEach((id, i) => table[id]._layer = [2, 4, 2, 1][i]);
    table[0].renderObjectsV1 = feature;
    validateScene(bytes(table), STACK_PROFILE);
    const passes = spritePasses(spriteLayout(table), feature);
    assert.deepEqual(passes.map(p => [p.kind, p.items.map(x => x.child)]), [
        ['base', [5, 4, 3, 2]], ['writer', [3]], ['redraw', [4, 2]],
    ]);
    assert.deepEqual(passes.map(p => textureRuns(p.items).length), [2, 1, 2]);
    assert.deepEqual(spritePasses(spriteLayout(table), { ...feature, filter: 0 }).map(p => p.kind), ['base']);
    assert.deepEqual(spritePasses(spriteLayout(table), { ...feature, stencil: 0 }).map(p => p.kind), ['base', 'redraw']);
    const noWriter = spritePasses(spriteLayout(table), { ...feature, writer: 0, stencil: 2 });
    assert.equal(noWriter[1].items.length, 0);
    assert.equal(noWriter[2].items.length, 2);
});

test('strict render feature schema, masks, modes and profile boundary', () => {
    const one = stack([[1]]);
    one[0].renderObjectsV1 = feature;
    assert.deepEqual(validateScene(bytes(one), STACK_PROFILE), [id(1)]);
    assert.throws(() => validateScene(bytes(one), SPRITE_PROFILE));
    const plain = structuredClone(camera);
    plain[0].renderObjectsV1 = feature;
    assert.throws(() => validateScene(bytes(plain), CAMERA_PROFILE));
    for (const bad of [null, {}, [], { ...feature, extra: true }, { ...feature, material: 3 },
        { ...feature, filter: -1 }, { ...feature, writer: 2 ** 32 }, { ...feature, stencil: 1.5 },
        { ...feature, color: [1, 2, 3] }, { ...feature, color: [1, 2, 3, 256] }]) {
        const table = stack();
        table[0].renderObjectsV1 = bad;
        assert.throws(() => validateScene(bytes(table), STACK_PROFILE), /Render Objects/);
    }
});

const instance = (name, settings = feature, event = 'afterTransparent') => ({ name, enabled: true, event, settings });

test('V2 orders events around one base and preserves adjacent writer/redraw pairs', () => {
    const table = stack([[1]]);
    table[11]._visibility = table[12]._layer = 6;
    const before = { ...feature, stencil: 0 };
    const last = { ...feature, stencil: 2 };
    table[0].renderObjectsV2 = [instance('a'), instance('b', before, 'beforeTransparent'),
        { ...instance('off'), enabled: false }, instance('empty', { ...feature, filter: 0 }), instance('a', last)];
    validateScene(bytes(table), STACK_PROFILE);
    const groups = spriteGroups(spriteLayout(table), table[0]);
    assert.deepEqual(groups.map(g => g.feature), [before, undefined, feature, last]);
    assert.deepEqual(groups.map(g => g.passes.map(p => p.kind)),
        [['redraw'], ['base'], ['writer', 'redraw'], ['writer', 'redraw']]);
});

test('V2 validates disabled entries and rejects unsupported events, and profiles', () => {
    const table = stack([[1]]);
    const project = { ...feature, material: 3, materialUuid: id(1), passIndex: 0 };
    const a = instance('first', project), b = instance('second', { ...project, passIndex: 1 });
    for (const bad of [null, {}, Array(17).fill(a), [null], [{ ...a, name: ' ' }],
        [{ ...a, enabled: 1 }], [{ ...a, event: 'post' }], [{ ...a, depth: true }],
        [{ ...a, enabled: false, settings: {} }]]) {
        table[0].renderObjectsV2 = bad;
        assert.throws(() => validateScene(bytes(table), STACK_PROFILE), /Render Objects/);
    }
    table[0].renderObjectsV2 = [{ ...b, enabled: false }, a, a];
    validateScene(bytes(table), STACK_PROFILE);
    assert.deepEqual(projectFeatures(table[0]), [project]);
    table[0].renderObjectsV2 = [a, b, a];
    validateScene(bytes(table), STACK_PROFILE);
    assert.deepEqual(projectFeatures(table[0]), [project, b.settings]);
    assert.throws(() => validateScene(bytes(table), SPRITE_PROFILE));
    table[0].renderObjectsV1 = feature;
    assert.throws(() => validateScene(bytes(table), STACK_PROFILE), /Ambiguous/);
});

test('compiled resource plan follows real sorted groups and skips disabled or zero-filter features', async () => {
    const { compileSpriteResources } = await import('./sprite-resources.mjs');
    const table = stack([[1]]);
    table[11]._visibility = table[12]._layer = 6;
    const inactive = { ...instance('disabled'), enabled: false };
    const empty = instance('empty', { ...feature, filter: 0 });
    const transparent = instance('unmasked', { ...feature, stencil: 0 }, 'beforeTransparent');
    table[0].renderObjectsV2 = [inactive, empty, transparent];
    const plan = () => compileSpriteResources(spriteGroups(spriteLayout(table), table[0]));
    assert.deepEqual(plan().passes.map(p => p.kind), ['redraw', 'base']);
    assert.equal(plan().target.stencilBits, 0);
    table[0].renderObjectsV2.unshift(instance('mask', { ...feature, writer: 0, stencil: 2 }));
    assert.deepEqual(plan().passes.map(p => p.stencil), ['none', 'none', 'clear-write-bit0', 'read-bit0']);
    assert.equal(plan().target.stencilBits, 1);
});

test('staging rejects real CRP phases before compilation or publication', async t => {
    const root = await mkdtemp(join(tmpdir(), 'sprite-event-stage-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const request = { profile: STACK_PROFILE, width: 640, height: 480, assets: join(root, 'assets'),
        scenePath: join(root, 'scene.json'), spritePath: join(root, 'input') };
    await mkdir(request.assets);
    const table = stack([[1]]);
    table[0].renderObjectsV2 = [instance('Post test', feature, 'afterPostProcess')];
    await writeFile(request.scenePath, bytes(table));
    await assert.rejects(stageGame(request, () => assert.fail('compiler called')),
        /afterPostProcess.*is unavailable in the managed Cocos Render Pipeline/);
    await assert.rejects(readFile(join(request.assets, 'config.json')), { code: 'ENOENT' });
});
