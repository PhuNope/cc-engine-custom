// Managed Web Audio graph. Actual PCM data and analyser samples; no playback
// before a trusted GameCanvas gesture. No arbitrary scripts or stream URLs.
export const AUDIO_SYSTEM='managed-editor-audio-v1';
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const range=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const id=s=>typeof s==='string'&&s.trim()===s&&/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(s);
const uuid=s=>typeof s==='string'&&s.length===36&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
const bool=v=>typeof v==='boolean';
const check=p=>{if(!p)throw Error('Invalid managed audio configuration');};
const gain=v=>Math.pow(10,v/20);
export function validateAudio(meta,table){
    if(meta===undefined)return null;
    check(exact(meta,['version','mixer','sources'])&&meta.version===1&&Array.isArray(meta.sources)&&meta.sources.length<=32);
    const m=meta.mixer;check(exact(m,['version','buses','routes'])&&m.version===1&&Array.isArray(m.buses)&&m.buses.length>=1&&m.buses.length<=16&&m.routes&&typeof m.routes==='object'&&!Array.isArray(m.routes)&&Object.keys(m.routes).length<=16);
    const buses=new Map();
    for(const b of m.buses){
        check(exact(b,['id','label','parent','gain_db','mute','solo','sends','effects'])&&id(b.id)&&!buses.has(b.id)&&typeof b.label==='string'&&b.label.length>0&&new TextEncoder().encode(b.label).length<=64&&!/[\u0000-\u001f\u007f-\u009f]/u.test(b.label)
            &&range(b.gain_db,-80,12)&&bool(b.mute)&&bool(b.solo)&&Array.isArray(b.sends)&&b.sends.length<=4&&Array.isArray(b.effects)&&b.effects.length<=4);
        for(const e of b.effects){
            if(e?.kind==='low_pass'||e?.kind==='high_pass')check(exact(e,['kind','frequency','q'])&&range(e.frequency,20,20000)&&range(e.q,.1,20));
            else if(e?.kind==='compressor')check(exact(e,['kind','threshold','ratio','attack','release'])&&range(e.threshold,-80,0)&&range(e.ratio,1,20)&&range(e.attack,0,1)&&range(e.release,0,1));
            else if(e?.kind==='delay')check(exact(e,['kind','seconds','wet'])&&range(e.seconds,.01,1.5)&&range(e.wet,0,1));
            else check(false);
        }buses.set(b.id,b);
    }
    check(buses.has('Master'));
    for(const b of buses.values()){
        const targets=new Set();
        if(b.id==='Master')check(b.parent===null&&b.sends.length===0&&!b.solo);
        else{check(buses.has(b.parent)&&b.parent!==b.id);targets.add(b.parent);}
        for(const s of b.sends){check(exact(s,['target','gain_db'])&&buses.has(s.target)&&s.target!==b.id&&!targets.has(s.target)&&range(s.gain_db,-80,12));targets.add(s.target);}
    }
    const visiting=new Set(),done=new Set();
    const visit=k=>{if(done.has(k))return;check(!visiting.has(k));visiting.add(k);const b=buses.get(k);for(const to of [b.parent,...b.sends.map(s=>s.target)].filter(x=>x!==null))visit(to);visiting.delete(k);done.add(k);};
    for(const b of buses.keys())visit(b);
    for(const [clip,bus] of Object.entries(m.routes))check(uuid(clip)&&buses.has(bus));
    const nodes=new Set(table.filter(n=>n?.__type__==='cc.Node').map(n=>n._id)),ids=new Set(),clips=new Set(),manual=new Set();
    for(const s of meta.sources){
        check(exact(s,['id','owner','clip','bus','volume','looping','autoplay'])&&uuid(s.id)&&!ids.has(s.id)&&uuid(s.clip)&&buses.has(s.bus)&&s.bus===(m.routes[s.clip]??'Master')
            &&range(s.volume,0,1)&&bool(s.looping)&&bool(s.autoplay)&&(s.owner===null||nodes.has(s.owner)));
        if(s.owner===null){check(Object.hasOwn(m.routes,s.clip)&&!manual.has(s.clip)&&!s.autoplay&&!s.looping&&s.volume===1);manual.add(s.clip);}
        ids.add(s.id);clips.add(s.clip);
    }
    check(clips.size<=16&&manual.size===Object.keys(m.routes).length);return meta;
}
const str=(b,start,n)=>String.fromCharCode(...b.subarray(start,start+n));
export function pcmWav(b){
    const err=()=>{throw Error('Invalid managed PCM16 WAV');};
    if(!(b instanceof Uint8Array)||b.length>8*1024*1024||b.length<12||str(b,0,4)!=='RIFF'||str(b,8,4)!=='WAVE')err();
    const v=new DataView(b.buffer,b.byteOffset,b.byteLength),u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true);
    if(u32(4)!==b.length-8)err();
    let fmt=null,data=null;
    for(let p=12;p<b.length;){if(p+8>b.length)err();const name=str(b,p,4),len=u32(p+4),start=p+8,end=start+len;if(end>b.length)err();
        if(name==='fmt '){if(fmt!==null||len<16)err();fmt=start;}if(name==='data'){if(data!==null)err();data=[start,len];}
        p=end+(len&1);if(p>b.length)err();
    }
    if(fmt===null||data===null)err();
    const channels=u16(fmt+2),rate=u32(fmt+4),align=u16(fmt+12),len=data[1];
    if(u16(fmt)!==1||u16(fmt+14)!==16||!(channels===1||channels===2)||!Number.isInteger(rate)||rate<8000||rate>96000||align!==channels*2||u32(fmt+8)!==rate*align||len===0||len%align!==0||len/align/rate>120)err();
    const frames=len/align;return {channels,rate,frames,duration:frames/rate,sample:(channel,frame)=>v.getInt16(data[0]+frame*align+channel*2,true)/32768};
}
export function decodeAudioPacket(b,meta){
    if(!(b instanceof Uint8Array)||b.length<6||b.length>16*1024*1024||str(b,0,4)!=='AUV1')throw Error('Invalid audio packet');
    const view=new DataView(b.buffer,b.byteOffset,b.byteLength),count=view.getUint16(4,true),wanted=new Set(meta.sources.map(s=>s.clip)),out=new Map();
    if(count!==wanted.size||count>16)throw Error('Audio clip inventory mismatch');
    let pos=6,previous='';
    for(let i=0;i<count;i++){
        if(pos+40>b.length)throw Error('Truncated audio packet');const clip=str(b,pos,36),len=view.getUint32(pos+36,true);pos+=40;
        if(!wanted.has(clip)||out.has(clip)||clip<=previous||len>8*1024*1024||pos+len>b.length)throw Error('Invalid audio clip identity');
        out.set(clip,pcmWav(b.subarray(pos,pos+len)));previous=clip;pos+=len;
    }
    if(pos!==b.length)throw Error('Audio packet trailing bytes');return out;
}
export function soloAllows(buses,bus){
    if(!buses.some(b=>b.solo))return true;
    const map=new Map(buses.map(b=>[b.id,b]));
    for(let b=map.get(bus),n=0;b&&n<16;b=map.get(b.parent),n++){if(b.solo)return true;}
    return false;
}
export function meter(samples){
    let peak=0,sum=0;for(const v of samples){if(!Number.isFinite(v))throw Error('Nonfinite audio sample');peak=Math.max(peak,Math.abs(v));sum+=v*v;}
    return {peak,rms:Math.sqrt(sum/samples.length)};
}
// Native DynamicsCompressorNode.reduction is gain reduction BEFORE the
// Web Audio mandated makeup gain. Post-fader RMS is a separate measurement.
export function compressorReductions(compressors){
    return compressors.map(n=>{const v=n.reduction;if(!range(v,-160,0))throw Error('Invalid native compressor reduction');return v;});
}
// Real Web Audio only, context created synchronously inside a trusted click.
export function installAudio(cc,scene,meta,clips){
    const director=cc.director;if(director.getSystem(AUDIO_SYSTEM))throw Error('Duplicate audio mixer');
    const configs=meta.mixer.buses.map(b=>({...b,sends:b.sends.slice(),effects:b.effects.slice()})),nodes=new Map(),buffers=new Map(),voices=new Map(),owned=[];
    const owners=new Map();const walk=n=>{owners.set(n.uuid,n);for(const child of n.children)walk(child);};walk(scene);
    for(const s of meta.sources)if(s.owner!==null&&!owners.has(s.owner))throw Error('Missing AudioSource owner');
    const system=new cc.System();let context=null,state='locked',disposed=false,unlocking=false,auto=false,output=null,resetGraph=false,closing=null;
    const keep=node=>{owned.push(node);return node;};
    const canvas=document.getElementById('GameCanvas');
    const find=id=>meta.sources.find(s=>s.id===id);
    const alive=s=>s.owner===null||owners.get(s.owner)?.activeInHierarchy===true;
    const reroute=()=>{
        if(!context)return;
        for(const b of configs){const r=nodes.get(b.id);r.fader.gain.value=b.mute?0:gain(b.gain_db);}
        for(const [id,v] of voices){const s=find(id);v.fader.gain.value=soloAllows(configs,s.bus)?s.volume:0;}
    };
    const stop=id=>{const v=voices.get(id);if(!v)return false;voices.delete(id);v.source.onended=null;try{v.source.stop();}catch{}v.source.disconnect();v.fader.disconnect();return true;};
    const stopAll=()=>{for(const id of [...voices.keys()])stop(id);if(output){output.gain.value=0;resetGraph=true;}};
    const play=(id,offset=0)=>{
        const s=find(id),b=s&&buffers.get(s.clip);
        if(state!=='running'||context?.state!=='running'||cc.game.isPaused()||!s||!b||!alive(s)||!range(offset,0,b.duration)||offset>=b.duration||(!voices.has(id)&&voices.size>=32))return false;
        if(resetGraph){for(const n of owned)n.disconnect();owned.length=0;nodes.clear();resetGraph=false;build();}
        stop(id);const source=context.createBufferSource(),fader=context.createGain();source.buffer=b;source.loop=s.looping;
        fader.gain.value=soloAllows(configs,s.bus)?s.volume:0;source.connect(fader);fader.connect(nodes.get(s.bus).input);
        const row={source,fader,start:context.currentTime,offset};voices.set(id,row);
        source.onended=()=>{if(voices.get(id)===row){voices.delete(id);source.disconnect();fader.disconnect();}};
        try{source.start(0,offset);}catch{stop(id);return false;}return true;
    };
    function build(){
        if(!buffers.size)for(const [clip,w] of clips){
            const b=context.createBuffer(w.channels,w.frames,w.rate);
            for(let c=0;c<w.channels;c++){const dst=b.getChannelData(c);for(let i=0;i<w.frames;i++)dst[i]=w.sample(c,i);}buffers.set(clip,b);
        }
        for(const b of configs){
            const input=keep(context.createGain()),compressors=[];let last=input;
            for(const e of b.effects){
                if(e.kind==='delay'){
                    const wet=keep(context.createGain()),dry=keep(context.createGain()),delay=keep(context.createDelay(2)),sum=keep(context.createGain());
                    dry.gain.value=1-e.wet;wet.gain.value=e.wet;delay.delayTime.value=e.seconds;
                    last.connect(dry);dry.connect(sum);last.connect(delay);delay.connect(wet);wet.connect(sum);last=sum;
                }else if(e.kind==='compressor'){
                    const n=keep(context.createDynamicsCompressor());n.threshold.value=e.threshold;n.ratio.value=e.ratio;n.attack.value=e.attack;n.release.value=e.release;compressors.push(n);last.connect(n);last=n;
                }else{
                    const n=keep(context.createBiquadFilter());n.type=e.kind==='low_pass'?'lowpass':'highpass';n.frequency.value=Math.min(e.frequency,context.sampleRate/2);n.Q.value=e.q;last.connect(n);last=n;
                }
            }
            const fader=keep(context.createGain()),analyser=keep(context.createAnalyser());analyser.fftSize=1024;
            last.connect(fader);fader.connect(analyser);nodes.set(b.id,{input,fader,analyser,compressors,samples:new Float32Array(1024)});
        }
        // Actual master output limiter; meters remain post-fader before
        // this safety stage, so overload and clipping risk are visible.
        output=keep(context.createGain());
        const limiter=keep(context.createDynamicsCompressor());limiter.threshold.value=-3;limiter.knee.value=0;limiter.ratio.value=20;limiter.attack.value=0;limiter.release.value=.1;
        output.connect(limiter);limiter.connect(context.destination);
        for(const b of configs){
            const out=nodes.get(b.id).analyser;
            if(b.parent===null)out.connect(output);else out.connect(nodes.get(b.parent).input);
            for(const s of b.sends){const g=keep(context.createGain());g.gain.value=gain(s.gain_db);out.connect(g);g.connect(nodes.get(s.target).input);}
        }reroute();
    }
    async function unlock(e){
        if(disposed||unlocking||e.target!==canvas||!e.isTrusted||cc.game.isPaused())return;
        if(state==='running'&&context?.state==='running')return;unlocking=true;
        try{
            if(!context){const C=globalThis.AudioContext??globalThis.webkitAudioContext;if(!C){state='unavailable';return;}context=new C();build();}
            await context.resume();if(disposed)return;state=context.state==='running'?'running':'locked';
            if(state==='running'&&!auto){auto=true;for(const s of meta.sources)if(s.autoplay&&alive(s))play(s.id);}
        }catch{state='unavailable';stopAll();}finally{unlocking=false;}
    }
    const dispose=()=>{
        if(disposed)return closing;disposed=true;stopAll();globalThis.removeEventListener('pointerdown',unlock,true);globalThis.removeEventListener('mousedown',unlock,true);globalThis.removeEventListener('pagehide',releaseEvent);
        director.off(cc.Director.EVENT_BEFORE_SCENE_LAUNCH,releaseEvent);director.unregisterSystem(system);for(const n of owned)n.disconnect();owned.length=0;buffers.clear();nodes.clear();
        state='closed';if(context&&context.state!=='closed'){closing=context.close();return closing;}
    };
    const releaseEvent=()=>{void Promise.resolve(dispose()).catch(()=>{});};
    system.update=()=>{for(const id of voices.keys())if(!alive(find(id)))stop(id);};
    system.play=play;system.stop=stop;system.stopAll=stopAll;system.dispose=dispose;
    system.setBus=(id,db,mute,solo)=>{
        const b=configs.find(b=>b.id===id);if(!b||!range(db,-80,12)||!bool(mute)||!bool(solo)||(id==='Master'&&solo))return false;
        b.gain_db=db;b.mute=mute;b.solo=solo;reroute();return true;
    };
    system.snapshot=()=>({state,buses:configs.map(b=>{
        const r=nodes.get(b.id);let sample=null;
        if(state==='running'&&context?.state==='running'&&r){r.analyser.getFloatTimeDomainData(r.samples);sample=meter(r.samples);}
        return {id:b.id,gain_db:b.gain_db,mute:b.mute,solo:b.solo,peak:sample?.peak??null,rms:sample?.rms??null,compressor_reduction_db:sample?compressorReductions(r.compressors):[]};}),
        sources:meta.sources.map(s=>{const v=voices.get(s.id),d=clips.get(s.clip).duration;return {id:s.id,clip:s.clip,bus:s.bus,owner:s.owner,playing:!!v,looping:s.looping,duration:d,position:v?(s.looping?(v.offset+context.currentTime-v.start)%d:Math.min(d,v.offset+context.currentTime-v.start)):0};})});
    director.registerSystem(AUDIO_SYSTEM,system,85);director.on(cc.Director.EVENT_BEFORE_SCENE_LAUNCH,releaseEvent);
    globalThis.addEventListener('pointerdown',unlock,true);globalThis.addEventListener('mousedown',unlock,true);globalThis.addEventListener('pagehide',releaseEvent);return system;
}
