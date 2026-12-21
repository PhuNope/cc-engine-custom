import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { meshFiles, serveFiles } from './serve.mjs';

export async function sharedFiles(root, verify = false) {
    const files = await meshFiles(root);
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
