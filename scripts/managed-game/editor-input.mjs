import assert from 'node:assert/strict';
import { lstat, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';

const keys = new Map([
    ['KeyW', ['w', 87]], ['KeyA', ['a', 65]], ['KeyS', ['s', 83]], ['KeyD', ['d', 68]],
    ['ArrowLeft', ['ArrowLeft', 37]], ['ArrowUp', ['ArrowUp', 38]],
    ['ArrowRight', ['ArrowRight', 39]], ['ArrowDown', ['ArrowDown', 40]], ['Space', [' ', 32]],
]);
const coordinate = n => Number.isInteger(n) && n >= 0 && n <= 65535;
function valid(event) {
    if (!event || typeof event !== 'object') return false;
    const count = Object.keys(event).length;
    switch (event.type) {
    case 'reset': return count === 1;
    case 'pilot': return count === 2 && typeof event.enabled === 'boolean';
    case 'key': return count === 3 && keys.has(event.code) && typeof event.down === 'boolean';
    case 'move': return count === 3 && coordinate(event.x) && coordinate(event.y);
    case 'button': return count === 4 && coordinate(event.x) && coordinate(event.y) && typeof event.down === 'boolean';
    default: return false;
    }
}

// The transport is bound to one private browser target. The file never
// selects a method, target, script, text payload or operating-system shortcut.
export class EditorInput {
    #slot;
    #session;
    #transport;
    #sequence = 0;
    #held = new Set();
    #pressed = false;
    #point;

    constructor(control, session, transport) {
        this.#slot = join(control, 'editor-input.json');
        this.#session = session.toString();
        this.#transport = transport;
    }

    get held() { return this.#pressed || this.#held.size > 0; }

    async poll(stopped) {
        let info;
        try { info = await lstat(this.#slot); }
        catch (error) { if (error.code === 'ENOENT') return; throw error; }
        assert.ok(info.isFile() && info.size > 0 && info.size <= 2048, 'Invalid Camera input file');
        const packet = JSON.parse(await readFile(this.#slot, 'utf8'));
        assert.ok(packet && Object.keys(packet).length === 3 && packet.session === this.#session
            && Number.isSafeInteger(packet.sequence) && packet.sequence === this.#sequence + 1
            && Array.isArray(packet.events) && packet.events.length > 0 && packet.events.length <= 16
            && packet.events.every(valid), 'Invalid Camera input batch');
        let bounds;
        if (packet.events.some(event => event.type === 'move' || event.type === 'button')) {
            bounds = await this.#transport.bounds();
            assert.ok(bounds && [bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)
                && bounds.x >= 0 && bounds.y >= 0 && bounds.width >= 1 && bounds.height >= 1
                && bounds.x + bounds.width <= 8192 && bounds.y + bounds.height <= 8192);
        }
        for (const event of packet.events) {
            if (await stopped()) return;
            if (event.type === 'reset') await this.release();
            else if (event.type === 'pilot') {
                await this.release();
                await this.#transport.pilot(event.enabled);
            } else if (event.type === 'key') await this.#key(event.code, event.down);
            else {
                this.#point = {
                    x: bounds.x + event.x * (bounds.width - 1) / 65535,
                    y: bounds.y + event.y * (bounds.height - 1) / 65535,
                };
                await this.#mouse(event.down);
            }
        }
        this.#sequence++;
        await unlink(this.#slot);
        return true;
    }

    async #key(code, down) {
        if (this.#held.has(code) === down) return;
        const [key, windowsVirtualKeyCode] = keys.get(code);
        await this.#transport.key({ type: down ? 'rawKeyDown' : 'keyUp', code, key, windowsVirtualKeyCode });
        if (down) this.#held.add(code);
        else this.#held.delete(code);
    }

    async #mouse(down) {
        if (down === this.#pressed) return;
        const move = down === undefined;
        if (!move) this.#pressed = down;
        await this.#transport.mouse({
            ...this.#point, type: move ? 'mouseMoved' : down ? 'mousePressed' : 'mouseReleased',
            button: move ? 'none' : 'left', buttons: this.#pressed ? 1 : 0, clickCount: move ? 0 : 1,
        });
    }

    async release() {
        for (const code of this.#held) await this.#key(code, false);
        if (this.#pressed) await this.#mouse(false);
    }
}
