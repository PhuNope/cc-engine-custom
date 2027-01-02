// Shared CCDATA v1 wire validation; no Node or browser I/O.
const encoder=new TextEncoder();
const asBytes=raw=>{guard(raw instanceof Uint8Array,'byte input');return raw;};
export const LIMITS=Object.freeze({file:256*1024*1024,index:4*1024*1024,entry:32*1024*1024,objects:8192,bundles:128,assets:8192});
const guard=(ok,msg)=>{if(!ok)throw Error('AB0 '+msg);};
const id=x=>typeof x==='string'&&x===x.trimEnd()&&/^[a-z][a-z0-9-]{0,39}$/.test(x)&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(x);
const sha=x=>typeof x==='string'&&x.length===64&&/^[a-f0-9]{64}$/.test(x);
const uuid=x=>typeof x==='string'&&x.length===36&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const uint=(x,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
const shape=(x,keys)=>{guard(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===keys.split(',').sort().join(','),'shape');};
const sorted=(xs,key,valid,max)=>{guard(Array.isArray(xs)&&xs.length<=max,'list quota');let prev='';for(const x of xs){guard(valid(x)&&key(x)>prev,'invalid/duplicate/unsorted identity');prev=key(x);}return xs;};
const ids=(xs,max=LIMITS.bundles)=>sorted(xs,x=>x,id,max);
const scalar=x=>typeof x==='string'&&x.length>0&&encoder.encode(x).length<=256&&!/[\x00-\x1f\x7f]/.test(x)&&!/[\ud800-\udfff]/u.test(x);
const type=x=>typeof x==='string'&&x===x.trimEnd()&&/^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/.test(x);
const address=x=>scalar(x)&&!x.includes('\\')&&x.split('/').every(v=>v&&v!=='.'&&v!=='..');
const child=x=>x===null||typeof x==='string'&&x===x.trimEnd()&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(x);
const assetId=x=>typeof x==='string'&&x===x.trimEnd()&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}:(?:[A-Za-z0-9][A-Za-z0-9_.-]{0,63})?$/.test(x);
const kinds=new Set(['scene','prefab','scriptable','texture','material','effect','mesh','font','audio','animation','raw','metadata']);
export function canonical(value,depth=0,budget={n:0}){
 guard(depth<=24&&++budget.n<=500000,'JSON depth/node quota');
 if(value===null||typeof value==='boolean'||typeof value==='string'||typeof value==='number')return JSON.stringify(value);
 if(Array.isArray(value))return '['+value.map(v=>canonical(v,depth+1,budget)).join(',')+']';
 const keys=Object.keys(value).sort();return '{'+keys.map(k=>{guard(!['__proto__','constructor','prototype'].includes(k),'unsafe key');return JSON.stringify(k)+':'+canonical(value[k],depth+1,budget);}).join(',')+'}';
}
export function parseCanonical(raw){
 const b=asBytes(raw);guard(b.length>0&&b.length<=LIMITS.index,'JSON bytes');
 const decoded=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b),v=JSON.parse(decoded);
 // Exact round-trip rejects duplicate keys, whitespace, alternate numeric spelling and noncanonical order.
 guard(canonical(v)===decoded,'noncanonical/duplicate JSON');return v;
}
export function parseHeader(raw,actualLength){
 const b=asBytes(raw);guard(b.length===64&&b.subarray(0,8).every((v,i)=>v==='CCDATA01'.charCodeAt(i)),'magic/header length');
 const view=new DataView(b.buffer,b.byteOffset,b.byteLength);
 guard(view.getUint16(8,true)===1&&view.getUint16(10,true)===0&&b.subarray(48).every(x=>x===0),'version/flags/reserved');
 const count=view.getUint32(12,true);guard(count>0&&count<=LIMITS.objects,'entry count');
 const read=n=>{const x=view.getBigUint64(n,true);guard(x<=BigInt(LIMITS.file),'range budget');return Number(x);};
 const indexOffset=read(16),indexLength=read(24),payloadOffset=read(32),fileLength=read(40);
 guard(indexOffset===64&&indexLength>0&&indexLength<=LIMITS.index&&payloadOffset===align(indexOffset+indexLength)&&fileLength>=payloadOffset&&actualLength===fileLength,'header bounds/length');
 return {count,indexOffset,indexLength,payloadOffset,fileLength};
}
const align=x=>Math.ceil(x/16)*16;
export function validateCatalog(raw){
 const c=parseCanonical(raw);shape(c,'version,packageId,generation,target,mode,abi,packingMode,bundles,archives,assets');
 guard(c.version===1&&id(c.packageId)&&uint(c.generation)&&c.generation>0&&c.target==='web-webgl2'&&['debug','release'].includes(c.mode)&&sha(c.abi)&&['per-bundle','pack-all','custom'].includes(c.packingMode),'catalog identity');
 sorted(c.bundles,b=>b.id,b=>{shape(b,'id,archiveId,dependencies');return id(b.id)&&id(b.archiveId)&&!!ids(b.dependencies);},LIMITS.bundles);
 sorted(c.archives,a=>a.id,a=>{shape(a,'id,alias,bundleIds');return id(a.id)&&typeof a.alias==='string'&&a.alias.endsWith('.data')&&id(a.alias.slice(0,-5))&&!!ids(a.bundleIds)&&a.bundleIds.length>0;},LIMITS.bundles);
 guard(c.bundles.length>0&&c.archives.length>0&&(c.packingMode!=='pack-all'||c.archives.length===1)&&(c.packingMode!=='per-bundle'||c.archives.every(a=>a.bundleIds.length===1)),'packing mode structure');
 const bm=new Map(c.bundles.map(b=>[b.id,b])),assigned=new Set(),aliases=new Set();
 for(const a of c.archives){guard(!aliases.has(a.alias),'duplicate archive alias');aliases.add(a.alias);for(const b of a.bundleIds){guard(!assigned.has(b)&&bm.get(b)?.archiveId===a.id,'archive membership');assigned.add(b);}}
 guard(assigned.size===bm.size,'missing archive assignment');
 const closure=new Map();
 function visit(k,active=new Set()){if(closure.has(k))return closure.get(k);guard(bm.has(k)&&!active.has(k),'bundle cycle/missing');active.add(k);const deps=new Set();for(const d of bm.get(k).dependencies){deps.add(d);for(const t of visit(d,active))deps.add(t);}active.delete(k);closure.set(k,deps);return deps;}
 for(const b of bm.keys())visit(b);
 sorted(c.assets,a=>a.id,a=>{shape(a,'id,uuid,subasset,type,address,labels,bundleId,objectId,dependencies');return uuid(a.uuid)&&child(a.subasset)&&a.id===a.uuid+':'+(a.subasset??'')&&type(a.type)&&(a.address===null||address(a.address))&&!!ids(a.labels,128)&&id(a.bundleId)&&bm.has(a.bundleId)&&sha(a.objectId)&&!!sorted(a.dependencies,x=>x,assetId,LIMITS.assets);},LIMITS.assets);
 const am=new Map(c.assets.map(a=>[a.id,a])),addresses=new Set();
 for(const a of c.assets){if(a.address!==null){guard(!addresses.has(a.address),'duplicate address');addresses.add(a.address);}for(const dep of a.dependencies){const to=am.get(dep);guard(to&&dep!==a.id&&(to.bundleId===a.bundleId||closure.get(a.bundleId).has(to.bundleId)),'missing/out-of-closure asset dependency');}}
 return c;
}
export function validatePinsWithHash(raw,c,catalogSha256){
 c=validateCatalog(encoder.encode(canonical(c)));
 const p=parseCanonical(raw);shape(p,'version,packageId,generation,catalogSha256,archives');
 guard(p.version===1&&p.packageId===c.packageId&&p.generation===c.generation&&sha(catalogSha256)&&p.catalogSha256===catalogSha256,'pin identity');
 sorted(p.archives,a=>a.id,a=>{shape(a,'id,bytes,sha256,indexSha256');return id(a.id)&&uint(a.bytes,LIMITS.file)&&a.bytes>=64&&sha(a.sha256)&&sha(a.indexSha256);},LIMITS.bundles);
 guard(p.archives.length===c.archives.length&&p.archives.every((a,i)=>a.id===c.archives[i].id),'pin inventory');return p;
}
export function validateIndex(raw,h){
 const b=asBytes(raw);guard(b.length===h.indexLength,'index length');const ix=parseCanonical(b);
 shape(ix,'version,archiveId,bundleIds,objects,catalog');guard(ix.version===1&&id(ix.archiveId)&&ids(ix.bundleIds).length>0,'index identity');
 const validBundle=new Set(ix.bundleIds);let next=h.payloadOffset;
 sorted(ix.objects,o=>o.id,o=>{shape(o,'id,kind,codec,offset,encodedLength,decodedLength,encodedSha256,decodedSha256,owners');
 guard(sha(o.id)&&o.id===o.decodedSha256&&o.codec==='none'&&o.encodedSha256===o.decodedSha256&&kinds.has(o.kind)&&uint(o.offset,LIMITS.file)&&uint(o.encodedLength,LIMITS.entry)&&o.encodedLength===o.decodedLength&&ids(o.owners).length>0&&o.owners.every(x=>validBundle.has(x)),'object ABI/owners');
 guard(o.offset===align(next)&&o.encodedLength<=h.fileLength-o.offset,'object bounds/overlap');next=o.offset+o.encodedLength;return true;
 },LIMITS.objects);
 guard(ix.objects.length===h.count&&next===h.fileLength,'object count/end');
 if(ix.catalog!==null){const c=validateCatalog(encoder.encode(canonical(ix.catalog)));guard(c.packingMode==='pack-all'&&c.archives[0].id===ix.archiveId&&JSON.stringify(c.archives[0].bundleIds)===JSON.stringify(ix.bundleIds),'embedded catalog scope');
  const map=new Map(ix.objects.map(o=>[o.id,o]));for(const a of c.assets)guard(map.get(a.objectId)?.owners.includes(a.bundleId),'embedded asset object missing');}
 return ix;
}
