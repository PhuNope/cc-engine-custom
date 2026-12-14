// Called only after Engine pause and stable frames, with the completed
// boot oracle's cleanup result. A diagnostic is never a shutdown ACK.
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { recordQualificationFailure } from './qualification-failure.mjs';

export async function publishShutdown(control, evidence, cleanup) {
    try {
        if (cleanup?.chromiumShutdown !== 'graceful' || cleanup.cleanExit !== true) {
            throw new Error('Unconfirmed browser close');
        }
        await writeFile(join(control, 'shutdown-confirmed.json'), JSON.stringify(evidence), { flag: 'wx' });
    } catch (error) {
        await recordQualificationFailure(control, {
            phase: 'live-qualification', pipe: 'none', child: cleanup?.child, cleanup: true,
        });
        throw error;
    }
}
