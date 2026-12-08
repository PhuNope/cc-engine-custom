/** Backend-neutral line projection for opt-in runtime physics debugging.
 * World game units, no GPU objects, scene mutation, or automatic submission.
 * A renderer owns style, camera projection, depth and resource lifetime. */
import type { Physics2DDebugSnapshot } from '../spec/physics2d-debug';
import type { Physics2DVec2 } from '../spec/physics2d-host';

export type Physics2DDebugLineRole = 'static-origin' | 'dynamic-origin' | 'kinematic-origin'
    | 'collider-outline' | 'sensor-outline' | 'geometry-aabb' | 'joint-link';

export interface Physics2DDebugLine {
    readonly from: Physics2DVec2;
    readonly to: Physics2DVec2;
    readonly role: Physics2DDebugLineRole;
}

export interface Physics2DDebugLineFrame {
    readonly version: 1;
    readonly units: 'game-units';
    readonly lines: readonly Physics2DDebugLine[];
}

export interface Physics2DDebugLineOptions {
    readonly maxLines?: number;
    readonly circleSegments?: number;
    readonly originHalfSize?: number;
}

/** Replace a complete frame, including an empty one to clear old geometry.
 * The sink owns its submission/render lifecycle; this function never retains it. */
export interface Physics2DDebugLineSink {
    replaceFrame(frame: Physics2DDebugLineFrame): void;
}

function check (condition: boolean, message: string): asserts condition {
    if (!condition) throw new Error(message);
}
function integer (value: number, min: number, max: number, name: string): number {
    check(Number.isInteger(value) && value >= min && value <= max, 'Invalid Physics2D debug ' + name);
    return value;
}
function point (x: number, y: number): Physics2DVec2 {
    check(Number.isFinite(x) && Number.isFinite(y), 'Invalid Physics2D debug coordinate');
    return Object.freeze({ x, y });
}

export function buildPhysics2DDebugLineFrame (
    snapshot: Physics2DDebugSnapshot, options: Physics2DDebugLineOptions = {},
): Physics2DDebugLineFrame {
    const maxLines = integer(options.maxLines ?? 65536, 1, 262144, 'line budget');
    const segments = integer(options.circleSegments ?? 16, 3, 128, 'circle segments');
    const half = options.originHalfSize ?? 2;
    check(Number.isFinite(half) && half > 0, 'Invalid Physics2D debug origin size');
    check(snapshot?.version === 1 && snapshot.units === 'game-units'
        && Array.isArray(snapshot.primitives) && snapshot.primitives.length <= 65536,
    'Invalid Physics2D debug snapshot');
    const lines: Physics2DDebugLine[] = [];
    const reserve = (count: number): void => {
        check(count <= maxLines - lines.length, 'Physics2D debug line budget exceeded');
    };
    const append = (a: Physics2DVec2, b: Physics2DVec2, role: Physics2DDebugLineRole): void => {
        lines.push(Object.freeze({ from: point(a.x, a.y), to: point(b.x, b.y), role }));
    };
    const outline = (points: readonly Physics2DVec2[], role: Physics2DDebugLineRole): void => {
        for (let i = 0; i < points.length; i++) append(points[i], points[(i + 1) % points.length], role);
    };
    const shapeRole = (sensor: boolean): Physics2DDebugLineRole => {
        check(typeof sensor === 'boolean', 'Invalid Physics2D debug sensor flag');
        return sensor ? 'sensor-outline' : 'collider-outline';
    };
    for (const primitive of snapshot.primitives) {
        switch (primitive.kind) {
        case 'body-origin': {
            reserve(2);
            const { x, y } = primitive.position;
            const type = primitive.bodyType;
            check(type === 'static' || type === 'dynamic' || type === 'kinematic', 'Invalid Physics2D debug body type');
            const role: Physics2DDebugLineRole = type === 'static' ? 'static-origin'
                : type === 'dynamic' ? 'dynamic-origin' : 'kinematic-origin';
            append({ x: x - half, y }, { x: x + half, y }, role);
            append({ x, y: y - half }, { x, y: y + half }, role);
            break;
        }
        case 'circle': {
            reserve(segments);
            const { center, radius } = primitive;
            check(Number.isFinite(radius) && radius > 0, 'Invalid Physics2D debug circle radius');
            const role = shapeRole(primitive.sensor);
            const points = Array.from({ length: segments }, (_, i) => {
                const angle = i * 2 * Math.PI / segments;
                return point(center.x + Math.cos(angle) * radius, center.y + Math.sin(angle) * radius);
            });
            outline(points, role);
            break;
        }
        case 'polygon':
            check(Array.isArray(primitive.points) && primitive.points.length >= 3, 'Invalid Physics2D debug polygon');
            reserve(primitive.points.length);
            outline(primitive.points, shapeRole(primitive.sensor));
            break;
        case 'geometry-aabb': {
            reserve(4);
            const { min, max } = primitive;
            check(min.x <= max.x && min.y <= max.y, 'Invalid Physics2D debug bounds');
            outline([min, { x: max.x, y: min.y }, max, { x: min.x, y: max.y }], 'geometry-aabb');
            break;
        }
        case 'joint-link':
            reserve(1);
            append(primitive.from, primitive.to, 'joint-link');
            break;
        default:
            throw new Error('Unknown Physics2D debug primitive');
        }
    }
    return Object.freeze({ version: 1, units: 'game-units', lines: Object.freeze(lines) });
}

/** Validate/project completely before handing off a single detached frame.
 * Overflow or malformed geometry never invokes the sink. */
export function submitPhysics2DDebugSnapshot (
    snapshot: Physics2DDebugSnapshot, sink: Physics2DDebugLineSink, options?: Physics2DDebugLineOptions,
): void {
    const frame = buildPhysics2DDebugLineFrame(snapshot, options);
    sink.replaceFrame(frame);
}
