// Browser installed feature admission. Pinned same-origin bytes only. This is
// not a remote script loader; BF5 will integrate actual AssetManager routes.
const PRIVATE=Symbol('BF4 verified manifest');
const MAX_MANIFEST=8*1024*1024,MAX_BYTES=64*1024*1024,MAX_FILE=32*1024*1024;
const sorted=x=>[...new Set(x)].sort(),canonical=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v),eq=(a,b)=>canonical(a)===canonical(b);
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),safe=p=>typeof p==='string'&&p.length<=256&&/^[a-zA-Z0-9_.@/-]+$/.test(p)&&p.split('/').every(x=>x&&x!=='.'&&x!=='..');
function error(code,message){const e=new Error('BF4 '+message);e.code=code;return e;}
const assert=(v,m)=>{if(!v)throw error('INVALID_MANIFEST',m);};
const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
const UTF8=new TextDecoder('utf-8',{fatal:true}),ENC=new TextEncoder();
function closure(rows,roots,edges){const s=new Set(),q=[...roots];while(q.length){const p=q.pop();if(s.has(p))continue;assert(rows.has(p),'unknown DAG member '+p);s.add(p);q.push(...edges(rows.get(p)));}return s;}
function index(rows,key,max){assert(Array.isArray(rows)&&rows.length<=max,'invalid table '+key);const map=new Map();for(const r of rows){const k=r?.[key];assert(typeof k==='string'&&k.length<=256&&!map.has(k),'duplicate/missing '+key);map.set(k,r);}return map;}
function orderCheck(ids,rows,deps){assert(Array.isArray(ids)&&ids.length===rows.size&&new Set(ids).size===ids.length,'order mismatch');const ranks=new Map(ids.map((id,i)=>[id,i]));for(const [id,r] of rows){assert(ranks.has(id),'unknown order');for(const d of deps(r))assert(ranks.has(d)&&ranks.get(d)<ranks.get(id),'cycle or missing dependency');}}
function validate(m,abi){
 assert(m&&m.version===1&&m.target==='web-webgl2'&&m.status==='installed-compiled-admission'&&m.compiledAbiSha256===abi&&hex(m.bf3Fingerprint)&&hex(m.registrySourceSha256)&&hex(m.fingerprint)&&m.runtimeQualified===false&&m.remoteExecutableAllowed===false,'identity/ABI mismatch');
 const files=index(m.files,'path',1024),chunks=index(m.chunks,'id',128),features=index(m.featureOwners,'id',64),classes=index(m.classRequirements,'id',256),bundles=index(m.bundles,'id',128);let bytes=0;
 for(const [path,f] of files){assert(safe(path)&&path.startsWith('engine/')&&/\.(mjs|js)$/.test(path)&&hex(f.sha256)&&Number.isSafeInteger(f.bytes)&&f.bytes>0&&f.bytes<=MAX_FILE&&Number.isSafeInteger(f.utf16Length)&&f.utf16Length>0&&f.utf16Length<=f.bytes,'invalid executable row');bytes+=f.bytes;
  assert(Array.isArray(f.static)&&Array.isArray(f.dynamic)&&Array.isArray(f.spans)&&f.spans.length<=4096,'module imports');let end=0;
  for(const s of f.spans){assert(Number.isSafeInteger(s.start)&&Number.isSafeInteger(s.end)&&s.start>=end&&s.end>s.start&&s.end<=f.utf16Length&&typeof s.raw==='string'&&s.raw.length===s.end-s.start&&files.has(s.target)&&['static','dynamic'].includes(s.kind),'invalid literal span');end=s.end;}
  assert(eq(sorted(f.spans.filter(s=>s.kind==='static').map(s=>s.target)),f.static)&&eq(sorted(f.spans.filter(s=>s.kind==='dynamic').map(s=>s.target)),f.dynamic),'literal dependency mismatch');
 }assert(bytes<=MAX_BYTES,'executable byte budget');orderCheck(m.fileOrder,files,f=>[...f.static,...f.dynamic]);
 const featureOwners=new Map();
 for(const [id,c] of chunks){assert(files.has(c.entry)&&Array.isArray(c.features)&&Array.isArray(c.publicExports)&&Array.isArray(c.dependencies)&&eq(sorted(c.publicExports),c.publicExports),'invalid chunk');assert(eq(sorted(closure(files,[c.entry],f=>[...f.static,...f.dynamic])),c.files),'chunk file closure');for(const f of c.features){assert(features.get(f)?.chunkId===id&&!featureOwners.has(f),'feature ownership');featureOwners.set(f,id);}}
 assert(featureOwners.size===features.size&&chunks.has('boot'),'missing feature owner or boot');orderCheck(m.chunkOrder,chunks,c=>c.dependencies);
 const boot=chunks.get('boot');assert(!boot.dependencies.length,'boot dependencies');for(const [id,c] of chunks)if(id!=='boot')assert(c.dependencies.includes('boot')&&!boot.files.includes(c.entry),'boot couples optional chunk');
 for(const [id,r] of classes){assert(safeClass(id)&&features.has(r.feature)&&chunks.get(features.get(r.feature).chunkId).publicExports.includes(r.export)&&['component','asset','node','data'].includes(r.kind),'class requirement mismatch');}
 for(const b of bundles.values()){assert(Array.isArray(b.chunks)&&b.chunks.includes('boot')&&Array.isArray(b.requiredFeatures),'invalid bundle');const c=closure(chunks,b.chunks,r=>r.dependencies);assert(eq(m.chunkOrder.filter(id=>c.has(id)),b.chunks),'bundle dependency closure');assert(eq(sorted(b.chunks.flatMap(id=>chunks.get(id).files)),b.files)&&b.requiredFeatures.every(f=>features.has(f)&&c.has(features.get(f).chunkId)),'bundle file/feature route');}
 assert(bundles.has('startup'),'missing startup');return{files,chunks,features,classes,bundles};
}
const safeClass=x=>typeof x==='string'&&/^[A-Za-z0-9_.:@/-]{1,128}$/.test(x);
async function boundedFetch(url,limit,{timeout,expectedBytes,expectedHash}){
 const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),timeout);
 try{
  let response;try{response=await fetch(url,{redirect:'error',credentials:'same-origin',cache:'no-store',signal:ac.signal});}catch(e){throw error(ac.signal.aborted?'TIMEOUT':'TRANSPORT',String(e));}
  if(response.status!==200)throw error([408,429,500,502,503,504].includes(response.status)?'TRANSPORT':'HTTP','HTTP '+response.status);
  const length=response.headers.get('Content-Length'),encoding=(response.headers.get('Content-Encoding')??'identity').toLowerCase();if(!['identity','gzip','br','deflate'].includes(encoding))throw error('INTEGRITY','unqualified content encoding');if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_FILE+65536||encoding==='identity'&&(Number(length)>limit||expectedBytes!==undefined&&Number(length)!==expectedBytes)))throw error('INTEGRITY','content length mismatch');
  const reader=response.body?.getReader();if(!reader)throw error('TRANSPORT','missing response stream');const pieces=[];let total=0;
  try{while(true){let r;try{r=await reader.read()}catch(e){throw error(ac.signal.aborted?'TIMEOUT':'TRANSPORT',String(e));}if(r.done)break;total+=r.value.length;if(total>limit)throw error('INTEGRITY','body exceeds pin');pieces.push(r.value);}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  if(expectedBytes!==undefined&&total!==expectedBytes)throw error('INTEGRITY','body size mismatch');
  const b=new Uint8Array(total);let off=0;for(const p of pieces){b.set(p,off);off+=p.length;}
  if(await sha(b)!==expectedHash)throw error('INTEGRITY','SHA-256 mismatch');return b;
 }finally{clearTimeout(timer);}
}
function waitFor(p,flight,{signal,timeout=30000}={}){
 if(!Number.isSafeInteger(timeout)||timeout<1||timeout>120000)return Promise.reject(error('INVALID_REQUEST','invalid waiter deadline'));
 if(signal?.aborted)return Promise.reject(error('CANCELLED','caller cancelled'));
 flight.waiters++;return new Promise((resolve,reject)=>{let done=false;const finish=(cb,v)=>{if(done)return;done=true;flight.waiters--;clearTimeout(timer);signal?.removeEventListener('abort',cancel);cb(v);};const cancel=()=>finish(reject,error('CANCELLED','caller cancelled'));const timer=setTimeout(()=>finish(reject,error('TIMEOUT','caller deadline')),timeout);signal?.addEventListener('abort',cancel,{once:true});p.then(v=>finish(resolve,v),e=>finish(reject,e));});
}
const immutable=x=>Object.freeze(x);
function classMatches(cc,ctor,kind){if(typeof ctor!=='function')return false;if(kind==='data')return true;const base=kind==='component'?cc.Component:kind==='asset'?cc.Asset:cc.Node;return typeof base==='function'&&(ctor===base||ctor.prototype instanceof base);}
function resolveClass(cc,id){return cc.js?.getClassByName(id)??cc.js?.getClassById(id);}
function verifyExports(ns,expected){if(!eq(Object.keys(ns).sort(),expected))throw error('ABI','compiled export surface mismatch');}
function featureAdapter(id,ns,cc){
 switch(id){
 case 'tween': {const C=ns.TweenSystem;if(typeof C!=='function'||typeof ns.tween!=='function'||!cc.director)throw error('REGISTRY','Tween adapter missing');let system=cc.director.getSystem(C.ID);if(!system){system=new C();C.instance=system;cc.director.registerSystem(C.ID,system,cc.System.Priority.MEDIUM);}if(!(system instanceof C)||C.instance!==system)throw error('REGISTRY','Tween system identity');break;}
 case 'animation': {const C=ns.AnimationManager??cc.cclegacy.AnimationManager;if(typeof C!=='function')throw error('REGISTRY','Animation adapter missing');let sys=cc.director.getSystem(C.ID);if(!sys){sys=new C();cc.director.registerSystem(C.ID,sys,cc.System.Priority.HIGH);}if(!(sys instanceof C))throw error('REGISTRY','Animation system identity');break;}
 case 'skeletal-animation': if(typeof ns.SkeletalAnimation!=='function')throw error('REGISTRY','SkeletalAnimation class missing');break;
 case 'graphics': if(!ns.Graphics||cc.cclegacy.UI?.graphicsAssembler!==ns.graphicsAssembler||!cc.builtinResMgr?.get('ui-graphics-material')?.passes?.length)throw error('REGISTRY','Graphics assembler registration missing');break;
 case 'audio': if(typeof ns.AudioSource!=='function'||typeof ns.AudioClip!=='function'||!['.wav','.mp3','.ogg','.m4a'].every(x=>typeof cc.assetManager.downloader.handlers[x]==='function'&&typeof cc.assetManager.factory._producers[x]==='function'))throw error('REGISTRY','Audio registration missing');break;
 case 'video': if(typeof ns.VideoPlayer!=='function')throw error('REGISTRY','Video class missing');break;
 case 'webview': if(typeof ns.WebView!=='function')throw error('REGISTRY','WebView class missing');break;
 case 'sorting-2d':case 'mask':case 'rich-text':case 'base':case '2d':case 'ui':case '3d':case 'custom-pipeline':case 'gfx-webgl2':break;
 default: throw error('UNSUPPORTED','unqualified feature '+id);
 }
}
export class RuntimeFeatureRegistry {
 #map;#base;#abi;#manifestSha;#options;#files=new Map();#blobs=new Map();#imports=new Map();#bundles=new Map();#ready=new Map();#featureReady=new Set();#queue=Promise.resolve();#boot=null;#inited=false;#poison=false;#closed=false;#stats={requests:0,retries:0,fileWaiters:0,imports:0,initialized:0,admitted:0};
 static async Open({base,expectedManifestSha256,expectedCompiledAbi,attempts=2,attemptTimeout=15000}){
  if(!hex(expectedManifestSha256)||!hex(expectedCompiledAbi)||!Number.isSafeInteger(attempts)||attempts<1||attempts>3||!Number.isSafeInteger(attemptTimeout)||attemptTimeout<100||attemptTimeout>60000)throw error('INVALID_REQUEST','installed pins/policy required');
  const url=new URL(base,location.href);if(url.origin!==location.origin||!url.pathname.endsWith('/')||url.search||url.hash||url.username||url.password)throw error('INVALID_REQUEST','same-origin installed base required');
  const raw=await boundedFetch(new URL('bf4-admission.json',url),MAX_MANIFEST,{timeout:attemptTimeout,expectedHash:expectedManifestSha256});
  const text=UTF8.decode(raw),m=JSON.parse(text);assert(canonical(m)===text,'noncanonical manifest');const {fingerprint,...body}=m;assert(await sha(ENC.encode(canonical(body)))===fingerprint,'manifest fingerprint mismatch');
  const map=validate(m,expectedCompiledAbi);return new RuntimeFeatureRegistry(PRIVATE,map,url,expectedCompiledAbi,expectedManifestSha256,{attempts,attemptTimeout});
 }
 constructor(token,map,base,abi,manifestSha,options){if(token!==PRIVATE)throw error('INVALID_MANIFEST','use pinned Open');this.#map=map;this.#base=base;this.#abi=abi;this.#manifestSha=manifestSha;this.#options=options;}
 Describe(){return structuredClone({admissionSha256:this.#manifestSha,compiledAbiSha256:this.#abi,bundles:[...this.#map.bundles.values()],classRequirements:[...this.#map.classes.values()],featureOwners:[...this.#map.features.values()]});}
 ValidateBundleIntent(intent){this.#checkActive();if(!this.#inited)throw error('BOOT_REQUIRED','CompleteBoot before bundle admission');const {b,classes}=this.#validateIntent(intent);this.#checkClasses(classes.filter(id=>this.#ready.has(this.#map.features.get(this.#map.classes.get(id).feature).chunkId)),new Map(),this.#ready.get('boot'));return Object.freeze({id:b.id});}
 IsBootNamespace(cc){return this.#inited&&this.#ready.get('boot')===cc;}
 Stats(){return immutable({...this.#stats,verifiedFiles:this.#files.size,blobs:this.#blobs.size,readyChunks:this.#ready.size,readyFeatures:this.#featureReady.size,bootReady:this.#inited,poisoned:this.#poison,closed:this.#closed});}
 #checkActive(){if(this.#closed)throw error('CLOSED','registry closed');if(this.#poison)throw error('POISONED','new admission disabled after module evaluation/registry failure');}
 #verified(path){if(this.#files.has(path)){this.#stats.fileWaiters++;return this.#files.get(path);}
  const f=this.#map.files.get(path);let p=(async()=>{for(let i=0;i<this.#options.attempts;i++){try{this.#stats.requests++;return await boundedFetch(new URL(path,this.#base),f.bytes,{timeout:this.#options.attemptTimeout,expectedBytes:f.bytes,expectedHash:f.sha256});}catch(e){if(!['TRANSPORT','TIMEOUT'].includes(e.code)||i+1===this.#options.attempts)throw e;this.#stats.retries++;}}})();this.#files.set(path,p);p.catch(()=>{if(this.#files.get(path)===p)this.#files.delete(path);});return p;}
 async #blob(path){if(this.#blobs.has(path))return this.#blobs.get(path);const f=this.#map.files.get(path);
  const task=(async()=>{const bytes=await this.#verified(path),source=UTF8.decode(bytes);if(source.length!==f.utf16Length)throw error('INTEGRITY','UTF16 length mismatch');
   const refs=new Map();for(const dep of sorted([...f.static,...f.dynamic]))refs.set(dep,await this.#blob(dep));
   let out=source;for(const span of [...f.spans].reverse()){if(source.slice(span.start,span.end)!==span.raw)throw error('INTEGRITY','literal token mismatch');out=out.slice(0,span.start)+JSON.stringify(refs.get(span.target))+out.slice(span.end);}
   return URL.createObjectURL(new Blob([out],{type:'text/javascript'}));})();this.#blobs.set(path,task);task.catch(()=>{if(this.#blobs.get(path)===task)this.#blobs.delete(path);});return task;}
 async #prefetch(files){await Promise.all(files.map(p=>this.#verified(p)));await Promise.all(files.map(p=>this.#blob(p)));}
 #import(id){if(this.#imports.has(id))return this.#imports.get(id);const c=this.#map.chunks.get(id);const p=(async()=>{const url=await this.#blob(c.entry);this.#stats.imports++;const ns=await import(url);verifyExports(ns,c.publicExports);return ns;})();this.#imports.set(id,p);return p;}
 async Boot({signal,timeout=30000}={}){this.#checkActive();if(signal?.aborted)throw error('CANCELLED','caller cancelled');if(this.#boot){return waitFor(this.#boot.promise,this.#boot,{signal,timeout});}
  const f={waiters:0,promise:null};f.promise=(async()=>{await this.#prefetch(this.#map.chunks.get('boot').files);if(!f.waiters)throw error('CANCELLED','all boot waiters cancelled before evaluation');this.#checkActive();try{return await this.#import('boot');}catch(e){this.#poison=true;throw e;}})();this.#boot=f;f.promise.catch(()=>{if(!this.#poison&&this.#boot===f)this.#boot=null;});return waitFor(f.promise,f,{signal,timeout});}
 async CompleteBoot(){this.#checkActive();if(this.#inited)return this.#ready.get('boot');if(!this.#boot)throw error('BOOT_REQUIRED','boot module not loaded');const cc=await this.#boot.promise;if(!cc.game?.inited)throw error('BOOT_REQUIRED','game initialization has not completed');if(this.#inited)return this.#ready.get('boot');
  try{for(const f of this.#map.chunks.get('boot').features)featureAdapter(f,cc,cc);this.#ready.set('boot',cc);for(const f of this.#map.chunks.get('boot').features)this.#featureReady.add(f);this.#inited=true;this.#stats.initialized++;return cc;}catch(e){this.#poison=true;throw e;}}
 #validateIntent(intent){
  if(!intent||intent.compiledAbiSha256!==this.#abi||typeof intent.bundleId!=='string')throw error('ABI','wrong compiled ABI or invalid intent');
  const b=this.#map.bundles.get(intent.bundleId);if(!b)throw error('UNKNOWN_BUNDLE','bundle absent from installed manifest');
  const required=intent.requiredFeatures??b.requiredFeatures,classes=intent.requiredClasses??[],events=intent.eventDocuments??[];
  if(!Array.isArray(required)||!Array.isArray(classes)||!Array.isArray(events)||required.length>64||classes.length>256||events.length>256||new Set(required).size!==required.length||new Set(classes).size!==classes.length||!eq(sorted(required),b.requiredFeatures))throw error('UNSUPPORTED','bundle feature demand differs from installed scope');
  const ids=new Set(b.chunks);if(b.chunks.some(id=>this.#map.chunks.get(id).features.includes('graphics'))&&!this.#ready.get('boot')?.builtinResMgr?.get('ui-graphics-material')?.passes?.length)throw error('RESOURCE_REQUIRED','verified Graphics built-in material must be installed before activation');for(const id of classes){const c=this.#map.classes.get(id);if(!c||!ids.has(this.#map.features.get(c.feature).chunkId))throw error('UNKNOWN_CLASS','class not admitted '+id);}
  if(events.length){const boot=this.#ready.get('boot'),registry=intent.callableRegistry;if(typeof boot?.CallableRegistry!=='function'||!(registry instanceof boot.CallableRegistry))throw error('REGISTRY','trusted callable registry required');for(const doc of events){try{registry.validateDocument(doc)}catch(e){throw error('REGISTRY','callable document rejected: '+String(e.message));}}}
  return{b,classes:[...classes]};
 }
 #checkClasses(classes,staged,cc){for(const id of classes){const c=this.#map.classes.get(id),chunk=this.#map.features.get(c.feature).chunkId,ns=staged.get(chunk)??this.#ready.get(chunk),ctor=ns?.[c.export];if(!classMatches(cc,ctor,c.kind)||resolveClass(cc,id)!==ctor)throw error('REGISTRY','class/type identity mismatch '+id);}}
 async AdmitBundle(intent,options={}){return (await this.AdmitBundles([intent],options))[0];}
 // All bundle intents are validated, verified and staged as one closure.
 // A single caller cannot publish a partially admitted dependency set.
 async AdmitBundles(intents,options={}){
  this.#checkActive();if(!this.#inited)throw error('BOOT_REQUIRED','CompleteBoot before bundle admission');
  if(options.signal?.aborted)throw error('CANCELLED','caller cancelled');
  if(!Array.isArray(intents)||!intents.length||intents.length>128)throw error('INVALID_REQUEST','bundle closure quota');
  const rows=intents.map(x=>this.#validateIntent(x)),cc=this.#ready.get('boot'),classes=sorted(rows.flatMap(x=>x.classes)),ids=sorted(rows.map(x=>x.b.id));
  if(ids.length!==rows.length)throw error('INVALID_REQUEST','duplicate bundle intent');
  this.#checkClasses(classes.filter(id=>this.#ready.has(this.#map.features.get(this.#map.classes.get(id).feature).chunkId)),new Map(),cc);
  const key=JSON.stringify(ids),chunkIds=new Set(rows.flatMap(x=>x.b.chunks)),chunks=[...this.#map.chunks.keys()].filter(id=>chunkIds.has(id));
  // Topological order is already guaranteed by validated per-route order;
  // union it explicitly, never rely on manifest insertion order.
  const order=[],seen=new Set();const visit=id=>{if(seen.has(id))return;seen.add(id);for(const d of this.#map.chunks.get(id).dependencies)visit(d);order.push(id);};chunks.forEach(visit);
  let flight=this.#bundles.get(key);if(!flight){flight={waiters:0,promise:null};const fetches=this.#prefetch(sorted(rows.flatMap(x=>x.b.files)));
   flight.promise=(async()=>{await fetches;if(!flight.waiters)throw error('CANCELLED','all waiters cancelled before evaluation');const run=this.#queue.then(async()=>{
     this.#checkActive();if(!flight.waiters)throw error('CANCELLED','all waiters cancelled before evaluation');
     const staged=new Map(),newFeatures=[];let evaluated=false;
     try{for(const id of order){if(this.#ready.has(id))continue;evaluated=true;const ns=await this.#import(id);staged.set(id,ns);}
      for(const [id,ns] of staged)for(const f of this.#map.chunks.get(id).features){featureAdapter(f,ns,cc);newFeatures.push(f);}
      const known=[...this.#map.classes.values()].filter(c=>staged.has(this.#map.features.get(c.feature).chunkId)).map(c=>c.id);
      this.#checkClasses(known,staged,cc);for(const [id,ns] of staged){this.#ready.set(id,ns);this.#stats.initialized++;}for(const f of newFeatures)this.#featureReady.add(f);
      this.#stats.admitted+=ids.length;return true;
     }catch(e){if(evaluated)this.#poison=true;throw e;}
    });this.#queue=run.catch(()=>{});return run;})();this.#bundles.set(key,flight);flight.promise.catch(()=>{if(this.#bundles.get(key)===flight)this.#bundles.delete(key);});
  }
  await waitFor(flight.promise,flight,options);this.#checkClasses(classes,new Map(),cc);
  return immutable(rows.map(({b})=>immutable({id:b.id,compiledAbiSha256:this.#abi,features:immutable([...b.requiredFeatures]),chunks:immutable([...b.chunks])})));
 }
 GetReadyFeature(id){const owner=this.#map.features.get(id)?.chunkId;if(!owner||!this.#featureReady.has(id))return undefined;return this.#ready.get(owner);}
 async DeserializeNative(intent,table,options={}){
  if(!Array.isArray(table)||!table.length||table.length>16384)throw error('INVALID_REQUEST','bounded native object table required');
  const ids=new Set(intent.requiredClasses??[]);let visits=0;
  function walk(v,depth){if(v===null||typeof v!=='object')return;if(depth>64||++visits>200000)throw error('INVALID_REQUEST','native data quota');
   if(!Array.isArray(v)&&Object.getPrototypeOf(v)!==Object.prototype)throw error('INVALID_REQUEST','plain native data only');
   if(Object.hasOwn(v,'__uuid__'))throw error('UNSUPPORTED','BF4 detached native table cannot resolve external asset UUIDs; BF5 required');if(Object.hasOwn(v,'__type__')){if(!safeClass(v.__type__))throw error('UNKNOWN_CLASS','invalid serialized type');ids.add(v.__type__);}
   for(const [k,x] of Object.entries(v)){if(k==='__editor_managed_document_v1'&&!intent.eventDocuments?.length)throw error('REGISTRY','managed document requires reviewed callable preflight');walk(x,depth+1);}
  }walk(table,0);if(ids.has('cc.Graphics')&&!this.#ready.get('boot')?.builtinResMgr?.get('ui-sprite-material')?.passes?.length)throw error('RESOURCE_REQUIRED','default Graphics native component requires installed UI sprite material; BF5 resource preflight');await this.AdmitBundle({...intent,requiredClasses:sorted(ids)},options);
  const cc=this.#ready.get('boot'),details=new cc.Details(),asset=cc.deserialize(table,details,{reportMissingClass:()=>{throw error('UNKNOWN_CLASS','missing serialized class');}});
  if(details.uuidList.length)throw error('UNSUPPORTED','BF4 detached native sample cannot resolve external UUIDs; BF5 required');return asset;
 }
 Close(){this.#closed=true;/* JS ESM cannot unload; preserve already evaluated objects and verified Blob URLs for page lifetime. */}
}
