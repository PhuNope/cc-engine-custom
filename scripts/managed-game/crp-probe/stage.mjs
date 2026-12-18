// Explicit developer qualification. Do not route authored games here.
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { clearProbeLayout } from './layout.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const require = createRequire(join(root, 'package.json'));
export const CRP_CLEAR_FEATURES = Object.freeze(['base', '2d', 'ui', 'custom-pipeline', 'gfx-webgl2']);

async function compile(options) {
    return require('@cocos/ccbuild').buildEngine(options);
}

export async function stageCrpCameraProbe(output, compiler = compile) {
    assert.equal((await readdir(output)).length, 0, 'CRP probe requires an empty output directory');
    const engine = join(output, 'engine');
    await mkdir(engine);
    const result = await compiler({ engine: root, out: engine, moduleFormat: 'esm', mode: 'BUILD',
        platform: 'HTML5', features: [...CRP_CLEAR_FEATURES], split: false, compress: false, sourceMap: false });
    assert.ok(result && !result.hasCriticalWarns, 'CRP probe Engine compile failed');
    assert.equal(result.exports?.cc, 'cc.js', 'Unexpected CRP probe entry');
    assert.deepEqual(Object.keys(result.chunkAliases ?? {}), [], 'CRP probe expects a single Engine module');
    assert.deepEqual(await readdir(engine), ['cc.js'], 'Unexpected CRP probe Engine inventory');
    assert.ok((await readFile(join(engine, 'cc.js'))).length, 'Missing CRP Engine module');
    const html = '<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer">'
        + '<pre id="probe-status" style="position:fixed;bottom:0;left:0;z-index:10;padding:12px;background:#111;color:#fff">Loading CRP Camera…</pre>'
        + '<div id="GameDiv"><div id="Cocos3dGameContainer"><canvas id="GameCanvas" width="320" height="240">'
        + '</canvas></div></div><script type="module" src="/probe.mjs"></script>';
    await writeFile(join(output, 'index.html'), html, { flag: 'wx' });
    await copyFile(join(here, 'browser-entry.mjs'), join(output, 'probe.mjs'));
    await copyFile(join(here, '../fixtures/camera.scene.json'), join(output, 'scene.json'));
    await writeFile(join(output, 'effect-settings.bin'), clearProbeLayout(), { flag: 'wx' });
}
