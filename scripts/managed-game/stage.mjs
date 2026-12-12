// Explicit managed game producer, distinct from physics-only diagnostics.
// First profile: component-free native scene, no scripts/external assets,
// physics or project-driven compiler flags. No receipt/boot claim here.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, relative, sep } from 'node:path';
import { lstat, readdir, mkdir, open, writeFile, readFile } from 'node:fs/promises';
const here = dirname(fileURLToPath(import.meta.url));
const engine = resolve(here, '../..');
const require = createRequire(resolve(engine, 'package.json'));
const MAX_SCENE = 1024 * 1024;
const PROFILE = 'managed-game-webgl-scene-v1';
const FEATURES = Object.freeze(['base', '2d', 'ui', 'gfx-webgl', 'legacy-pipeline']);
const TYPES = new Set(['cc.SceneAsset','cc.Scene','cc.Node','cc.SceneGlobals','cc.AmbientInfo',
    'cc.ShadowsInfo','cc.SkyboxInfo','cc.FogInfo','cc.OctreeInfo','cc.SkinInfo',
    'cc.Vec2','cc.Vec3','cc.Vec4','cc.Quat','cc.Color']);
function check(condition, message) { if (!condition) throw new Error(message); }

export function validateScene(bytes) {
    check(bytes.length > 0 && bytes.length <= MAX_SCENE, 'Invalid native scene byte budget');
    const table = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    check(Array.isArray(table) && table.length >= 2 && table.length <= 8192
        && table[0]?.__type__ === 'cc.SceneAsset' && table[0]?.scene?.__id__ === 1
        && table[1]?.__type__ === 'cc.Scene', 'Expected native SceneAsset table');
    function visit(value, depth = 0) {
        check(depth <= 64, 'Scene nesting exceeds budget');
        if (!value || typeof value !== 'object') return;
        if (Array.isArray(value)) { for (const item of value) visit(item, depth + 1); return; }
        if (Object.hasOwn(value, '__type__')) check(TYPES.has(value.__type__), 'Unsupported scene class for component-free profile');
        check(!Object.hasOwn(value, '__uuid__'), 'External asset dependency unsupported');
        if (Object.hasOwn(value, '__id__')) check(Number.isInteger(value.__id__) && value.__id__ >= 0
            && value.__id__ < table.length, 'Invalid scene table reference');
        if (Object.hasOwn(value, '_components')) check(Array.isArray(value._components)
            && value._components.length === 0, 'Components unsupported by this profile');
        if (Object.hasOwn(value, '_prefab')) check(value._prefab === null, 'Prefab link unsupported');
        for (const child of Object.values(value)) visit(child, depth + 1);
    }
    for (const item of table) {
        check(item && typeof item === 'object' && TYPES.has(item.__type__), 'Unsupported scene table record');
        visit(item);
    }
}
async function readScene(path) {
    const info = await lstat(path);
    check(info.isFile() && info.size > 0 && info.size <= MAX_SCENE, 'Invalid native scene file');
    const handle = await open(path, 'r');
    try {
        const buffer = Buffer.alloc(MAX_SCENE + 1);
        let offset = 0;
        while (offset < buffer.length) {
            const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, null);
            if (!bytesRead) break;
            offset += bytesRead;
        }
        const bytes = buffer.subarray(0, offset);
        validateScene(bytes);
        return bytes;
    } finally { await handle.close(); }
}
function portableName(name) {
    return /^[a-z0-9_-][a-z0-9_.-]*$/.test(name) && !name.endsWith('.')
        && !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/.test(name);
}
function modulePath(name) {
    check(typeof name === 'string', 'Missing compiler module path');
    const clean = name.replace(/^\.\//, '');
    check(clean.length <= 233 && clean.split('/').every(portableName), 'Nonportable compiled module path');
    return clean;
}
async function verifyCompilerOutput(root) {
    const names = new Set();
    let total = 0, entries = 0;
    async function walk(dir, depth) {
        check(depth <= 15 && (await lstat(dir)).isDirectory(), 'Invalid compiler directory');
        const children = await readdir(dir);
        check(children.length > 0, 'Empty compiler directory');
        for (const name of children) {
            check(++entries <= 8180 && portableName(name), 'Invalid compiler inventory');
            const file = resolve(dir, name), rel = relative(root, file).split(sep).join('/');
            check(rel.length <= 233, 'Compiler path budget');
            const info = await lstat(file);
            if (info.isDirectory()) { await walk(file, depth + 1); continue; }
            check(info.isFile() && info.size <= 32 * 1024 * 1024, 'Invalid compiler file');
            total += info.size;
            check(total <= 120 * 1024 * 1024 && names.size < 4080, 'Compiler output budget');
            names.add(rel);
        }
    }
    await walk(root, 0);
    return names;
}
function dimension(value) {
    check(Number.isInteger(value) && value >= 1 && value <= 4096, 'Invalid game design dimension');
    return value;
}
async function compile(options) {
    const { buildEngine } = require('@cocos/ccbuild');
    return buildEngine(options);
}
export async function stageGame({ scenePath, assets, width, height }, compiler = compile) {
    width = dimension(width); height = dimension(height);
    const scene = await readScene(scenePath);
    check((await lstat(assets)).isDirectory() && (await readdir(assets)).length === 0,
        'Game producer requires a fresh empty assets directory');
    const out = resolve(assets, 'engine');
    await mkdir(out);
    const result = await compiler({ engine, out, moduleFormat: 'esm', mode: 'BUILD', platform: 'HTML5',
        features: [...FEATURES], split: false, compress: false, sourceMap: false });
    check(result && !result.hasCriticalWarns, 'Engine compile critical warnings');
    const inventory = await verifyCompilerOutput(out);
    const url = (name) => {
        const path = modulePath(name);
        check(inventory.has(path), 'Missing compiled module');
        return '/engine/' + path;
    };
    const entry = url(result.exports?.cc);
    const imports = Object.fromEntries(Object.entries(result.chunkAliases || {}).map(([key, value]) => [key, url(value)]));
    const html = '<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer">'
        + '<div id="GameDiv"><div id="Cocos3dGameContainer"><canvas id="GameCanvas" width="' + width
        + '" height="' + height + '"></canvas></div></div>'
        + '<script type="importmap">' + JSON.stringify({ imports }).replace(/</g, '\\u003c') + '</script>'
        + '<script type="module" src="/game-entry.mjs"></script>';
    const config = { version: 1, profile: PROFILE, entry, design: { width, height } };
    await writeFile(resolve(assets, 'scene.json'), scene, { flag: 'wx' });
    await writeFile(resolve(assets, 'config.json'), JSON.stringify(config), { flag: 'wx' });
    await writeFile(resolve(assets, 'index.html'), html, { flag: 'wx' });
    await writeFile(resolve(assets, 'game-entry.mjs'), await readFile(resolve(here, 'game-entry.mjs')), { flag: 'wx' });
    // No receipt: the Rust owner seals and independently verifies the exact
    // full staged inventory after successful producer completion.
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    check(process.argv.length === 6, 'Usage: stage.mjs <native-scene> <empty-assets-dir> <width> <height>');
    const [scenePath, assets, width, height] = process.argv.slice(2);
    await stageGame({ scenePath: resolve(scenePath), assets: resolve(assets), width: Number(width), height: Number(height) });
}
