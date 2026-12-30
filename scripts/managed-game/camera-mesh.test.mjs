import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { attachMesh, validateMesh } from './camera-mesh.mjs';

const mesh = '10000000-0000-0000-0000-000000000001';
const material = '20000000-0000-0000-0000-000000000002';
const other = '30000000-0000-0000-0000-000000000003';

function fixture() {
    const bindings = [0, 1, 2].map(child => ({ child, mesh, material: child === 1 ? other : material }));
    const meshes = [{ uuid: mesh, colors: Array(9).fill(255), positions: [0,0,0,1,0,0,0,1,0], indices: [0,1,2] }];
    const materials = [material, other].map(uuid => ({ uuid, tint: [255,128,0] }));
    return [{ meshV2: { bindings, meshes, materials } }, { _children: bindings.map(b => ({ __id__: b.child + 2 })) },
        ...bindings.map(() => ({ __type__: 'cc.Node', _active: true, _layer: 1 << 30, _components: [], _parent: { __id__: 1 } })),
        { __type__: 'cc.Camera', _visibility: 1 << 30 }];
}

test('shared packets require a bounded, unambiguous and fully referenced inventory', () => {
    for (const mutate of [
        v => v.bindings.reverse(), v => v.bindings[1].child = 0, v => v.bindings[2].mesh = other,
        v => v.materials.pop(), v => v.materials.push(v.materials[0]), v => v.materials[0].uuid = mesh,
        v => v.bindings[1].material = material, v => v.meshes[0].indices[1] = 3,
        v => v.meshes = Array(17).fill(v.meshes[0]), v => v.bindings = Array(65).fill(v.bindings[0]),
    ]) {
        const table = fixture();
        mutate(table[0].meshV2);
        assert.throws(() => validateMesh(table));
    }
    const both = fixture();
    both[0].meshV1 = {};
    assert.throws(() => validateMesh(both));
});

function runtime() {
    const released = [];
    class Material {
        initialize() { this.passes = [{ depthStencilState: { depthWrite: true }, getHandle: () => 1 }]; }
        setProperty() {}
        destroy() { released.push(this); }
    }
    const cc = { Node: { EventType: { NODE_DESTROYED: 'destroy' } }, Material, Vec4: class {},
        utils: { MeshUtils: { createMesh: () => ({ destroy() { released.push(this); } }) } } };
    const children = Array.from({ length: 3 }, () => Object.assign(new EventEmitter(), {
        getComponent() { return this.renderer; },
        addComponent() {
            this.renderer = { setSharedMaterial(surface) { this.surface = surface; }, destroy() { this.removed = true; } };
            return this.renderer;
        },
    }));
    return { cc, children, released };
}

test('deleting both blue owners first retains shared geometry until the jade owner leaves', () => {
    const { cc, children, released } = runtime();
    attachMesh(cc, { children }, validateMesh(fixture()));
    const [a, b, c] = children.map(n => n.renderer);
    assert.equal(a.mesh, b.mesh);
    assert.equal(a.surface, c.surface);
    assert.notEqual(a.surface, b.surface);
    children[2].emit('destroy');
    assert.equal(released.length, 0);
    children[0].emit('destroy');
    assert.deepEqual(released, [a.surface]);
    children[1].emit('destroy');
    children[1].emit('destroy');
    assert.deepEqual(released, [a.surface, b.mesh, b.surface]);
});

test('a rejected later renderer rolls back prior attachments and frees resources exactly once', () => {
    const { cc, children, released } = runtime();
    children[2].addComponent = () => { throw Error('rejected'); };
    assert.throws(() => attachMesh(cc, { children }, validateMesh(fixture())), /rejected/);
    for (const node of children) {
        assert.equal(node.listenerCount('destroy'), 0);
        if (node.renderer) assert.ok(node.renderer.removed);
    }
    assert.equal(released.length, 3);
    assert.equal(new Set(released).size, 3);
});

test('hierarchical packet validates backlinks, unique ordered paths and retains shared resource identity',()=>{
    const base=fixture();const old=base[0].meshV2;delete base[0].meshV2;
    const group={__type__:'cc.Node',_active:true,_components:[],_parent:{__id__:1},_children:[{__id__:3}]};
    base.push(group);const groupId=base.length-1;
    base[1]._children[1]={__id__:groupId};base[3]._parent={__id__:groupId};
    base[0].meshV3={bindings:old.bindings.map(b=>({path:b.child===1?[1,0]:[b.child],mesh:b.mesh,material:b.material})),meshes:old.meshes,materials:old.materials};
    const bindings=validateMesh(base);assert.deepEqual(bindings.map(b=>b.path),[[0],[1,0],[2]]);
    for(const mutate of [
        t=>t[0].meshV3.bindings.reverse(),t=>t[0].meshV3.bindings[1].path=[0],
        t=>t[0].meshV3.bindings[1].path=[1,1],t=>t[3]._parent={__id__:1},
        t=>t[groupId]._active=false,t=>t[groupId]._children.push({__id__:3}),
        t=>t[0].meshV3.bindings[1].path=Array(17).fill(0),t=>t[0].meshV2=old,
    ]){const t=structuredClone(base);mutate(t);assert.throws(()=>validateMesh(t));}
    const {cc,children,released}=runtime();const root={children:[children[0],{children:[children[1]]},children[2]]};
    attachMesh(cc,root,bindings);assert.equal(children[0].renderer.mesh,children[1].renderer.mesh);
    children[1].emit('destroy');children[2].emit('destroy');children[0].emit('destroy');
    assert.equal(released.length,3);
});
