// Producer checks for one authored Sprite resource. Only the exact
// validated reference object may carry an external UUID in the table.
import assert from 'node:assert/strict';
import { lstat, open } from 'node:fs/promises';

export const SPRITE_PROFILE = 'managed-game-webgl-camera-sprite-v1';
const MAX_PACKET = 44 + 1024 * 1024 * 4;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const base = ['__type__', '_name', '_objFlags', 'node', '_enabled', '__prefab', '_id'];
const ref = (r, id) => r?.__id__ === id && Object.keys(r).length === 1;

function one(table, type, fields) {
    const entries = table.filter(item => item?.__type__ === type);
    assert.equal(entries.length, 1, 'Expected one ' + type);
    const [item] = entries;
    assert.ok(item._enabled === true && item.__prefab == null && Number.isInteger(item.node?.__id__)
        && ref(item.node, item.node.__id__) && Object.keys(item).every(k => base.includes(k) || fields.includes(k)),
    'Invalid ' + type + ' component');
    return item;
}

export function spriteSource(table) {
    const sprite = one(table, 'cc.Sprite', ['_spriteFrame', '_type', '_sizeMode', '_color', '_fillType',
        '_fillStart', '_fillRange', '_isTrimmedMode', '_useGrayscale']);
    const ui = one(table, 'cc.UITransform', ['_contentSize', '_anchorPoint']);
    const id = sprite.node.__id__, owner = table[id];
    const camera = table.find(c => c?.__type__ === 'cc.Camera');
    assert.ok(owner?.__type__ === 'cc.Node' && owner._active === true && ref(owner._parent, 1)
        && table[1]._children?.filter(r => ref(r, id)).length === 1 && ref(ui.node, id)
        && Number.isInteger(owner._layer) && owner._layer > 0 && owner._layer <= 0xffffffff
        && (camera?._visibility & owner._layer) !== 0, 'Invalid or hidden Sprite owner');
    const ids = [table.indexOf(sprite), table.indexOf(ui)];
    assert.ok(Array.isArray(owner._components) && owner._components.length === 2
        && ids.every(i => owner._components.filter(r => ref(r, i)).length === 1), 'Sprite component links');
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
    // No additional owner, nested alias or independent use of a Sprite component.
    return { owner, frame, size, ids };
}

export async function readSprite(path, uuid) {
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
        assert.ok(offset === stat.size && buffer.subarray(0, 36).equals(Buffer.from(uuid)), 'Sprite packet identity');
        const width = buffer.readUInt32BE(36), height = buffer.readUInt32BE(40);
        assert.ok([width, height].every(n => n > 0 && n <= 1024) && offset === 44 + width * height * 4,
            'Sprite packet dimensions');
        return buffer.subarray(0, offset);
    } finally { await handle.close(); }
}
