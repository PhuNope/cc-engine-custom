import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { CAMERA_PROFILE, stageGame, validateScene } from './stage.mjs';
import { SPRITE_PROFILE } from './sprite-source.mjs';
import { acquireSpriteProgram, numericBindings, unpack, withSpriteState, withStencil, withSamplers } from './camera-sprite.mjs';

const uuid = '96147cf7-8132-48a0-8ee4-738e0f228439';
const ref = __id__ => ({ __id__ });
const bytes = table => Buffer.from(JSON.stringify(table));
const packet = Buffer.concat([Buffer.from(uuid), Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 22, 245, 193, 255])]);
const data = buffer => buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.length);
const camera = JSON.parse(await readFile(new URL('./fixtures/camera.scene.json', import.meta.url)));
function scene() {
    const table = structuredClone(camera);
    table[1]._children.push(ref(12));
    table.push({ __type__: 'cc.Node', _active: true, _parent: ref(1), _components: [ref(13), ref(14)], _layer: 1073741824 },
        { __type__: 'cc.UITransform', _enabled: true, node: ref(12),
            _contentSize: { __type__: 'cc.Size', width: 8, height: 9 }, _anchorPoint: { __type__: 'cc.Vec2', x: 0.5, y: 0.5 } },
        { __type__: 'cc.Sprite', node: ref(12), _enabled: true, _type: 0, _sizeMode: 0,
            _color: { __type__: 'cc.Color', r: 255, g: 255, b: 255, a: 255 },
            _spriteFrame: { __uuid__: uuid, __expectedType__: 'cc.SpriteFrame' } });
    return table;
}

test('only a typed owned Sprite can introduce a single UUID', () => {
    const table = scene();
    assert.equal(validateScene(bytes(table), SPRITE_PROFILE), uuid);
    assert.throws(() => validateScene(bytes(table), CAMERA_PROFILE));
    assert.throws(() => validateScene(bytes(table)));
    assert.throws(() => validateScene(bytes(camera), SPRITE_PROFILE));
    for (const mutate of [
        t => t[12]._components[0] = ref(14),
        t => t[12]._active = false,
        t => t[12]._parent = ref(2),
        t => t[12]._layer = 1,
        t => t[13]._anchorPoint.y = 2,
        t => t[13]._contentSize.width = -1,
        t => t[13].node = ref(2),
        t => t[14]._customMaterial = null,
        t => t[14]._sizeMode = 1,
        t => t[14]._type = 3,
        t => t[14]._spriteFrame.__expectedType__ = 'cc.Texture2D',
        t => t[14]._spriteFrame.__uuid__ = '../image',
        t => t[2].foreign = t[14]._spriteFrame,
        t => t[2].extra = ref(13),
        t => t.push(t[14]),
    ]) {
        const invalid = scene();
        mutate(invalid);
        assert.throws(() => validateScene(bytes(invalid), SPRITE_PROFILE));
    }
});

test('wrong identity, incomplete RGBA or excess bytes never reach compilation or upload', async t => {
    const root = await mkdtemp(join(tmpdir(), 'sprite-source-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const request = { profile: SPRITE_PROFILE, width: 640, height: 480, assets: join(root, 'assets'),
        scenePath: join(root, 'scene.json'), spritePath: join(root, 'input') };
    await mkdir(request.assets);
    await writeFile(request.scenePath, bytes(scene()));
    const foreign = Buffer.from(packet), wide = Buffer.from(packet);
    foreign[0] = 97;
    wide.writeUInt32BE(1025, 36);
    for (const invalid of [foreign, wide, packet.subarray(0, -1), Buffer.concat([packet, packet])]) {
        await writeFile(request.spritePath, invalid);
        let invoked = false;
        await assert.rejects(stageGame(request, () => { invoked = true; }), /Sprite packet/);
        assert.equal(invoked, false);
        assert.throws(() => unpack(data(invalid), uuid));
    }
    await writeFile(request.spritePath, packet);
    await stageGame(request, async ({ out, features }) => {
        assert.ok(features.includes('gfx-webgl2') && features.includes('custom-pipeline'));
        assert.ok(!features.includes('legacy-pipeline'));
        await writeFile(join(out, 'cc.js'), '// test module');
        return { exports: { cc: 'cc.js' } };
    });
    assert.deepEqual(await readFile(join(request.assets, 'sprite.rgba')), packet);
    assert.deepEqual(await readFile(join(request.assets, 'camera-sprite.mjs')),
        await readFile(new URL('./camera-sprite.mjs', import.meta.url)));
    assert.deepEqual([...unpack(data(packet), uuid).pixels], [22, 245, 193, 255]);
});

test('failed world draw restores target, texture, sampler, program, masks and toggles', () => {
    const calls = [];
    const gl = new Proxy({
        getParameter: key => ['VIEWPORT', 'COLOR_WRITEMASK'].includes(key) ? [1, 2, 3, 4] : 'old-' + key,
        isEnabled: flag => flag === 'DEPTH_TEST',
    }, { get: (obj, key) => obj[key] ?? (key === key.toUpperCase() ? key : (...args) => calls.push([key, ...args])) });
    assert.throws(() => withSpriteState(gl, () => { throw new Error('failed draw'); }), /failed draw/);
    const last = name => calls.findLast(([key]) => key === name).slice(1);
    assert.deepEqual(last('bindFramebuffer'), ['DRAW_FRAMEBUFFER', 'old-DRAW_FRAMEBUFFER_BINDING']);
    assert.deepEqual(last('bindSampler'), [0, 'old-SAMPLER_BINDING']);
    assert.deepEqual(last('bindTexture'), ['TEXTURE_2D', 'old-TEXTURE_BINDING_2D']);
    assert.deepEqual(last('activeTexture'), ['old-ACTIVE_TEXTURE']);
    assert.deepEqual(last('useProgram'), ['old-CURRENT_PROGRAM']);
    assert.deepEqual(last('colorMask'), [1, 2, 3, 4]);
    assert.deepEqual(last('enable'), ['DEPTH_TEST']);
    assert.deepEqual(last('disable'), ['BLEND']);
});

test('masked redraw reserves bit 0 only and restores both stencil faces on errors', () => {
    const calls = [];
    const gl = new Proxy({
        getParameter: key => key === 'STENCIL_BITS' ? 8 : 'saved-' + key,
    }, { get: (obj, key) => obj[key] ?? (key === key.toUpperCase() ? key : (...args) => calls.push([key, ...args])) });
    for (const [mode, compare] of [[1, 'EQUAL'], [2, 'NOTEQUAL']]) {
        calls.length = 0;
        const last = name => calls.findLast(([key]) => key === name).slice(1);
        let wrote = false;
        assert.throws(() => withStencil(gl, mode, () => {
            assert.deepEqual(last('colorMask'), [false, false, false, false]);
            assert.deepEqual(last('stencilFunc'), ['ALWAYS', 1, 1]);
            assert.deepEqual(last('stencilOp'), ['KEEP', 'KEEP', 'REPLACE']);
            wrote = true;
        }, () => {
            assert.ok(wrote);
            assert.deepEqual(last('colorMask'), [true, true, true, true]);
            assert.deepEqual(last('stencilFunc'), [compare, 1, 1]);
            assert.deepEqual(last('stencilMask'), [0]);
            throw Error('aborted redraw');
        }), /aborted redraw/);
        const named = name => calls.filter(([key]) => key === name).map(call => call.slice(1));
        assert.deepEqual(named('stencilMask'), [[1], [0], [1]]);
        assert.deepEqual(named('clear'), [['STENCIL_BUFFER_BIT'], ['STENCIL_BUFFER_BIT']]);
        assert.deepEqual(last('clearStencil'), ['saved-STENCIL_CLEAR_VALUE']);
        assert.deepEqual(named('stencilMaskSeparate'), [['FRONT', 'saved-STENCIL_WRITEMASK'], ['BACK', 'saved-STENCIL_BACK_WRITEMASK']]);
        assert.deepEqual(last('stencilFuncSeparate'), ['BACK', 'saved-STENCIL_BACK_FUNC', 'saved-STENCIL_BACK_REF', 'saved-STENCIL_BACK_VALUE_MASK']);
        assert.equal(named('stencilOpSeparate').length, 2);
    }
    assert.throws(() => withStencil({ getParameter: () => 0 }, 1, assert.fail, assert.fail), /requires stencil/);
});

test('Material samplers restore both units and return to the Sprite unit on failure', () => {
    const units = [{ texture: 'base' }, { texture: 'previous', sampler: 'old' }, { texture: 'another', sampler: null }];
    let unit = 0;
    const gl = {
        TEXTURE0: 0, TEXTURE1: 1, TEXTURE_BINDING_2D: 'texture', SAMPLER_BINDING: 'sampler',
        activeTexture: index => { unit = index; },
        getParameter: key => units[unit][key],
        bindTexture: (_, texture) => { units[unit].texture = texture; },
        bindSampler: (index, sampler) => { units[index].sampler = sampler; },
    };
    assert.throws(() => withSamplers(gl, [{ unit: 1, texture: 'detail' }, { unit: 2, texture: 'mask' }], 'nearest', () => {
        assert.equal(unit, 0);
        assert.deepEqual(units[1], { texture: 'detail', sampler: 'nearest' });
        assert.deepEqual(units[2], { texture: 'mask', sampler: 'nearest' });
        throw Error('draw aborted');
    }), /draw aborted/);
    assert.equal(unit, 0);
    assert.deepEqual(units, [{ texture: 'base' }, { texture: 'previous', sampler: 'old' }, { texture: 'another', sampler: null }]);
});

function shaderDevice() {
    const gl = {
        canvas: new EventTarget(), lost: false, builds: 0, links: 0, locations: 0, deleted: [], numbers: [],
        isContextLost() { return this.lost; },
        createProgram() { return { id: ++this.builds }; },
        createShader() { return {}; },
        shaderSource() {}, compileShader() {}, attachShader() {}, deleteShader() {},
        getShaderParameter() { return !this.compileError; },
        getProgramParameter() { return !this.linkError; },
        linkProgram() { this.links++; },
        deleteProgram(p) { this.deleted.push(p.id); },
        getUniformLocation(p, key) { this.locations++; return key === 'unused' ? null : [p.id, key]; },
        uniform1f(location, n) { this.numbers.push([location, n]); },
    };
    return gl;
}

function material(gain, variant = 1) {
    return {
        uuid: 'material-' + gain, variant: 'same-untrusted-hint',
        source: '#define RO_FLIP ' + variant + '\nvec4 frag(vec4 a, vec4 b) { return a * uGain; }',
        uniforms: [{ name: 'uGain', type: 'float', value: gain }],
        samplers: [{ name: 'maskTexture', uuid: 'texture-' + gain }],
    };
}

test('compatible Sprite materials share a link and locations but upload independent values', () => {
    const gl = shaderDevice();
    const a = acquireSpriteProgram(gl, material(1));
    const b = acquireSpriteProgram(gl, material(0.5));
    assert.equal(a.program, b.program);
    const first = numericBindings(gl, a.program, material(1).uniforms, a.uniform);
    const second = numericBindings(gl, b.program, material(0.5).uniforms, b.uniform);
    first(); second(); first();
    assert.deepEqual(gl.numbers, [1, 0.5, 1].map(n => [[1, 'uGain'], n]));
    assert.equal(a.uniform('unused'), null);
    assert.equal(b.uniform('unused'), null);
    assert.equal(gl.locations, 2);
    a.release(); a.release(); b.release();
    const again = acquireSpriteProgram(gl, material(2));
    assert.equal(again.program, a.program);
    assert.equal(gl.links, 1);
    again.release();
});

test('distinct contexts, defines and uniform layouts cannot alias even with identical variant hints', () => {
    const gl = shaderDevice();
    const materials = [material(1), material(1, 0), { ...material(1), samplers: [] },
        { ...material(1), uniforms: [{ name: 'uGain', type: 'vec4' }] }];
    const leases = materials.map(m => acquireSpriteProgram(gl, m));
    const other = acquireSpriteProgram(shaderDevice(), materials[0]);
    assert.notEqual(other.program, leases[0].program);
    assert.equal(new Set(leases.map(l => l.program)).size, 4);
    for (const lease of [...leases, other]) lease.release();
});

test('idle LRU refreshes hits, protects active owners and drops stale programs on context loss', () => {
    const gl = shaderDevice();
    const acquire = i => acquireSpriteProgram(gl, material(1, i));
    const active = acquire(99);
    const shared = acquire(99);
    active.release(); active.release();
    for (let i = 0; i < 16; i++) acquire(i).release();
    acquire(0).release();
    acquire(16).release();
    assert.deepEqual(gl.deleted, [3]);
    assert.equal(gl.links, 18);
    gl.lost = true;
    gl.canvas.dispatchEvent(new Event('webglcontextlost'));
    assert.throws(() => acquire(0), /context lost/);
    gl.lost = false;
    const restored = acquire(99);
    assert.notEqual(restored.program, shared.program);
    shared.release(); restored.release();
    assert.deepEqual(gl.deleted, [3]);
});

test('failed compile and link are cleaned up and never returned by the cache', () => {
    const gl = shaderDevice();
    gl.compileError = true;
    assert.throws(() => acquireSpriteProgram(gl), /compilation/);
    gl.compileError = false;
    gl.linkError = true;
    assert.throws(() => acquireSpriteProgram(gl), /link/);
    gl.linkError = false;
    const lease = acquireSpriteProgram(gl);
    assert.deepEqual(gl.deleted, [1, 2]);
    assert.equal(lease.program.id, 3);
    lease.release();
});

test('native stage validates nested Panel Sprite through exact parent backlinks',()=>{
    const t=scene(),leaf=t[12],panelId='0999aaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const unit={_euler:{__type__:'cc.Vec3',x:0,y:0,z:0},_lscale:{__type__:'cc.Vec3',x:1,y:1,z:1}};
    Object.assign(leaf,unit,{_id:'1999aaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',_parent:ref(15),_children:[]});
    t[1]._children=t[1]._children.filter(r=>r.__id__!==12);t[1]._children.push(ref(15));
    t.push({__type__:'cc.Node',_active:true,_id:panelId,_parent:ref(1),_children:[ref(12)],_components:[],...unit});
    t[0].uiV1={version:1,groups:[],slices:[],panels:[{target:panelId,panel:{width:80,height:80,content_height:160,offset:0,step:40}}]};
    assert.equal(validateScene(bytes(t),SPRITE_PROFILE),uuid);
    const bad=structuredClone(t);bad[15]._children=[];assert.throws(()=>validateScene(bytes(bad),SPRITE_PROFILE));
    const foreign=structuredClone(t);delete foreign[0].uiV1;assert.throws(()=>validateScene(bytes(foreign),SPRITE_PROFILE));
});

test('GD12 render pass evidence describes actual submitted instanced quads and stencil role',async()=>{
    const {passReport}=await import('./camera-sprite.mjs');
    const f={name:'MaskTint',event:'afterTransparent',feature:{filter:8,writer:4,material:3,stencil:1,materialUuid:'11111111-1111-1111-1111-111111111111',passIndex:1}};
    const writer=passReport(f,'writer',1,5,'submitted'),redraw=passReport(f,'redraw',2,65,'submitted');
    assert.equal(writer.stencil,'clear-write-bit0');assert.equal(writer.color,'none');assert.equal(writer.override_mode,0);
    assert.equal(redraw.stencil,'equal-bit0');assert.equal(redraw.depth,'none');assert.equal(redraw.instances,65);assert.equal(redraw.material_pass,1);
    assert.equal(passReport(f,'skipped',0,0,'disabled').draws,0);
});
