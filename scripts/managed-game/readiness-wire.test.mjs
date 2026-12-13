import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeReadyResponse } from './readiness-wire.mjs';

function fixture() {
    const frame = Buffer.alloc(172);
    frame.write('GRC1', 0, 'ascii');
    frame.writeBigUInt64BE(0xfedcba9876543210n, 4);
    for (let i = 0; i < 32; i++) frame[12 + i] = i;
    frame.write('a'.repeat(64), 44, 'ascii');
    frame.write('b'.repeat(64), 108, 'ascii');
    return frame;
}

test('response preserves the full session, challenge and identities without mutation', () => {
    const input = fixture();
    const before = Buffer.from(input);
    const response = encodeReadyResponse(input);
    assert.equal(response.subarray(0, 4).toString('ascii'), 'GRR1');
    assert.deepEqual(response.subarray(4), input.subarray(4));
    assert.deepEqual(input, before);
    response[12] = 255;
    assert.deepEqual(input, before);
});

test('malformed frames reject without exposing challenge bytes', () => {
    const wrongMagic = fixture(); wrongMagic.write('CDB1');
    const zeroSession = fixture(); zeroSession.fill(0, 4, 12);
    const upperHex = fixture(); upperHex[44] = 65;
    const nonAscii = fixture(); nonAscii[108] = 225;
    const wrongScene = fixture(); wrongScene[171] = 103;
    for (const input of [null, new Uint8Array(172), fixture().subarray(0, 171),
        Buffer.concat([fixture(), Buffer.alloc(1)]), wrongMagic, zeroSession,
        upperHex, nonAscii, wrongScene]) {
        assert.throws(() => encodeReadyResponse(input), /^Error: Invalid managed game readiness challenge$/);
    }
});
