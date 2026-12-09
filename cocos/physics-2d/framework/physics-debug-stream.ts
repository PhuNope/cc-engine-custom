/** Framing for a caller-owned local byte stream (native/Node host).
 * The host owns socket creation, secure token provisioning and lifetime.
 * No browser socket, automatic connection, retries or frame scheduling. */
import { encodePhysics2DDebugPacket, PHYSICS_DEBUG_WIRE_MAX_BYTES } from './physics-debug-wire';
import type { Physics2DDebugLineFrame } from './physics-debug-lines';

/** CPD1 + 32 raw bytes of a separately provisioned random bearer token.
 * Never derive this token from the session ID or persist it in build assets. */
export function createPhysics2DDebugStreamPreamble (tokenHex: string): Uint8Array {
    if (typeof tokenHex !== 'string' || tokenHex.length !== 64 || !/^[0-9a-f]{64}$/.test(tokenHex)
        || /^0+$/.test(tokenHex)) {
        throw new Error('Invalid physics debug transport token');
    }
    const preamble = new Uint8Array(36);
    preamble.set([0x43, 0x50, 0x44, 0x31]);
    for (let i = 0; i < 32; i++) {
        preamble[4 + i] = Number.parseInt(tokenHex.slice(i * 2, i * 2 + 2), 16);
    }
    return preamble;
}

/** One u32 big-endian byte length followed by one complete v1 JSON packet.
 * The canonical producer emits ASCII only, which is a subset of UTF-8. */
export function encodePhysics2DDebugStreamFrame (
    session: string, sequence: number, frame: Physics2DDebugLineFrame,
): Uint8Array {
    const packet = encodePhysics2DDebugPacket(session, sequence, frame);
    if (packet.length === 0 || packet.length > PHYSICS_DEBUG_WIRE_MAX_BYTES) {
        throw new Error('Invalid physics debug transport frame length');
    }
    const bytes = new Uint8Array(4 + packet.length);
    new DataView(bytes.buffer).setUint32(0, packet.length, false);
    for (let i = 0; i < packet.length; i++) {
        const code = packet.charCodeAt(i);
        if (code > 0x7f) throw new Error('Invalid non-ASCII physics debug packet');
        bytes[4 + i] = code;
    }
    return bytes;
}
