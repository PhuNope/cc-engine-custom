import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const routes = new Map([
    ['/', ['index.html', 'text/html; charset=utf-8']],
    ['/effects.json', ['effects.json', 'application/json']],
    ['/scene.json', ['scene.json', 'application/json']],
    ['/assets.json', ['assets.json', 'application/json']],
    ['/effect-settings.bin', ['effect-settings.bin', 'application/octet-stream']],
    ['/preview.mjs', ['preview.mjs', 'text/javascript']],
    ['/probe.mjs', ['probe.mjs', 'text/javascript']],
    ['/marker-runtime.mjs', ['marker-runtime.mjs', 'text/javascript']],
    ['/opaque-runtime.mjs', ['opaque-runtime.mjs', 'text/javascript']],
    ['/builtin-runtime.mjs', ['builtin-runtime.mjs', 'text/javascript']],
    ['/builtin.mjs', ['builtin.mjs', 'text/javascript']],
    ['/engine/cc.js', ['engine/cc.js', 'text/javascript']],
    ['/manifest.json', ['manifest.json', 'application/json']],
]);

export async function readAssets(root) {
    return new Map(await Promise.all([...routes].map(async ([url, [path, type]]) => [
        url, { bytes: await readFile(new URL(path, root)), mime: type },
    ])));
}

// Serve only the managed Camera resources needed by the two mesh checks.
export async function meshFiles(root) {
    const files = new Map();
    for (const name of ['builtin-meta.json', 'builtin-runtime.mjs', 'builtin.mjs', 'camera-mesh.mjs',
        'camera-pipeline.mjs', 'config.json', 'effect-settings.bin', 'effects.json', 'engine/cc.js',
        'game-entry.mjs', 'scene.json']) {
        const mime = name.endsWith('.json') ? 'application/json'
            : name.endsWith('.bin') ? 'application/octet-stream' : 'text/javascript';
        files.set('/' + name, { mime, bytes: await readFile(new URL(name, root)) });
    }
    return files;
}

export async function serveBuiltinProbe(root, port = 0) {
    return serveFiles(await readAssets(root), port);
}

export async function serveFiles(files, port = 0) {
    const server = createServer((request, response) => {
        const host = '127.0.0.1:' + server.address().port;
        const asset = request.method === 'GET' && request.headers.host === host ? files.get(request.url) : null;
        if (!asset) { response.writeHead(404).end(); return; }
        response.writeHead(200, { 'content-type': asset.mime, 'content-length': asset.bytes.length,
            'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
        response.end(asset.bytes);
    });
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', resolve);
    });
    return { url: 'http://127.0.0.1:' + server.address().port + '/', server };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
    const { url } = await serveBuiltinProbe(new URL('./', import.meta.url));
    console.log('Open ' + url + ' in a browser. Press Ctrl+C to stop.');
}
