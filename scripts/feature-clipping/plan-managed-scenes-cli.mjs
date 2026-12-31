// Explicit local host tool. Does not execute source, invoke the compiler or
// write project files. Manifest paths resolve inside its own trusted directory.
import { open, lstat, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { planManagedScenes, MAX_SCENE_BYTES, MAX_TOTAL_SCENE_BYTES } from './managed-scene-feature-plan.mjs';

async function readBounded(path, max) {
    const before = await lstat(path);
    if (!before.isFile() || before.size < 1 || before.size > max) throw Error('Invalid file type or byte budget: ' + basename(path));
    const handle = await open(path, 'r');
    try {
        const opened = await handle.stat();
        if (!opened.isFile() || opened.size !== before.size ||
            opened.dev !== before.dev || opened.ino !== before.ino) {
            throw Error('Input changed before reading: ' + basename(path));
        }
        const buffer = Buffer.alloc(opened.size + 1);
        let offset = 0;
        while (offset < buffer.length) {
            const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, null);
            if (!bytesRead) break;
            offset += bytesRead;
        }
        const after = await handle.stat();
        if (offset !== opened.size || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs ||
            after.ctimeMs !== opened.ctimeMs) throw Error('Input changed during read: ' + basename(path));
        return buffer.subarray(0, offset);
    } finally {
        await handle.close();
    }
}

const inside = (root, candidate) => {
    const rel = relative(root, candidate);
    return rel && rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel);
};

async function run(path) {
    const manifest = resolve(path), folder = await realpath(dirname(manifest));
    const request = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readBounded(manifest, 128 * 1024)));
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
        const bytes = await readBounded(candidate, Math.min(MAX_SCENE_BYTES, MAX_TOTAL_SCENE_BYTES - total));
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
