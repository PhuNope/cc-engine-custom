// Explicit continuous-preview control capability. No discovery, global
// hooks, persisted credentials, automatic polling, or transport retry.
const PATH='/__cocos_debug/physics-2d/v1/playback';
const MAX_BYTES=1024;
const TIMEOUT_MS=2000;
const MAX_SEQUENCE=0xffffffff;
const encoder=new TextEncoder();

function endpoint(origin){
    if(typeof origin!=='string'||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(origin))
        throw Error('Invalid playback origin');
    const url=new URL(origin);
    if(url.origin!==origin||!url.port)throw Error('Invalid playback origin');
    return origin+PATH;
}

async function readCommand(response){
    const length=response.headers.get('content-length');
    if(response.headers.get('content-type')!=='application/json'
        ||!length||!/^\d+$/.test(length)||Number(length)<1||Number(length)>MAX_BYTES
        ||!response.body)throw Error('Invalid playback response headers');
    const reader=response.body.getReader();
    const bytes=new Uint8Array(Number(length));
    let offset=0;
    try{
        while(true){
            const {done,value}=await reader.read();
            if(done)break;
            if(!(value instanceof Uint8Array)||value.length>bytes.length-offset)
                throw Error('Playback response exceeds budget');
            bytes.set(value,offset);offset+=value.length;
        }
        if(offset!==bytes.length)throw Error('Truncated playback response');
    }finally{
        reader.releaseLock();
    }
    const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
    const packet=JSON.parse(text);
    // The server emits a flat compact JSON object. Permit ordinary JSON
    // whitespace but reject ambiguous duplicate keys/escaped field names
    // by checking the round-trip after stripping only external whitespace.
    const compact=text.replace(/("(?:[^"\\]|\\.)*")|[ \t\r\n]+/g,(_,quoted)=>quoted||'');
    if(!packet||typeof packet!=='object'||Array.isArray(packet)||JSON.stringify(packet)!==compact
        ||Object.keys(packet).length!==5||packet.version!==1||packet.kind!=='physics-playback-command'
        ||!Object.hasOwn(packet,'session')||!Object.hasOwn(packet,'sequence')
        ||!['pause','resume','step'].includes(packet.command))throw Error('Invalid playback command');
    return packet;
}

// Only locally selected fixed labels survive failure. Never forward raw
// exceptions or response data from the fetch/solver implementation.
export class PlaybackExchangeError extends Error {
    constructor(phase){
        super('Playback exchange failed');
        this.phase=phase;
    }
}

export class BrowserPlaybackPeer {
    #endpoint;
    #session;
    #authorization;
    #fetch;
    #closed=false;
    #active;
    #sequence=0;

    constructor(options,fetchImpl){
        this.#endpoint=endpoint(options.pageOrigin);
        if(typeof options.session!=='string'||!/^[0-9a-f]{32}$/.test(options.session)
            ||typeof options.tokenHex!=='string'||!/^[0-9a-f]{64}$/.test(options.tokenHex)
            ||/^0+$/.test(options.tokenHex)||typeof fetchImpl!=='function')
            throw Error('Invalid playback credentials or adapter');
        this.#session=options.session;
        this.#authorization='Bearer '+options.tokenHex;
        this.#fetch=fetchImpl;
    }

    // Poll, synchronously execute, then await ACK before returning to the
    // caller's sampling/tick loop. A caller must never tick concurrently.
    async exchange(playback,now){
        if(this.#closed||this.#active)throw Error('Playback peer unavailable');
        const controller=new AbortController();
        this.#active=controller;
        // Bound the whole poll/apply/ack exchange, not each leg separately.
        const timer=setTimeout(()=>controller.abort(),TIMEOUT_MS);
        let phase='poll-request';
        try{
            const poll=await this.#request({version:1,kind:'physics-playback-poll',session:this.#session},controller);
            if(poll.status===204){
                phase='poll-empty';
                await this.#empty(poll,controller);
                return null;
            }
            if(poll.status!==200)throw Error('Invalid playback poll status');
            phase='command-decode';
            const command=await readCommand(poll);
            this.#ensureActive(controller);
            if(command.session!==this.#session||!Number.isInteger(command.sequence)
                ||command.sequence!==this.#sequence+1||command.sequence>MAX_SEQUENCE)
                throw Error('Invalid playback command sequence');
            phase='command-apply';
            const before=playback.snapshot();
            const after=playback.apply(command.command,now());
            const validCount=Number.isSafeInteger(after.completedSteps)&&after.completedSteps>=0
                &&Number.isSafeInteger(before.completedSteps)&&before.completedSteps>=0;
            const validTransition=command.command==='pause'
                ?before.state==='running'&&after.state==='paused'&&after.completedSteps===before.completedSteps
                :command.command==='resume'
                    ?before.state==='paused'&&after.state==='running'&&after.completedSteps===before.completedSteps
                    :before.state==='paused'&&after.state==='paused'&&after.completedSteps===before.completedSteps+1;
            if(!validCount||!validTransition)throw Error('Invalid playback execution result');
            this.#ensureActive(controller);
            phase='ack-request';
            const ack=await this.#request({version:1,kind:'physics-playback-ack',session:this.#session,
                sequence:command.sequence,state:after.state,completedSteps:after.completedSteps},controller);
            if(ack.status!==204)throw Error('Invalid playback acknowledgement status');
            phase='ack-empty';
            await this.#empty(ack,controller);
            this.#sequence=command.sequence;
            return Object.freeze({sequence:this.#sequence,state:after.state,completedSteps:after.completedSteps});
        }catch{
            // No diagnostics from untrusted HTTP or underlying exceptions,
            // and no resend after ambiguous execution or acknowledgement.
            this.close();
            throw new PlaybackExchangeError(phase);
        }finally{
            clearTimeout(timer);
            controller.abort();
            this.#active=undefined;
        }
    }

    #ensureActive(controller){
        if(this.#closed||controller.signal.aborted)throw Error('Playback exchange closed');
    }

    async #empty(response,controller){
        if(response.headers.has('content-length'))
            throw Error('Unexpected playback response length');
        // Fetch implementations differ on null-body statuses. A stream
        // must still prove EOF without any payload, under the same deadline.
        // Never accumulate bytes or accept a nonempty chunk.
        if(response.body!==null){
            const reader=response.body.getReader();
            try{
                while(true){
                    const {done,value}=await reader.read();
                    this.#ensureActive(controller);
                    if(done)break;
                    if(!(value instanceof Uint8Array)||value.length!==0)
                        throw Error('Unexpected playback response body');
                }
            }finally{reader.releaseLock();}
        }
        this.#ensureActive(controller);
    }

    async #request(packet,controller){
        this.#ensureActive(controller);
        const body=JSON.stringify(packet);
        if(encoder.encode(body).length>MAX_BYTES)throw Error('Playback request exceeds budget');
        const fetchImpl=this.#fetch;
        const response=await fetchImpl(this.#endpoint,{
            method:'POST',mode:'same-origin',credentials:'omit',redirect:'error',
            cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal,
            headers:{'Content-Type':'application/json',Authorization:this.#authorization},body,
        });
        this.#ensureActive(controller);
        if(response.redirected||(response.url&&response.url!==this.#endpoint))
            throw Error('Invalid playback response origin');
        return response;
    }

    close(){
        this.#closed=true;
        this.#authorization='';
        this.#active?.abort();
    }
}
