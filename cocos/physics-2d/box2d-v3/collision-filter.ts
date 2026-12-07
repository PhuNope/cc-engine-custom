import type { Box2DV3ShapeFilter } from './host-world';

/** Cocos uses signed bitwise integers as matrix keys, including bit 31. */
export type Box2DV3CollisionMaskResolver = (signedGroup: number) => number;

function bits (value: number): number {
    if (!Number.isInteger(value) || value < -2147483648 || value > 0xffffffff) {
        throw new Error('Invalid Box2D collision bits');
    }
    return value >>> 0;
}

/** Match legacy collider override: default group inherits the same-node body
 * group; explicit collider group wins. Require one matrix row per category. */
export function projectBox2DV3CollisionFilter (colliderGroup: number, bodyGroup: number | undefined,
    maskForGroup: Box2DV3CollisionMaskResolver): Box2DV3ShapeFilter {
    const own = bits(colliderGroup);
    const categoryBits = own === 1 && bodyGroup !== undefined ? bits(bodyGroup) : own;
    if (categoryBits === 0 || (categoryBits & (categoryBits - 1)) !== 0) {
        throw new Error('Invalid Box2D collision group: expected one category bit');
    }
    return Object.freeze({ categoryBits, maskBits: bits(maskForGroup(categoryBits | 0)) });
}

export function sameBox2DV3CollisionFilter (a: Box2DV3ShapeFilter | undefined, b: Box2DV3ShapeFilter): boolean {
    return !!a && a.categoryBits === b.categoryBits && a.maskBits === b.maskBits;
}
