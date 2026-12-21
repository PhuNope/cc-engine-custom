// Serialized IDs stay stable across Editor and Engine. Only the two
// managed Sprite-local boundaries run on this Camera V2 profile.
export const AFTER_SPRITES = 'afterTransparent';
export const BEFORE_SPRITES = 'beforeTransparent';
const events = Object.freeze([
    AFTER_SPRITES,
    BEFORE_SPRITES,
    'beforeOpaque', 'afterOpaque',
    'beforeSkybox', 'afterSkybox',
    'beforePostProcess', 'afterPostProcess',
]);

export function spriteEventCatalog() {
    return events.map((event, id) => ({ id, event, supported: id < 2 }));
}

export function assertSpriteEvent(event) {
    const id = events.indexOf(event);
    if (id < 0) throw Error('Unknown Render Objects injection point');
    if (id >= 2) throw Error(`Render Objects injection point ${event} is unavailable in the managed Cocos Render Pipeline`);
}
