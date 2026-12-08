import type { Physics2DShapeDesc, Physics2DShapeMaterial, Physics2DVec2 } from './host-world';
import type { Physics2DScenePose } from './scene-sync';

export type Physics2DColliderGeometry =
    | { readonly kind: 'box'; readonly width: number; readonly height: number }
    | { readonly kind: 'circle'; readonly radius: number };

export interface Physics2DColliderGeometryInput {
    readonly geometry: Physics2DColliderGeometry;
    readonly offset: Physics2DVec2;
    readonly scale: Physics2DVec2;
    readonly material: Physics2DShapeMaterial;
}

export interface Physics2DGeometryBounds {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

function finite (v: number): number {
    if (!Number.isFinite(v)) throw new Error('Invalid Box2D collider geometry');
    return v;
}
function positive (v: number): number {
    if (finite(v) <= 0) throw new Error('Box2D collider extent must be positive');
    return v;
}
function point (x: number, y: number): Physics2DVec2 {
    return Object.freeze({ x: finite(x), y: finite(y) });
}

/** Same-node planar collider projection. Deliberately matches legacy Box2D
 * absolute scale for offset and extents; circle radius uses abs(scale.x).
 * No parent shear or ellipse approximation. WorldOwner validates meter bounds. */
export function projectPhysics2DCollider (input: Physics2DColliderGeometryInput): Physics2DShapeDesc {
    const sx = positive(Math.abs(input.scale.x)), sy = positive(Math.abs(input.scale.y));
    const center = point(input.offset.x * sx, input.offset.y * sy);
    const material = {
        density: finite(input.material.density), friction: finite(input.material.friction), restitution: finite(input.material.restitution),
    };
    if (material.density < 0 || material.density > 10000 || material.friction < 0 || material.friction > 10
        || material.restitution < 0 || material.restitution > 1) throw new Error('Invalid Box2D collider material');
    switch (input.geometry.kind) {
    case 'circle':
        return Object.freeze({ ...material, center, kind: 'circle', radius: positive(input.geometry.radius * sx) });
    case 'box':
        return Object.freeze({ ...material, center, kind: 'box',
            halfWidth: positive(input.geometry.width * sx / 2), halfHeight: positive(input.geometry.height * sy / 2) });
    default: throw new Error('Unknown Box2D collider geometry');
    }
}

/** Geometric bounds from applied descriptor + body pose, not a native broadphase AABB. */
export function projectPhysics2DWorldGeometry (shape: Physics2DShapeDesc, pose: Physics2DScenePose):
    { readonly center: Physics2DVec2; readonly points: readonly Physics2DVec2[]; readonly bounds: Physics2DGeometryBounds } {
    const c = Math.cos(finite(pose.angle)), s = Math.sin(pose.angle);
    const transform = (x: number, y: number): Physics2DVec2 => point(
        pose.position.x + c * x - s * y, pose.position.y + s * x + c * y);
    const center = transform(shape.center.x, shape.center.y);
    if (shape.kind === 'circle') {
        const r = positive(shape.radius);
        return Object.freeze({ center, points: Object.freeze([]),
            bounds: Object.freeze({ x: finite(center.x - r), y: finite(center.y - r), width: finite(2 * r), height: finite(2 * r) }) });
    }
    const x = positive(shape.halfWidth), y = positive(shape.halfHeight);
    const points = Object.freeze([[-x,-y],[x,-y],[x,y],[-x,y]].map(([dx,dy]) => transform(shape.center.x + dx, shape.center.y + dy)));
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const minX = Math.min(...xs), minY = Math.min(...ys);
    return Object.freeze({ center, points, bounds: Object.freeze({
        x: minX, y: minY, width: finite(Math.max(...xs) - minX), height: finite(Math.max(...ys) - minY),
    }) });
}
