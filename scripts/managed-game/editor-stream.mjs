import assert from 'node:assert/strict';
import { lstat, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

async function pending(path) {
    try {
        assert.ok((await lstat(path)).isFile(), 'Invalid Camera stream slot');
        return true;
    } catch (error) {
        if (error.code === 'ENOENT') return false;
        throw error;
    }
}

// Called serially by the host liveness loop. Rust removes the bootstrap
// image to subscribe, then acknowledges each consumed packet by unlinking it.
export class EditorStream {
    #initial;
    #slot;
    #session;
    #last;
    constructor(control, session, baseline) {
        this.#initial = join(control, 'editor-frame.png');
        this.#slot = join(control, 'editor-live.frame');
        this.#session = session;
        this.#last = baseline;
    }

    async offer(frames, capture, stopped) {
        assert.ok(Number.isSafeInteger(frames) && frames >= this.#last, 'Invalid Director progress');
        if (frames === this.#last) return;
        if (this.#initial) {
            if (await pending(this.#initial)) return;
            this.#initial = undefined;
        }
        if (await pending(this.#slot)) return;
        const captured = await capture();
        if (await stopped()) return;
        const png = Buffer.isBuffer(captured) ? captured : captured.png;
        const projection = Buffer.isBuffer(captured) ? undefined : captured.projection;
        if (projection) {
            // The same single slot/ACK guarantees metadata belongs to the
            // next packet. No production flags or wire format change.
            await writeFile(this.#slot+'.projection.json',JSON.stringify({...projection,packet:frames}),{flag:'wx'});
        }
        const header = Buffer.alloc(16);
        header.writeBigUInt64BE(this.#session);
        header.writeBigUInt64BE(BigInt(frames), 8);
        const temp = this.#slot + '.tmp';
        await writeFile(temp, Buffer.concat([header, png]), { flag: 'wx' });
        await rename(temp, this.#slot);
        this.#last = frames;
    }
}
