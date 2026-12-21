import { read, registerEffects } from './builtin-runtime.mjs';
import { createSurface, measure } from './opaque-runtime.mjs';

const result = globalThis.overlapCheck = { phase: 'loading', samples: [] };
const status = document.getElementById('status');
async function check() {
    const deadline = performance.now() + 15000;
    while (document.body.dataset.gamePhase !== 'scene-active') {
        if (document.body.dataset.gameFailed || performance.now() >= deadline) {
            throw Error('Managed startup failed at ' + document.body.dataset.gamePhase);
        }
        await new Promise(resolve => requestAnimationFrame(resolve));
    }
    const cc = await import('./engine/cc.js');
    const { director, Director } = cc;
    const scene = director.getScene();
    const camera = scene.getComponentInChildren(cc.Camera);
    const device = director.root.device;
    const canvas = device.gl.canvas;
    camera.orthoHeight *= Math.max(1, (4 / 3) * canvas.height / canvas.width);
    const data = JSON.parse(new TextDecoder().decode(await read('./check.json')));
    registerEffects(cc, data.effects);
    const { surface, geometry } = createSurface(cc, data);
    const nodes = [];
    function sample(draws, left, right) {
        return new Promise((resolve, reject) => director.once(Director.EVENT_AFTER_RENDER, () => {
            try {
                const frame = measure(cc, camera, device, {});
                result.samples.push(frame);
                if (frame.draws !== draws || frame.triangles !== draws * 17) throw Error('Unexpected mesh count');
                for (const [key, expected] of Object.entries({ left, right, background: [40, 80, 120] })) {
                    if (expected.some((v, i) => Math.abs(v - frame[key][i]) > 2)) {
                        throw Error(key + ' expected ' + expected + ', got ' + frame[key]);
                    }
                }
                if (draws) {
                    const preview = document.getElementById('preview');
                    preview.width = canvas.width;
                    preview.height = canvas.height;
                    preview.getContext('2d').drawImage(canvas, 0, 0);
                }
                resolve();
            } catch (error) { reject(error); }
        }));
    }
    // Straight-alpha blending of the orange override and blue base at 128/255.
    const stripe = [114, 85, 155];
    try {
        await sample(0, stripe, stripe);
        for (const x of [-5, 5]) {
            const node = new cc.Node('Crystal');
            nodes.push(node);
            node.layer = 2;
            node.setPosition(x, 0, 0);
            const renderer = node.addComponent(cc.MeshRenderer);
            renderer.mesh = geometry;
            renderer.setSharedMaterial(surface, 0);
            scene.addChild(node);
        }
        await sample(2, [67, 163, 211], [117, 121, 171]);
        for (const node of nodes) node.active = false;
        await sample(0, stripe, stripe);
        result.phase = 'verified';
        status.textContent = 'Đã kiểm tra 3 khung hình. Mesh bên trái che lớp cam. Bên phải, lớp cam phủ lên mesh.';
    } finally {
        for (const node of nodes) node.destroy();
        geometry.destroy();
        surface.destroy();
    }
}
check().catch(error => { status.textContent = result.error = error.message; });
