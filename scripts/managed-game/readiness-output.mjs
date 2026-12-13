// The live qualification host owns stdout exclusively as a private pipe.
// Node stream.end() does not guarantee OS-pipe EOF while the process lives.
import { writeSync, closeSync } from 'node:fs';

let consumed = false;
export function writeReadyAndClose(response) {
    if (consumed || !Buffer.isBuffer(response) || response.length !== 172
        || response.subarray(0, 4).toString('latin1') !== 'GRR1') {
        throw new Error('Invalid private readiness output');
    }
    consumed = true;
    try {
        let offset = 0;
        while (offset < response.length) {
            const count = writeSync(1, response, offset, response.length - offset);
            if (count <= 0) throw new Error('Private readiness write incomplete');
            offset += count;
        }
    } finally {
        closeSync(1);
    }
    // Never access process.stdout or fd 1 again in this host.
}
