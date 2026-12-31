// Explicit local host tool. Does not execute source, invoke the compiler or
// write project files. Manifest paths resolve inside its own trusted directory.
import { realpath } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { planManagedScenes, MAX_SCENE_BYTES, MAX_TOTAL_SCENE_BYTES } from './managed-scene-feature-plan.mjs';

import { readBounded } from './bounded-input.mjs';

const inside = (root, candidate) => {
    const rel = relative(root, candidate);
    return rel && rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel);
};

async function run(path) {
    const manifest = resolve(path), folder = await realpath(dirname(manifest));
    const canonicalManifest = await realpath(manifest);
    if (!inside(folder, canonicalManifest)) throw Error('Manifest path outside manifest directory');
    const request = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readBounded(manifest, 128 * 1024, canonicalManifest)));
    if (!Array.isArray(request?.scenes) || request.scenes.length < 1 || request.scenes.length > 64) {
        throw Error('Invalid scene manifest');
    }
    const scenes = [];
    let total = 0;
    for (const entry of request.scenes) {
        if (!entry || Array.isArray(entry) || Object.keys(entry).length !== 3 ||
            !['id', 'profile', 'scene'].every(key => Object.hasOwn(entry, key)) ||
            typeof entry.scene !== 'string' || !/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(entry.scene) ||
            entry.scene.split('/').some(part => part === '.' || part === '..')) throw Error('Invalid relative scene path');
        const candidate = resolve(folder, entry.scene);
        const canonical = await realpath(candidate);
        if (!inside(folder, canonical)) throw Error('Scene path outside manifest directory');
        // Do not accept a final symlink; parent links must still resolve within
        // the manifest directory. The caller owns that local directory.
        const bytes = await readBounded(candidate, Math.min(MAX_SCENE_BYTES, MAX_TOTAL_SCENE_BYTES - total), canonical);
        total += bytes.length;
        scenes.push({ id: entry.id, profile: entry.profile, bytes });
    }
    return planManagedScenes({ ...request, scenes });
}

if (process.argv.length !== 3) {
    console.error('Usage: node scripts/feature-clipping/plan-managed-scenes-cli.mjs <request.json>');
    process.exitCode = 1;
} else {
    try {
        const result = await run(process.argv[2]);
        process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    } catch (error) {
        console.error('Managed feature plan failed: ' + error.message);
        process.exitCode = 1;
    }
}
