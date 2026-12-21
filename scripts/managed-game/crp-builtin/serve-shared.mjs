import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { serveFiles } from './serve.mjs';

export async function sharedFiles(root, verify = false) {
    const files = new Map();
    for (const name of ['builtin-meta.json', 'builtin-runtime.mjs', 'builtin.mjs', 'camera-mesh.mjs',
        'camera-pipeline.mjs', 'config.json', 'effect-settings.bin', 'effects.json', 'engine/cc.js',
        'game-entry.mjs', 'scene.json']) {
        const mime = name.endsWith('.json') ? 'application/json'
            : name.endsWith('.bin') ? 'application/octet-stream' : 'text/javascript';
        files.set('/' + name, { mime, bytes: await readFile(new URL(name, root)) });
    }
    const html = await readFile(new URL('shared.html', import.meta.url), 'utf8');
    files.set('/', { mime: 'text/html; charset=utf-8',
        bytes: Buffer.from(verify ? html.replace('<html ', '<html data-verify ') : html) });
    files.set('/shared.mjs', { mime: 'text/javascript', bytes: await readFile(new URL('shared.mjs', import.meta.url)) });
    return files;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
    const { url } = await serveFiles(await sharedFiles(new URL('./assets/', import.meta.url)));
    console.log(url);
}
