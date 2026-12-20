import { displaySample } from './preview.mjs';
import { read, initBuiltin } from './builtin-runtime.mjs';
import { createMarkers } from './marker-runtime.mjs';
import { bindOpaqueAssets, steps, applyStep, measure, checkStep } from './opaque-runtime.mjs';
const status = document.getElementById('status');
const result = globalThis.builtinProbe = { phase: 'loading' };
function fail(error) {
    result.phase = 'failed';
    result.error = String(error?.stack ?? error);
    delete status.dataset.verified;
    status.textContent = 'Lỗi Builtin · ' + String(error?.message ?? error);
    console.error(error);
}
addEventListener('error', event => fail(event.error ?? event.message));
addEventListener('unhandledrejection', event => fail(event.reason));

function validateResources(gl, linked, pass, program) {
    const hasBlock = name => gl.getUniformBlockIndex(linked, name) !== gl.INVALID_INDEX;
    if (!pass) {
        if (!hasBlock('CCCamera')) throw Error('Missing Camera transform in ' + program);
        if (program.startsWith('probe/opaque-vertex-color|') && !hasBlock('CCLocal')) {
            throw Error('Missing object transform in ' + program);
        }
        return;
    }
    const [block, sampler] = pass === 'copy-pass' ? ['CopyPassUBO', 'outputResultMap'] : ['Pipeline', 'inputTexture'];
    if (!hasBlock(block) || !gl.getUniformLocation(linked, sampler)) throw Error('Missing active WebGL2 resources in ' + program);
}

function linkPrograms(cc, device, effects) {
    const gl = device.gl;
    const programs = [];
    for (const effect of effects) {
        for (const { pass, program } of effect.techniques[0].passes) {
            const phase = cc.rendering.getPhaseID(cc.rendering.getPassID(pass), 'default');
            const variant = cc.rendering.programLib.getProgramVariant(device, phase, program, {});
            const linked = variant?.shader.gpuShader.glProgram;
            if (!linked || !gl.getProgramParameter(linked, gl.LINK_STATUS)) throw Error('Could not link ' + program);
            validateResources(gl, linked, pass, program);
            programs.push(program);
        }
    }
    if (new Set(programs).size !== 6) throw Error('Incomplete Builtin program set');
    return programs;
}

function observeCamera(cc, asset, renderer, config, addBuiltinOpaquePass) {
    const { director } = cc;
    const { device, pipelineEvent } = director.root;
    const gl = device.gl;

    const frames = [], observations = [];
    director.runSceneImmediate(asset);
    const camera = asset.scene.getComponentInChildren(cc.Camera);
    if (!camera || director.getScene() !== asset.scene) throw Error('Missing Camera');
    // Keep the authored 4:3 composition visible on portrait and ultrawide displays.
    camera.orthoHeight *= Math.max(1, (4 / 3) * gl.drawingBufferHeight / gl.drawingBufferWidth);
    const markers = createMarkers(cc, camera.camera, config, addBuiltinOpaquePass);
    let rendered = null;
    const onCameraEnd = current => { rendered = current; };
    pipelineEvent.on(cc.PipelineEventType.RENDER_CAMERA_END, onCameraEnd);
    applyStep(cc, camera, renderer, steps[0], markers);
    const observe = () => {
        try {
            const frame = director.getTotalFrames();
            if (rendered !== camera.camera || (frames.length && frame <= frames.at(-1))) throw Error('Missing Builtin Camera frame');
            rendered = null;
            const step = steps[frames.length];
            const observation = measure(cc, camera, device, step);
            if (step.clearOnly) markers.checkClearFrame(frames.length);
            checkStep(step, observation);
            displaySample(frame, step, observation, gl.canvas);
            observations.push(observation);
            frames.push(frame);
            if (frames.length < steps.length) {
                applyStep(cc, camera, renderer, steps[frames.length], markers);
                return;
            }
            if (!result.error) {
                Object.assign(result, { phase: 'verified', frames, observations });
                status.textContent = 'Đã xác minh ' + frames.length + ' frame · ' + result.programs.length + ' chương trình shader';
                status.dataset.verified = 'true';
            }
        } catch (error) { fail(error); }
        pipelineEvent.off(cc.PipelineEventType.RENDER_CAMERA_END, onCameraEnd);
        director.off(cc.Director.EVENT_AFTER_RENDER, observe);
        markers.dispose();
        cc.game.pause();
    };
    director.on(cc.Director.EVENT_AFTER_RENDER, observe);
}

try {
    const cc = await import('./engine/cc.js');
    const decode = bytes => JSON.parse(new TextDecoder().decode(bytes));
    const manifest = decode(await read('./manifest.json'));
    const digests = [manifest.assetsSha256, manifest.sceneSha256, manifest.layoutSha256, manifest.effectsSha256];
    if (manifest.schemaVersion !== 4 || digests.some(value => !/^[a-f0-9]{64}$/.test(value))) {
        throw Error('Missing Builtin artifact identity');
    }
    const effects = decode(await read('./effects.json', manifest.effectsSha256));
    const layout = await read('./effect-settings.bin', manifest.layoutSha256);
    const scene = decode(await read('./scene.json', manifest.sceneSha256));
    const assets = decode(await read('./assets.json', manifest.assetsSha256));
    result.classes = await initBuiltin(cc, { width: 320, height: 240 }, effects, layout);
    const root = cc.director.root;
    result.programs = linkPrograms(cc, root.device, effects);
    const details = new cc.Details();
    const asset = cc.deserialize(scene, details, { reportMissingClass: () => { throw Error('Unknown fixture class'); } });
    if (!(asset instanceof cc.SceneAsset) || !asset.validate()) throw Error('Invalid Camera fixture');
    const renderer = bindOpaqueAssets(cc, asset, details, assets);
    Object.assign(result, { phase: 'rendering', pipeline: 'Builtin', backend: 'WebGL2' });
    const { addBuiltinOpaquePass } = await import('./builtin.mjs');
    cc.game.run(() => {
        try { observeCamera(cc, asset, renderer, assets.markers, addBuiltinOpaquePass); } catch (error) { fail(error); }
    });
} catch (error) { fail(error); }
