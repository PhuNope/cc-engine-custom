// Standalone development check. Keep the normal managed inventory under game/
// untouched, and serve the test harness only from this separate package.
import assert from 'node:assert/strict';
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stageGame, CAMERA_PROFILE } from '../stage.mjs';
import { markerEffect } from './marker-effect.mjs';
import { opaqueEffect } from './opaque-effect.mjs';
import { stageOpaqueScene } from './opaque-scene.mjs';

const here = new URL('./', import.meta.url);
export async function stageManagedCheck(output, compiler) {
    await mkdir(output, { recursive: true });
    assert.deepEqual(await readdir(output), [], 'Expected empty managed check directory');
    const assets = join(output, 'game');
    await mkdir(assets);
    const scenePath = fileURLToPath(new URL('../fixtures/camera.scene.json', here));
    await stageGame({ scenePath, assets, profile: CAMERA_PROFILE, width: 640, height: 480 }, compiler);
    const fixture = JSON.parse(await readFile(new URL('opaque.json', here)));
    const opaque = opaqueEffect(), markers = markerEffect();
    const scene = JSON.parse(await readFile(scenePath));
    const data = stageOpaqueScene(scene, fixture, opaque).assets;
    data.markers = { effectName: markers.name, beforeOpaque: 0, afterOpaque: 1 };
    data.effects = [opaque, markers];
    await writeFile(join(output, 'check.json'), JSON.stringify(data));
    for (const file of ['managed.html', 'managed-check.mjs', 'serve.mjs', 'serve-managed.mjs',
        'preview.mjs', 'marker-runtime.mjs', 'opaque-runtime.mjs']) {
        await copyFile(new URL(file, here), join(output, file));
    }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    assert.equal(process.argv.length, 3, 'Pass a fresh managed check directory');
    await stageManagedCheck(resolve(process.argv[2]));
}
