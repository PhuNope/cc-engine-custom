const status = document.getElementById('status');
const result = globalThis.builtinProbe = { phase: 'loading' };
function fail(error) {
    result.phase = 'failed';
    result.error = String(error?.stack ?? error);
    status.textContent = 'Builtin probe failed: ' + String(error?.message ?? error);
    console.error(error);
}
addEventListener('error', event => fail(event.error ?? event.message));
addEventListener('unhandledrejection', event => fail(event.reason));

async function read(path, digest) {
    const response = await fetch(path);
    if (!response.ok) throw Error('Unavailable: ' + path);
    const bytes = await response.arrayBuffer();
    if (digest) {
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        const actual = Array.from(hash, n => n.toString(16).padStart(2, '0')).join('');
        if (actual !== digest) throw Error('Mismatched Builtin artifact: ' + path);
    }
    return bytes;
}

async function register(cc, effects) {
    const builders = cc.rendering.customPipelineBuilderMap;
    const root = cc.director.root;
    if (cc.game.inited || builders.has('Builtin') || !root?.pipelineEvent || root.pipeline ||
        root.device.gfxAPI !== cc.gfx.API.WEBGL2) throw Error('Expected a fresh WebGL2 Root');
    const { registeredClasses } = await import('./builtin.mjs');
    const builder = builders.get('Builtin');
    if (!builder || typeof builder.setup !== 'function' || typeof builder.windowResize !== 'function'
        || cc.rendering.getCustomPipeline('Builtin') !== builder || builder === builders.get('Forward')) {
        throw Error('Builtin did not register a distinct real pipeline builder');
    }
    for (const { name, id } of registeredClasses) {
        const component = cc.js.getClassByName(name);
        if (!component || cc.js.getClassById(id) !== component || !(component.prototype instanceof cc.Component)) {
            throw Error('Cocos class/UUID registration mismatch: ' + name);
        }
    }
    result.classes = registeredClasses.map(c => c.name);
    for (const { name, uuid, shaders, techniques } of effects) {
        const asset = new cc.EffectAsset(name);
        Object.assign(asset, { _uuid: uuid, shaders, techniques });
        asset.onLoaded();
        if (cc.EffectAsset.get(name) !== asset) throw Error('Unregistered effect ' + name);
    }
}

function displaySample(frame, pixel) {
    const sample = document.getElementById('sample').content.cloneNode(true);
    sample.querySelector('.swatch').style.backgroundColor = 'rgb(' + pixel.slice(0, 3).join(',') + ')';
    sample.querySelector('b').textContent = 'Director frame ' + frame;
    sample.querySelector('span').textContent = pixel.join(', ');
    document.getElementById('frames').append(sample);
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
            const block = pass === 'copy-pass' ? 'CopyPassUBO' : 'Pipeline';
            const sampler = pass === 'copy-pass' ? 'outputResultMap' : 'inputTexture';
            if (gl.getUniformBlockIndex(linked, block) === gl.INVALID_INDEX || !gl.getUniformLocation(linked, sampler)) {
                throw Error('Missing active WebGL2 resources in ' + program);
            }
            programs.push(program);
        }
    }
    if (new Set(programs).size !== 3) throw Error('Incomplete Builtin program set');
    return programs;
}

function observeCamera(cc, asset) {
    const { director } = cc;
    const { device, pipelineEvent } = director.root;
    const gl = device.gl;
    const expected = [[51, 102, 153, 255], [200, 32, 16, 255]];
    const frames = [], observations = [];
    director.runSceneImmediate(asset);
    const camera = asset.scene.getComponentInChildren(cc.Camera);
    if (!camera || director.getScene() !== asset.scene) throw Error('Missing Camera');
    let rendered = null;
    const onCameraEnd = current => { rendered = current; };
    pipelineEvent.on(cc.PipelineEventType.RENDER_CAMERA_END, onCameraEnd);
    camera.clearColor = new cc.Color(...expected[0]);
    const observe = () => {
        try {
            const frame = director.getTotalFrames();
            if (rendered !== camera.camera || (frames.length && frame <= frames.at(-1))) throw Error('Missing Builtin Camera frame');
            rendered = null;
            const before = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
            const pixel = new Uint8Array(4);
            try {
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
                gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
            } finally {
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, before);
            }
            const target = expected[frames.length];
            if (gl.getError() !== gl.NO_ERROR || target.some((c, i) => Math.abs(pixel[i] - c) > 1)) {
                throw Error('Unexpected Builtin framebuffer [' + pixel + '], expected [' + target + ']');
            }
            displaySample(frame, pixel);
            observations.push([...pixel]);
            frames.push(frame);
            if (frames.length < expected.length) {
                camera.clearColor = new cc.Color(...expected[frames.length]);
                return;
            }
            if (!result.error) {
                Object.assign(result, { phase: 'verified', frames, observations });
                status.textContent = 'Verified · ' + result.programs.length + ' linked programs · ' + frames.length + ' Camera frames';
            }
        } catch (error) { fail(error); }
        pipelineEvent.off(cc.PipelineEventType.RENDER_CAMERA_END, onCameraEnd);
        director.off(cc.Director.EVENT_AFTER_RENDER, observe);
        cc.game.pause();
    };
    director.on(cc.Director.EVENT_AFTER_RENDER, observe);
}

try {
    const cc = await import('./engine/cc.js');
    const decode = bytes => JSON.parse(new TextDecoder().decode(bytes));
    const manifest = decode(await read('./manifest.json'));
    if (manifest.schemaVersion !== 2 || !manifest.layoutSha256 || !manifest.effectsSha256) throw Error('Missing Effect layout identity');
    const effects = decode(await read('./effects.json', manifest.effectsSha256));
    const layout = await read('./effect-settings.bin', manifest.layoutSha256);
    const scene = decode(await read('./scene.json'));
    const url = URL.createObjectURL(new Blob([layout]));
    cc.game.onPostSubsystemInitDelegate.add(() => register(cc, effects));
    try {
        await cc.game.init({ overrideSettings: {
            engine: { macros: { CUSTOM_PIPELINE_NAME: 'Builtin' } },
            rendering: { renderMode: 2, customPipeline: true, effectSettingsPath: url },
            screen: { frameRate: 60, designResolution: { width: 320, height: 240, policy: 2 } },
            splashScreen: { totalTime: 0 },
        } });
    } finally { URL.revokeObjectURL(url); }
    const root = cc.director.root;
    if (!cc.game.inited || !root.usesCustomPipeline || root.pipeline !== root.customPipeline ||
        cc.macro.CUSTOM_PIPELINE_NAME !== 'Builtin') throw Error('Builtin CRP did not start');
    result.programs = linkPrograms(cc, root.device, effects);
    const details = new cc.Details();
    const asset = cc.deserialize(scene, details, { reportMissingClass: () => { throw Error('Unknown fixture class'); } });
    if (!(asset instanceof cc.SceneAsset) || !asset.validate() || details.uuidList.length) throw Error('Invalid Camera fixture');
    Object.assign(result, { phase: 'rendering', pipeline: 'Builtin', backend: 'WebGL2' });
    cc.game.run(() => {
        try { observeCamera(cc, asset); } catch (error) { fail(error); }
    });
} catch (error) { fail(error); }
