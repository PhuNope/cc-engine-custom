// FC1a: bounded, advisory roots from the exact native scene bytes accepted by
// the managed Camera/Sprite stage. Does not enumerate the project's code or
// external assets, translate catalog IDs to compiler flags, or authorize builds.
import { createHash } from 'node:crypto';
import featurePlan from './feature-plan.cjs';
import { validateScene, CAMERA_PROFILE } from '../managed-game/stage.mjs';
import { SPRITE_PROFILE, STACK_PROFILE } from '../managed-game/sprite-source.mjs';

const { planFeatures } = featurePlan;
const MAX_SCENES = 64;
export const MAX_SCENE_BYTES = 1024 * 1024;
export const MAX_TOTAL_SCENE_BYTES = 16 * MAX_SCENE_BYTES;
const PROFILE_SET = new Set([CAMERA_PROFILE, SPRITE_PROFILE, STACK_PROFILE]);
const ASSET_FIELDS = new Set([
    '__type__', '_name', '_objFlags', '_native', 'scene',
    'meshV1', 'meshV2', 'meshV3', 'renderObjectsV1', 'renderObjectsV2',
    'animationV1', 'audioV1', 'systemsV1', 'uiV1',
]);
const own = (value, key) => Object.hasOwn(value, key);
const plain = value => value !== null && typeof value === 'object' &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
const sorted = values => [...new Set(values)].sort();
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function sceneReport(scene) {
    if (!plain(scene) || Object.keys(scene).length !== 3 ||
        !['id', 'profile', 'bytes'].every(key => own(scene, key)) ||
        typeof scene.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(scene.id) ||
        !PROFILE_SET.has(scene.profile) || !(scene.bytes instanceof Uint8Array) ||
        scene.bytes.length < 1 || scene.bytes.length > MAX_SCENE_BYTES) {
        throw Error('Invalid managed feature discovery scene');
    }
    // Snapshot mutable input; hash and stage-validate the same detached bytes.
    const bytes = Buffer.from(scene.bytes);
    const table = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!Array.isArray(table) || !table[0] || Object.keys(table[0]).some(key => !ASSET_FIELDS.has(key))) {
        throw Error('Unknown managed SceneAsset field or invalid table');
    }
    validateScene(bytes, scene.profile);
    const asset = table[0], roots = new Map();
    function add(feature, location) {
        if (!roots.has(feature)) roots.set(feature, []);
        roots.get(feature).push(location);
    }
    add('render-core', 'profile:Camera');
    for (const key of ['meshV1', 'meshV2', 'meshV3']) {
        if (own(asset, key)) add('renderer-3d', 'sceneAsset:' + key);
    }
    if (scene.profile !== CAMERA_PROFILE) {
        add('renderer-2d', 'profile:Sprite');
        // Managed Sprite uses native UITransform even for world sprites.
        add('ui', 'sceneTable:cc.UITransform');
    }
    // Keep even disabled authored passes: re-enable is runtime/editor-visible.
    if (own(asset, 'renderObjectsV1') || own(asset, 'renderObjectsV2')) {
        add('shader-custom', own(asset, 'renderObjectsV1') ? 'sceneAsset:renderObjectsV1' : 'sceneAsset:renderObjectsV2');
    }
    if (asset.animationV1?.clips.length) add('animation', 'sceneAsset:animationV1.clips');
    // Audio graph exists even when no source starts automatically.
    if (own(asset, 'audioV1')) add('audio', 'sceneAsset:audioV1');
    if (own(asset, 'systemsV1')) {
        // The installed systems adapter registers keyboard/gamepad handlers
        // unconditionally; empty action lists are not a stripping guarantee.
        add('input', 'sceneAsset:systemsV1');
    }
    const ui = asset.uiV1;
    if (ui?.controls?.length) add('input-ui', 'sceneAsset:uiV1.controls');
    if (ui?.panels?.length) add('input-ui', 'sceneAsset:uiV1.panels');
    if (ui?.texts?.length) add('text-ui', 'sceneAsset:uiV1.texts');
    if (ui?.texts?.some(row => row.text.kind === 'input')) add('text-input', 'sceneAsset:uiV1.texts(input)');
    // GD12 particles are managed CPU world Sprite carriers, not GPU/VFX or
    // generic Canvas particle output. Do not infer either feature.
    if (ui?.particles?.length) add('particle-cpu', 'sceneAsset:uiV1.particles');
    return {
        id: scene.id, profile: scene.profile, bytes: bytes.length, sha256: sha256(bytes),
        roots: [...roots.entries()].sort(([a], [b]) => compare(a, b))
            .map(([feature, locations]) => ({ feature, locations: sorted(locations) })),
    };
}

// Request is intentionally scoped to WebGL2 managed V2 only. Use the existing
// planFeatures API for all other design-candidate profiles, not this detector.
export function planManagedScenes(request) {
    if (!plain(request) || request.version !== 1 || request.target !== 'web-webgl2' ||
        Object.keys(request).some(key => !['version', 'target', 'scenes', 'enable', 'required', 'preserve', 'disable'].includes(key)) ||
        !Array.isArray(request.scenes) || request.scenes.length < 1 || request.scenes.length > MAX_SCENES) {
        throw Error('Invalid managed feature discovery request v1 or target');
    }
    // Validate all explicit lists before touching scene bytes, using the same
    // planner's canonical input/target checks, not a parallel schema.
    const explicit = planFeatures(Object.fromEntries(
        Object.entries(request).filter(([key]) => key !== 'scenes')
    )).inputs;
    const scenes = [], ids = new Set();
    let totalBytes = 0;
    for (const scene of request.scenes) {
        if (ids.has(scene?.id)) throw Error('Duplicate managed scene ID');
        if (!(scene?.bytes instanceof Uint8Array) || scene.bytes.length > MAX_SCENE_BYTES ||
            (totalBytes += scene.bytes.length) > MAX_TOTAL_SCENE_BYTES) {
            throw Error('Managed feature discovery byte budget exceeded');
        }
        const report = sceneReport(scene);
        scenes.push(report);
        ids.add(report.id);
    }
    scenes.sort((a, b) => compare(a.id, b.id));
    const required = sorted([...explicit.required, ...scenes.flatMap(scene => scene.roots.map(root => root.feature))]);
    // Disabled discovered dependency causes an ordinary FC planner error with
    // its dependency chain; preserve/enable never override a failed closure.
    const plan = planFeatures({ version: 1, target: request.target, ...explicit, required });
    const result = {
        version: 1, status: 'managed-scene-roots-planned', buildQualified: false,
        complete: false, target: request.target,
        explicit, scenes, plan,
        limitations: [
            'Only validated managed Camera and Sprite native scene bytes; no whole-project root completeness.',
            'External textures, material Effect includes and audio packets are not inspected by this detector.',
            'Script imports, reflection, custom registration, prefabs, external packages and DLC require separate discovery or explicit preserve roots.',
            'Catalog closure is advisory; compiler module mapping, actual clipping, size measurement and device qualification are not performed.',
        ],
    };
    return { ...result, fingerprint: sha256(JSON.stringify(result)) };
}
