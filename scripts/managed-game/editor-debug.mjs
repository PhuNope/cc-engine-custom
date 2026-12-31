// Session-bound, single outstanding request / bounded latest report slot.
import assert from 'node:assert/strict';
import {lstat,readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {join} from 'node:path';
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const safe=n=>Number.isSafeInteger(n)&&n>=0;
function value(v,field){
    if(field==='active')return typeof v==='boolean';
    const cap=field==='rotation'?36000:1e5;
    return Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<=cap&&(field!=='scale'||Math.abs(n)>=1e-5));
}
export function validDebugOperation(o){
    if(o?.type==='pause'||o?.type==='resume'||o?.type==='step')return exact(o,['type']);
    if(o?.type==='break_frame')return exact(o,['type','frame'])&&(o.frame===null||(safe(o.frame)&&o.frame>0));
    if(o?.type==='audio_play')return exact(o,['type','source','offset'])&&typeof o.source==='string'&&/^[0-9a-f-]{36}$/.test(o.source)&&Number.isFinite(o.offset)&&o.offset>=0&&o.offset<=120;
    if(o?.type==='audio_stop')return exact(o,['type','source'])&&typeof o.source==='string'&&/^[0-9a-f-]{36}$/.test(o.source);
    if(o?.type==='audio_bus')return exact(o,['type','bus','gain_db','mute','solo'])&&typeof o.bus==='string'&&o.bus.trim()===o.bus&&/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(o.bus)&&Number.isFinite(o.gain_db)&&o.gain_db>=-80&&o.gain_db<=12&&typeof o.mute==='boolean'&&typeof o.solo==='boolean'&&(o.bus!=='Master'||!o.solo);
    if(o?.type==='service_set')return exact(o,['type','name','expected','value'])&&typeof o.name==='string'&&o.name.trim()===o.name&&/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(o.name)&&[o.expected,o.value].every(v=>Number.isInteger(v)&&v>=-2147483648&&v<=2147483647);
    if(o?.type==='navigation_query')return exact(o,['type','start','goal'])&&[o.start,o.goal].every(p=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isInteger(v)&&v>=0&&v<32));
    return o?.type==='set' &&exact(o,['type','node','field','expected','value'])&&typeof o.node==='string'&&o.node.length>0&&o.node.length<=128&&!o.node.includes('\0')
        &&['position','scale','rotation','active'].includes(o.field)&&value(o.expected,o.field)&&value(o.value,o.field);
}
async function stat(path){try{const info=await lstat(path);assert.ok(info.isFile(),'Invalid debug slot');return info;}catch(e){if(e.code==='ENOENT')return null;throw e;}}
export class EditorDebug{
    #command;#report;#session;#transport;#seq=0;#serial=0;#last=-Infinity;#ok=true;#message='';
    paused=false;
    constructor(control,session,transport){this.#command=join(control,'editor-debug-command.json');this.#report=join(control,'editor-debug-report.json');this.#session=session.toString();this.#transport=transport;}
    async poll(stopped,release,now=performance.now()){
        let changed=false;
        const info=await stat(this.#command);
        if(info){
            assert.ok(info.size>0&&info.size<=2048,'Invalid debug command size');
            const req=JSON.parse(await readFile(this.#command,'utf8'));
            assert.ok(exact(req,['session','sequence','operation'])&&req.session===this.#session&&safe(req.sequence)&&req.sequence===this.#seq+1&&validDebugOperation(req.operation),'Invalid debug command');
            if(await stopped())return;
            if(['pause','resume','step'].includes(req.operation.type))await release();
            const result=await this.#transport.debugApply(req.operation);
            assert.ok(exact(result,['ok','message'])&&typeof result.ok==='boolean'&&typeof result.message==='string'&&result.message.length<=160,'Invalid debug command result');
            this.#ok=result.ok;this.#message=result.message;this.#seq=req.sequence;await unlink(this.#command);changed=true;
        }
        // Query actual state every host tick for breakpoint/paused liveness;
        // publish at bounded cadence, with immediate command acknowledgement.
        const status=await this.#transport.debugStatus();
        assert.ok(status&&typeof status.paused==='boolean'&&safe(status.frame),'Invalid debug liveness');
        if(status.paused&&!this.paused)await release();
        const transition=this.paused!==status.paused;this.paused=status.paused;
        if(await stopped())return;
        if(!changed&&!transition&&now-this.#last<250)return;
        if(await stat(this.#report))return;
        const data=await this.#transport.debugSnapshot();
        assert.ok(data&&typeof data.paused==='boolean'&&safe(data.frame),'Invalid remote snapshot');
        if(data.paused&&!this.paused)await release();this.paused=data.paused;
        const report=JSON.stringify({version:1,session:this.#session,serial:++this.#serial,ack:this.#seq,ok:this.#ok,message:this.#message,...data});
        assert.ok(Buffer.byteLength(report,'utf8')<=1024*1024,'Remote snapshot exceeds budget');
        const temp=this.#report+'.tmp';await writeFile(temp,report,{flag:'wx'});await rename(temp,this.#report);this.#last=now;
    }
}
