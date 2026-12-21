// Separate developer page. Observe real resources and sample the default framebuffer.
const result = globalThis.sharedCheck = { phase: 'loading', frames: [] };
const status = document.querySelector('#status');
const buttons = [...document.querySelectorAll('button:not(#reset)')];
function fail(error) {
    status.textContent = result.error = error.message;
    buttons.forEach(button => { button.disabled = true; });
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
    camera.orthoHeight *= Math.max(1, (4 / 3) * gl.drawingBufferHeight / gl.drawingBufferWidth);
    const renderers = ['Left', 'Center', 'Right'].map(name => scene.getChildByName(name).getComponent(cc.MeshRenderer));
    const nodes = renderers.map(r => r.node);
    const geometry = renderers[0].mesh;
    const blue = renderers[0].sharedMaterial, jade = renderers[1].sharedMaterial;
    if (!geometry || !blue || !jade || blue === jade || renderers[2].sharedMaterial !== blue
        || !renderers.every(r => r.mesh === geometry)) throw Error('Mesh or Material is not shared');
    const active = [true, true, true];
    function frame() {
        return new Promise(resolve => director.once(Director.EVENT_AFTER_RENDER, resolve));
    }
    function pixel(x) {
        const p = camera.camera.worldToScreen(new cc.Vec3(), new cc.Vec3(x, 0, 0));
        const rgb = new Uint8Array(4);
        gl.readPixels(Math.floor(p.x), Math.floor(p.y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgb);
        return [...rgb.slice(0, 3)];
    }
    async function observe() {
        // Allow deferred node and resource destruction to finish.
        await frame();
        await frame();
        await new Promise((resolve, reject) => director.once(Director.EVENT_AFTER_RENDER, () => {
            try {
                const live = [geometry, blue, jade].map(asset => cc.isValid(asset, true));
                const expected = [active.some(Boolean), active[0] || active[2], active[1]];
                if (live.some((flag, i) => flag !== expected[i])) throw Error('Incorrect resource lifetime ' + live);
                const pixels = [-7, 0, 7].map(pixel);
                const count = active.filter(Boolean).length;
                const draws = device.queue.numDrawCalls;
                if (draws !== count || device.queue.numTris !== count * 17) throw Error('Unexpected draws ' + draws);
                pixels.forEach((rgb, i) => {
                    const target = active[i] ? [54, i === 1 ? 226 : 113, 182] : [14, 26, 46];
                    if (rgb.some((v, k) => Math.abs(v - target[k]) > 1)) throw Error('Unexpected pixel ' + i + ': ' + rgb);
                });
                result.frames.push({ live, draws, pixels });
                document.querySelector('#stats').textContent = count + ' MeshRenderer   ·   ' + Number(live[0])
                    + ' Mesh   ·   ' + live.slice(1).filter(Boolean).length + ' Material   ·   ' + draws + ' draw calls';
                buttons.forEach((button, i) => { button.disabled = !active[i]; });
                resolve();
            } catch (error) { reject(error); }
        }));
    }
    async function remove(index) {
        buttons.forEach(button => { button.disabled = true; });
        active[index] = false;
        nodes[index].destroy();
        await observe();
        status.textContent = active.some(Boolean) ? 'Các vật thể còn lại tiếp tục dùng tài nguyên của chúng.'
            : 'Đã giải phóng Mesh và cả hai Material.';
    }
    buttons.forEach((button, i) => { button.onclick = () => remove(i).catch(fail); });
    await observe();
    if (document.documentElement.hasAttribute('data-verify')) {
        for (const i of [0, 1, 2]) await remove(i);
    }
    result.phase = 'verified';
}
start().catch(fail);
