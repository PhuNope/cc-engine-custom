/** Renderer-independent, detached debug data in world game units.
 * No native IDs, live nodes, renderer objects or mutable resource references.
 * Geometry bounds describe the projected shape, NOT broadphase/fat AABBs.
 * Joint links connect body origins, NOT exact solver joint anchors. */
import type { Physics2DVec2, Physics2DBodyType } from './physics2d-host';

export type Physics2DDebugPrimitive =
    | { readonly kind: 'body-origin'; readonly position: Physics2DVec2; readonly bodyType: Physics2DBodyType }
    | { readonly kind: 'circle'; readonly center: Physics2DVec2; readonly radius: number; readonly sensor: boolean }
    | { readonly kind: 'polygon'; readonly points: readonly Physics2DVec2[]; readonly sensor: boolean }
    | { readonly kind: 'geometry-aabb'; readonly min: Physics2DVec2; readonly max: Physics2DVec2 }
    | { readonly kind: 'joint-link'; readonly from: Physics2DVec2; readonly to: Physics2DVec2 };

export interface Physics2DDebugSnapshot {
    readonly version: 1;
    readonly units: 'game-units';
    readonly primitives: readonly Physics2DDebugPrimitive[];
}
