import { viewerFiles } from './mesh-viewer.mjs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { serveFiles } from './serve.mjs';

export function frustumFiles(root, verify = false) {
    return viewerFiles(root, 'frustum', verify, ['wheel-zoom.mjs', 'drag-pan.mjs', 'move-selection.mjs', 'move-history.mjs', 'layout-export.mjs', 'numeric-move.mjs', 'gap-preview.mjs', 'snap-guide.mjs', 'marquee.mjs', 'picking.mjs', 'focus-selection.mjs']);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
    const { url } = await serveFiles(await frustumFiles(new URL('./assets/', import.meta.url)));
    console.log(url);
}
