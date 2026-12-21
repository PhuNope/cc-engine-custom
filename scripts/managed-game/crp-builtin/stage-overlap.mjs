import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stageGame } from '../stage.mjs';
import { STACK_PROFILE } from '../sprite-source.mjs';
import { spritePair } from './sprite-check.mjs';
import { opaqueEffect } from './opaque-effect.mjs';
import { stageOpaqueScene } from './opaque-scene.mjs';

export async function stageOverlap(root) {
    const { table, uuid, filter, writer, other } = await spritePair();
    for (const [owner, x] of [[table[2], -5], [other, 5]]) {
        owner._lpos.x = x;
        const size = table[owner._components[0].__id__]._contentSize;
        size.width = 9;
        size.height = 2;
    }
    const stripe = (event, layer) => ({
        name: event, enabled: true, event,
        settings: { filter: layer, writer: 0, stencil: 0, material: 1, color: [255, 60, 20, 255] },
    });
    table[0].renderObjectsV2 = [stripe('afterOpaque', writer), stripe('beforeOpaque', filter)];
    const assets = join(root, 'game'), scenePath = join(root, 'scene.json'), spritePath = join(root, 'sprite.rgba');
    await mkdir(root, { recursive: true });
    await mkdir(assets);
    await writeFile(scenePath, JSON.stringify(table));
    await writeFile(spritePath, Buffer.concat([Buffer.from(uuid), Buffer.from([0,0,0,1,0,0,0,1,80,100,240,128])]));
    await stageGame({ assets, scenePath, spritePath, profile: STACK_PROFILE, width: 640, height: 480 });

    // Keep diagnostic MeshRenderers and their effect outside the normal game inventory.
    const fixture = JSON.parse(await readFile(new URL('opaque.json', import.meta.url)));
    const effect = opaqueEffect();
    const data = stageOpaqueScene(table, fixture, effect).assets;
    await writeFile(join(root, 'check.json'), JSON.stringify({ ...data, effects: [effect] }));
    for (const file of ['overlap.html', 'overlap.mjs', 'opaque-runtime.mjs', 'serve.mjs', 'serve-overlap.mjs']) {
        await copyFile(new URL(file, import.meta.url), join(root, file));
    }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    await stageOverlap(resolve(process.argv[2]));
}
