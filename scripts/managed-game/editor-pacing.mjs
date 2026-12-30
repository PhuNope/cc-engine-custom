import { watch } from 'node:fs';

const ACTIVE_MS = 1000 / 30;
const IDLE_MS = 100;
const ACTIVE_TAIL_MS = 500;

// Notifications only wake the serial supervisor. Normal file validation,
// lease checks and the single-packet limit still apply on every wake.
export class EditorPacing {
    #now;
    #watcher;
    #wake;
    #pending = false;
    #last;
    #activeUntil = -Infinity;

    constructor(control, now = () => performance.now(), observe = watch) {
        this.#now = now;
        this.#last = now() - IDLE_MS;
        try {
            this.#watcher = observe(control, { persistent: false });
            this.#watcher.on('error', () => this.#stopWatching());
            this.#watcher.on('change', (_, file) => {
                if (file !== 'editor-input.json' && file !== 'editor-debug-command.json' && file !== 'stop') return;
                if (this.#wake) this.#wake();
                else this.#pending = true;
            });
        } catch {
            // Missing OS watcher support leaves timed checks in place.
            this.#stopWatching();
        }
    }

    #remaining(now) {
        const interval = now < this.#activeUntil ? ACTIVE_MS : IDLE_MS;
        return this.#last + interval - now;
    }

    async wait() {
        if (this.#pending) {
            this.#pending = false;
            return;
        }
        const ms = Math.ceil(this.#remaining(this.#now()));
        if (ms <= 0) return;
        await new Promise(resolve => {
            const finish = () => {
                clearTimeout(timer);
                this.#wake = undefined;
                resolve();
            };
            const timer = setTimeout(finish, ms);
            this.#wake = finish;
        });
    }

    captureDue(active) {
        const now = this.#now();
        if (active) this.#activeUntil = now + ACTIVE_TAIL_MS;
        if (this.#remaining(now) > 0) return false;
        this.#last = now;
        return true;
    }

    #stopWatching() {
        this.#watcher?.close();
        this.#watcher = undefined;
    }

    close() {
        this.#stopWatching();
        this.#wake?.();
    }
}
