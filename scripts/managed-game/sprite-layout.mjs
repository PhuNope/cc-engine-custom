import { AFTER_OPAQUE, BEFORE_OPAQUE, AFTER_SPRITES, BEFORE_SPRITES, assertSpriteEvent } from './sprite-events.mjs';

// Shared by the private producer and the staged WebGL2 page.
// Resource order is canonical. Painter order is independent of UUIDs.
export const MAX_PACKET = 16 * 1024 * 1024;
export const MAX_INSTANCES = 32;
export const MAX_TEXTURES = 16;
export const MAX_SPRITES = 64;
const ranks = new Map([[1, -1], [0, 0], [2, 1]]);

export function sortingKey(sort) {
    if (!sort) return { rank: 0, order: 0 };
    const rank = ranks.get(sort._sortingLayer), order = sort._sortingOrder;
    if (rank === undefined || !Number.isInteger(order) || order < -32768 || order > 32767) {
        throw new Error('Invalid Sorting2D layer or order');
    }
    return { rank, order };
}

export function spriteLayout(table) {
    const draws = [];
    const panels=new Set((table[0].uiV1?.panels??[]).map(row=>row.target));
    const entries=[],seen=new Set();const walk=(refs,depth=0)=>{if(depth>8)throw Error("Sprite Panel depth");for(const ref of refs){if(seen.has(ref.__id__)||entries.length>=1024)throw Error("Sprite hierarchy budget");seen.add(ref.__id__);entries.push(ref);const node=table[ref.__id__];if(panels.has(node?._id))walk(node._children??[],depth+1);}};
    walk(table[1]._children);
    entries.forEach((ref, child) => {
        const owner = table[ref.__id__];
        const components = (owner._components ?? []).map(link => table[link.__id__]);
        const record = components.find(c => c.__type__ === 'cc.Sprite');
        if (!record) return;
        const sort = components.find(c => c.__type__ === 'cc.Sorting2D');
        draws.push({ child, owner, record, uuid: record._spriteFrame.__uuid__, ...sortingKey(sort) });
    });
    if (!draws.length || draws.length > MAX_SPRITES) throw new Error('Invalid Sprite count');
    return draws.sort((a, b) => a.rank - b.rank || a.order - b.order || a.child - b.child);
}

export function textureRuns(draws) {
    const runs = [];
    for (const draw of draws) {
        let run = runs.at(-1);
        if (!run || run.uuid !== draw.uuid || run.items.length === MAX_INSTANCES) {
            run = { uuid: draw.uuid, items: [] };
            runs.push(run);
        }
        run.items.push(draw);
    }
    return runs;
}

export function decodeTextures(bytes, references) {
    const ids = [...new Set(references)].sort();
    if (!ids.length || ids.length > MAX_TEXTURES || bytes.byteLength > MAX_PACKET) {
        throw new Error('Sprite packet budget');
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const textures = new Map();
    let cursor = 0;
    for (const uuid of ids) {
        if (cursor + 44 > bytes.length || uuid.length !== 36
            || !bytes.subarray(cursor, cursor + 36).every((v, i) => v === uuid.charCodeAt(i))) {
            throw new Error('Sprite packet identity');
        }
        const width = view.getUint32(cursor + 36), height = view.getUint32(cursor + 40);
        cursor += 44;
        const end = cursor + width * height * 4;
        if (!width || width > 1024 || !height || height > 1024 || end > bytes.length) {
            throw new Error('Sprite packet dimensions');
        }
        textures.set(uuid, { width, height, pixels: bytes.subarray(cursor, end) });
        cursor = end;
    }
    if (cursor !== bytes.length) throw new Error('Sprite packet trailing bytes');
    return textures;
}

// Select only from the sorted list. Layer membership is frozen in the
// snapshot. Live active and visibility checks still apply to every pass.
export function spritePasses(draws, feature) {
    return spriteGroups(draws, { renderObjectsV1: feature }).flatMap(group => group.passes);
}

function featurePasses(draws, feature) {
    const passes = [];
    const select = mask => draws.filter(draw => (draw.owner._layer & mask) !== 0);
    const items = select(feature.filter);
    if (!items.length) return passes;
    if (feature.stencil) passes.push({ kind: 'writer', items: select(feature.writer) });
    passes.push({ kind: 'redraw', items });
    return passes;
}

// V1 is the existing single after-transparent descriptor. V2 events
// use the opaque boundaries and the two world Sprite slots.
function activeFeatures(asset) {
    if (asset.renderObjectsV2) {
        for (const entry of asset.renderObjectsV2) assertSpriteEvent(entry.event);
        return asset.renderObjectsV2.filter(entry => entry.enabled);
    }
    return asset.renderObjectsV1
        ? [{ event: AFTER_SPRITES, settings: asset.renderObjectsV1 }] : [];
}

// First use in authored order defines the sealed packet order. Event
// scheduling may move draws, so link by identity rather than draw index.
export function projectFeatures(asset) {
    const pairs = [];
    for (const { settings } of activeFeatures(asset)) {
        if (settings.material === 3 && !pairs.some(other =>
            other.materialUuid === settings.materialUuid && other.passIndex === settings.passIndex)) {
            pairs.push(settings);
        }
    }
    return pairs;
}

export function bindProjects(asset, packet) {
    const features = projectFeatures(asset);
    const projects = Array.isArray(packet) ? packet : packet == null ? [] : [packet];
    if (Array.isArray(packet) !== (features.length > 1) || projects.length !== features.length
        || features.some(({ materialUuid, passIndex }, i) =>
            projects[i]?.uuid !== materialUuid || projects[i]?.passIndex !== passIndex)) {
        throw Error('Sprite Material binding mismatch');
    }
    return projects;
}

export function spriteGroups(draws, asset) {
    const features = activeFeatures(asset);
    const at = event => features.filter(entry => entry.event === event).flatMap(({ settings }) => {
        const passes = featurePasses(draws, settings);
        return passes.length ? [{ event, feature: settings, passes }] : [];
    });
    return [
        ...at(BEFORE_OPAQUE),
        ...at(AFTER_OPAQUE),
        ...at(BEFORE_SPRITES),
        { passes: [{ kind: 'base', items: draws }] },
        ...at(AFTER_SPRITES),
    ];
}
