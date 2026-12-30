import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Execute the staged modules on WebGL2 in an isolated page without a game host.
function sample({ acquireSpriteProgram, numericBindings }) {
    const gl = document.createElement('canvas').getContext('webgl2');
    const material = (uuid, gain) => ({
        uuid, source: 'vec4 frag(vec4 a, vec4 b) { return vec4(a.rgb * uGain, 1.0); }',
        uniforms: [{ name: 'uGain', type: 'float', value: gain }],
    });
    const a = material('a', 1), b = material('b', 0.5);
    const first = acquireSpriteProgram(gl, a), second = acquireSpriteProgram(gl, b);
    if (first.program !== second.program) throw Error('Duplicate link');
    gl.useProgram(first.program);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([200, 100, 50, 255]));
    gl.uniformMatrix4fv(first.uniform('clipFromLocal[0]'), false, [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
    gl.uniform4f(first.uniform('geometry[0]'), 2, 2, -1, -1);
    gl.uniform4f(first.uniform('uvBounds[0]'), 0, 1, 1, 0);
    gl.uniform4f(first.uniform('colors[0]'), 1, 1, 1, 1);
    gl.uniform1i(first.uniform('materialMode'), 3);
    const draw = (lease, project) => {
        numericBindings(gl, lease.program, project.uniforms, lease.uniform)();
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
        const pixel = new Uint8Array(4);
        gl.readPixels(1, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        return pixel.join(',');
    };
    const pixels = [draw(first, a), draw(second, b)];
    second.release();
    pixels.push(draw(first, a));
    first.release();
    gl.useProgram(null);
    window.dispatchEvent(new Event('pagehide'));
    if (gl.isProgram(first.program) || gl.getError() !== gl.NO_ERROR) throw Error('Program cleanup failed');
    return pixels.join('/');
}

async function checkPixels(t, probe, expected) {
    const root = await mkdtemp(join(tmpdir(), 'sprite-cache-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const load = name => readFile(new URL(name, import.meta.url), 'utf8');
    const moduleUrl = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
    const resourcesUrl = moduleUrl(await load('./sprite-resources.mjs'));
    const layout = (await load('./sprite-layout.mjs'))
        .replace('./sprite-events.mjs', moduleUrl(await load('./sprite-events.mjs')));
    const source = (await load('./camera-sprite.mjs'))
        .replace('./sprite-events.mjs', moduleUrl(await load('./sprite-events.mjs')))
        .replace('./sprite-layout.mjs', moduleUrl(layout))
        .replace('./sprite-resources.mjs', resourcesUrl)
        .replace('./runtime-ui.mjs', moduleUrl(await load('./runtime-ui.mjs')));
    const page = join(root, 'probe.html');
    await writeFile(page, `<!doctype html><body><script type="module">
        import * as api from "${moduleUrl(source)}";
        import * as resources from "${resourcesUrl}";
        try { document.body.textContent = (${probe})({ ...api, ...resources }); }
        catch (e) { document.body.textContent = String(e); }
        </script></body>`);
    const { stdout } = await promisify(execFile)(process.env.COCOS_TEST_CHROME, [
        '--headless', '--dump-dom', '--no-first-run', '--user-data-dir=' + join(root, 'profile'),
        '--disable-background-networking', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
        ...(process.env.COCOS_CHROMIUM_NO_SANDBOX === '1' ? ['--no-sandbox'] : []), pathToFileURL(page).href,
    ], { timeout: 45000 });
    assert.ok(stdout.includes('<body>' + expected + '</body>'), stdout.slice(0, 512));
}

test('Chromium reuses a linked Sprite program for A/B/A and releases it at pagehide', t =>
    checkPixels(t, sample, '200,100,50,255/100,50,25,255/200,100,50,255'));

// Minimal Cocos component adapters. Use the production packet decoder,
// install callback, sorting, GL state scopes and real WebGL2 draw calls.
function ordered({ prepareSprite }) {
    const gl = document.createElement('canvas').getContext('webgl2', { stencil: true });
    const uuid = '00000000-0000-0000-0000-000000000001';
    const packet = new Uint8Array([...new TextEncoder().encode(uuid), 0,0,0,1,0,0,0,1, 10,20,30,255]);
    let render;
    const cc = {
        gfx: { API: { WEBGL2: 1 } }, rendering: { QueueHint: { BLEND: 1 } },
        director: { root: { device: { gl, gfxAPI: 1 } } },
        Mat4: class {
            static multiply() {}
            static toArray(target, _, offset) { target.set([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1], offset); }
        },
        Texture2D: class {
            reset() { this.handle = gl.createTexture(); }
            uploadData(bytes) {
                gl.bindTexture(gl.TEXTURE_2D, this.handle);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
            }
            destroy() { gl.deleteTexture(this.handle); }
        },
        SpriteFrame: class {
            getGFXTexture() { return { gpuTexture: { glTexture: this.texture.handle } }; }
            destroy() {}
        },
        Details: class {}, Sprite: class { get spriteFrame() { return this._spriteFrame; } },
        deserialize(_, details) {
            const sprite = new this.Sprite();
            sprite.color = { r: 255, g: 255, b: 255, a: 255 };
            Object.assign(details, { uuidList: [uuid], uuidObjList: [sprite], uuidPropList: ['_spriteFrame'] });
            return sprite;
        },
    };
    const scene = {
        getComponentInChildren: () => ({ camera: {}, enabledInHierarchy: true, visibility: 1 }),
        children: [{ activeInHierarchy: true, layer: 1,
            getComponent: () => ({ width: 2, height: 2, anchorX: 0.5, anchorY: 0.5 }) }],
    };
    const draw = (renderObjectsV2, project) => {
        const table = [{ renderObjectsV2 }, { _children: [{ __id__: 2 }] },
            { _layer: 1, _components: [{ __id__: 3 }] }, { __type__: 'cc.Sprite', _spriteFrame: { __uuid__: uuid } }];
        const dispose = prepareSprite(cc, table, packet.buffer, project)(scene, (_, camera, passes) => {
            const commands = [];
            for (const pass of passes) {
                if (pass.event !== 'afterOpaque') throw Error('Unexpected Sprite slot');
                pass.enqueue({ addQueue: () => ({ addWebGL2Command: draw => commands.push(draw) }) });
            }
            render = () => commands.forEach(draw => draw());
            return () => { render = null; };
        });
        render();
        const pixel = new Uint8Array(4);
        gl.readPixels(1, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        dispose();
        if (render || gl.getError() !== gl.NO_ERROR) throw Error('Stack cleanup failed');
        return pixel.join(',');
    };
    const solid = (color, writer = 1) => ({ name: 'solid', enabled: true, event: 'afterTransparent',
        settings: { color, filter: 1, writer, material: 1, stencil: 1 } });
    const red = solid([255,0,0,255]), green = solid([0,255,0,255]);
    const before = { ...red, event: 'beforeTransparent' };
    const project = { uuid, passIndex: 0, color: [0,0,255,255],
        source: 'vec4 frag(vec4 source, vec4 color) { return color; }' };
    const blue = { ...green, settings: { ...green.settings, material: 3, materialUuid: uuid, passIndex: 0 } };
    const yellow = { ...blue, settings: { ...blue.settings, passIndex: 1 } };
    const second = { ...project, passIndex: 1, color: [255,255,0,255] };
    const other = { ...second, uuid: '00000000-0000-0000-0000-000000000002' };
    const otherFeature = { ...yellow, settings: { ...yellow.settings, materialUuid: other.uuid } };
    const sampled = { ...other, samplers: [{ name: 'detailTexture', uuid }],
        uniforms: [{ name: 'uGain', type: 'float', value: 2 }],
        source: 'vec4 frag(vec4 src, vec4 color) { return vec4(texture(detailTexture, uv).rgb * uGain, 1.0); }' };
    return [draw([red, green]), draw([green, red]), draw([green, before]), draw([before]),
        draw([red, solid([0,0,255,255], 0)]), draw([blue, red, blue], project),
        draw([blue, green], project), draw([blue, yellow], [project, second]),
        draw([blue, yellow, blue], [project, second]),
        draw([blue, { ...otherFeature, event: 'beforeTransparent' }], [project, other]),
        draw([blue, otherFeature], [project, other]),
        draw([blue, otherFeature], [project, sampled]),
        draw([blue, otherFeature, blue], [project, sampled])].join('/');
}

test('Chromium draws ordered features, isolates stencil and respects the base boundary', t =>
    checkPixels(t, ordered, [
        '0,255,0,255', '255,0,0,255', '0,255,0,255', '10,20,30,255', '255,0,0,255',
        '0,0,255,255', '0,255,0,255', '255,255,0,255', '0,0,255,255', '0,0,255,255',
        '255,255,0,255', '20,40,60,255', '0,0,255,255',
    ].join('/')));

function targetResources({ assertSpriteTarget, withSpriteState }) {
    const context = stencil => document.createElement('canvas').getContext('webgl2', { stencil, depth: false });
    const masked = { color: 'rgb8+', stencilBits: 1 }, unmasked = { color: 'rgb8+', stencilBits: 0 };
    const noStencil = context(false);
    const complete = noStencil.createFramebuffer();
    noStencil.bindFramebuffer(noStencil.DRAW_FRAMEBUFFER, complete);
    noStencil.colorMask(false, true, false, true);
    noStencil.enable(noStencil.DEPTH_TEST);
    let rejected = false;
    try {
        withSpriteState(noStencil, () => assertSpriteTarget(noStencil, masked));
    } catch (error) {
        rejected = /requires stencil/.test(error.message);
    }
    if (!rejected || noStencil.getParameter(noStencil.DRAW_FRAMEBUFFER_BINDING) !== complete
        || noStencil.getParameter(noStencil.COLOR_WRITEMASK).join() !== 'false,true,false,true'
        || !noStencil.isEnabled(noStencil.DEPTH_TEST)) throw Error('Target rejection failed to restore GL state');
    withSpriteState(noStencil, () => assertSpriteTarget(noStencil, unmasked));
    const withStencil = context(true);
    withSpriteState(withStencil, () => assertSpriteTarget(withStencil, masked));
    if (noStencil.getError() || withStencil.getError()) throw Error('Target capability probe caused a WebGL error');
    return 'COLOR_AND_STENCIL_OK';
}

test('Chromium rejects an unavailable stencil attachment and restores bindings before Play', t =>
    checkPixels(t, targetResources, 'COLOR_AND_STENCIL_OK'));
