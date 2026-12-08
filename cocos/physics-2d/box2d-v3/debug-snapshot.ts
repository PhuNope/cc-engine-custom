import type { Physics2DShapeDesc } from '../spec/physics2d-host';
import type { Physics2DDebugPrimitive } from '../spec/physics2d-debug';
import type { Physics2DScenePose } from './scene-sync';
import { projectPhysics2DWorldGeometry } from './collider-geometry';

/** Copy the submitted descriptor before native admission. Keep precisely
 * the float32 meter geometry sent to the host, in game units. */
export function admittedDebugShape (desc: Physics2DShapeDesc, unitsPerMeter: number): Physics2DShapeDesc {
    const round = (v: number): number => Math.fround(v / unitsPerMeter) * unitsPerMeter;
    const center = Object.freeze({ x: round(desc.center.x), y: round(desc.center.y) });
    const material = { center, density: desc.density, friction: desc.friction, restitution: desc.restitution, sensor: desc.sensor };
    return desc.kind === 'circle'
        ? Object.freeze({ ...material, kind: 'circle', radius: round(desc.radius) })
        : Object.freeze({ ...material, kind: 'box', halfWidth: round(desc.halfWidth), halfHeight: round(desc.halfHeight) });
}

export function appendDebugShape (output: Physics2DDebugPrimitive[], desc: Physics2DShapeDesc, pose: Physics2DScenePose): void {
    const geometry = projectPhysics2DWorldGeometry(desc, pose);
    if (desc.kind === 'circle') {
        output.push(Object.freeze({ kind: 'circle', center: geometry.center, radius: desc.radius, sensor: !!desc.sensor }));
    } else {
        output.push(Object.freeze({ kind: 'polygon', points: geometry.points, sensor: !!desc.sensor }));
    }
    const { x, y, width, height } = geometry.bounds;
    output.push(Object.freeze({ kind: 'geometry-aabb', min: Object.freeze({ x, y }),
        max: Object.freeze({ x: x + width, y: y + height }) }));
}
