// Private-channel framing only. This module cannot qualify actual boot.
// The trusted host must not emit the returned response before boot proof.
const FRAME_BYTES = 172;
const CHALLENGE_MAGIC = Buffer.from('GRC1');
const READY_MAGIC = Buffer.from('GRR1');
const HEX = /^[a-f0-9]{64}$/;

export function encodeReadyResponse(challenge) {
    if (!Buffer.isBuffer(challenge) || challenge.length !== FRAME_BYTES
        || !challenge.subarray(0, 4).equals(CHALLENGE_MAGIC)
        || challenge.readBigUInt64BE(4) === 0n
        || !HEX.test(challenge.subarray(44, 108).toString('latin1'))
        || !HEX.test(challenge.subarray(108, 172).toString('latin1'))) {
        throw new Error('Invalid managed game readiness challenge');
    }
    const response = Buffer.from(challenge);
    READY_MAGIC.copy(response);
    return response;
}
