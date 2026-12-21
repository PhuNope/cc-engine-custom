// One unlit triangle list, bound to an existing root child by export order.
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
const rgb = value => Array.isArray(value) && value.every(c => Number.isInteger(c) && c >= 0 && c <= 255);

export function validateMesh(table) {
    const data = table[0].meshV1;
    if (!exact(data, ['child', 'mesh', 'material']) || !Number.isInteger(data.child) || data.child < 0) {
        throw Error('Invalid managed mesh binding');
    }
    const { mesh, material, child } = data;
    const children = table[1]._children;
    const ref = children?.[child];
    const owner = table[ref?.__id__];
    const camera = table.find(item => item?.__type__ === 'cc.Camera');
    if (!Array.isArray(children) || !exact(ref, ['__id__']) || !Number.isInteger(ref.__id__)
        || children.filter(item => item?.__id__ === ref.__id__).length !== 1
        || owner?.__type__ !== 'cc.Node' || owner._parent?.__id__ !== 1 || owner._active !== true
        || owner._layer !== 1073741824 || !(camera?._visibility & owner._layer)
        || !Array.isArray(owner._components) || owner._components.length) {
        throw Error('Expected a dedicated visible DEFAULT mesh owner');
    }
    if (!exact(mesh, ['uuid', 'positions', 'indices', 'colors']) || typeof mesh.uuid !== 'string'
        || !uuid.test(mesh.uuid) || !Array.isArray(mesh.positions) || mesh.positions.length % 3
        || mesh.positions.length < 9 || mesh.positions.length > 4096 * 3
        || !mesh.positions.every(n => Number.isFinite(n) && Math.abs(n) <= 10000)
        || !rgb(mesh.colors) || mesh.colors.length !== mesh.positions.length
        || !Array.isArray(mesh.indices) || !mesh.indices.length || mesh.indices.length % 3
        || mesh.indices.length > 8192 * 3
        || !mesh.indices.every(i => Number.isInteger(i) && i >= 0 && i < mesh.positions.length / 3)) {
        throw Error('Invalid managed triangle mesh');
    }
    if (!exact(material, ['uuid', 'tint']) || typeof material.uuid !== 'string'
        || !uuid.test(material.uuid) || material.uuid === mesh.uuid || !rgb(material.tint) || material.tint.length !== 3) {
        throw Error('Invalid opaque Material');
    }
    return data;
}

export function attachMesh(cc, scene, { child, mesh, material }) {
    const owner = scene.children[child];
    if (!owner || owner.getComponent(cc.MeshRenderer)) throw Error('Missing or duplicate mesh owner');
    const colors = [];
    for (let i = 0; i < mesh.colors.length; i += 3) {
        for (let k = 0; k < 3; ++k) colors.push(mesh.colors[i + k] * material.tint[k] / 65025);
        colors.push(1);
    }
    const surface = new cc.Material();
    let geometry;
    try {
        surface.initialize({ effectName: 'managed/opaque-vertex-color' });
        if (!surface.passes[0]?.depthStencilState.depthWrite) throw Error('Missing managed opaque pass');
        geometry = cc.utils.MeshUtils.createMesh({ positions: mesh.positions, indices: mesh.indices, colors },
            undefined, { calculateBounds: true });
        const renderer = owner.addComponent(cc.MeshRenderer);
        renderer.mesh = geometry;
        renderer.setSharedMaterial(surface, 0);
    } catch (error) {
        geometry?.destroy();
        surface.destroy();
        throw error;
    }
    owner.once(cc.Node.EventType.NODE_DESTROYED, () => {
        geometry.destroy();
        surface.destroy();
    });
}
