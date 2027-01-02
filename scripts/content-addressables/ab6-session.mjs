// Signed generation admission over the actual AB3 archive provider and AB4
// ResourcePackage. No remote JS/scene/effect activation. Old leases and
// native imports remain valid, new raw data is addressed by the active generation.
import {ArchiveProvider,DEFAULT_POLICY} from './ab3-provider.mjs';
import {ResourcePackage} from './ab4-resource-package.mjs';
import {admitMetadata,validateFull,sha256} from './ab3-metadata.mjs';
import {GenerationJournal} from './ab6-journal.mjs';
import {LIMITS} from './ab0-wire.mjs';
import {MAX_GENERATION,check,trustPolicy,validateCompatibility,authenticate,validateManifest,validateChangedBytes} from './ab6-contract.mjs';
const ensure=s=>{if(s?.aborted)throw new DOMException('AB6 cancelled','AbortError')};
const endpoint=b=>{const u=new URL(b);check(!u.username&&!u.password&&!u.search&&!u.hash&&(u.protocol==='https:'||u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)),'HTTPS or loopback endpoint required');if(!u.pathname.endsWith('/'))u.pathname+='/';return u;};
async function fetchBytes(base,name,max,signal,fetcher){
 ensure(signal);const ctl=new AbortController(),stop=()=>ctl.abort(),timer=setTimeout(()=>ctl.abort(),15000);signal?.addEventListener('abort',stop,{once:true});
 let reader;
 try{const r=await fetcher(new URL(name,base),{cache:'no-store',credentials:'omit',redirect:'error',signal:ctl.signal});
 const raw=r.headers.get('Content-Length');check(r.status===200&&r.body&&/^(0|[1-9][0-9]*)$/.test(raw??'')&&Number(raw)>0&&Number(raw)<=max&&!r.headers.has('Content-Range')&&(!r.headers.has('Content-Encoding')||r.headers.get('Content-Encoding')==='identity'),'invalid signed metadata transport '+name);
 const out=new Uint8Array(Number(raw));let at=0;reader=r.body.getReader();for(;;){const x=await reader.read();if(x.done)break;check(at+x.value.length<=out.length,'metadata size changed');out.set(x.value,at);at+=x.value.length;}check(at===out.length,'metadata truncated');ensure(signal);return out;
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',stop);ctl.abort();if(reader){await reader.cancel().catch(()=>{});reader.releaseLock();}}
}
const response=b=>new Response(b,{status:200,headers:{'Content-Length':String(b.byteLength),'Content-Type':'application/octet-stream'}});
const policy=Object.freeze({...DEFAULT_POLICY,mode:'full-file',memoryBytes:MAX_GENERATION,persistentBytes:0,maxInFlightBytes:MAX_GENERATION});
const view=(resource,native)=>Object.freeze({
 Describe:()=>resource.Describe(),Stats:()=>resource.Stats(),CacheStats:()=>resource.CacheStats(),FindLabel:(...a)=>resource.FindLabel(...a),
 LoadBundle:(...a)=>resource.LoadBundle(...a),Preload:(...a)=>resource.Preload(...a),LoadSource:(...a)=>resource.LoadSource(...a),ReadRuntime:(...a)=>resource.ReadRuntime(...a),
 LoadAsset:(...a)=>native.LoadAsset(...a),Instantiate:(...a)=>native.Instantiate(...a),LoadScene:(...a)=>native.LoadScene(...a),ActivateScene:(...a)=>native.ActivateScene(...a),
 Close:()=>{throw Error('AB6 active generation belongs to update session');}
});
export class ArchiveGenerationSession{
 #base;#current;#native;#registry;#trust;#logical;#journal;#key;#fetcher;#retired=[];#busy=false;#sequence=0;#closed=false;
 constructor(base,pkg,witness,trust,journal,fetcher,registry){
  this.#base=base;this.#native=pkg;this.#registry=registry;this.#trust=trust;this.#logical=witness;this.#journal=journal;this.#fetcher=fetcher;
  this.#key=base.meta.receiptSha256+':'+trust.publisher;this.#current={...base,pkg,view:pkg};
 }
 static async Open({baseProvider,basePackage,witness,trust,journal,registry=null,fetcher=globalThis.fetch.bind(globalThis),cacheName='default',signal}){
  ensure(signal);const p=trustPolicy(trust),parts=baseProvider.Metadata(),meta=await admitMetadata(...parts,baseProvider.Describe().receiptSha256);
  check(meta.pins.archives.reduce((n,a)=>n+a.bytes,0)<=MAX_GENERATION,'base generation quota');
  check(basePackage.Describe().receiptSha256===meta.receiptSha256,'base package/provider mismatch');
  const logical=await validateCompatibility(witness,meta),store=journal??await GenerationJournal.Open(cacheName);
  const s=new ArchiveGenerationSession({provider:baseProvider,parts,meta},basePackage,logical,p,store,fetcher,registry);
  const record=await store.Load(s.#key);if(record){try{await s.#restore(record,signal);}catch(e){if(!journal)store.Close();throw e;}}
  return s;
 }
 Current(){check(!this.#closed,'session closed');return this.#current.view;}
 Describe(){return {basePin:this.#base.meta.receiptSha256,activePin:this.#current.meta.receiptSha256,generation:this.#current.meta.catalog.generation,sequence:this.#sequence,retired:this.#retired.length,busy:this.#busy};}
 Collect(){
  const keep=[];for(const g of this.#retired){const s=g.pkg.Stats();if(s.pending||Object.keys(s.assets).length||Object.keys(s.bundles).length)keep.push(g);else g.pkg.Close();}
  this.#retired=keep;return keep.length;
 }
 #activate(candidate,sequence,reservation){
  const prior=this.#current;
  if(reservation)reservation.Commit();else if(this.#registry)this.#registry.Replace(candidate.meta.catalog.packageId,prior.view,candidate.view);
  this.#current=candidate;this.#sequence=sequence;if(prior.meta.receiptSha256!==this.#base.meta.receiptSha256)this.#retired.push(prior);
 }
 async #fromRecord(record,signal){
  check(record&&record.version===1&&record.basePin===this.#base.meta.receiptSha256&&record.channel===this.#trust.channel&&record.publisher===this.#trust.publisher,'durable publisher/channel mismatch');
  const auth=await authenticate(record.manifest,record.signature,this.#trust),m=auth.manifest;
  check(record.pin===m.nextReceiptSha256&&record.sequence===m.sequence&&record.generation===m.generation,'durable pointer mismatch');
  const old=await admitMetadata(...record.previousParts,m.previousReceiptSha256),next=await admitMetadata(...record.parts,m.nextReceiptSha256);
  validateManifest(m,this.#base.meta,old,next,this.#logical);
  check(Array.isArray(record.archives)&&record.archives.length===next.catalog.archives.length&&record.archives.reduce((n,x)=>n+x[1].byteLength,0)<=MAX_GENERATION,'durable archive inventory');
  const retained=new Map(record.archives);check(retained.size===record.archives.length,'duplicate cached archive');
  const base=endpoint('https://ab6-cache.invalid/'); // virtual transport, never fetched
  const provider=await ArchiveProvider.FromMetadata(base,m.nextReceiptSha256,record.parts,{policy,fetcher:async url=>{
    const a=next.catalog.archives.find(a=>new URL(a.alias,base).href===String(url));check(a&&retained.has(a.id),'offline archive missing');return response(retained.get(a.id));}});
  try{
   for(const a of next.catalog.archives){ensure(signal);await provider.PreloadArchive(a.id,{signal});}
   const changed=new Map();for(const c of m.changes)changed.set(c.id,await provider.LoadSource(c.id,{signal}));validateChangedBytes(m,next,changed,this.#logical);
   const pkg=new ResourcePackage(provider);return {provider,meta:next,parts:record.parts,pkg,view:view(pkg,this.#native)};
  }catch(e){provider.Close();throw e;}
 }
 async #restore(record,signal){const candidate=await this.#fromRecord(record,signal);this.#activate(candidate,record.sequence);}
 async Install(url,{signal,onProgress}={}){
  check(!this.#closed&&!this.#busy,'session closed or update already in progress');ensure(signal);this.Collect();check(this.#retired.length<1,'release old generation leases before another update');this.#busy=true;let candidate,reservation,committed=false;
  try{
   const base=endpoint(url),prev=this.#current,beforePrior=prev.provider.Stats();
   const manifest=await fetchBytes(base,'manifest.json',LIMITS.index,signal,this.#fetcher),signature=await fetchBytes(base,'signature.json',4096,signal,this.#fetcher);
   const auth=await authenticate(manifest,signature,this.#trust),m=auth.manifest;
   check(m.baseReceiptSha256===this.#base.meta.receiptSha256&&m.previousReceiptSha256===prev.meta.receiptSha256&&m.sequence>this.#sequence,'replay, downgrade or wrong previous generation');
   const parts=[];for(const name of ['ab2-receipt.json','catalog.json','pins.json'])parts.push(await fetchBytes(base,name,LIMITS.index,signal,this.#fetcher));
   const next=await admitMetadata(...parts,m.nextReceiptSha256);validateManifest(m,this.#base.meta,prev.meta,next,this.#logical);
   const reused=new Map(m.archives.filter(a=>a.reuse).map(a=>[new URL(a.alias,base).href,a]));
   const provider=await ArchiveProvider.FromMetadata(base,m.nextReceiptSha256,parts,{policy,fetcher:async (url,options)=>{
    const a=reused.get(String(url));if(a){const b=await prev.provider.ReadArchive(a.id,{signal:options.signal});return response(b);}
    return this.#fetcher(url,options);
   }});
   candidate={provider,meta:next,parts,pkg:null,view:null};
   const archives=[];let completed=0,loadedBytes=0;
   for(const a of m.archives){
    ensure(signal);const b=await provider.ReadArchive(a.id,{signal});archives.push([a.id,b]);completed++;loadedBytes+=a.bytes;
    try{onProgress?.({phase:'verified-archive',id:a.id,reuse:a.reuse,completed,total:m.archives.length,bytes:loadedBytes});}catch{}
   }
   const changed=new Map();for(const c of m.changes)changed.set(c.id,await provider.LoadSource(c.id,{signal}));validateChangedBytes(m,next,changed,this.#logical);
   candidate.pkg=new ResourcePackage(provider);candidate.view=view(candidate.pkg,this.#native);
   // Verify registry ownership BEFORE durable CAS. No await between
   // successful commit response and pointer replacement.
   if(this.#registry)reservation=this.#registry.ReserveReplacement(next.catalog.packageId,prev.view,candidate.view);
   ensure(signal);
   const record={version:1,basePin:this.#base.meta.receiptSha256,pin:m.nextReceiptSha256,publisher:m.publisher,channel:m.channel,sequence:m.sequence,generation:m.generation,manifest,signature,previousParts:prev.parts,parts,archives};
   await this.#journal.Commit(this.#key,prev.meta.receiptSha256,record,signal);
   committed=true;this.#activate(candidate,m.sequence,reservation);
   const afterPrior=prev.provider.Stats();
   return Object.freeze({generation:m.generation,sequence:m.sequence,pin:m.nextReceiptSha256,reused:m.archives.filter(x=>x.reuse).length,changed:m.archives.filter(x=>!x.reuse).length,downloadBytes:m.archives.filter(x=>!x.reuse).reduce((n,x)=>n+x.bytes,0),previousArchiveNetworkBytes:afterPrior.receivedBytes-beforePrior.receivedBytes,previousArchiveRequests:afterPrior.requests-beforePrior.requests,transport:provider.Stats()});
  }finally{if(!committed){reservation?.Cancel();candidate?.provider.Close();}this.#busy=false;}
 }
 Close(){check(!this.#registry,'registry-mounted update session lives until player reload');check(!this.#busy,'update in progress');this.Collect();check(this.#retired.length===0,'release retired generation leases');if(this.#current.meta.receiptSha256!==this.#base.meta.receiptSha256)this.#current.pkg.Close();this.#journal.Close?.();this.#closed=true;}
}
