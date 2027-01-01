// Explicit managed game producer, distinct from physics-only diagnostics.
// Component-free stages reject assets. Camera profiles can carry one inline mesh. Sprite profiles
// require typed, bounded image packets and a separate explicit option.
import { readSelection, finalizePhysical } from '../feature-clipping/physical-build.mjs';
import { validateUi,validateTextureSlices } from './runtime-ui.mjs';
import { decodeTextures } from './sprite-layout.mjs';
import { validateAudio,decodeAudioPacket } from './runtime-audio.mjs';
import { validateSystems } from './runtime-systems.mjs';
import { validateAnimation } from './animation.mjs';
import { validateMesh } from './camera-mesh.mjs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, relative, sep } from 'node:path';
import { lstat, readdir, mkdir, open, writeFile, readFile } from 'node:fs/promises';
import { readProjectMaterial } from './sprite-material.mjs';
import { projectFeatures, spriteGroups, spriteLayout } from './sprite-layout.mjs';
import { compileSpriteResources } from './sprite-resources.mjs';
import { SPRITE_PROFILE, STACK_PROFILE, isSpriteProfile, spriteSource, readSprite, hasRenderObjects, validateFeatures } from './sprite-source.mjs';
const here = dirname(fileURLToPath(import.meta.url));
const engine = resolve(here, '../..');
const require = createRequire(resolve(engine, 'package.json'));
const MAX_SCENE = 1024 * 1024;
const PROFILE = 'managed-game-webgl-scene-v1';
export const CAMERA_PROFILE = 'managed-game-webgl-camera-v1';
const CAMERA_FEATURES = Object.freeze(['base', '2d', 'ui', 'custom-pipeline', 'gfx-webgl2', '3d']);
const FEATURES = Object.freeze(['base', '2d', 'ui', 'gfx-webgl', 'legacy-pipeline']);
const TYPES = new Set(['cc.SceneAsset','cc.Scene','cc.Node','cc.SceneGlobals','cc.AmbientInfo',
    'cc.ShadowsInfo','cc.SkyboxInfo','cc.FogInfo','cc.OctreeInfo','cc.SkinInfo',
    'cc.Vec2','cc.Vec3','cc.Vec4','cc.Quat','cc.Color']);
function check(condition, message) { if (!condition) throw new Error(message); }

export function validateScene(bytes, profile = PROFILE) {
    check([PROFILE, CAMERA_PROFILE, SPRITE_PROFILE, STACK_PROFILE].includes(profile), 'Unsupported game profile');
    const cameraProfile = profile !== PROFILE;
    check(bytes.length > 0 && bytes.length <= MAX_SCENE, 'Invalid native scene byte budget');
    const table = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    check(Array.isArray(table) && table.length >= 2 && table.length <= 8192
        && table[0]?.__type__ === 'cc.SceneAsset' && table[0]?.scene?.__id__ === 1
        && table[1]?.__type__ === 'cc.Scene', 'Expected native SceneAsset table');
    if (Object.hasOwn(table[0], 'meshV1') || Object.hasOwn(table[0], 'meshV2') || Object.hasOwn(table[0], 'meshV3')) {
        check(cameraProfile, 'Mesh requires Camera');
        validateMesh(table);
    }
    if (hasRenderObjects(table[0])) {
        check(profile === STACK_PROFILE, "Render Objects requires Sprite stack");
        validateFeatures(table[0]);
    }
    validateAnimation(table[0].animationV1,table);
    if(validateAudio(table[0].audioV1,table))check(cameraProfile,"Audio requires Camera");
    if(validateSystems(table[0].systemsV1))check(cameraProfile,"Runtime systems require Camera");
    const ui=validateUi(table);if(ui)check(isSpriteProfile(profile),"Managed UI requires Sprite profile");
    const sprite = isSpriteProfile(profile) ? spriteSource(table, profile) : null;
    const spriteRecords = new Set(Array.from(sprite?.ids ?? [], id => table[id]));
    const allowed = item => TYPES.has(item.__type__) || (cameraProfile && item.__type__ === 'cc.Camera') || spriteRecords.has(item);
    const cameraIds = new Set();
    const cameraOwners = new Map();
    const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);
    // Sprite links are verified separately against their individual owners.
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
            if (sprite?.owners.has(record)) continue;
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
            || (topLevel && allowed(value)) || sprite?.sizes.has(value), 'Unsupported scene class for game profile');
        if (sprite && sprite.ids.has(value.__id__)) check(sprite.refs.has(value), 'Unexpected Sprite component ref');
        check(!Object.hasOwn(value, '__uuid__') || sprite?.frames.has(value), 'External asset dependency unsupported');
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
    return profile === SPRITE_PROFILE ? sprite.uuids[0] : sprite?.uuids;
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
        const ids = validateScene(bytes, profile);
        return { bytes, uuids: typeof ids === 'string' ? [ids] : ids };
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
async function packageCamera(assets, mesh) {
    const { stageCameraPipeline } = await import('./crp-builtin/managed-package.mjs');
    await stageCameraPipeline(assets, mesh);
}

export async function stageGame({ scenePath, assets, width, height, profile = PROFILE, spritePath, materialPath, audioPath, exportRelease = false, featureProfilePath, featureTypeScript, fullBaseline=false },
    compiler = compile, packagePipeline = packageCamera) {
    width = dimension(width); height = dimension(height);
    check(typeof exportRelease === "boolean", "Invalid export optimization mode");
    const { bytes: scene, uuids } = await readScene(scenePath, profile);
    check(isSpriteProfile(profile) === (typeof spritePath === 'string'), 'Sprite packet/profile mismatch');
    const table = JSON.parse(scene);
    const clipping=featureProfilePath ? await readSelection({engine,requestPath:featureProfilePath,typescript:featureTypeScript,release:exportRelease,table,profile,fullBaseline}) : null;
    check(!!featureProfilePath===!!featureTypeScript,'FC3 requires both snapshot and trusted TypeScript');
    check(typeof fullBaseline==='boolean'&&(!fullBaseline||clipping),'FC6 baseline requires checked clipped intent');
    const audioMeta=validateAudio(table[0].audioV1,table);
    check(!!audioMeta===(typeof audioPath==='string'),'Audio packet/profile mismatch');
    let audio;
    if(audioMeta){const info=await lstat(audioPath);check(info.isFile()&&info.size>=6&&info.size<=16*1024*1024,'Invalid audio packet file');audio=await readFile(audioPath);decodeAudioPacket(audio,audioMeta);}
    if (uuids) compileSpriteResources(spriteGroups(spriteLayout(table), table[0]));
    const features = projectFeatures(table[0]);
    const material = await readProjectMaterial(materialPath, features);
    if (material) {
        for (const pass of [JSON.parse(material.pass)].flat()) {
            for (const { uuid } of pass.samplers) uuids.push(uuid);
        }
    }
    const sprite = uuids ? await readSprite(spritePath, uuids) : undefined;
    if(table[0].uiV1&&sprite)validateTextureSlices(table,decodeTextures(new Uint8Array(sprite),uuids));
    check((await lstat(assets)).isDirectory() && (await readdir(assets)).length === 0,
        'Game producer requires a fresh empty assets directory');
    const out = resolve(assets, 'engine');
    await mkdir(out);
    const featureOptions=clipping?{features:[...clipping.selection.features],flags:{...clipping.selection.flags},nativeCodeBundleMode:'both'}:
        {features:[...(profile === PROFILE ? FEATURES : CAMERA_FEATURES), ...(table[0].animationV1?.clips.length ? ['animation'] : [])]};
    const result = await compiler({ engine, out, moduleFormat: 'esm', mode: 'BUILD', platform: 'HTML5',
        ...featureOptions, split: false, compress: exportRelease, sourceMap: false });
    check(result && !result.hasCriticalWarns, 'Engine compile critical warnings');
    if(clipping)check(JSON.stringify(featureOptions.flags)===JSON.stringify(clipping.selection.flags),'FC3 compiler effective flags drifted from the checked selection');
    const inventory = await verifyCompilerOutput(out);
    const url = (name) => {
        const path = modulePath(name);
        check(inventory.has(path), 'Missing compiled module');
        return '/engine/' + path;
    };
    const entry = url(result.exports?.cc);
    const imports = Object.fromEntries(Object.entries(result.chunkAliases || {}).map(([key, value]) => [key, url(value)]));
    if (profile !== PROFILE) {
        check(entry === '/engine/cc.js' && inventory.size === 1 && !Object.keys(imports).length,
            'Builtin Camera requires a single Engine module');
        if(clipping)await finalizePhysical({engine,assets,entry,context:clipping});
        const mesh = Object.hasOwn(table[0], 'meshV1') || Object.hasOwn(table[0], 'meshV2') || Object.hasOwn(table[0], 'meshV3');
        await packagePipeline(assets, mesh);
        if (mesh) await writeFile(resolve(assets, 'camera-mesh.mjs'), await readFile(resolve(here, 'camera-mesh.mjs')), { flag: 'wx' });
    }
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
    if(clipping?.selection.remoteContent)for(const file of ['fc5-contract.mjs','fc5-resource-loader.mjs'])await writeFile(resolve(assets,file),await readFile(resolve(here,file)),{flag:'wx'});
    if(audio){await writeFile(resolve(assets,'runtime-audio.mjs'),await readFile(resolve(here,'runtime-audio.mjs')),{flag:'wx'});await writeFile(resolve(assets,'audio.wavpack'),audio,{flag:'wx'});}
    if(table[0].systemsV1!==undefined)await writeFile(resolve(assets,'runtime-systems.mjs'),await readFile(resolve(here,'runtime-systems.mjs')),{flag:'wx'});
    if (table[0].animationV1 !== undefined) await writeFile(resolve(assets,'animation.mjs'),await readFile(resolve(here,'animation.mjs')),{flag:'wx'});
    if (material) {
        await writeFile(resolve(assets, 'sprite-material.json'), material.packet, { flag: 'wx' });
        await writeFile(resolve(assets, 'sprite-pass.json'), material.pass, { flag: 'wx' });
    }
    if (sprite) {
        await writeFile(resolve(assets, 'sprite.rgba'), sprite, { flag: 'wx' });
        for (const file of ['camera-sprite.mjs', 'sprite-layout.mjs', 'sprite-resources.mjs', 'sprite-events.mjs', 'runtime-ui.mjs']) {
            await writeFile(resolve(assets, file), await readFile(resolve(here, file)), { flag: 'wx' });
        }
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
    const args=process.argv.slice(2);
    let audioPath,featureProfilePath,featureTypeScript;
    const exportRelease = args.at(-1) === "--export-release";
    if (exportRelease) args.pop();
    const fullBaseline=args.at(-1)==='--full-baseline';if(fullBaseline)args.pop();
    if(args.length>=7&&args[args.length-3]==='--feature-profile'){featureTypeScript=args.pop();featureProfilePath=args.pop();args.pop();}
    if(args.length>=6&&args[args.length-2]==='--audio'){audioPath=args.pop();args.pop();}
    check(args.length === 4 || (args.length === 5 && args[4] === '--camera')
        || (args.length === 6 && ['--camera-sprite', '--camera-sprites'].includes(args[4]))
        || (args.length === 8 && args[4] === '--camera-sprites' && args[6] === '--material'),
        'Usage: stage.mjs <native-scene> <empty-assets-dir> <width> <height> [--camera | --camera-sprite <packet> | --camera-sprites <packet> [--material <json>]] [--audio <packet>]');
    const [scenePath, assets, width, height, camera, spritePath, , materialPath] = args;
    const modes = new Map([['--camera', CAMERA_PROFILE], ['--camera-sprite', SPRITE_PROFILE], ['--camera-sprites', STACK_PROFILE]]);
    await stageGame({ scenePath: resolve(scenePath), assets: resolve(assets), width: Number(width), height: Number(height),
        profile: modes.get(camera) ?? PROFILE, spritePath, materialPath,audioPath,exportRelease,featureProfilePath,featureTypeScript,fullBaseline });
}
