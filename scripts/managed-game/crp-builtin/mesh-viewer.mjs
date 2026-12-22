import { readFile } from 'node:fs/promises';
import { meshFiles } from './serve.mjs';

export async function viewerFiles(root, name, verify = false, extras = []) {
    const files = await meshFiles(root);
    const html = await readFile(new URL(name + '.html', import.meta.url), 'utf8');
    files.set('/', { mime: 'text/html; charset=utf-8',
        bytes: Buffer.from(verify ? html.replace('<html ', '<html data-verify ') : html) });
    for (const file of [name + '.mjs', 'trace-draws.mjs', ...extras]) {
        files.set('/' + file, { mime: 'text/javascript', bytes: await readFile(new URL(file, import.meta.url)) });
    }
    return files;
}
