// Serialized IDs stay stable across Editor and Engine. Opaque and
// managed Sprite boundaries run on this Camera V2 profile.
export const AFTER_SPRITES = 'afterTransparent';
export const BEFORE_SPRITES = 'beforeTransparent';
export const BEFORE_OPAQUE = 'beforeOpaque';
export const AFTER_OPAQUE = 'afterOpaque';
const events = Object.freeze([
    AFTER_SPRITES,
    BEFORE_SPRITES,
    BEFORE_OPAQUE, AFTER_OPAQUE,
    'beforeSkybox', 'afterSkybox',
    'beforePostProcess', 'afterPostProcess',
]);

export function spriteEventCatalog() {
    return events.map((event, id) => ({ id, event, supported: id < 4 }));
}

export function assertSpriteEvent(event) {
    const id = events.indexOf(event);
    if (id < 0) throw Error('Unknown Render Objects injection point');
    if (id >= 4) throw Error(`Render Objects injection point ${event} is unavailable in the managed Cocos Render Pipeline`);
}
