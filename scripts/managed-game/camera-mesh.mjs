// Static meshes bound to existing root children by export order.
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
const rgb = value => Array.isArray(value) && value.every(c => Number.isInteger(c) && c >= 0 && c <= 255);

function validateOwner(table, child) {
    if (!Number.isInteger(child) || child < 0) throw Error('Invalid managed mesh binding');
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
}

function validateGeometry(mesh) {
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
}

function validateMaterial(material) {
    if (!exact(material, ['uuid', 'tint']) || typeof material.uuid !== 'string'
        || !uuid.test(material.uuid) || !rgb(material.tint) || material.tint.length !== 3) {
        throw Error('Invalid opaque Material');
    }
}

function inventory(entries, validate) {
    if (!Array.isArray(entries) || !entries.length || entries.length > 16) throw Error('Invalid mesh asset budget');
    const map = new Map();
    for (const entry of entries) {
        validate(entry);
        if (map.has(entry.uuid)) throw Error('Duplicate mesh asset');
        map.set(entry.uuid, entry);
    }
    return map;
}

export function validateMesh(table) {
    const { meshV1, meshV2 } = table[0];
    if (Object.hasOwn(table[0], 'meshV1')) {
        if (Object.hasOwn(table[0], 'meshV2') || !exact(meshV1, ['child', 'mesh', 'material'])) {
            throw Error('Invalid managed mesh binding');
        }
        validateOwner(table, meshV1.child);
        validateGeometry(meshV1.mesh);
        validateMaterial(meshV1.material);
        if (meshV1.mesh.uuid === meshV1.material.uuid) throw Error('Invalid opaque Material');
        return [meshV1];
    }
    if (!exact(meshV2, ['bindings', 'meshes', 'materials']) || !Array.isArray(meshV2.bindings)
        || meshV2.bindings.length < 2 || meshV2.bindings.length > 64) throw Error('Invalid managed mesh list');
    const meshes = inventory(meshV2.meshes, validateGeometry);
    const materials = inventory(meshV2.materials, validateMaterial);
    for (const id of meshes.keys()) if (materials.has(id)) throw Error('Conflicting mesh asset type');
    const used = new Set();
    let previous = -1;
    const result = meshV2.bindings.map(binding => {
        if (!exact(binding, ['child', 'mesh', 'material']) || binding.child <= previous
            || !meshes.has(binding.mesh) || !materials.has(binding.material)) throw Error('Invalid managed mesh reference');
        validateOwner(table, binding.child);
        previous = binding.child;
        used.add(binding.mesh).add(binding.material);
        return { child: binding.child, mesh: meshes.get(binding.mesh), material: materials.get(binding.material) };
    });
    if (used.size !== meshes.size + materials.size) throw Error('Unused mesh asset');
    return result;
}

function createGeometry(cc, mesh) {
    const colors = [];
    for (let i = 0; i < mesh.colors.length; i += 3) {
        for (let k = 0; k < 3; ++k) colors.push(mesh.colors[i + k] / 255);
        colors.push(1);
    }
    return cc.utils.MeshUtils.createMesh({ positions: mesh.positions, indices: mesh.indices, colors },
        undefined, { calculateBounds: true });
}

function createSurface(cc, material) {
    const surface = new cc.Material();
    try {
        surface.initialize({ effectName: 'managed/opaque-vertex-color' });
        const pass = surface.passes[0];
        if (!pass?.depthStencilState.depthWrite || !pass.getHandle('meshTint')) throw Error('Missing managed opaque tint');
        const [r, g, b] = material.tint;
        surface.setProperty('meshTint', new cc.Vec4(r / 255, g / 255, b / 255, 1));
        return surface;
    } catch (error) {
        surface.destroy();
        throw error;
    }
}

// Validation enforces disjoint UUIDs. Each scene owns its own resource set.
export function attachMesh(cc, scene, bindings) {
    const resources = new Map();
    const attached = [];
    const event = cc.Node.EventType.NODE_DESTROYED;
    function acquire(asset, create) {
        let entry = resources.get(asset.uuid);
        if (!entry) {
            entry = { value: create(cc, asset), users: 0 };
            resources.set(asset.uuid, entry);
        }
        entry.users++;
        return entry;
    }
    function release(id, entry) {
        if (--entry.users === 0) {
            resources.delete(id);
            entry.value.destroy();
        }
    }
    try {
        for (const { child, mesh, material } of bindings) {
            const owner = scene.children[child];
            if (!owner || owner.getComponent(cc.MeshRenderer)) throw Error('Missing or duplicate mesh owner');
            const geometry = acquire(mesh, createGeometry);
            let surface, renderer, disposed = false;
            const dispose = () => {
                if (disposed) return;
                disposed = true;
                release(mesh.uuid, geometry);
                if (surface) release(material.uuid, surface);
            };
            attached.push(() => {
                owner.off(event, dispose);
                renderer?.destroy();
                dispose();
            });
            surface = acquire(material, createSurface);
            renderer = owner.addComponent(cc.MeshRenderer);
            renderer.mesh = geometry.value;
            renderer.setSharedMaterial(surface.value, 0);
            owner.once(event, dispose);
        }
    } catch (error) {
        for (const rollback of attached.reverse()) rollback();
        throw error;
    }
}
