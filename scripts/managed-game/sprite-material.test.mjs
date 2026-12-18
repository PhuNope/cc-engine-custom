import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stageGame } from './stage.mjs';
import { STACK_PROFILE } from './sprite-source.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { selectPass, selectPasses, verifyMaterial } from './sprite-material.mjs';
import { validateRenderObjects } from './sprite-source.mjs';
import { fragmentSource, numericBindings } from './camera-sprite.mjs';

const uuid = '236f04fb-091d-47d5-9de6-d7fa21d6b213';
const effectUuid = '412d2ceb-51a5-4c2c-a828-235dc2819bd7';
const feature = { material: 3, materialUuid: uuid, passIndex: 1, color: [255,255,255,255], stencil: 1, writer: 4, filter: 8 };
const pass = name => ({ vert: 'sprite-vs:vert', frag: name + ':frag' });
const color = r => ({ mainColor: { __type__: 'cc.Color', r, g: 200, b: 100, a: 123 } });
const sha = source => createHash('sha256').update(source).digest('hex');

function fixture() {
    return {
        material: { __type__: 'cc.Material', _effectAsset: { __uuid__: effectUuid }, _techIdx: 0,
            _defines: [{}, {}], _props: [color(1), color(2)] },
        techniques: [{ passes: [pass('one'), pass('two')] }],
        programs: ['one', 'two'].map((name, i) =>
            'CCProgram ' + name + ' %{\nvec4 frag(vec4 src, vec4 color) { return ' + (i ? 'color.bgra' : 'src') + '; }\n}%\n'),
    };
}
function packet(data = fixture(), index = 1, patch = {}) {
    const material = JSON.stringify(data.material);
    const effect = 'CCEffect %{\n' + JSON.stringify({ techniques: data.techniques }) + '\n}%\n' + data.programs.join('');
    return Buffer.from(JSON.stringify({ uuid, passIndex: index, material, effectUuid, effect,
        materialSha256: sha(material), effectSha256: sha(effect), ...patch }));
}

test('Material selects the exact technique pass, program and per-pass RGBA', () => {
    validateRenderObjects(feature);
    const first = JSON.parse(selectPass(packet(fixture(), 0), { ...feature, passIndex: 0 }));
    const second = JSON.parse(selectPass(packet(), feature));
    assert.deepEqual(first.color, [1,200,100,123]);
    assert.deepEqual(second.color, [2,200,100,123]);
    assert.match(fragmentSource(second), /return color.bgra/);
    assert.doesNotMatch(fragmentSource(first), /return color.bgra/);
    assert.doesNotMatch(fragmentSource(), /return color.bgra/);
    const data = fixture();
    data.techniques.unshift({ passes: [pass('two'), pass('one')] });
    data.material._techIdx = 1;
    assert.deepEqual(JSON.parse(selectPass(packet(data), feature)), second);
});

test('Material rejects descriptor drift, unknown inputs and unsupported passes', () => {
    for (const patch of [{passIndex: -1}, {passIndex: 16}, {materialUuid: 'bad'}, {material: 2}]) {
        assert.throws(() => validateRenderObjects({ ...feature, ...patch }));
    }
    for (const patch of [{ passIndex: 0 }, { uuid: effectUuid }, { effectUuid: uuid },
        { materialSha256: '0'.repeat(64) }, { effectSha256: '1'.repeat(64) }, { unknown: true }]) {
        assert.throws(() => selectPass(packet(fixture(), 1, patch), feature));
    }
    for (const mutate of [
        x => x.material._techIdx = 8, x => x.material._props[1].mainColor.r = 256,
        x => x.material._defines[1].UNBOUND = 1, x => x.material._states = [{}],
        x => x.material._props[1].texture = {}, x => x.material._effectAsset.__uuid__ = uuid,
        x => x.techniques[0].passes[1].vert = 'other:vert', x => x.techniques[0].passes.pop(),
        x => x.programs.pop(), x => x.programs.push(x.programs[0]),
        x => x.programs[1] = x.programs[1].replace('vec4 frag', '#include <extra>\nvec4 frag'),
    ]) {
        const data = fixture();
        mutate(data);
        assert.throws(() => selectPass(packet(data), feature));
    }
});

test('host checks the derived pass bytes against the sealed Material and exact selection', () => {
    const files = new Map([['/sprite-material.json', packet()], ['/sprite-pass.json', selectPass(packet(), feature)]]);
    verifyMaterial(files, [feature]);
    assert.throws(() => verifyMaterial(files, []));
    files.set('/sprite-pass.json', Buffer.from('{}'));
    assert.throws(() => verifyMaterial(files, [feature]));
    files.delete('/sprite-material.json');
    assert.throws(() => verifyMaterial(files, [feature]));
    verifyMaterial(new Map(), []);
});

test('stage fails before compilation on missing or changed material, then seals sources and the selected pass', async t => {
    const root = await mkdtemp(join(tmpdir(), 'sprite-material-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const request = { profile: STACK_PROFILE, width: 640, height: 480, assets: join(root, 'assets'),
        scenePath: join(root, 'scene.json'), spritePath: join(root, 'image') };
    await mkdir(request.assets);
    const table = JSON.parse(await readFile(new URL('./fixtures/camera.scene.json', import.meta.url)));
    const ref = __id__ => ({ __id__ });
    const node = ref(table.length), index = table.length;
    table[0].renderObjectsV1 = feature;
    table[1]._children.push(node);
    table.push({ __type__: 'cc.Node', _active: true, _layer: table[11]._visibility, _parent: ref(1),
        _components: [ref(index + 1), ref(index + 2)] },
    { __type__: 'cc.UITransform', node, _enabled: true, _contentSize: { __type__: 'cc.Size', width: 1, height: 1 },
        _anchorPoint: { __type__: 'cc.Vec2', x: 0, y: 0 } },
    { __type__: 'cc.Sprite', node, _enabled: true, _type: 0, _sizeMode: 0, _color: color(0).mainColor,
        _spriteFrame: { __uuid__: effectUuid, __expectedType__: 'cc.SpriteFrame' } });
    await writeFile(request.scenePath, JSON.stringify(table));
    await writeFile(request.spritePath, Buffer.concat([Buffer.from(effectUuid), Buffer.from([0,0,0,1,0,0,0,1,1,2,3,255])]));
    const unexpected = () => assert.fail('compiler reached');
    await assert.rejects(stageGame(request, unexpected), /Missing Material/);
    request.materialPath = join(root, 'project.json');
    await writeFile(request.materialPath, packet(fixture(), 0));
    await assert.rejects(stageGame(request, unexpected), /selection mismatch/);
    const selected = packet(multi());
    delete table[0].renderObjectsV1;
    table[0].renderObjectsV2 = ["A", "B"].map(name => ({ name, enabled: true, event: "afterTransparent", settings: feature }));
    await writeFile(request.scenePath, JSON.stringify(table));
    await writeFile(request.materialPath, selected);
    await assert.rejects(stageGame(request, unexpected), /Sprite/);
    const extra = Buffer.concat([Buffer.from(uuid), Buffer.from([0,0,0,1,0,0,0,1,1,2,3,255])]);
    await writeFile(request.spritePath, Buffer.concat([extra, await readFile(request.spritePath)]));
    await stageGame(request, async ({ out }) => {
        await writeFile(join(out, 'cc.js'), '// fixture');
        return { exports: { cc: 'cc.js' } };
    });
    assert.deepEqual(await readFile(join(request.assets, 'sprite-material.json')), selected);
    assert.deepEqual(await readFile(join(request.assets, 'sprite-pass.json')), selectPass(selected, feature));
});

test('nested chunks emit once and per-pass defines affect the compiled source deterministically', () => {
    const data = fixture();
    data.programs[1] = data.programs[1].replace('vec4 frag', '#include <fx/a>\n#include <b>\nvec4 frag');
    data.material._defines[1] = { RO_Z: -5, RO_FLIP: true };
    data.material._props[1].detailTexture = { __uuid__: uuid, __expectedType__: 'cc.Texture2D' };
    const chunks = { 'fx/a': '#include <b>', b: 'vec4 sampleDetail() { return texture(detailTexture, uv); }' };
    const resolve = () => JSON.parse(selectPass(packet(data, 1, { chunks }), feature));
    const first = resolve();
    assert.deepEqual(first.samplers, [{ name: 'detailTexture', uuid }]);
    assert.match(fragmentSource(first), /uniform sampler2D detailTexture;/);
    assert.match(first.source, /^#define RO_FLIP \(1\)\n#define RO_Z \(-5\)/);
    assert.equal(first.source.match(/vec4 sampleDetail/g).length, 1);
    data.material._defines[1] = { RO_FLIP: true, RO_Z: -5 };
    assert.equal(resolve().variant, first.variant);
    data.material._defines[1].RO_FLIP = false;
    assert.notEqual(resolve().variant, first.variant);
    for (const value of [1.1, -32769, 32768, 'bad']) {
        data.material._defines[1].RO_Z = value;
        assert.throws(resolve, /define/);
    }
    data.material._defines[1] = {};
    delete data.material._props[1].detailTexture;
    assert.throws(resolve, /sampler/);
});

test('includes reject cycles, excessive depth, surplus inputs and path traversal', () => {
    const data = fixture();
    data.programs[1] = data.programs[1].replace('vec4 frag', '#include <a>\nvec4 frag');
    const resolve = chunks => selectPass(packet(data, 1, { chunks }), feature);
    for (const chunks of [{}, { a: '#include <a>' }, { a: '#include <../b>' }, { a: '#define RO_X 7' },
        { a: 'x', extra: 'anything' }, { a: ' '.repeat(32769) }]) assert.throws(() => resolve(chunks));
    const chain = { a: '#include <0>' };
    for (let i = 0; i < 8; i++) chain[i] = '#include <' + (i + 1) + '>';
    chain[8] = '';
    assert.throws(() => resolve(chain), /depth/);
});

function multi(names = ['maskTexture', 'detailTexture']) {
    const data = fixture();
    const properties = data.techniques[0].passes[1].properties = {};
    for (const name of names) {
        properties[name] = { type: 'sampler2D' };
        data.material._props[1][name] = { __uuid__: name === 'maskTexture' ? effectUuid : uuid, __expectedType__: 'cc.Texture2D' };
    }
    data.programs[1] = data.programs[1].replace('color.bgra', names.map(name => 'texture(' + name + ', uv)').join(' * '));
    return data;
}

test('Effect sampler order is canonical, changes in texture identity do not recompile a variant', () => {
    const data = multi();
    const resolve = () => JSON.parse(selectPass(packet(data), feature));
    const original = resolve();
    assert.deepEqual(original.samplers, [{ name: 'detailTexture', uuid }, { name: 'maskTexture', uuid: effectUuid }]);
    assert.match(fragmentSource(original), /uniform sampler2D detailTexture;\nuniform sampler2D maskTexture;/);
    data.material._props[1].maskTexture.__uuid__ = uuid;
    assert.equal(resolve().variant, original.variant);
    assert.equal(resolve().samplers[1].uuid, uuid);
    assert.deepEqual(JSON.parse(selectPass(packet(data, 0), { ...feature, passIndex: 0 })).samplers, []);
    const names = ['aTexture', 'bTexture', 'cTexture', 'dTexture'];
    assert.equal(JSON.parse(selectPass(packet(multi(names)), feature)).samplers.length, 4);
    assert.throws(() => selectPass(packet(multi([...names, 'eTexture'])), feature), /sampler/);
});

test('sampler metadata rejects invalid identifiers, missing, unused or mistyped bindings', () => {
    for (const name of ['imageTexture', 'bad-Texture', 'x'.repeat(42) + 'Texture', 'xTexture;']) {
        assert.throws(() => selectPass(packet(multi([name])), feature), /sampler/);
    }
    for (const mutate of [
        d => delete d.material._props[1].maskTexture,
        d => delete d.techniques[0].passes[1].properties.maskTexture,
        d => d.techniques[0].passes[1].properties.maskTexture.type = 'samplerCube',
        d => d.programs[1] = d.programs[1].replace('maskTexture', 'imageTexture /* maskTexture */'),
        d => d.material._props[1].maskTexture.__expectedType__ = 'cc.SpriteFrame',
    ]) {
        const data = multi();
        mutate(data);
        assert.throws(() => selectPass(packet(data), feature), /sampler|texture/);
    }
});

function numeric() {
    const data = multi();
    Object.assign(data.techniques[0].passes[1].properties, {
        uOffset: { type: 'vec2' }, uGain: { type: 'float', range: [0, 2] },
        uTint: { type: 'vec3' }, uScale: { type: 'vec4' },
    });
    Object.assign(data.material._props[1], { uGain: 1, uOffset: [0, 0], uTint: [1, 1, 1], uScale: [1, 1, 1, 1] });
    data.programs[1] = data.programs[1].replace('maskTexture, uv)', 'maskTexture, uv + uOffset) * vec4(uTint * uGain, 1.) * uScale');
    return data;
}

test('pass reflection binds float and vectors, caching locations independently of uniform values', () => {
    const data = numeric();
    const resolve = () => JSON.parse(selectPass(packet(data), feature));
    const first = resolve();
    assert.match(fragmentSource(first), /uniform float uGain;\nuniform vec2 uOffset;\nuniform vec4 uScale;\nuniform vec3 uTint;/);
    data.material._props[1].uGain = 0.5;
    const second = resolve();
    assert.equal(second.variant, first.variant);
    assert.deepEqual(JSON.parse(selectPass(packet(data, 0), { ...feature, passIndex: 0 })).uniforms, []);
    const locations = [], calls = [];
    const gl = { getUniformLocation(program, name) { locations.push(name); return name; } };
    for (const method of ['uniform1f', 'uniform2fv', 'uniform3fv', 'uniform4fv']) {
        gl[method] = (key, value) => calls.push([method, key, value]);
    }
    const bind = numericBindings(gl, {}, second.uniforms);
    bind();
    bind();
    assert.equal(locations.length, 4);
    assert.deepEqual(calls.slice(0, 4), [
        ['uniform1f', 'uGain', 0.5], ['uniform2fv', 'uOffset', [0, 0]],
        ['uniform4fv', 'uScale', [1, 1, 1, 1]], ['uniform3fv', 'uTint', [1, 1, 1]],
    ]);
    assert.deepEqual(calls.slice(4), calls.slice(0, 4));
});

test('numeric properties fail closed on invalid metadata, wrong width, overflow and range violations', () => {
    for (const mutate of [
        p => p.uGain = -0.01, p => p.uGain = 2.1, p => p.uGain = '1', p => p.uTint = [1, 2],
        p => p.uOffset = [1, 1e80], p => delete p.uScale, (_, d) => d.uTint.range = [0, 1],
        (_, d) => d.uGain.range = [1, 1], (_, d) => d.uGain.range = [1, '2'],
        (_, d) => d.uGain.type = 'float;discard;', (_, d) => delete d.uGain,
        (_, d) => d.uGain.extra = true,
        (p, d) => { for (let i = 0; i < 17; i++) { p['uX' + i] = 0; d['uX' + i] = { type: 'float' }; } },
    ]) {
        const data = numeric();
        mutate(data.material._props[1], data.techniques[0].passes[1].properties);
        assert.throws(() => selectPass(packet(data), feature));
    }
});

test('seals distinct active pairs in authored order and rejects incomplete, reordered or altered stacks', () => {
    const features = [feature, { ...feature, passIndex: 0 }, { ...feature, materialUuid: effectUuid }];
    const records = [packet(), packet(fixture(), 0), packet(fixture(), 1, { uuid: effectUuid })].map(b => JSON.parse(b));
    const encode = value => Buffer.from(JSON.stringify(value));
    const source = encode(records);
    const pass = selectPasses(source, features);
    const assets = new Map([['/sprite-material.json', source], ['/sprite-pass.json', pass]]);
    verifyMaterial(assets, features);
    assert.deepEqual(JSON.parse(pass).map(p => [p.uuid, p.passIndex]), [[uuid, 1], [uuid, 0], [effectUuid, 1]]);
    for (const bad of [records.slice(1), [...records].reverse(), [...records, records[1]],
        [records[0], records[1], { ...records[2], materialSha256: 'changed' }]]) {
        assert.throws(() => selectPasses(encode(bad), features));
    }
    const different = fixture();
    different.material._props[0] = color(8);
    const changed = JSON.parse(packet(different, 0));
    assert.throws(() => selectPasses(encode([records[0], changed, records[2]]), features), /Inconsistent/);
    assets.set('/sprite-pass.json', encode(JSON.parse(pass).reverse()));
    assert.throws(() => verifyMaterial(assets, features), /mismatch/);
    assert.throws(() => selectPasses(Buffer.alloc(1024 * 1024 + 1), features));
});
