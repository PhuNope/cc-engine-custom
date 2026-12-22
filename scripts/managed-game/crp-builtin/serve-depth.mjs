import { viewerFiles } from './mesh-viewer.mjs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { serveFiles } from './serve.mjs';

export function depthFiles(root, verify = false) {
    return viewerFiles(root, 'depth', verify);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
    const { url } = await serveFiles(await depthFiles(new URL('./assets/', import.meta.url)));
    console.log(url);
}
