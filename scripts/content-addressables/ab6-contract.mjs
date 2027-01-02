// Pure browser/host signed generation contract. Data-only FC5 capabilities,
// exact AB2 physical archive identity. Never interpret data as code.
import {canonical,parseCanonical,LIMITS} from './ab0-wire.mjs';
import {sha256,same} from './ab3-metadata.mjs';

export const VERSION=1,MAX_GENERATION=128*1024*1024,DOMAIN='cocos.ab6.archive-generation.ed25519.v1';
export const check=(ok,m)=>{if(!ok)throw Error('AB6 '+m)};
const enc=new TextEncoder();
export const bytes=v=>enc.encode(canonical(v));
export const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const name=x=>typeof x==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(x);
const shape=(x,k)=>check(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k.split(',').sort().join(','),'invalid contract shape');
const sorted=xs=>[...new Set(xs)].sort();
// FC5 data-only allowlist and native magic rejection, unchanged.
function dataOnly(path,raw){
 if(!/\.(txt|csv|md|png|jpe?g|webp|bmp|gif|ktx2?|wav|ogg|mp3|aac|fnt|ttf|otf|woff2?)$/i.test(path))return false;
 const h=Array.from(raw.subarray(0,8),b=>b.toString(16).padStart(2,'0')).join('');
 return !/^(0061736d|7f454c46|4d5a|feedface|feedfacf|cefaedfe|cffaedfe|cafebabe|bebafeca|213c617263683e0a)/.test(h);
}
export const dataKinds=Object.freeze({'source:text':['txt','csv','md'],'source:texture':['png','jpg','jpeg','webp','bmp','gif','ktx','ktx2'],'source:image':['png','jpg','jpeg','webp','bmp','gif'],'source:sprite':['png','jpg','jpeg','webp','bmp','gif'],'source:audio':['wav','ogg','mp3','aac'],'source:font':['fnt','ttf','otf','woff2']});
function dataType(row,path,raw,logical){
 check(typeof path==='string'&&path.startsWith('assets/')&&path.length<=512&&!/[:\\\x00-\x1f]/.test(path)&&path.split('/').every(p=>p&&p!=='.'&&p!=='..'),'invalid data source path');
 const ext=path.split('.').at(-1)?.toLowerCase();
 check(Object.hasOwn(dataKinds,row.type)&&dataKinds[row.type].includes(ext)&&raw instanceof Uint8Array&&raw.length<=16*1024*1024&&dataOnly(path,raw),'NEW_APP_REQUIRED: executable/native/shader/scene or unsupported content');
 if(row.type==='source:audio')check(logical.includes('audio'),'NEW_APP_REQUIRED: audio feature removed');
 if(row.type==='source:font')check(logical.includes('text-core'),'NEW_APP_REQUIRED: text feature removed');
 if(row.type==='source:text'){try{const t=new TextDecoder('utf-8',{fatal:true}).decode(raw);check(!t.includes('\0'),'text contains binary NUL');}catch{throw Error('AB6 invalid UTF-8 text');}}
}
export function compareArchives(previous,next){
 const old=new Map(previous.pins.archives.map(p=>[p.id,p]));
 return next.catalog.archives.map(a=>{const p=next.pins.archives.find(x=>x.id===a.id),b=old.get(a.id);return {id:a.id,alias:a.alias,sha256:p.sha256,indexSha256:p.indexSha256,bytes:p.bytes,reuse:!!b&&same(p,b)};});
}
export async function validateCompatibility(witness,base){
 shape(witness,'version,abi,toolchain,capabilities,engine,loaders');
 check(witness.version===1&&sha(witness.abi)&&witness.abi===base.catalog.abi&&await sha256(bytes({toolchain:witness.toolchain,capabilities:witness.capabilities,engine:witness.engine,loaders:witness.loaders}))===witness.abi,'NEW_APP_REQUIRED: installed FC5 ABI differs');
 check(witness.toolchain?.target==='web-webgl2'&&witness.toolchain.mode===base.catalog.mode&&Array.isArray(witness.capabilities?.logical)&&witness.capabilities.logical.includes('content')&&witness.capabilities.logical.includes('core')&&sha(witness.engine?.sha256),'NEW_APP_REQUIRED: installed capabilities unavailable');
 return witness.capabilities.logical;
}
function desc(meta){return new Map(meta.catalog.assets.map(a=>[a.id,a]));}
function identity(row){const {objectId,...rest}=row;return rest;}
export function validateTransition(base,old,next){
 const a=base.catalog,b=old.catalog,c=next.catalog;
 check(b.abi===a.abi&&c.abi===a.abi&&b.packageId===a.packageId&&c.packageId===a.packageId&&c.target===a.target&&c.mode===a.mode&&c.packingMode===a.packingMode,'NEW_APP_REQUIRED: target, packing mode or compiler ABI changed');
 check(c.generation>b.generation,'replayed/downgraded generation');
 check(same(a.bundles,c.bundles)&&same(b.bundles,c.bundles)&&same(a.archives,c.archives)&&same(b.archives,c.archives)&&same(base.receipt.bundlePolicies,next.receipt.bundlePolicies)&&same(old.receipt.bundlePolicies,next.receipt.bundlePolicies),'NEW_APP_REQUIRED: logical/archive routes changed');
 check(same(base.receipt.runtime,next.receipt.runtime),'NEW_APP_REQUIRED: baked scene/effect/resource runtime changed');
 check(next.pins.archives.reduce((n,x)=>n+x.bytes,0)<=MAX_GENERATION,'generation byte quota');
 const initial=desc(base),prev=desc(old),fresh=desc(next),changes=[];
 // This phase updates exact known raw UUIDs, not executable/managed class
 // definitions, addresses, dependencies, removals or new importer ABI.
 check(initial.size===fresh.size&&prev.size===fresh.size,'NEW_APP_REQUIRED: asset inventory changed');
 for(const [id,row] of initial){const v=fresh.get(id);check(v&&same(identity(row),identity(v)),'NEW_APP_REQUIRED: installed asset identity changed');if(!Object.hasOwn(dataKinds,row.type))check(row.objectId===v.objectId,'NEW_APP_REQUIRED: protected installed asset changed');}
 const routeIdentity=r=>r.assets.map(({id,archiveId})=>({id,archiveId}));check(same(routeIdentity(base.receipt),routeIdentity(next.receipt))&&same(routeIdentity(old.receipt),routeIdentity(next.receipt)),'NEW_APP_REQUIRED: asset archive routing changed');
 for(const [id,row] of prev){const newRow=fresh.get(id);check(newRow&&same(identity(row),identity(newRow)),'NEW_APP_REQUIRED: UUID/type/address/dependency changed '+id);
  if(row.objectId!==newRow.objectId){check(Object.hasOwn(dataKinds,row.type),'NEW_APP_REQUIRED: protected native/source asset changed '+id);changes.push(id);}}
 check(changes.length>0,'no changed data assets');return sorted(changes);
}
export function validateManifest(m,base,old,next,logical){
 shape(m,'version,domain,publisher,channel,sequence,generation,baseReceiptSha256,previousReceiptSha256,nextReceiptSha256,packageId,abi,catalogSha256,pinsSha256,archives,changes');
 check(m.version===1&&m.domain===DOMAIN&&name(m.publisher)&&name(m.channel)&&Number.isSafeInteger(m.sequence)&&m.sequence>0&&m.generation===next.catalog.generation&&m.baseReceiptSha256===base.receiptSha256&&m.previousReceiptSha256===old.receiptSha256&&m.nextReceiptSha256===next.receiptSha256&&m.packageId===next.catalog.packageId&&m.abi===base.catalog.abi&&m.catalogSha256===next.receipt.catalogSha256&&m.pinsSha256===next.receipt.pinsSha256,'manifest identity mismatch');
 check(m.sequence>=m.generation,'invalid sequence/generation');
 const changed=validateTransition(base,old,next),nextRows=desc(next);
 check(Array.isArray(m.changes)&&same(m.changes.map(c=>c.id),changed),'changed asset inventory mismatch');
 for(const c of m.changes){shape(c,'id,path,sha256');check(c.sha256===nextRows.get(c.id)?.objectId,'changed object pin');const row=nextRows.get(c.id);dataType(row,c.path,new Uint8Array(),logical);}
 check(same(m.archives,compareArchives(old,next)),'archive diff/pins mismatch');return m;
}
export function validateChangedBytes(manifest,next,all,logical){
 const rows=desc(next);for(const c of manifest.changes){const b=all.get(c.id);dataType(rows.get(c.id),c.path,b,logical);}
}
export function trustPolicy(p){
 shape(p,'version,publisher,channel,minimumSequence,keys');check(p.version===1&&name(p.publisher)&&name(p.channel)&&Number.isSafeInteger(p.minimumSequence)&&p.minimumSequence>0&&Array.isArray(p.keys)&&p.keys.length>0&&p.keys.length<=8,'trust policy');
 for(const k of p.keys){shape(k,'keyId,spki');check(sha(k.keyId)&&typeof k.spki==='string'&&k.spki.length<=2048,'trust key')}
 check(new Set(p.keys.map(k=>k.keyId)).size===p.keys.length,'duplicate trust key');return structuredClone(p);
}
function unbase64(s,max){check(typeof s==='string'&&s.length<=max*2&&/^[A-Za-z0-9+/]+={0,2}$/.test(s),'invalid base64');const b=Uint8Array.from(atob(s),c=>c.charCodeAt(0));check(b.length>0&&b.length<=max&&btoa(String.fromCharCode(...b))===s,'noncanonical base64');return b;}
export function signaturePayload(e){return bytes({domain:DOMAIN,version:e.version,publisher:e.publisher,channel:e.channel,sequence:e.sequence,keyId:e.keyId,manifestSha256:e.manifestSha256,manifestBytes:e.manifestBytes});}
export async function authenticate(manifestBytes,envelopeBytes,trust){
 const p=trustPolicy(trust),m=parseCanonical(manifestBytes),e=parseCanonical(envelopeBytes);
 shape(e,'version,algorithm,publisher,channel,sequence,keyId,manifestSha256,manifestBytes,signature');
 check(e.version===1&&e.algorithm==='Ed25519'&&e.publisher===p.publisher&&e.channel===p.channel&&e.sequence>=p.minimumSequence&&Number.isSafeInteger(e.sequence)&&e.sequence===m.sequence&&m.publisher===e.publisher&&m.channel===e.channel&&e.manifestBytes===manifestBytes.length&&sha(e.manifestSha256)&&await sha256(manifestBytes)===e.manifestSha256,'signature envelope mismatch');
 const key=p.keys.find(k=>k.keyId===e.keyId);check(key,'untrusted publisher key');
 const der=unbase64(key.spki,1024);check(await sha256(der)===key.keyId,'key pin mismatch');const sig=unbase64(e.signature,64);check(sig.length===64,'invalid signature length');
 const pub=await crypto.subtle.importKey('spki',der,{name:'Ed25519'},false,['verify']);
 check(await crypto.subtle.verify('Ed25519',pub,sig,signaturePayload(e)),'signature verification failed');return {manifest:m,envelope:e};
}
