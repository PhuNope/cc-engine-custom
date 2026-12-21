import { read, registerEffects } from './builtin-runtime.mjs';
import { setCameraPasses, stopCameraPasses } from './camera-pipeline.mjs';
import { createSurface, steps, measure, checkStep } from './opaque-runtime.mjs';
import { markerCommands } from './marker-runtime.mjs';
import { displaySample } from './preview.mjs';

const status = document.getElementById('status');
const result = globalThis.managedCheck = { phase: 'loading', samples: [] };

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
    const { device, pipelineEvent } = director.root;
    const gl = device.gl;
    const scene = director.getScene();
    const a = scene.getComponentInChildren(cc.Camera);
    const data = JSON.parse(new TextDecoder().decode(await read('./check.json')));
    registerEffects(cc, data.effects);
    const { surface, geometry } = createSurface(cc, data);
    const node = new cc.Node('Overlap control');
    node.layer = a.node.layer;
    const renderer = node.addComponent(cc.MeshRenderer);
    renderer.mesh = geometry;
    renderer.setSharedMaterial(surface, 0);
    scene.addChild(node);

    // Camera B exists only in this developer check. Authored data still admits one Camera.
    a.orthoHeight *= Math.max(1, (4 / 3) * gl.drawingBufferHeight / gl.drawingBufferWidth);
    a.clearColor = new cc.Color(...steps[5].clear);
    const clone = cc.instantiate(a.node);
    const b = clone.getComponent(cc.Camera);
    b.enabled = false;
    scene.addChild(clone);
    const commands = markerCommands(cc, data.markers);
    const event = cc.PipelineEventType.RENDER_CAMERA_END;
    const rendered = [];
    const record = current => rendered.push(current);
    pipelineEvent.on(event, record);
    function sample(camera, step, title) {
        rendered.length = 0;
        return new Promise((resolve, reject) => {
            director.once(Director.EVENT_AFTER_RENDER, () => {
                try {
                    if (rendered.length !== 1 || rendered[0] !== camera.camera) throw Error('Unexpected Camera submission');
                    const frame = director.getTotalFrames();
                    const observation = measure(cc, camera, device, step);
                    checkStep(step, observation);
                    if (title) displaySample(frame, { ...step, label: title }, observation, gl.canvas);
                    result.samples.push({ camera: camera === a ? 'A' : 'B', frame, ...observation });
                    resolve();
                } catch (error) { reject(error); }
            });
        });
    }
    try {
        const [normal, reverse, clean] = steps.slice(5);
        let releasesA = 0, releasesB = 0;
        const releaseA = setCameraPasses(cc, a, commands.passes(false), () => { releasesA++; });
        // A partial edit must not replace A or add a duplicate marker.
        let rejected = false;
        try {
            setCameraPasses(cc, a, [commands.passes(true)[0], { event: 'unknown', enqueue() {} }]);
        } catch (error) {
            if (!String(error).includes('Unknown Builtin opaque event')) throw error;
            rejected = true;
        }
        if (!rejected) throw Error('Invalid pass list accepted');
        if (releasesA) throw Error('Rejected edit released the active stack');
        await sample(a, normal, 'Camera A');
        a.enabled = false;
        b.enabled = true;
        await sample(b, clean); // B cannot inherit A's registrations.
        setCameraPasses(cc, b, commands.passes(true), () => { releasesB++; });
        releaseA(); // A stale handle must leave B alone.
        if (releasesA !== 1 || releasesB) throw Error('Incorrect resource ownership after replacement');
        await sample(b, reverse, 'Camera B');
        b.enabled = false;
        a.enabled = true;
        await sample(a, clean, 'Trở lại A');
        a.enabled = false;
        b.enabled = true;
        stopCameraPasses();
        stopCameraPasses();
        if (releasesB !== 1) throw Error('Expected one release on stop');
        await sample(b, clean);
    } finally {
        stopCameraPasses();
        pipelineEvent.off(event, record);
        commands.dispose();
        clone.destroy();
        node.destroy();
        a.enabled = true;
        geometry.destroy();
        surface.destroy();
    }
    cc.game.pause();
    result.phase = 'verified';
    status.dataset.verified = 'true';
    status.textContent = 'Đã kiểm tra 5 frame · Hai Camera có thứ tự vẽ riêng · Đã gỡ các pass';
}

check().catch(error => {
    result.phase = 'failed';
    result.error = String(error.stack ?? error);
    status.textContent = String(error.message ?? error);
    console.error(error);
});
