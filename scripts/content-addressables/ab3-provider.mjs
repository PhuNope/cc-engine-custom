// Explicit browser archive provider. AB4 will connect to AssetManager; this
// module does not deserialize/activate native scenes or execute content.
import {LIMITS,parseHeader,canonical} from './ab0-wire.mjs';
import {admitMetadata,check,isSha,sha256,validateArchiveIndex,validateFull} from './ab3-metadata.mjs';
import {IndexedDbArchiveCache,MemoryArchiveCache} from './ab3-cache.mjs';
const MiB=1024*1024;
const METADATA_MAX=3*LIMITS.index+256; // encoded JSON metadata container is binary length-prefixed
export const DEFAULT_POLICY=Object.freeze({version:1,mode:'full-file',memoryBytes:64*MiB,persistentBytes:256*MiB,timeoutMs:15000,attempts:3,backoffMs:250,maxConcurrent:4,maxInFlightBytes:256*MiB});
export function ValidatePolicy(p){
    check(p&&Object.keys(p).sort().join(',')===Object.keys(DEFAULT_POLICY).sort().join(','),'network policy shape');
    const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
    check(p.version===1&&['full-file','range'].includes(p.mode)&&int(p.memoryBytes,0,256*MiB)&&int(p.persistentBytes,0,256*MiB)&&int(p.timeoutMs,50,120000)&&int(p.attempts,1,5)&&int(p.backoffMs,0,10000)&&int(p.maxConcurrent,1,8)&&int(p.maxInFlightBytes,MiB,256*MiB),'network policy bounds');
    return Object.freeze({...p});
}
const aborted=()=>new DOMException('AB3 cancelled','AbortError');
const ensure=signal=>{if(signal?.aborted)throw aborted();};
function wait(ms,signal){return new Promise((ok,bad)=>{if(signal?.aborted)return bad(aborted());let t;const stop=()=>{clearTimeout(t);bad(aborted());};t=setTimeout(()=>{signal?.removeEventListener('abort',stop);ok();},ms);signal?.addEventListener('abort',stop,{once:true});});}
function baseUrl(base){const u=new URL(base);check(!u.username&&!u.password&&!u.search&&!u.hash&&(u.protocol==='https:'||u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)),'trusted HTTPS or loopback base');if(!u.pathname.endsWith('/'))u.pathname+='/';return u;}
const joinUrl=(base,path)=>new URL(path,base).href;
function retryable(message){const e=Error('AB3 '+message);e.retryable=true;return e;}
function stats(){return {requests:0,receivedBytes:0,retries:0,timeouts:0,memoryHits:0,persistentHits:0,cacheMisses:0,cacheErrors:0,cacheRejected:0,sharedWaiters:0,cancelledWaiters:0,integrityFailures:0};}
// Only literal expected lengths are admitted; Content-Encoding must be
// identity (browser fetch may otherwise transparently decode it).
async function transfer(url,{length,max,range,total,signal,progress,policy,meter,fetcher}){
    for(let attempt=1;attempt<=policy.attempts;attempt++){
        ensure(signal);const controller=new AbortController(),stop=()=>controller.abort();
        signal?.addEventListener('abort',stop,{once:true});let timed=false;
        const timer=setTimeout(()=>{timed=true;controller.abort();},policy.timeoutMs);
        let response,reader;
        try{
            meter.requests++;
            try{response=await fetcher(url,{method:'GET',headers:range?{Range:'bytes='+range[0]+'-'+range[1]}:{},signal:controller.signal,cache:'no-store',credentials:'omit',redirect:'error'});}catch(e){if(signal?.aborted)throw aborted();throw retryable(timed?'timeout':'network error');}
            if([408,429].includes(response.status)||response.status>=500)throw retryable('HTTP '+response.status);
            check(response.status===(range?206:200),'unexpected HTTP '+response.status);
            if(range)check(response.headers.get('Content-Range')==='bytes '+range[0]+'-'+range[1]+'/'+total,'invalid Content-Range');
            else check(!response.headers.has('Content-Range'),'unexpected Content-Range');
            check(!response.headers.has('Content-Encoding')||response.headers.get('Content-Encoding')==='identity','encoded transport not admitted');
            const raw=response.headers.get('Content-Length');check(raw!==null&&/^(0|[1-9][0-9]*)$/.test(raw),'missing/invalid Content-Length');const n=Number(raw);
            check(Number.isSafeInteger(n)&&n<=max&&(length===undefined||n===length),'HTTP body length mismatch');
            check(response.body||n===0,'missing response body');
            const out=new Uint8Array(n);let at=0;
            progress?.({phase:'download',attempt,received:0,total:n});
            if(response.body){
                reader=response.body.getReader();
                for(;;){
                    let r;try{r=await reader.read();}catch(e){if(signal?.aborted)throw aborted();throw retryable(timed?'timeout':'truncated/network body');}
                    if(r.done)break;
                    meter.receivedBytes+=r.value.byteLength;check(at+r.value.byteLength<=n,'oversized HTTP body');
                    out.set(r.value,at);at+=r.value.byteLength;progress?.({phase:'download',attempt,received:at,total:n});
                }
            }
            check(at===n,'truncated HTTP body');ensure(signal);return out;
        }catch(e){
            if(timed)meter.timeouts++;
            if(signal?.aborted)throw aborted();
            if(!e.retryable||attempt===policy.attempts)throw e;
            meter.retries++;
        }finally{
            clearTimeout(timer);signal?.removeEventListener('abort',stop);controller.abort();
            if(reader){try{await reader.cancel();}catch{}try{reader.releaseLock();}catch{}}
            else if(response?.body){try{await response.body.cancel();}catch{}}
        }
        await wait(Math.min(10000,policy.backoffMs*2**(attempt-1)),signal);
    }
    throw Error('AB3 retries exhausted');
}
function packMetadata(parts){
    let n=12;for(const b of parts)n+=b.length;
    check(n<=METADATA_MAX,'metadata budget');const out=new Uint8Array(n),v=new DataView(out.buffer);let at=12;
    parts.forEach((b,i)=>{v.setUint32(i*4,b.length,true);out.set(b,at);at+=b.length;});return out;
}
function unpackMetadata(b){
    check(b.length>=12&&b.length<=METADATA_MAX,'cached metadata budget');const v=new DataView(b.buffer,b.byteOffset,b.byteLength);let at=12,parts=[];
    for(let i=0;i<3;i++){const size=v.getUint32(i*4,true);check(size>0&&size<=LIMITS.index&&at+size<=b.length,'cached metadata length');parts.push(b.subarray(at,at+size));at+=size;}
    check(at===b.length,'cached metadata tail');return parts;
}

const PROVIDER_TOKEN=Symbol('admitted AB3 provider');
export class ArchiveProvider {
    #base;#meta;#policy;#persistent;#memory;#meter;#fetcher;#flights=new Map();#queue=[];#active=0;#reserved=0;#closed=false;#pinMap;
    constructor(token,base,meta,policy,persistent,meter,fetcher){
        check(token===PROVIDER_TOKEN,'use Open or FromMetadata');
        this.#base=base;this.#meta=meta;this.#policy=policy;this.#persistent=persistent;this.#memory=new MemoryArchiveCache(policy.memoryBytes);this.#meter=meter;this.#fetcher=fetcher;this.#pinMap=new Map(meta.pins.archives.map(p=>[p.id,p]));
    }
    static async Open(base,receiptPin,{policy=DEFAULT_POLICY,cacheName='default',persistent,offline=false,signal,fetcher=globalThis.fetch.bind(globalThis)}={}){
        ensure(signal);check(isSha(receiptPin),'independent receipt pin required');const url=baseUrl(base),p=ValidatePolicy(policy),meter=stats();
        if(p.persistentBytes===0){check(persistent==null,'persistent cache disabled by policy');persistent=null;}
        if(persistent===undefined&&p.persistentBytes>0&&globalThis.indexedDB){
            try{persistent=await IndexedDbArchiveCache.Open(cacheName,p.persistentBytes);}catch{meter.cacheErrors++;persistent=null;}
        }
        const k='metadata:'+receiptPin;let meta;
        try{
            if(persistent){
                try{const b=await persistent.Get(k,undefined,METADATA_MAX);if(b){try{meta=await admitMetadata(...unpackMetadata(b),receiptPin);meter.persistentHits++;}catch{meter.integrityFailures++;await persistent.Delete(k);}}}catch{meter.cacheErrors++;}
            }
            if(!meta){
                check(!offline,'offline metadata cache miss');const parts=[];
                for(const n of ['ab2-receipt.json','catalog.json','pins.json'])parts.push(await transfer(joinUrl(url,n),{max:LIMITS.index,signal,policy:p,meter,fetcher}));
                meta=await admitMetadata(...parts,receiptPin);ensure(signal);
                if(persistent){try{if(!await persistent.Put(k,packMetadata(parts)))meter.cacheRejected++;}catch{meter.cacheErrors++;}}
            }
            ensure(signal);return new ArchiveProvider(PROVIDER_TOKEN,url,meta,p,persistent,meter,fetcher);
        }catch(e){persistent?.Close?.();throw e;}
    }
    // Alternative bootstrap when a trusted app already has metadata bytes.
    static async FromMetadata(base,receiptPin,parts,{policy=DEFAULT_POLICY,persistent=null,fetcher=globalThis.fetch.bind(globalThis)}={}){
        const meta=await admitMetadata(...parts,receiptPin);return new ArchiveProvider(PROVIDER_TOKEN,baseUrl(base),meta,ValidatePolicy(policy),persistent,stats(),fetcher);
    }
    Metadata(){const enc=new TextEncoder();return [this.#meta.receipt,this.#meta.catalog,this.#meta.pins].map(x=>enc.encode(canonical(x)));}
    Describe(){return structuredClone({receiptSha256:this.#meta.receiptSha256,catalog:this.#meta.catalog,receipt:this.#meta.receipt,policy:this.#policy});}
    Stats(){return {...this.#meter,...{memory:this.#memory.Stats(),active:this.#active,queued:this.#queue.length,reservedBytes:this.#reserved,mode:this.#policy.mode}};}
    async CacheStats(){return this.#persistent?await this.#persistent.Stats():null;}
    async ClearCache(){check(!this.#flights.size&&this.#active===0,'cannot clear active cache');this.#memory.Clear();await this.#persistent?.Clear?.();}
    Close(){if(this.#closed)return;this.#closed=true;for(const f of this.#flights.values()){for(const w of [...f.waiters])w.finish(aborted());f.controller.abort();}this.#flights.clear();this.#memory.Clear();this.#persistent?.Close?.();}
    #drain(){
        while(this.#queue.length&&this.#active<this.#policy.maxConcurrent){
            const q=this.#queue[0];if(this.#reserved+q.size>this.#policy.maxInFlightBytes)break;
            this.#queue.shift();q.signal.removeEventListener('abort',q.stop);this.#active++;this.#reserved+=q.size;q.ok();
        }
    }
    async #slot(size,signal,fn){
        check(size<=this.#policy.maxInFlightBytes&&this.#queue.length<128,'in-flight quota');ensure(signal);
        await new Promise((ok,bad)=>{const q={size,signal,ok,stop:()=>{const i=this.#queue.indexOf(q);if(i>=0)this.#queue.splice(i,1);bad(aborted());this.#drain();}};
            signal.addEventListener('abort',q.stop,{once:true});this.#queue.push(q);this.#drain();});
        try{ensure(signal);return await fn();}finally{this.#active--;this.#reserved-=size;this.#drain();}
    }
    #join(k,options,work){
        check(!this.#closed,'provider closed');ensure(options.signal);
        let flight=this.#flights.get(k);
        if(!flight){
            check(this.#flights.size<128,'flight quota');flight={controller:new AbortController(),waiters:new Set(),last:null};this.#flights.set(k,flight);
            const f=flight;
            const notify=event=>{f.last=Object.freeze({...event});for(const w of f.waiters)try{w.progress?.(f.last);}catch{}};
            const settle=(error,value)=>{if(this.#flights.get(k)===f)this.#flights.delete(k);for(const w of [...f.waiters])w.finish(error,value);};
            Promise.resolve().then(()=>work(f.controller.signal,notify)).then(value=>settle(null,value),e=>settle(e));
        }else {check(flight.waiters.size<1024,'shared waiter quota');this.#meter.sharedWaiters++;}
        const f=flight;
        return new Promise((ok,bad)=>{
            const w={progress:options.onProgress,finish:(e,v)=>{if(!f.waiters.delete(w))return;options.signal?.removeEventListener('abort',stop);e?bad(e):ok(v);}};
            const stop=()=>{this.#meter.cancelledWaiters++;w.finish(aborted());if(!f.waiters.size){if(this.#flights.get(k)===f)this.#flights.delete(k);f.controller.abort();}};
            f.waiters.add(w);options.signal?.addEventListener('abort',stop,{once:true});if(options.signal?.aborted)stop();else if(f.last)try{w.progress?.(f.last);}catch{}
        });
    }
    async #obtain(k,length,max,options,validate,download){
        ensure(options.signal);check(!this.#closed,'provider closed');
        const cached=this.#memory.Get(k);if(cached){this.#meter.memoryHits++;try{options.onProgress?.({phase:'cache-hit',received:cached.bytes.length,total:cached.bytes.length});}catch{}return cached;}
        // Offline requests never join a network flight. It may inspect the
        // durable cache, but can never trigger a download or wait on one.
        const flightKey=k+(options.offline?':offline':'');
        return this.#join(flightKey,options,async(signal,progress)=>this.#slot(max,signal,async()=>{
            const mem=this.#memory.Get(k);if(mem){this.#meter.memoryHits++;return mem;}
            let bytes,verified;
            if(this.#persistent){
                try{
                    const raw=await this.#persistent.Get(k,length,max);
                    if(raw){try{verified=await validate(raw);bytes=raw;this.#meter.persistentHits++;}catch{this.#meter.integrityFailures++;await this.#persistent.Delete(k);}}
                }catch{this.#meter.cacheErrors++;}
            }
            ensure(signal);
            if(!bytes){
                this.#meter.cacheMisses++;check(!options.offline,'offline cache miss');
                bytes=await download(signal,progress);ensure(signal);progress({phase:'verify',received:bytes.length,total:bytes.length});
                try{verified=await validate(bytes);}catch(e){this.#meter.integrityFailures++;throw e;}
                ensure(signal);
                if(this.#persistent){try{if(!await this.#persistent.Put(k,bytes))this.#meter.cacheRejected++;}catch{this.#meter.cacheErrors++;}}
            }else progress({phase:'cache-hit',received:bytes.length,total:bytes.length});
            ensure(signal);const value={bytes,verified};this.#memory.Put(k,value);progress({phase:'verified',received:bytes.length,total:bytes.length});return value;
        }));
    }
    #send(route,pin,range,signal,progress){
        const n=range?range[1]-range[0]+1:pin.bytes;
        return transfer(joinUrl(this.#base,route.alias),{length:n,max:n,range,total:pin.bytes,signal,progress,policy:this.#policy,meter:this.#meter,fetcher:this.#fetcher});
    }
    async #full(route,pin,options){
        const key='full:'+pin.sha256;
        return this.#obtain(key,pin.bytes,pin.bytes,options,b=>validateFull(this.#meta,route,pin,b),(s,p)=>this.#send(route,pin,null,s,p));
    }
    async #rangeIndex(route,pin,options){
        const key='index:'+pin.sha256+':'+pin.indexSha256,max=Math.min(pin.bytes,64+LIMITS.index+15,this.#policy.maxInFlightBytes);
        return this.#obtain(key,undefined,max,options,async b=>{
            const hb=b.subarray(0,64),h=parseHeader(hb,pin.bytes);check(b.length===h.payloadOffset&&b.subarray(64+h.indexLength).every(n=>n===0),'range index padding/length');
            return validateArchiveIndex(this.#meta,route,pin,hb,b.subarray(64,64+h.indexLength));
        },async(s,p)=>{
            const header=await this.#send(route,pin,[0,63],s,p),h=parseHeader(header,pin.bytes);
            check(h.payloadOffset<=max,'range index in-flight quota');
            const rest=await this.#send(route,pin,[64,h.payloadOffset-1],s,p),b=new Uint8Array(h.payloadOffset);b.set(header);b.set(rest,64);return b;
        });
    }
    async #read(archive,id,options){
        check(!this.#closed,'provider closed');ensure(options.signal);
        const route=this.#meta.routes.get(archive),pin=this.#pinMap.get(archive);check(route&&pin&&this.#meta.byArchive.get(archive).has(id),'unknown object route');
        if(this.#policy.mode==='full-file'){
            const full=await this.#full(route,pin,options);ensure(options.signal);
            const o=full.verified.index.objects.find(x=>x.id===id);check(o,'missing object');return full.bytes.slice(o.offset,o.offset+o.encodedLength);
        }
        const entry=await this.#rangeIndex(route,pin,options),ix=entry.verified.index,idx=ix.objects.findIndex(o=>o.id===id);
        check(idx>=0,'missing range object');const o=ix.objects[idx],previous=idx===0?entry.verified.header.payloadOffset:ix.objects[idx-1].offset+ix.objects[idx-1].encodedLength;
        const pad=o.offset-previous,size=pad+o.encodedLength,key='range:'+pin.sha256+':'+o.id;
        const value=await this.#obtain(key,size,size,options,async b=>{check(b.length===size&&b.subarray(0,pad).every(n=>n===0),'range object padding');check(await sha256(b.subarray(pad))===o.id,'range payload hash');return true;},(s,p)=>size===0?Promise.resolve(new Uint8Array(0)):this.#send(route,pin,[previous,previous+size-1],s,p));
        ensure(options.signal);return value.bytes.slice(pad);
    }
    LoadRuntime(path,options={}){const t=this.#meta.runtime.get(path);check(t,'unknown runtime route');return this.#read(t.archiveId,t.objectId,options);}
    LoadSource(assetId,options={}){const t=this.#meta.assets.get(assetId);check(t,'unknown source asset');return this.#read(t.archiveId,t.objectId,options);}
    async ReadArchive(archive,options={}){
        check(!this.#closed&&this.#policy.mode==='full-file','whole archive read requires FullFile provider');ensure(options.signal);
        const route=this.#meta.routes.get(archive),pin=this.#pinMap.get(archive);check(route&&pin,'unknown archive');const full=await this.#full(route,pin,options);ensure(options.signal);return full.bytes.slice();
    }
    async PreloadArchive(archive,options={}){
        check(!this.#closed,'provider closed');ensure(options.signal);const route=this.#meta.routes.get(archive),pin=this.#pinMap.get(archive);check(route&&pin,'unknown archive');
        if(this.#policy.mode==='full-file'){await this.#full(route,pin,options);return {archive,coverage:'whole-archive'};}
        // Range is deliberately partial verification, not whole-file admission.
        await this.#rangeIndex(route,pin,options);return {archive,coverage:'verified-index'};
    }
}
