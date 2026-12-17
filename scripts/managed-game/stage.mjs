// Explicit managed game producer, distinct from physics-only diagnostics.
// Default profile remains component-free. Explicit camera profile admits
// a bounded single built-in camera, no scripts/assets/physics.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, relative, sep } from 'node:path';
import { lstat, readdir, mkdir, open, writeFile, readFile } from 'node:fs/promises';
import { SPRITE_PROFILE, spriteSource, readSprite } from './sprite-source.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const engine = resolve(here, '../..');
const require = createRequire(resolve(engine, 'package.json'));
const MAX_SCENE = 1024 * 1024;
const PROFILE = 'managed-game-webgl-scene-v1';
export const CAMERA_PROFILE = 'managed-game-webgl-camera-v1';
const FEATURES = Object.freeze(['base', '2d', 'ui', 'gfx-webgl', 'legacy-pipeline']);
const TYPES = new Set(['cc.SceneAsset','cc.Scene','cc.Node','cc.SceneGlobals','cc.AmbientInfo',
    'cc.ShadowsInfo','cc.SkyboxInfo','cc.FogInfo','cc.OctreeInfo','cc.SkinInfo',
    'cc.Vec2','cc.Vec3','cc.Vec4','cc.Quat','cc.Color']);
function check(condition, message) { if (!condition) throw new Error(message); }

export function validateScene(bytes, profile = PROFILE) {
    check([PROFILE, CAMERA_PROFILE, SPRITE_PROFILE].includes(profile), 'Unsupported game profile');
    const cameraProfile = profile !== PROFILE;
    check(bytes.length > 0 && bytes.length <= MAX_SCENE, 'Invalid native scene byte budget');
    const table = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    check(Array.isArray(table) && table.length >= 2 && table.length <= 8192
        && table[0]?.__type__ === 'cc.SceneAsset' && table[0]?.scene?.__id__ === 1
        && table[1]?.__type__ === 'cc.Scene', 'Expected native SceneAsset table');
    const sprite = profile === SPRITE_PROFILE ? spriteSource(table) : null;
    const spriteRefs = new Set(sprite?.owner._components ?? []);
    const pair = new Set(sprite?.ids.map(id => table[id]) ?? []);
    const allowed = item => TYPES.has(item.__type__) || (cameraProfile && item.__type__ === 'cc.Camera') || pair.has(item);
    const cameraIds = new Set();
    const cameraOwners = new Map();
    const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);
    // The Sprite pair has already been checked against its own owner.
    if (cameraProfile) {
        for (const [i, record] of table.entries()) {
            if (record?.__type__ !== 'cc.Camera') continue;
            check(isRecord(record) && record._enabled === true && record._targetTexture == null
                && record._postProcess == null && (record._usePostProcess === undefined || record._usePostProcess === false),
                'Unsupported camera target or state');
            check(Object.keys(record).every(key => [
                '__type__','_name','_objFlags','node','_enabled','__prefab','_id',
                '_projection','_priority','_fov','_orthoHeight','_near','_far',
                '_color','_clearFlags','_visibility','_targetTexture','_postProcess','_usePostProcess'
            ].includes(key)), 'Unsupported camera field');
            check(record.__prefab == null && record._clearFlags === 7, 'Camera requires solid color clear and no prefab');
            check(record._projection === 0 || record._projection === 1, 'Invalid camera projection');
            check(Number.isFinite(record._near) && Number.isFinite(record._far)
                && record._near > 0 && record._far > record._near, 'Invalid camera clip range');
            check(isRecord(record._color) && record._color.__type__ === 'cc.Color'
                && ['r','g','b','a'].every(key => Number.isInteger(record._color[key])
                    && record._color[key] >= 0 && record._color[key] <= 255), 'Invalid camera clear color');
            check(Number.isInteger(record._visibility) && record._visibility >= 0
                && record._visibility <= 0xffffffff, 'Invalid camera visibility');
            cameraIds.add(i);
        }
        check(cameraIds.size === 1, 'Camera profile requires exactly one camera');
        for (const [i, record] of table.entries()) {
            if (!Array.isArray(record?._components)) continue;
            if (record === sprite?.owner) continue;
            for (const ref of record._components) {
                check(record.__type__ === 'cc.Node' && record._active === true
                    && isRecord(ref) && Object.keys(ref).length === 1 && cameraIds.has(ref.__id__)
                    && !cameraOwners.has(ref.__id__), 'Invalid or duplicate camera owner');
                cameraOwners.set(ref.__id__, i);
            }
        }
        for (const id of cameraIds) {
            const node = table[id].node;
            check(cameraOwners.has(id) && isRecord(node) && Object.keys(node).length === 1
                && cameraOwners.get(id) === node.__id__, 'Camera owner backlink mismatch');
        }
    }
    function visit(value, depth = 0, topLevel = false) {
        check(depth <= 64, 'Scene nesting exceeds budget');
        if (!value || typeof value !== 'object') return;
        if (Array.isArray(value)) { for (const item of value) visit(item, depth + 1); return; }
        if (Object.hasOwn(value, '__type__')) check(TYPES.has(value.__type__)
            || (topLevel && allowed(value)) || value === sprite?.size, 'Unsupported scene class for game profile');
        if (sprite && sprite.ids.includes(value.__id__)) check(spriteRefs.has(value), 'Unexpected Sprite component ref');
        check(!Object.hasOwn(value, '__uuid__') || value === sprite?.frame, 'External asset dependency unsupported');
        if (Object.hasOwn(value, '__id__')) check(Number.isInteger(value.__id__) && value.__id__ >= 0
            && value.__id__ < table.length, 'Invalid scene table reference');
        if (Object.hasOwn(value, '_components')) check(Array.isArray(value._components)
            && (value._components.length === 0 || (cameraProfile && topLevel && value.__type__ === 'cc.Node')),
            'Components unsupported by this profile');
        if (Object.hasOwn(value, '_prefab')) check(value._prefab === null, 'Prefab link unsupported');
        for (const child of Object.values(value)) visit(child, depth + 1);
    }
    for (const item of table) {
        check(item && typeof item === 'object' && allowed(item), 'Unsupported scene table record');
        visit(item, 0, true);
    }
    return sprite?.frame.__uuid__;
}
async function readScene(path, profile) {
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
        return { bytes, uuid: validateScene(bytes, profile) };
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
export async function stageGame({ scenePath, assets, width, height, profile = PROFILE, spritePath }, compiler = compile) {
    width = dimension(width); height = dimension(height);
    const { bytes: scene, uuid } = await readScene(scenePath, profile);
    check((profile === SPRITE_PROFILE) === (typeof spritePath === 'string'), 'Sprite packet/profile mismatch');
    const sprite = uuid ? await readSprite(spritePath, uuid) : undefined;
    check((await lstat(assets)).isDirectory() && (await readdir(assets)).length === 0,
        'Game producer requires a fresh empty assets directory');
    const out = resolve(assets, 'engine');
    await mkdir(out);
    const result = await compiler({ engine, out, moduleFormat: 'esm', mode: 'BUILD', platform: 'HTML5',
        features: sprite ? [...FEATURES, 'gfx-webgl2'] : [...FEATURES], split: false, compress: false, sourceMap: false });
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
    const config = { version: 1, profile, entry, design: { width, height } };
    await writeFile(resolve(assets, 'scene.json'), scene, { flag: 'wx' });
    await writeFile(resolve(assets, 'config.json'), JSON.stringify(config), { flag: 'wx' });
    await writeFile(resolve(assets, 'index.html'), html, { flag: 'wx' });
    await writeFile(resolve(assets, 'game-entry.mjs'), await readFile(resolve(here, 'game-entry.mjs')), { flag: 'wx' });
    if (sprite) {
        await writeFile(resolve(assets, 'sprite.rgba'), sprite, { flag: 'wx' });
        await writeFile(resolve(assets, 'camera-sprite.mjs'), await readFile(resolve(here, 'camera-sprite.mjs')), { flag: 'wx' });
    }
    if (profile !== PROFILE) {
        // Part of the sealed inventory. Only the explicit Editor action imports it.
        for (const file of ['camera-pilot.mjs', 'camera-readback.mjs']) {
            await writeFile(resolve(assets, file), await readFile(resolve(here, file)), { flag: 'wx' });
        }
    }
    // No receipt: the Rust owner seals and independently verifies the exact
    // full staged inventory after successful producer completion.
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    check(process.argv.length === 6 || (process.argv.length === 7 && process.argv[6] === '--camera')
        || (process.argv.length === 8 && process.argv[6] === '--camera-sprite'),
        'Usage: stage.mjs <native-scene> <empty-assets-dir> <width> <height> [--camera | --camera-sprite <packet>]');
    const [scenePath, assets, width, height, camera, spritePath] = process.argv.slice(2);
    await stageGame({ scenePath: resolve(scenePath), assets: resolve(assets), width: Number(width), height: Number(height),
        profile: spritePath ? SPRITE_PROFILE : camera ? CAMERA_PROFILE : PROFILE, spritePath });
}
