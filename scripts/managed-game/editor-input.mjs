import assert from 'node:assert/strict';
import { lstat, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';

const keys = new Map([
    ['KeyW', ['w', 87]], ['KeyA', ['a', 65]], ['KeyS', ['s', 83]], ['KeyD', ['d', 68]],
    ['ArrowLeft', ['ArrowLeft', 37]], ['ArrowUp', ['ArrowUp', 38]],
    ['ArrowRight', ['ArrowRight', 39]], ['ArrowDown', ['ArrowDown', 40]], ['Space', [' ', 32]], ['Tab',['Tab',9]], ['Enter',['Enter',13]], ['ShiftLeft',['Shift',16]],['Backspace',['Backspace',8]],['Delete',['Delete',46]],['Home',['Home',36]],['End',['End',35]],
]);
for(let code=65;code<=90;code++){const letter=String.fromCharCode(code);keys.set('Key'+letter,[letter.toLowerCase(),code]);}
for(let id=0;id<=9;id++)keys.set('Digit'+id,[String(id),48+id]);
const coordinate = n => Number.isInteger(n) && n >= 0 && n <= 65535;
function valid(event) {
    if (!event || typeof event !== 'object') return false;
    const count = Object.keys(event).length;
    switch (event.type) {
    case 'reset': return count === 1;
    case 'pilot': return count === 2 && typeof event.enabled === 'boolean';
    case 'key': return count === 3 && keys.has(event.code) && typeof event.down === 'boolean';
    case 'text': return count===5 && typeof event.text==='string' && Buffer.byteLength(event.text,'utf8')<=1024 && Array.from(event.text).length<=256 && !/[\u0000-\u001f\u007f-\u009f]/u.test(event.text)
        && !Array.from(event.text).some(c=>/^[\ud800-\udfff]$/u.test(c)) && typeof event.composing==='boolean' && Number.isInteger(event.selection_start)&&Number.isInteger(event.selection_end)&&event.selection_start>=0&&event.selection_start<=event.selection_end&&event.selection_end<=event.text.length&&(event.composing||(event.selection_start===0&&event.selection_end===0));
    case 'wheel': return count===4 && coordinate(event.x) && coordinate(event.y) && Number.isInteger(event.delta) && event.delta!==0 && Math.abs(event.delta)<=1200;
    case 'move': return count === 3 && coordinate(event.x) && coordinate(event.y);
    case 'button': return count === 4 && coordinate(event.x) && coordinate(event.y) && typeof event.down === 'boolean';
    default: return false;
    }
}

export function validScenePose(event) {
    const vec=(v,n)=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=n);
    return !!event&&typeof event==='object'&&Object.keys(event).length===8&&event.type==='scenepose'
        &&Number.isSafeInteger(event.revision)&&event.revision>0
        &&vec(event.position,1e6)&&vec(event.euler,180)&&Math.abs(event.euler[0])<=90&&event.euler[2]===0
        &&(event.projection===0||event.projection===1)
        &&Number.isFinite(event.ortho_height)&&event.ortho_height>=0.001&&event.ortho_height<=1e6
        &&Number.isFinite(event.near)&&event.near>0&&Number.isFinite(event.far)&&event.far>event.near&&event.far<=2e6;
}

export function validSceneTransform(event) {
    const vec=(v,n)=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=n);
    return !!event&&typeof event==='object'&&Object.keys(event).length===6&&(event.type==='scenetransform'||event.type==='scenebindingtransform')
        &&Number.isSafeInteger(event.revision)&&event.revision>0
        &&(event.type==='scenetransform'?Number.isInteger(event.child)&&event.child>=0&&event.child<1024:Number.isInteger(event.binding)&&event.binding>=0&&event.binding<64)
        &&vec(event.position,1e5)&&vec(event.euler,36000)&&vec(event.scale,1e5)&&event.scale.every(x=>Math.abs(x)>=1e-5);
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
    #scene;
    #revision=0;

    constructor(control, session, transport, scene=false) {
        this.#slot = join(control, 'editor-input.json');
        this.#session = session.toString();
        this.#transport = transport;this.#scene=scene;
    }

    get held() { return this.#pressed || this.#held.size > 0; }
    get revision(){return this.#revision;}

    async poll(stopped,discard=false) {
        let info;
        try { info = await lstat(this.#slot); }
        catch (error) { if (error.code === 'ENOENT') return; throw error; }
        assert.ok(info.isFile() && info.size > 0 && info.size <= 48*1024, 'Invalid Camera input file');
        const packet = JSON.parse(await readFile(this.#slot, 'utf8'));
        assert.ok(packet && Object.keys(packet).length === 3 && packet.session === this.#session
            && Number.isSafeInteger(packet.sequence) && packet.sequence === this.#sequence + 1
            && Array.isArray(packet.events) && packet.events.length > 0 && packet.events.length <= 16
            && (this.#scene
                ? packet.events.length===1&&(validScenePose(packet.events[0])||validSceneTransform(packet.events[0]))&&packet.events[0].revision>this.#revision
                : packet.events.every(valid)), 'Invalid Camera input batch');
        if(discard){assert.ok(!this.#scene,'Scene input cannot be discarded as Game');await this.release();this.#sequence++;await unlink(this.#slot);return true;}
        let bounds;
        if (packet.events.some(event => event.type === 'move' || event.type === 'button' || event.type === 'wheel')) {
            bounds = await this.#transport.bounds();
            assert.ok(bounds && [bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)
                && bounds.x >= 0 && bounds.y >= 0 && bounds.width >= 1 && bounds.height >= 1
                && bounds.x + bounds.width <= 8192 && bounds.y + bounds.height <= 8192);
        }
        for (const event of packet.events) {
            if (await stopped()) return;
            if (this.#scene){
                if(event.type==='scenepose')await this.#transport.scenePose(event);
                else await this.#transport.sceneTransform(event);
                this.#revision=event.revision;
            } else if (event.type === 'reset') await this.release();
            else if (event.type === 'pilot') {
                await this.release();
                await this.#transport.pilot(event.enabled);
            } else if (event.type === 'key') await this.#key(event.code, event.down);
            else if(event.type==='text')await this.#transport.text?.(event);
            else {
                this.#point = {
                    x: bounds.x + event.x * (bounds.width - 1) / 65535,
                    y: bounds.y + event.y * (bounds.height - 1) / 65535,
                };
                if(event.type==="wheel")await this.#transport.mouse({...this.#point,type:"mouseWheel",deltaX:0,deltaY:event.delta,button:"none",buttons:this.#pressed?1:0});
                else await this.#mouse(event.down);
            }
        }
        this.#sequence++;
        await unlink(this.#slot);
        return true;
    }

    async #key(code, down) {
        if (this.#held.has(code) === down) return;
        const [key, windowsVirtualKeyCode] = keys.get(code);
        await this.#transport.key({ type: down ? 'rawKeyDown' : 'keyUp', code, key, windowsVirtualKeyCode,...(code!=='ShiftLeft'&&this.#held.has('ShiftLeft')?{modifiers:8}:{}) });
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
        // The Editor already validated that the primary press is inside the
        // visible Game View. Admit capture after the actual native click,
        // not solely via DOM pointer targeting in a headless embedded tab.
        if(!move&&down)await this.#transport.captureActions?.();
    }

    async release() {
        // Cancel armed UI action before emitting native cleanup release edges.
        await this.#transport.resetActions?.();
        await this.#transport.cancelControls?.();
        for (const code of this.#held) await this.#key(code, false);
        if (this.#pressed) await this.#mouse(false);
    }
}
