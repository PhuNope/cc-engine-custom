// Developer page only. Observe the real primary command buffer for one frame.
// Hierarchy order is insufficient because Builtin sorts opaque models by depth.
const result = globalThis.depthCheck = { phase: 'loading', frames: [] };
const status = document.querySelector('#status');
const swap = document.querySelector('#swap');
const reverse = document.querySelector('#reverse');
const label = { Blue: 'Lam', Jade: 'Ngọc' };
const colors = { Blue: [54, 113, 182], Jade: [54, 226, 182] };
function fail(error) {
    result.phase = 'failed';
    result.error = error.message;
    status.textContent = result.error;
    swap.disabled = reverse.disabled = true;
}

function traceDraws(command, owners, order) {
    const original = command.draw;
    const own = Object.hasOwn(command, 'draw');
    command.draw = function (assembler, ...args) {
        const value = original.call(this, assembler, ...args);
        order.push(owners.get(assembler) ?? 'unknown');
        return value;
    };
    return () => {
        if (own) command.draw = original;
        else delete command.draw;
    };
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
    const [blue, jade] = ['Blue', 'Jade'].map(name => scene.getChildByName(name).getComponent(cc.MeshRenderer));
    if (!blue.mesh || blue.mesh !== jade.mesh || blue.sharedMaterial === jade.sharedMaterial) {
        throw Error('Expected a shared mesh and distinct Materials');
    }
    const height = camera.orthoHeight;
    function fitView() {
        const footer = document.querySelector('footer').getBoundingClientRect();
        const available = Math.max(80, footer.top - innerHeight / 2 - 12);
        camera.orthoHeight = Math.max(height, 6 * innerHeight / (2 * available),
            6 * innerHeight / innerWidth);
    }
    fitView();
    addEventListener('resize', fitView);
    const models = [blue, jade].map(r => r.model.subModels[0]);
    const owners = new Map(models.map((m, i) => [m.inputAssembler, i ? 'Jade' : 'Blue']));
    if (owners.size !== 2) throw Error('Ambiguous draw ownership');

    function pixel(x) {
        const p = camera.camera.worldToScreen(new cc.Vec3(), new cc.Vec3(x, 0, 0));
        const rgba = new Uint8Array(4);
        gl.readPixels(Math.floor(p.x), Math.floor(p.y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        return [...rgba.slice(0, 3)];
    }

    let jadeNear = false, jadeFirst = false;
    async function observe() {
        swap.disabled = reverse.disabled = true;
        blue.node.setPosition(blue.node.position.x, 0, jadeNear ? -4 : 4);
        jade.node.setPosition(jade.node.position.x, 0, jadeNear ? 4 : -4);
        // The opaque queue compares SubModel priority before camera depth.
        models[0].priority = jadeFirst ? 2 : 1;
        models[1].priority = jadeFirst ? 1 : 2;
        const near = jadeNear ? 'Jade' : 'Blue';
        const order = [];
        const restore = traceDraws(device.commandBuffer, owners, order);
        try {
            await new Promise((resolve, reject) => director.once(Director.EVENT_AFTER_RENDER, () => {
                try {
                    const { numDrawCalls: draws, numTris: triangles } = device.queue;
                    const pixels = [-4.2, 0, 4.2].map(pixel);
                    if (gl.getError() !== gl.NO_ERROR) throw Error('WebGL2 readback failed');
                    if (draws !== 2 || triangles !== 34 || order.join() !== (jadeFirst ? 'Jade,Blue' : 'Blue,Jade')) {
                        throw Error('Unexpected mesh submissions: ' + order.join());
                    }
                    const frame = director.getTotalFrames();
                    const sample = { frame, near, order, draws, triangles, pixels };
                    result.frames.push(sample);
                    if (result.frames.length > 4) result.frames.shift();
                    if (pixels[1].some((c, i) => Math.abs(c - colors[near][i]) > 1)) {
                        throw Error('Depth mismatch: ' + pixels[1].join());
                    }
                    document.querySelector('#order').textContent = order.map(id => label[id]).join(' → ');
                    document.querySelector('#near').textContent = label[near];
                    document.querySelector('#near').dataset.owner = near;
                    document.querySelector('#pixel').textContent = pixels[1].join(' · ');
                    status.textContent = '2 draw calls  ·  34 tam giác  ·  1 mesh dùng chung';
                    resolve();
                } catch (error) { reject(error); }
            }));
        } finally { restore(); }
    }

    const verify = document.documentElement.hasAttribute('data-verify');
    async function change(depth) {
        if (depth) jadeNear = !jadeNear;
        else jadeFirst = !jadeFirst;
        await observe();
        if (!verify) swap.disabled = reverse.disabled = false;
    }
    await observe();
    if (verify) {
        await change(false);
        await change(true);
        await change(false);
    } else {
        swap.onclick = () => change(true).catch(fail);
        reverse.onclick = () => change(false).catch(fail);
        swap.disabled = reverse.disabled = false;
    }
    result.phase = 'verified';
}

start().catch(fail);
