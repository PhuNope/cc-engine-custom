import { initBuiltin, read } from './builtin-runtime.mjs';

// Importing the builder before subsystem initialization would register it too early.
let registerPass;
const decode = bytes => JSON.parse(new TextDecoder().decode(bytes));

export async function bootCamera(cc, design, readContent=read) {
    const meta = decode(await readContent('./builtin-meta.json'));
    if (meta.version !== 1 || ![meta.effectsSha256, meta.layoutSha256].every(d => /^[a-f0-9]{64}$/.test(d))) {
        throw Error('Missing managed Builtin artifact identity');
    }
    const effects = decode(await readContent('./effects.json', meta.effectsSha256));
    const layout = await readContent('./effect-settings.bin', meta.layoutSha256);
    await initBuiltin(cc, design, effects, layout);
    registerPass = (await import('./builtin.mjs')).addBuiltinOpaquePass;
    if (typeof registerPass !== 'function') throw Error('Missing Builtin queue binding');
}

// The managed profile has one active owner. Replace a complete set atomically,
// so a rejected edit cannot discard the last working stack or leak a prefix.
let active;
export function stopCameraPasses() {
    active?.();
}

export function setCameraPasses(cc, camera, passes, onRelease) {
    const { director, Director, Node } = cc;
    const { device, mainWindow } = director.root;
    if (!camera?.enabledInHierarchy || camera.node.scene !== director.getScene()
        || !camera.camera?.scene || camera.camera.window !== mainWindow) {
        throw Error('Expected the active managed Camera');
    }
    const removals = [];
    try {
        for (const { event, enqueue } of passes) {
            removals.push(registerPass(camera.camera, event, enqueue));
        }
    } catch (error) {
        for (const remove of removals) remove();
        throw error;
    }
    stopCameraPasses();
    const node = camera.node, canvas = device.gl.canvas;
    const dispose = () => {
        if (active !== dispose) return;
        active = undefined;
        director.off(Director.EVENT_BEFORE_SCENE_LAUNCH, dispose);
        node.off(Node.EventType.NODE_DESTROYED, dispose);
        globalThis.removeEventListener('pagehide', dispose);
        canvas.removeEventListener('webglcontextlost', dispose);
        for (const remove of removals) remove();
        onRelease?.();
    };
    active = dispose;
    director.on(Director.EVENT_BEFORE_SCENE_LAUNCH, dispose);
    node.on(Node.EventType.NODE_DESTROYED, dispose);
    globalThis.addEventListener('pagehide', dispose);
    canvas.addEventListener('webglcontextlost', dispose);
    return dispose;
}
