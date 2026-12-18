// Only validated SpriteFrame reference objects may carry an external UUID.
import assert from 'node:assert/strict';
import { lstat, open } from 'node:fs/promises';
import { projectFeature, MAX_PACKET, MAX_TEXTURES, MAX_SPRITES, decodeTextures, sortingKey } from './sprite-layout.mjs';

export const SPRITE_PROFILE = 'managed-game-webgl-camera-sprite-v1';
export const STACK_PROFILE = 'managed-game-webgl-camera-sprites-v1';
export const isSpriteProfile = profile => profile === SPRITE_PROFILE || profile === STACK_PROFILE;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const base = ['__type__', '_name', '_objFlags', 'node', '_enabled', '__prefab', '_id'];
const ref = (r, id) => r?.__id__ === id && Object.keys(r).length === 1;

const fields = new Map([
    ['cc.Sprite', ['_spriteFrame', '_type', '_sizeMode', '_color', '_fillType',
        '_fillStart', '_fillRange', '_isTrimmedMode', '_useGrayscale']],
    ['cc.UITransform', ['_contentSize', '_anchorPoint']],
    ['cc.Sorting2D', ['_sortingLayer', '_sortingOrder']],
]);

export function spriteSource(table, profile) {
    const groups = new Map(), ids = new Set(), refs = new Set();
    const owners = new Set(), frames = new Set(), sizes = new Set(), uuids = new Set();
    const camera = table.find(c => c?.__type__ === 'cc.Camera');
    for (const [index, item] of table.entries()) {
        const allowed = fields.get(item?.__type__);
        if (!allowed) continue;
        const id = item.node?.__id__;
        assert.ok(item._enabled === true && item.__prefab == null && Number.isInteger(id)
            && ref(item.node, id) && Object.keys(item).every(k => base.includes(k) || allowed.includes(k)),
        'Invalid Sprite component');
        if (!groups.has(id)) groups.set(id, new Map());
        const group = groups.get(id);
        assert.ok(!group.has(item.__type__), 'Duplicate Sprite component');
        group.set(item.__type__, index);
        ids.add(index);
    }
    assert.ok(groups.size && groups.size <= MAX_SPRITES, 'Invalid Sprite count');
    const stack = groups.size > 1 || ids.size > 2 || hasRenderObjects(table[0]);
    assert.equal(stack, profile === STACK_PROFILE, 'Wrong Sprite profile');
    for (const [id, group] of groups) {
        const owner = table[id], sprite = table[group.get('cc.Sprite')], ui = table[group.get('cc.UITransform')];
        assert.ok(sprite && ui && owner?.__type__ === 'cc.Node' && owner._active === true && ref(owner._parent, 1)
            && table[1]._children?.filter(r => r?.__id__ === id).length === 1
            && table[1]._children.some(r => ref(r, id))
            && Number.isInteger(owner._layer) && owner._layer > 0 && owner._layer <= 0xffffffff
            && (camera?._visibility & owner._layer) !== 0, 'Invalid or hidden Sprite owner');
        assert.ok(Array.isArray(owner._components) && owner._components.length === group.size
            && [...group.values()].every(i => owner._components.some(r => ref(r, i))), 'Sprite component links');
        sortingKey(table[group.get('cc.Sorting2D')]);
        validateStyle(sprite, ui);
        owner._components.forEach(r => refs.add(r));
        owners.add(owner);
        sizes.add(ui._contentSize);
        frames.add(sprite._spriteFrame);
        uuids.add(sprite._spriteFrame.__uuid__);
    }
    assert.ok(uuids.size <= MAX_TEXTURES, 'Sprite texture budget');
    return { owners, refs, frames, sizes, ids, uuids: [...uuids].sort() };
}

function validateStyle(sprite, ui) {
    const size = ui._contentSize, anchor = ui._anchorPoint;
    assert.ok(size?.__type__ === 'cc.Size' && [size.width, size.height].every(x => Number.isFinite(x) && x > 0 && x <= 4096)
        && anchor?.__type__ === 'cc.Vec2' && [anchor.x, anchor.y].every(x => Number.isFinite(x) && x >= 0 && x <= 1),
    'Invalid Sprite geometry');
    assert.ok(sprite._type === 0 && sprite._sizeMode === 0 && (sprite._useGrayscale ?? false) === false
        && sprite._color?.__type__ === 'cc.Color' && ['r', 'g', 'b', 'a'].every(k => {
            const x = sprite._color[k];
            return Number.isInteger(x) && x >= 0 && x <= 255;
        }), 'Invalid Sprite style');
    const frame = sprite._spriteFrame;
    assert.ok(frame?.__expectedType__ === 'cc.SpriteFrame' && Object.keys(frame).length === 2
        && typeof frame.__uuid__ === 'string' && UUID.test(frame.__uuid__), 'Invalid SpriteFrame reference');
}

export async function readSprite(path, uuids) {
    const stat = await lstat(path);
    assert.ok(stat.isFile() && stat.size >= 48 && stat.size <= MAX_PACKET, 'Sprite packet size');
    const handle = await open(path, 'r');
    try {
        const buffer = Buffer.alloc(stat.size + 1);
        let offset = 0;
        while (offset < buffer.length) {
            const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, null);
            if (!bytesRead) break;
            offset += bytesRead;
        }
        assert.equal(offset, stat.size, 'Sprite packet size changed');
        const packet = buffer.subarray(0, offset);
        decodeTextures(packet, uuids);
        return packet;
    } finally { await handle.close(); }
}

export function validateRenderObjects(feature) {
    const uint = (x, max) => Number.isInteger(x) && x >= 0 && x <= max;
    const project = feature?.material === 3;
    if (project) {
        assert.ok(typeof feature.materialUuid === 'string' && UUID.test(feature.materialUuid)
            && uint(feature.passIndex, 15), 'Invalid Render Objects Material');
    }
    assert.ok(feature && Object.keys(feature).length === (project ? 7 : 5)
        && uint(feature.filter, 0xffffffff) && uint(feature.writer, 0xffffffff)
        && uint(feature.material, 3) && uint(feature.stencil, 2)
        && Array.isArray(feature.color) && feature.color.length === 4
        && feature.color.every(x => uint(x, 255)), 'Invalid Render Objects descriptor');
}

export function hasRenderObjects(asset) {
    return Object.hasOwn(asset, 'renderObjectsV1') || Object.hasOwn(asset, 'renderObjectsV2');
}

export function validateFeatures(asset) {
    if (Object.hasOwn(asset, 'renderObjectsV1')) {
        assert.ok(!Object.hasOwn(asset, 'renderObjectsV2'), 'Ambiguous Render Objects versions');
        return validateRenderObjects(asset.renderObjectsV1);
    }
    const entries = asset.renderObjectsV2;
    assert.ok(Array.isArray(entries) && entries.length <= 16, 'Invalid Render Objects list');
    for (const entry of entries) {
        assert.ok(entry && Object.keys(entry).length === 4
            && typeof entry.name === 'string' && entry.name.trim() && entry.name.length <= 64
            && typeof entry.enabled === 'boolean'
            && ['beforeTransparent', 'afterTransparent'].includes(entry.event),
        'Invalid Render Objects instance');
        validateRenderObjects(entry.settings);
    }
    // The current sealed packet can carry one project Material/pass pair.
    const project = projectFeature(asset);
    for (const { enabled, settings } of entries) {
        if (enabled && settings.material === 3) {
            assert.ok(settings.materialUuid === project.materialUuid && settings.passIndex === project.passIndex,
                'Render Objects requires a single active project Material/pass');
        }
    }
}
