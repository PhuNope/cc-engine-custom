/** Opt-in transport payload only. No networking, scheduling or authentication.
 * A session owner must establish identity and supply monotonically increasing
 * sequence numbers; receivers must reject frames from other sessions. */
import type { Physics2DDebugLineFrame, Physics2DDebugLineRole } from './physics-debug-lines';

export const PHYSICS_DEBUG_WIRE_MAX_LINES = 8192;
export const PHYSICS_DEBUG_WIRE_MAX_BYTES = 2 * 1024 * 1024;
export const PHYSICS_DEBUG_WIRE_MAX_COORDINATE = 1e9;

const ROLES: readonly Physics2DDebugLineRole[] = [
    'static-origin', 'dynamic-origin', 'kinematic-origin', 'collider-outline',
    'sensor-outline', 'geometry-aabb', 'joint-link',
];

function validCoordinate (value: number): boolean {
    return Number.isFinite(value) && Math.abs(value) <= PHYSICS_DEBUG_WIRE_MAX_COORDINATE;
}

/** Serialize only the declared fields, never native handles or arbitrary
 * object properties. A bounded frame is sent as one complete UTF-8 message. */
export function encodePhysics2DDebugPacket (
    session: string, sequence: number, frame: Physics2DDebugLineFrame,
): string {
    if (typeof session !== 'string' || session.length !== 32 || !/^[0-9a-f]{32}$/.test(session)) {
        throw new Error('Invalid physics debug session');
    }
    if (!Number.isInteger(sequence) || sequence < 1 || sequence > 0xffffffff) {
        throw new Error('Invalid physics debug sequence');
    }
    if (!frame || frame.version !== 1 || frame.units !== 'game-units'
        || !Array.isArray(frame.lines) || frame.lines.length > PHYSICS_DEBUG_WIRE_MAX_LINES) {
        throw new Error('Invalid physics debug wire frame');
    }
    const lines = [];
    for (const line of frame.lines) {
        if (!line || !line.from || !line.to || !ROLES.includes(line.role)
            || !validCoordinate(line.from.x) || !validCoordinate(line.from.y)
            || !validCoordinate(line.to.x) || !validCoordinate(line.to.y)) {
            throw new Error('Invalid physics debug wire line');
        }
        lines.push({ from: { x: line.from.x, y: line.from.y },
            to: { x: line.to.x, y: line.to.y }, role: line.role });
    }
    const payload = JSON.stringify({ version: 1, kind: 'physics-debug-2d',
        session, sequence, frame: { version: 1, units: 'game-units', lines } });
    // All serialized strings are from an ASCII allowlist; numbers are ASCII.
    if (payload.length > PHYSICS_DEBUG_WIRE_MAX_BYTES) {
        throw new Error('Physics debug wire byte budget exceeded');
    }
    return payload;
}
