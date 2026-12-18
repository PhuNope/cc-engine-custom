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
    gl.uniform4f(first.uniform('geometry[0]'), 2, 2, 0.5, 0.5);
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

test('Chromium reuses a linked Sprite program for A/B/A and releases it at pagehide', async t => {
    const root = await mkdtemp(join(tmpdir(), 'sprite-cache-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const load = name => readFile(new URL(name, import.meta.url), 'utf8');
    const moduleUrl = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
    const source = (await load('./camera-sprite.mjs')).replace('./sprite-layout.mjs', moduleUrl(await load('./sprite-layout.mjs')));
    const page = join(root, 'probe.html');
    await writeFile(page, `<!doctype html><body><script type="module">
        import * as api from "${moduleUrl(source)}";
        try { document.body.textContent = (${sample})(api); }
        catch (e) { document.body.textContent = String(e); }
        </script></body>`);
    const { stdout } = await promisify(execFile)(process.env.COCOS_TEST_CHROME, [
        '--headless', '--dump-dom', '--no-first-run', '--user-data-dir=' + join(root, 'profile'),
        '--disable-background-networking', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
        ...(process.env.COCOS_CHROMIUM_NO_SANDBOX === '1' ? ['--no-sandbox'] : []), pathToFileURL(page).href,
    ], { timeout: 45000 });
    assert.match(stdout.slice(0, 512), /<body>200,100,50,255\/100,50,25,255\/200,100,50,255<\/body>/);
});
