import assert from 'node:assert/strict';

function buildGeometry({ vertices, faces }) {
    const positions = [], indices = [], colors = [];
    for (const [polygon, rgb] of faces) {
        assert.ok(polygon.length >= 3 && new Set(polygon).size === polygon.length, 'Invalid opaque face');
        assert.ok(rgb.length === 3 && rgb.every(c => Number.isInteger(c) && c >= 0 && c <= 255), 'Invalid face color');
        const first = positions.length / 3;
        for (const index of polygon) {
            const vertex = vertices[index];
            assert.ok(Number.isInteger(index) && vertex?.length === 3 && vertex.every(Number.isFinite), 'Invalid vertex');
            positions.push(...vertex);
            colors.push(...rgb.map(c => c / 255), 1);
        }
        for (let i = 1; i < polygon.length - 1; i++) indices.push(first, first + i, first + i + 1);
    }
    assert.ok(indices.length && positions.length / 3 <= 65536, 'Expected indexed 16-bit geometry');
    return { positions, indices, colors };
}

export function stageOpaqueScene(cameraScene, { node, renderer, mesh, material }, effect) {
    assert.equal(renderer.__type__, 'cc.MeshRenderer');
    assert.equal(renderer._mesh.__uuid__, mesh.uuid);
    assert.deepEqual(renderer._materials.map(m => m.__uuid__), [material.uuid]);
    assert.notEqual(mesh.uuid, material.uuid);
    assert.equal(material.effectName, effect.name);
    const scene = structuredClone(cameraScene);
    const parent = scene[0].scene;
    assert.equal(scene[parent.__id__].__type__, 'cc.Scene');
    const child = { __id__: scene.length };
    scene[parent.__id__]._children.push(child);
    scene.push({ ...node, _parent: parent, _components: [{ __id__: scene.length + 1 }] }, { ...renderer, node: child });
    return { scene, assets: { mesh: { uuid: mesh.uuid, geometry: buildGeometry(mesh) }, material } };
}
