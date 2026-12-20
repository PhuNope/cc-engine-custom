import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { serveFiles } from './serve.mjs';

export async function managedAssets(root) {
    const files = new Map();
    async function add(url, path) {
        const mime = path.endsWith('.html') ? 'text/html; charset=utf-8'
            : path.endsWith('.json') ? 'application/json'
            : path.endsWith('.bin') ? 'application/octet-stream' : 'text/javascript';
        files.set(url, { mime, bytes: await readFile(new URL(path, root)) });
    }
    await add('/', 'managed.html');
    for (const name of ['managed-check.mjs', 'check.json', 'preview.mjs', 'marker-runtime.mjs', 'opaque-runtime.mjs']) {
        await add('/' + name, name);
    }
    for (const name of ['game-entry.mjs', 'config.json', 'scene.json', 'camera-pipeline.mjs', 'engine/cc.js',
        'builtin.mjs', 'builtin-meta.json', 'builtin-runtime.mjs', 'effect-settings.bin', 'effects.json']) {
        await add('/' + name, 'game/' + name);
    }
    return files;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
    const { url } = await serveFiles(await managedAssets(new URL('./', import.meta.url)));
    console.log('Open ' + url + ' in a browser. Press Ctrl+C to stop.');
}
