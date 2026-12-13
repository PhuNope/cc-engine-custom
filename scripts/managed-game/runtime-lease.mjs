// Private, trusted control directory. The owner atomically replaces the
// pulse file; use host monotonic time, not filesystem wall-clock timestamps.
import { lstat, readFile } from 'node:fs/promises';
export const LEASE_WINDOW_MS = 5000;
export const LEASE_EXPIRED_EXIT = 23;
export class LeaseExpiredError extends Error {}

export class RuntimeLease {
    #sequence = 0;
    #observedAt;
    constructor(now = performance.now()) { this.#observedAt = now; }

    async check(path, now = performance.now()) {
        if (!Number.isFinite(now) || now < this.#observedAt
            || now - this.#observedAt >= LEASE_WINDOW_MS) {
            throw new LeaseExpiredError('Runtime owner lease expired');
        }
        let info;
        try { info = await lstat(path); }
        catch (error) {
            if (error.code === 'ENOENT' && this.#sequence === 0) return;
            throw error;
        }
        if (!info.isFile() || info.size < 1 || info.size > 16) throw new Error('Invalid runtime owner lease');
        const text = (await readFile(path)).toString('latin1');
        if (!/^[1-9][0-9]{0,15}$/.test(text)) throw new Error('Invalid runtime owner pulse');
        const sequence = Number(text);
        if (!Number.isSafeInteger(sequence) || sequence < this.#sequence) throw new Error('Invalid runtime owner sequence');
        if (sequence > this.#sequence) {
            this.#sequence = sequence;
            this.#observedAt = now;
        }
    }
}
