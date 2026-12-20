export function createSurface(cc, { mesh, material }) {
    const surface = new cc.Material();
    surface.initialize({ effectName: material.effectName });
    const pass = surface.passes[0];
    const phase = cc.rendering.getPhaseID(cc.rendering.getPassID('default'), 'default');
    if (!pass || pass.phaseID !== phase || pass.blendState.targets[0].blend ||
        !pass.depthStencilState.depthTest || !pass.depthStencilState.depthWrite) {
        throw Error('Expected a depth-writing opaque material in the default phase');
    }
    const geometry = cc.utils.MeshUtils.createMesh(mesh.geometry, undefined, { calculateBounds: true });
    return { surface, geometry };
}

// The game build does not expose the Editor-only Details.assignAssetsBy.
export function bindOpaqueAssets(cc, asset, details, { mesh, material }) {
    const renderer = asset.scene.getComponentInChildren(cc.MeshRenderer);
    if (!renderer || details.uuidList.length !== 2) throw Error('Expected one serialized MeshRenderer with two dependencies');
    const { surface, geometry } = createSurface(cc, { mesh, material });
    const remaining = new Map([[mesh.uuid, geometry], [material.uuid, surface]]);
    for (const [i, uuid] of details.uuidList.entries()) {
        const owner = details.uuidObjList[i];
        const key = details.uuidPropList[i];
        const resource = remaining.get(uuid);
        const isMesh = resource === geometry && owner === renderer && key === '_mesh';
        const isMaterial = resource === surface && owner === renderer.sharedMaterials && String(key) === '0';
        if (!isMesh && !isMaterial) {
            throw Error('Unexpected opaque asset reference ' + uuid + ' at ' + key);
        }
        owner[key] = resource;
        remaining.delete(uuid);
    }
    if (remaining.size || renderer.mesh !== geometry || renderer.sharedMaterial !== surface || renderer.enabled) {
        throw Error('Invalid initial MeshRenderer state');
    }
    return renderer;
}

export const steps = [
    { label: 'Clear A', clearOnly: true, clear: [51, 102, 153, 255] },
    { label: 'Clear B', clearOnly: true, clear: [200, 32, 16, 255] },
    { label: 'Bên trái', side: 'left', clear: [22, 39, 61, 255] },
    { label: 'Bên phải', side: 'right', clear: [22, 39, 61, 255] },
    { label: 'Đã ẩn', clear: [22, 39, 61, 255] },
    { label: 'Vàng vẽ trước', side: 'center', order: 'normal', clear: [22, 39, 61, 255] },
    { label: 'Tím vẽ trước', side: 'center', order: 'reversed', clear: [22, 39, 61, 255] },
    { label: 'Gỡ cả hai', side: 'center', order: 'removed', clear: [22, 39, 61, 255] },
];

export function applyStep(cc, camera, renderer, step, markers) {
    camera.clearColor = new cc.Color(...step.clear);
    if (step.side === 'right') renderer.node.setPosition(4, 0, 0);
    if (step.order) {
        renderer.node.setPosition(0, 0, 0);
        markers.setOrder(step.order);
    }
    renderer.enabled = Boolean(step.side);
}

export function measure(cc, camera, device, step) {
    const gl = device.gl;
    const before = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    function sample(x, y) {
        const point = camera.camera.worldToScreen(new cc.Vec3(), new cc.Vec3(x, y, 0));
        const pixel = new Uint8Array(4);
        if (!(point.x >= 0 && point.x < gl.drawingBufferWidth && point.y >= 0 && point.y < gl.drawingBufferHeight)) {
            throw Error('Sample outside the Camera viewport');
        }
        gl.readPixels(Math.floor(point.x), Math.floor(point.y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        return [...pixel];
    }
    try {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        const pixels = { left: sample(-4, 0), right: sample(4, 0), background: sample(0, 8) };
        if (step.order) Object.assign(pixels, {
            center: sample(0, 0), upper: sample(0, 0.75), lower: sample(0, -0.75),
            outerUpper: sample(7, 0.75), outerLower: sample(7, -0.75),
        });
        if (gl.getError() !== gl.NO_ERROR) throw Error('WebGL2 framebuffer read failed');
        // EVENT_AFTER_RENDER runs before present() copies and clears this queue.
        return { ...pixels, draws: device.queue.numDrawCalls, triangles: device.queue.numTris };
    } finally {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, before);
    }
}

export function checkStep(step, observation) {
    const strips = step.order === 'normal' || step.order === 'reversed' ? 2 : 0;
    if (observation.draws !== (step.side ? 1 : 0) + strips || observation.triangles !== (step.side ? 17 : 0) + 2 * strips) {
        throw Error('Unexpected opaque draw count at ' + step.label);
    }
    const crystal = [54, 226, 182, 255];
    const targets = { left: step.clear, right: step.clear, background: step.clear };
    if (step.side) targets[step.side] = crystal;
    if (step.order) {
        const amber = [255, 174, 50, 255], violet = [177, 119, 255, 255];
        targets.upper = step.order === 'reversed' ? amber : crystal;
        targets.lower = step.order === 'normal' ? violet : crystal;
        targets.outerUpper = strips ? amber : step.clear;
        targets.outerLower = strips ? violet : step.clear;
    }
    for (const [point, expected] of Object.entries(targets)) {
        const pixel = observation[point];
        if (pixel.length !== 4 || expected.some((c, i) => !Number.isInteger(pixel[i]) || Math.abs(c - pixel[i]) > 1)) {
            throw Error(step.label + ' ' + point + ' pixel [' + pixel + '] expected [' + expected + ']');
        }
    }
}
