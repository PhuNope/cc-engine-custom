// FC5 shared, pure data-only compatibility contract for trusted builder and
// browser. No filesystem, code evaluation, native hydration or network here.
export const ABI='cocos-fc5-resource-content-v1',INSTALLED_ABI='cocos-fc5-installed-v1',DOMAIN='cocos.fc5.resource-content.signature.v1';
export const SHA=/^[0-9a-f]{64}$/,UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,NAME=/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
export const MAX_FILE=16*1024*1024,MAX_TOTAL=128*1024*1024;
export const fail=s=>{throw Error('FC5 '+s);};
export const check=(ok,s)=>{if(!ok)fail(s);};
export const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
export const same=(a,b)=>canonical(a)===canonical(b);
export const sorted=xs=>[...new Set(xs)].sort();
export const shape=(o,keys)=>check(o&&typeof o==='object'&&!Array.isArray(o)&&same(Object.keys(o).sort(),[...keys].sort()),'invalid contract fields');
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const list=(v,max,p)=>Array.isArray(v)&&v.length<=max&&v.every(p)&&same(v,sorted(v));
const name=v=>typeof v==='string'&&NAME.test(v)&&!v.endsWith('.');
const sha=v=>typeof v==='string'&&SHA.test(v),uuid=v=>typeof v==='string'&&UUID.test(v);
const source=v=>typeof v==='string'&&v.startsWith('assets/')&&v.length<=512&&!/[:\\\u0000-\u001f]/.test(v)&&v.split('/').every(p=>p&&p!=='.'&&p!=='..');
export const objectPath=h=>'resources/shared/'+h+'.bin';
export const patchPath=h=>'objects/'+h+'.bin';
export const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
export const digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
export function dataOnly(path,bytes){
 // Raw assets only. No executable/native assets, shader programs, scene
 // activation, managed graphs or arbitrary JSON runtime deserialization.
 if(!/\.(txt|csv|md|png|jpe?g|webp|bmp|gif|ktx2?|wav|ogg|mp3|aac|fnt|ttf|otf|woff2?)$/i.test(path))return false;
 if(bytes!==undefined){
  const h=Array.from(bytes.subarray(0,8),b=>b.toString(16).padStart(2,'0')).join('');
  if(/^(0061736d|7f454c46|4d5a|feedface|feedfacf|cefaedfe|cffaedfe|cafebabe|bebafeca|213c617263683e0a)/.test(h))return false;
 }
 return true;
}
function resourceDemand(path){
 if(/\.(wav|ogg|mp3|aac)$/i.test(path))return 'audio';
 if(/\.(fnt|ttf|otf|woff2?)$/i.test(path))return 'text-core';
 return 'content';
}
function resource(r){
 shape(r,['uuid','source','bundle','bytes','sha256','dependencies']);
 check(uuid(r.uuid)&&source(r.source)&&name(r.bundle)&&integer(r.bytes,0,MAX_FILE)&&sha(r.sha256)&&list(r.dependencies,4096,uuid),'invalid resource identity');
}
function uniqueResources(rows){
 check(Array.isArray(rows)&&rows.length<=4096,'resource quota');
 const ids=new Map(),objects=new Map();let total=0,last='';
 for(const r of rows){resource(r);check(r.uuid>last,'unordered/duplicate UUID');last=r.uuid;ids.set(r.uuid,r);
  if(objects.has(r.sha256))check(objects.get(r.sha256)===r.bytes,'content hash length conflict');
  else{objects.set(r.sha256,r.bytes);total+=r.bytes;}
 }
 check(total<=MAX_TOTAL,'unique resource byte quota');return {ids,objects,total};
}
function fileRecord(r,path){shape(r,['path','bytes','sha256']);check(r.path===path&&integer(r.bytes,1,32*1024*1024)&&sha(r.sha256),'invalid installed artifact');}
const ABI_FIELDS=['target','architecture','distribution','mode','catalogFingerprint','mappingSha256','compilerSourceSha256','ccConfigSha256','engineToolVersion','typescriptVersion','flags'];
function toolchain(a){
 shape(a,ABI_FIELDS);
 check(a.target==='web-webgl2'&&a.architecture==='browser'&&['static-web','development'].includes(a.distribution)&&['debug','release'].includes(a.mode)
 &&[a.catalogFingerprint,a.mappingSha256,a.compilerSourceSha256,a.ccConfigSha256].every(sha)&&a.engineToolVersion==='2.3.16'&&a.typescriptVersion==='5.8.3'&&same(a.flags,{DEBUG:a.mode==='debug',NATIVE_CODE_BUNDLE_MODE:2}),'unsupported target/toolchain ABI');
}
function capabilities(c){
 shape(c,['logical','compiler','exports']);
 check(list(c.logical,128,name)&&c.logical.includes('content')&&c.logical.includes('core')&&list(c.compiler,128,name)&&c.compiler.includes('gfx-webgl2')&&list(c.exports,20000,n=>typeof n==='string'&&/^[A-Za-z_$][\w$]*$/.test(n))&&c.exports.includes('Node')&&c.exports.includes('Camera'),'invalid actual capability set');
 for(const [logical,compiler,symbol] of [['audio','audio','AudioSource'],['animation','animation','Animation']])if(c.logical.includes(logical))check(c.compiler.includes(compiler)&&c.exports.includes(symbol),'missing physical '+logical+' capability');

}
export function validateInstalled(i){
 shape(i,['version','abi','enabled','profileId','cacheKey','discoveryFingerprint','toolchain','capabilities','engine','loaders','resourceManifestSha256','resourcePlanSha256','resources']);
 check(i.version===1&&i.abi===INSTALLED_ABI&&typeof i.enabled==='boolean'&&name(i.profileId)&&[i.cacheKey,i.discoveryFingerprint,i.resourceManifestSha256,i.resourcePlanSha256].every(sha),'installed identity mismatch');
 toolchain(i.toolchain);capabilities(i.capabilities);fileRecord(i.engine,'engine/cc.js');
 check(Array.isArray(i.loaders)&&i.loaders.length===(i.enabled?2:0)&&i.enabled===i.capabilities.logical.includes('remote-content'),'remote adapter not physically installed');
 if(i.enabled){fileRecord(i.loaders[0],'fc5-contract.mjs');fileRecord(i.loaders[1],'fc5-resource-loader.mjs');}
 const data=uniqueResources(i.resources);
 for(const row of data.ids.values())check(row.dependencies.every(d=>data.ids.has(d)),'installed resource closure incomplete');
 return data;
}
export function buildInstalled(physical,plan,files,manifestHash,planHash){
 const field=path=>{const r=files.find(r=>r.path===path);check(r,'missing physical artifact '+path);return {path:r.path,bytes:r.bytes,sha256:r.sha256};};
 check(physical.status==='compiled-selected-webgl2'&&physical.cacheKey===plan.cacheKey&&physical.profileId===plan.profileId&&physical.discoveryFingerprint===plan.discoveryFingerprint&&same(physical.engineFile,field('engine/cc.js')),'physical receipt/plan mismatch');
 const enabled=physical.remoteContent===true;
 const result={version:1,abi:INSTALLED_ABI,enabled,profileId:physical.profileId,cacheKey:physical.cacheKey,discoveryFingerprint:physical.discoveryFingerprint,
  toolchain:Object.fromEntries(ABI_FIELDS.map(k=>[k,physical[k]])),
  capabilities:{logical:physical.requested,compiler:physical.features,exports:physical.publicExports},engine:field('engine/cc.js'),
  loaders:enabled?[field('fc5-contract.mjs'),field('fc5-resource-loader.mjs')]:[],resourceManifestSha256:manifestHash,resourcePlanSha256:planHash,
  resources:plan.rows.filter(r=>r.decision==='keep').map(r=>({uuid:r.uuid,source:r.path,bundle:r.bundle,bytes:r.bytes,sha256:r.sha256,dependencies:r.dependencies})).sort((a,b)=>a.uuid<b.uuid?-1:1)};
 validateInstalled(result);return result;
}
export function compatibility(base,required,abi){
 validateInstalled(base);
 check(base.enabled,'NEW_APP_REQUIRED: remote-content adapter not installed; preserve remote-content and rebuild core');
 toolchain(abi);capabilities(required);
 if(!same(base.toolchain,abi))fail('NEW_APP_REQUIRED: target/catalog/compiler/toolchain ABI differs');
 const missing=[];
 for(const k of ['logical','compiler','exports']){
  const has=new Set(base.capabilities[k]);for(const f of required[k])if(!has.has(f))missing.push(k+':'+f);
 }
 if(missing.length)fail('NEW_APP_REQUIRED: stripped capability '+missing.slice(0,24).join(', '));
}
export function buildPatch(base,baseSha,candidate,candidateSha,request){
 const b=validateInstalled(base),c=validateInstalled(candidate);
 shape(request,['bundleId','publisher','channel','sequence','roots']);
 const roots=sorted(request.roots??[]);
 check(name(request.bundleId)&&name(request.publisher)&&name(request.channel)&&integer(request.sequence,1,Number.MAX_SAFE_INTEGER)&&Array.isArray(request.roots)&&roots.length===request.roots.length&&roots.length>0&&roots.length<=4096&&roots.every(uuid),'invalid patch request');
 check(sha(baseSha)&&sha(candidateSha),'invalid archived package identity');
 const required={logical:sorted([...candidate.capabilities.logical,'remote-content']),compiler:candidate.capabilities.compiler,exports:candidate.capabilities.exports};
 compatibility(base,required,candidate.toolchain);
 const incoming=new Map(),baseRefs=new Map(),queue=[...roots];
 check(roots.every(id=>!b.ids.has(id)),'patch roots must use new stable UUIDs');
 for(let i=0;i<queue.length;i++){
  const id=queue[i];if(incoming.has(id)||baseRefs.has(id))continue;
  const old=b.ids.get(id),next=c.ids.get(id);
  if(old){check(!next||same(old,next),'immutable base UUID conflict '+id);baseRefs.set(id,old);continue;}
  check(next,'missing candidate dependency '+id);check(dataOnly(next.source),'unsupported data-only patch resource '+next.source);
  incoming.set(id,next);queue.push(...next.dependencies);
 }
 const assets=[...incoming.values()].sort((a,b)=>a.uuid<b.uuid?-1:1),baseDependencies=[...baseRefs.values()].sort((a,b)=>a.uuid<b.uuid?-1:1);
 const unique=uniqueResources(assets);
 const objects=[...unique.objects.entries()].sort(([a],[b])=>a<b?-1:1).map(([sha256,bytes])=>({sha256,bytes,path:b.objects.has(sha256)?null:patchPath(sha256)}));
 const reused=objects.filter(o=>o.path===null).reduce((n,o)=>n+o.bytes,0);
 const patch={version:1,abi:ABI,baseInstalledSha256:baseSha,candidateInstalledSha256:candidateSha,baseEngineSha256:base.engine.sha256,candidateCacheKey:candidate.cacheKey,...request,roots,
  toolchain:candidate.toolchain,required,assets,baseDependencies,objects,totalDownloadBytes:unique.total-reused,reusedBytes:reused};
 validatePatch(base,baseSha,patch);return patch;
}
export function validatePatch(base,baseSha,m){
 shape(m,['version','abi','baseInstalledSha256','candidateInstalledSha256','baseEngineSha256','candidateCacheKey','bundleId','publisher','channel','sequence','roots','toolchain','required','assets','baseDependencies','objects','totalDownloadBytes','reusedBytes']);
 check(m.version===1&&m.abi===ABI&&m.baseInstalledSha256===baseSha&&m.baseEngineSha256===base.engine.sha256&&sha(m.candidateInstalledSha256)&&sha(m.candidateCacheKey)&&name(m.bundleId)&&name(m.publisher)&&name(m.channel)&&integer(m.sequence,1,Number.MAX_SAFE_INTEGER),'wrong base/manifest identity');
 compatibility(base,m.required,m.toolchain);check(m.required.logical.includes('remote-content'),'remote capability missing');
 const b=validateInstalled(base),a=uniqueResources(m.assets),d=uniqueResources(m.baseDependencies);
 check(m.assets.length>0&&list(m.roots,4096,uuid)&&m.roots.length>0&&m.roots.every(id=>a.ids.has(id)),'invalid root list');
 for(const r of d.ids.values())check(b.ids.has(r.uuid)&&same(b.ids.get(r.uuid),r),'immutable base dependency mismatch');
 for(const r of a.ids.values())check(!b.ids.has(r.uuid)&&dataOnly(r.source)&&m.required.logical.includes(resourceDemand(r.source)),'immutable UUID, missing resource feature, or forbidden executable/native/scene path');
 const reached=new Set(),external=new Set(),queue=[...m.roots];
 for(let i=0;i<queue.length;i++){const id=queue[i];if(reached.has(id)||external.has(id))continue;const row=a.ids.get(id);
  if(row){reached.add(id);queue.push(...row.dependencies);}else{check(d.ids.has(id),'missing dependency '+id);external.add(id);}}
 check(reached.size===a.ids.size&&external.size===d.ids.size,'patch closure differs');
 const expected=[...a.objects.entries()].sort(([x],[y])=>x<y?-1:1).map(([sha256,bytes])=>({sha256,bytes,path:b.objects.has(sha256)?null:patchPath(sha256)}));
 for(const o of expected)if(o.path===null)check(b.objects.get(o.sha256)===o.bytes,'base object conflict');
 check(same(expected,m.objects),'patch object inventory differs');
 const downloaded=expected.filter(o=>o.path!==null).reduce((n,o)=>n+o.bytes,0);
 check(m.totalDownloadBytes===downloaded&&m.reusedBytes===a.total-downloaded,'patch measured byte metrics differ');
 return {assets:a.ids,baseDependencies:d.ids,objects:expected};
}
export const signaturePayload=e=>encoder.encode(JSON.stringify([DOMAIN,1,e.algorithm,e.publisher,e.channel,e.sequence,e.keyId,e.manifestSha256,e.manifestBytes]));
