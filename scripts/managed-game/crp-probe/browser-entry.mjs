import * as cc from '/engine/cc.js';

const name = 'ManagedCameraClearProbe';
const expected = [[51, 102, 153, 255], [200, 32, 16, 255]];
const result = { phase: 'initialization' };
globalThis.crpCameraProbe = result;
const show = text => { document.getElementById('probe-status').textContent = text; };
const fail = error => {
    result.error = String(error?.stack ?? error);
    show('CRP probe failed: ' + String(error?.message ?? error));
};
addEventListener('error', event => fail(event.error ?? event.message));
addEventListener('unhandledrejection', event => fail(event.reason));
const read = async url => {
    const response = await fetch(url);
    if (!response.ok) throw Error('CRP probe input unavailable: ' + url);
    return response;
};

try {
    let scheduled = 0;
    cc.rendering.setCustomPipeline(name, {
        windowResize(pipeline, window, _camera, width, height) {
            pipeline.addRenderWindow(window.colorName, cc.gfx.Format.BGRA8, width, height, window);
        },
        setup(cameras, pipeline) {
            for (const camera of cameras) {
                const window = camera.window;
                const pass = pipeline.addRenderPass(window.width, window.height);
                pass.name = 'Probe camera color clear';
                pass.addRenderTarget(window.colorName, cc.gfx.LoadOp.CLEAR, cc.gfx.StoreOp.STORE, camera.clearColor);
                // A presentable output needs a scene in the graph. This fixture
                // contains no drawables and NON_BUILTIN skips camera shader UBOs.
                pass.addQueue(cc.rendering.QueueHint.NONE).addScene(camera, cc.rendering.SceneFlags.NON_BUILTIN);
                scheduled++;
            }
        },
    });
    await cc.game.init({ overrideSettings: {
        engine: { macros: { CUSTOM_PIPELINE_NAME: name } },
        rendering: { renderMode: 2, customPipeline: true, effectSettingsPath: '/effect-settings.bin' },
        screen: { frameRate: 60, designResolution: { width: 320, height: 240, policy: 2 } },
        splashScreen: { totalTime: 0 },
    } });
    const root = cc.director.root;
    if (!cc.game.inited || !root?.usesCustomPipeline || root.pipeline !== root.customPipeline ||
        root.device.gfxAPI !== cc.gfx.API.WEBGL2 || cc.macro.CUSTOM_PIPELINE_NAME !== name) {
        throw Error('Explicit WebGL2 CRP did not initialize');
    }
    const details = new cc.Details();
    const asset = cc.deserialize(await (await read('/scene.json')).json(), details,
        { reportMissingClass: () => { throw Error('Unknown CRP probe scene class'); } });
    if (!(asset instanceof cc.SceneAsset) || !asset.validate() || details.uuidList.length) {
        throw Error('CRP probe needs the asset-free Camera fixture');
    }
    result.phase = 'awaiting Camera';
    cc.game.run(() => {
        try {
            cc.director.runSceneImmediate(asset);
            const camera = asset.scene.getComponentInChildren(cc.Camera);
            if (!camera || cc.director.getScene() !== asset.scene) throw Error('CRP probe Camera did not start');
            const gl = root.device.gl;
            const observations = [];
            const frames = [];
            camera.clearColor = new cc.Color(...expected[0]);
            const observe = () => {
                try {
                    const frame = cc.director.getTotalFrames();
                    if (frames.length && frame <= frames.at(-1)) return;
                    if (scheduled <= frames.length) throw Error('No scheduled CRP clear for Director frame');
                    const before = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
                    const pixel = new Uint8Array(4);
                    try {
                        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
                        gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1,
                            1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
                    } finally {
                        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, before);
                    }
                    const target = expected[frames.length];
                    if (target.some((channel, i) => Math.abs(channel - pixel[i]) > 1)) {
                        throw Error(`Unexpected CRP pixel [${pixel}] expected [${target}]`);
                    }
                    frames.push(frame);
                    observations.push([...pixel]);
                    if (frames.length === 1) {
                        camera.clearColor = new cc.Color(...expected[1]);
                    } else {
                        cc.director.off(cc.Director.EVENT_AFTER_RENDER, observe);
                        Object.assign(result, { phase: 'verified', pipeline: name, frames, scheduled, observations });
                        show('WebGL2 CRP verified · RGBA ' + observations.map(p => p.join(',')).join(' → '));
                        cc.game.pause();
                    }
                } catch (error) {
                    cc.director.off(cc.Director.EVENT_AFTER_RENDER, observe);
                    fail(error);
                    cc.game.pause();
                }
            };
            cc.director.on(cc.Director.EVENT_AFTER_RENDER, observe);
        } catch (error) { fail(error); }
    });
} catch (error) { fail(error); }
