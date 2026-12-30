import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { serveFiles } from './serve.mjs';
import { mixedVariant } from './mixed-cases.mjs';

const root = new URL('./assets/', import.meta.url);
const files = new Map();
const types = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html' };
for (const path of [
    'builtin-meta.json', 'builtin-runtime.mjs', 'builtin.mjs', 'camera-mesh.mjs', 'camera-pipeline.mjs',
    'camera-sprite.mjs', 'config.json', 'effect-settings.bin', 'effects.json', 'engine/cc.js',
    'game-entry.mjs', 'index.html', 'scene.json', 'sprite-events.mjs', 'sprite-layout.mjs',
    'sprite-resources.mjs', 'runtime-ui.mjs', 'sprite.rgba',
]) {
    files.set('/' + path, {
        mime: types[extname(path)] ?? 'application/octet-stream', bytes: await readFile(new URL(path, root)),
    });
}
// Distinct loopback origins keep the Engine singleton and absolute URLs isolated.
const links = {};
for (const mode of ['original', 'reverse', 'unmasked', 'base']) {
    const variant = new Map(files);
    const scene = files.get('/scene.json');
    variant.set('/scene.json', { ...scene, bytes: mixedVariant(scene.bytes, mode) });
    const { url } = await serveFiles(variant);
    links[mode] = url + 'index.html';
}
const html = await readFile(new URL('./mixed.html', import.meta.url), 'utf8');
const page = Buffer.from(html.replace('/*ORIGINS*/', JSON.stringify(links)));
const { url } = await serveFiles(new Map([['/', { mime: 'text/html; charset=utf-8', bytes: page }]]));
console.log(url);
