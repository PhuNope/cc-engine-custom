import { traceDraws } from './trace-draws.mjs';

const result = globalThis.frustumCheck = { phase: 'loading', frames: [] };
const status = document.querySelector('#status');
const buttons = [...document.querySelectorAll('[data-mode]')];
const names = ['Left', 'Center', 'Right'];
const blue = [54, 113, 182], jade = [54, 226, 182], clear = [14, 26, 46];

function resources(renderer) {
    const { mesh, sharedMaterial, model } = renderer;
    const ia = model.subModels[0].inputAssembler;
    const vertex = ia.vertexBuffers[0], index = ia.indexBuffer;
    return { mesh, sharedMaterial, model, ia, vertex, index,
        vbo: vertex.getGpuBuffer().glBuffer, ibo: index.getGpuBuffer().glBuffer };
}

function checkOwner(cc, gl, renderer, initial) {
    const current = resources(renderer);
    if (!renderer.enabledInHierarchy || !renderer.node.activeInHierarchy ||
        !cc.isValid(current.mesh, true) || !cc.isValid(current.sharedMaterial, true) ||
        !gl.isBuffer(current.vbo) || !gl.isBuffer(current.ibo) ||
        Object.keys(initial).some(key => initial[key] !== current[key])) {
        throw Error('Inactive owner or changed resources: ' + renderer.node.name);
    }
}

async function start() {
    const deadline = performance.now() + 15000;
    while (document.body.dataset.gamePhase !== 'scene-active') {
        if (document.body.dataset.gameFailed || performance.now() > deadline) throw Error('Camera startup failed');
        await new Promise(resolve => requestAnimationFrame(resolve));
    }
    const cc = await import('./engine/cc.js');
    const { director, Director } = cc;
    const scene = director.getScene();
    const camera = scene.getComponentInChildren(cc.Camera);
    const device = director.root.device;
    const gl = device.gl;
    const renderers = names.map(name => scene.getChildByName(name).getComponent(cc.MeshRenderer));
    const initial = renderers.map(resources);
    const owners = new Map(initial.map(({ ia }, i) => [ia, names[i]]));
    const [left, center, right] = initial;
    if (owners.size !== 3 || !initial.every(r => r.mesh === left.mesh) ||
        left.sharedMaterial !== right.sharedMaterial || center.sharedMaterial === left.sharedMaterial) {
        throw Error('Expected three owners, one Mesh and two Materials');
    }

    function pixel(x) {
        const p = camera.camera.worldToScreen(new cc.Vec3(), new cc.Vec3(x, 0, 0));
        const rgba = new Uint8Array(4);
        gl.readPixels(Math.floor(p.x), Math.floor(p.y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        return [...rgba.slice(0, 3)];
    }

    async function observe(mode) {
        const aspect = camera.camera.aspect;
        const available = Math.max(64, document.querySelector('footer').getBoundingClientRect().top - innerHeight / 2 - 12);
        camera.orthoHeight = Math.max(10, 11 / aspect, 3 * innerHeight / available);
        const limit = camera.orthoHeight * aspect;
        const empty = mode === 'empty', edge = mode === 'edge';
        const home = mode === 'home' || mode === 'back';
        const count = empty ? 0 : home || edge ? 3 : 2;
        // Only transforms change. The edge case puts the origin beyond the right plane.
        const x = edge ? limit + 0.5 : mode === 'outside' ? limit + 6 : 7;
        const z = mode === 'behind' ? 104 : mode === 'far' ? -920 : 0;
        renderers[0].node.setPosition(empty ? -limit - 6 : -7, 0, 0);
        renderers[1].node.setPosition(empty ? limit + 14 : 0, 0, 0);
        renderers[2].node.setPosition(empty ? limit + 6 : x, 0, z);
        const submitted = [];
        const restore = traceDraws(device.commandBuffer, owners, submitted);
        try {
            await new Promise((resolve, reject) => director.once(Director.EVENT_AFTER_RENDER, () => {
                try {
                    const { numDrawCalls: draws, numTris: triangles } = device.queue;
                    const pixels = [-7, 0, 7, limit - 0.4].map(pixel);
                    const expected = [empty ? clear : blue, empty ? clear : jade, home ? blue : clear, edge ? blue : clear];
                    if (gl.getError() !== gl.NO_ERROR) throw Error('WebGL2 readback failed');
                    if (draws !== count || triangles !== 17 * count ||
                        submitted.sort().join() !== names.slice(0, count).sort().join()) {
                        throw Error(mode + ' submissions: ' + submitted + ' / ' + draws + ' / ' + triangles);
                    }
                    pixels.forEach((rgb, i) => {
                        if (rgb.some((c, k) => Math.abs(c - expected[i][k]) > 1)) {
                            throw Error(mode + ' pixel ' + i + ': ' + rgb);
                        }
                    });
                    renderers.forEach((r, i) => checkOwner(cc, gl, r, initial[i]));
                    result.frames.push({ mode, frame: director.getTotalFrames(), submitted, draws, triangles, pixels });
                    if (result.frames.length > buttons.length) result.frames.shift();
                    document.querySelector('#draws').textContent = draws;
                    document.querySelector('#triangles').textContent = triangles;
                    document.querySelector('#resources').textContent = 'Giữ nguyên';
                    status.textContent = empty ? 'Cả ba vật thể nằm ngoài vùng nhìn.' :
                        edge ? 'Tâm đã ra ngoài, phần còn trong khung vẫn được vẽ.' :
                        home ? 'Ba vật thể dùng chung một Mesh. Chọn vị trí cho vật thể bên phải.' :
                        'Camera bỏ qua vật thể bên phải. Hai vật thể còn lại vẫn được vẽ.';
                    buttons.forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode));
                    resolve();
                } catch (error) { reject(error); }
            }));
        } finally { restore(); }
    }

    if (document.documentElement.hasAttribute('data-verify')) {
        for (const button of buttons) await observe(button.dataset.mode);
        result.phase = 'verified';
        return;
    }
    // Serialize resize and button events so only one observer wraps a draw.
    let current = 'home', running = false, pending = false;
    async function refresh() {
        if (running) { pending = true; return; }
        running = true;
        result.phase = 'loading';
        buttons.forEach(b => { b.disabled = true; });
        do {
            pending = false;
            await observe(current);
        } while (pending);
        buttons.forEach(b => { b.disabled = false; });
        running = false;
        result.phase = 'verified';
    }
    buttons.forEach(b => { b.onclick = () => { current = b.dataset.mode; refresh().catch(fail); }; });
    addEventListener('resize', () => requestAnimationFrame(() => refresh().catch(fail)));
    await refresh();
}

function fail(error) {
    status.textContent = result.error = error.message;
    result.phase = 'failed';
}
start().catch(fail);
