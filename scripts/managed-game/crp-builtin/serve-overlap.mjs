import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { serveFiles } from './serve.mjs';

export async function overlapAssets(root) {
    const files = new Map();
    for (const path of ['overlap.html', 'overlap.mjs', 'check.json', 'opaque-runtime.mjs',
        'game/game-entry.mjs', 'game/config.json', 'game/scene.json', 'game/camera-pipeline.mjs',
        'game/engine/cc.js', 'game/builtin.mjs', 'game/builtin-meta.json', 'game/builtin-runtime.mjs',
        'game/effect-settings.bin', 'game/effects.json', 'game/camera-sprite.mjs', 'game/sprite-layout.mjs',
        'game/sprite-resources.mjs', 'game/runtime-ui.mjs', 'game/sprite-events.mjs', 'game/sprite.rgba']) {
        const url = path === 'overlap.html' ? '/' : '/' + path.replace(/^game\//, '');
        const mime = path.endsWith('.html') ? 'text/html; charset=utf-8' : path.endsWith('.json')
            ? 'application/json' : path.endsWith('.js') || path.endsWith('.mjs') ? 'text/javascript' : 'application/octet-stream';
        files.set(url, { mime, bytes: await readFile(new URL(path, root)) });
    }
    return files;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
    const { url } = await serveFiles(await overlapAssets(new URL('./', import.meta.url)));
    console.log('Open ' + url + ' in a browser. Press Ctrl+C to stop.');
}
