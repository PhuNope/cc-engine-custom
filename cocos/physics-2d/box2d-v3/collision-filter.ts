import type { Physics2DShapeFilter } from './host-world';

/** Cocos uses signed bitwise integers as matrix keys, including bit 31. */
export type Physics2DCollisionMaskResolver = (signedGroup: number) => number;

function bits (value: number): number {
    if (!Number.isInteger(value) || value < -2147483648 || value > 0xffffffff) {
        throw new Error('Invalid Box2D collision bits');
    }
    return value >>> 0;
}

/** Match legacy collider override: default group inherits the same-node body
 * group; explicit collider group wins. Require one matrix row per category. */
export function projectPhysics2DCollisionFilter (colliderGroup: number, bodyGroup: number | undefined,
    maskForGroup: Physics2DCollisionMaskResolver): Physics2DShapeFilter {
    const own = bits(colliderGroup);
    const categoryBits = own === 1 && bodyGroup !== undefined ? bits(bodyGroup) : own;
    if (categoryBits === 0 || (categoryBits & (categoryBits - 1)) !== 0) {
        throw new Error('Invalid Box2D collision group: expected one category bit');
    }
    return Object.freeze({ categoryBits, maskBits: bits(maskForGroup(categoryBits | 0)) });
}

export function samePhysics2DCollisionFilter (a: Physics2DShapeFilter | undefined, b: Physics2DShapeFilter): boolean {
    return !!a && a.categoryBits === b.categoryBits && a.maskBits === b.maskBits;
}
