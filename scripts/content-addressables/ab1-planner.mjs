// Detached advisory source plan. No .data bytes, imported objects, runtime/production ABI or publishing.
import {createHash} from 'node:crypto';
import {readFile,lstat} from 'node:fs/promises';
import {resolve,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import configModel from './ab1-config.cjs';
import {parseCanonical,validateCatalog} from './ab0-contract.mjs';
const {guard,shape,list,slug,uuid,sha,kind,address,generated,validateConfig}=configModel;
const hash=b=>createHash('sha256').update(b).digest('hex');
const order=(a,b)=>a<b?-1:a>b?1:0;
const compare=(a,b)=>order(a.id,b.id);
const sorted=xs=>[...new Set(xs)].sort(order);
const canon=o=>JSON.stringify(o,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort(order).map(k=>[k,v[k]])):v);
const digest=o=>hash(canon(o));
const urlOk=u=>typeof u==='string'&&u.length<=2048&&u.startsWith('db://assets/')&&u.slice(12).split('/').every(s=>s&&s!=='.'&&s!=='..'&&!/[\\:\x00-\x1f]/.test(s));
const count=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
function normalizeRequest(r){
 shape(r,'version,config,profileId,inventory,sourceFingerprint');guard(r.version===1&&slug(r.profileId)&&sha(r.sourceFingerprint)&&digest(r.inventory)===r.sourceFingerprint,'source fingerprint');
 const i=r.inventory;shape(i,'bundles,assets,edges,issues,excludedScripts');
 list(i.bundles,65,b=>{shape(b,'id,dependencies');return slug(b.id)&&!!list(b.dependencies,65,slug);},b=>b.id);
 const bm=new Map(i.bundles.map(b=>[b.id,b]));guard(bm.has('main'),'main missing');
 validateConfig(r.config,new Set(bm.keys()));
 const assets=new Map();
 list(i.assets,4096,a=>{shape(a,'uuid,url,kind,bundle,bytes,sourceSha256,importKey');guard(uuid(a.uuid)&&urlOk(a.url)&&kind(a.kind)&&bm.has(a.bundle)&&count(a.bytes,16*1024*1024)&&sha(a.sourceSha256)&&sha(a.importKey),'source row');assets.set(a.uuid,a);return true},a=>a.uuid);
 list(i.assets,4096,()=>true,a=>a.url.toLowerCase());
 guard(i.assets.reduce((n,a)=>n+a.bytes,0)<=128*1024*1024&&count(i.excludedScripts,4096),'captured source budget');
 list(i.edges,24000,e=>{shape(e,'from,to');return uuid(e.from)&&uuid(e.to)&&e.from!==e.to;},e=>e.from+':'+e.to);
 list(i.issues,10000,x=>{shape(x,'kind,owner,detail');return ['kind','owner','detail'].every(k=>typeof x[k]==='string'&&x[k].length<=4096)},x=>canon(x));
 guard(i.issues.length===0,'captured dependency audit has findings: '+(i.issues[0]?.kind??''));
 for(const e of r.config.entries){const a=assets.get(e.uuid);guard(a&&a.kind===e.kind,'stale or unsupported addressable entry '+e.uuid)}
 const p=r.config.profiles.find(p=>p.id===r.profileId);guard(p,'profile removed');
 return {i,bm,assets,p};
}
function closure(bm){
 const memo=new Map(),active=new Set();
 function visit(k){if(memo.has(k))return memo.get(k);const b=bm.get(k);guard(b&&!active.has(k),'missing/cyclic logical bundle '+k);active.add(k);const a=new Set();for(const d of b.dependencies){a.add(d);for(const f of visit(d))a.add(f);}active.delete(k);memo.set(k,a);return a;}
 for(const k of bm.keys())visit(k);return memo;
}
export function plan(r){
 const {i,bm,assets,p}=normalizeRequest(r);
 const deps=closure(bm),selected=new Set(p.selectedBundles.length?p.selectedBundles:bm.keys());selected.add('main');
 for(const e of r.config.entries){const a=assets.get(e.uuid);if(e.address!==null||e.labels.length)selected.add(a.bundle);} // explicit address/label roots never clipped silently
 for(const b of [...selected])for(const d of deps.get(b))selected.add(d);
 const rows=i.assets.filter(a=>selected.has(a.bundle)).map(a=>({...a})).sort((a,b)=>order(a.uuid,b.uuid));
 const included=new Set(rows.map(a=>a.uuid));
 const adjacency=new Map(rows.map(a=>[a.uuid,[]]));
 for(const e of i.edges)if(included.has(e.from)){
  const a=assets.get(e.from),b=assets.get(e.to);guard(b&&included.has(e.to),'missing selected dependency '+e.to);
  guard(a.bundle===b.bundle||deps.get(a.bundle).has(b.bundle),'undeclared cross-bundle dependency '+a.bundle+' -> '+b.bundle);
  adjacency.get(e.from).push(e.to);
 }
 // AB1 excludes inter-asset cycles until explicit SCC/coalescing and
 // generation-bound loader support. Managed internal graph cycles are not
 // inter-asset edges; this does not alter any serialized source.
 const indegree=new Map(rows.map(a=>[a.uuid,0]));
 for(const tos of adjacency.values())for(const to of tos)indegree.set(to,indegree.get(to)+1);
 const ready=[...indegree].filter(([,n])=>n===0).map(([id])=>id);
 for(let n=0;n<ready.length;n++)for(const to of adjacency.get(ready[n])){const left=indegree.get(to)-1;indegree.set(to,left);if(left===0)ready.push(to);}
 guard(ready.length===rows.length,'inter-asset dependency cycle (SCC adapter not admitted)');
 const metadata=new Map(r.config.entries.map(e=>[e.uuid,e]));
 const policyById=new Map(p.policies.map(x=>[x.bundleId,x]));
 const policy=b=>policyById.get(b)??{bundleId:b,scope:'local',channel:'builtin',activation:b==='main'?'boot':'on-demand'};
 const scope=x=>x.scope+':'+x.channel;
 const logical=new Map([...selected].sort(order).map(id=>[id,{id,dependencies:sorted(bm.get(id).dependencies),policy:policy(id),generated:false}]));
 for(const b of logical.values())if(b.policy.scope==='local'&&b.policy.activation==='boot')for(const d of deps.get(b.id))guard(policy(d).scope==='local','local boot depends on remote bundle '+d);
 // Object identity is deliberately an advisory source+kind+import key+scope hash,
 // NOT a decoded hash or claim of compatible runtime import. Caller supplies
 // unique UUID-derived import key unless raw-file semantics have been reviewed.
 const objects=new Map();
 for(const a of rows){
  const meta=metadata.get(a.uuid),id=digest([a.sourceSha256,a.kind,a.importKey,scope(policy(a.bundle))]);
  if(!objects.has(id))objects.set(id,{id,sourceSha256:a.sourceSha256,kind:a.kind,importKey:a.importKey,sourceBytes:a.bytes,owners:[],assetIds:[],ownerBundleId:null,archiveId:null});
  const o=objects.get(id);guard(o.sourceBytes===a.bytes,'same digest with conflicting lengths');
  o.owners.push(a.bundle);o.assetIds.push(a.uuid+':'); Object.assign(a,{planObjectId:id,address:meta?.address??null,labels:sorted(meta?.labels??[])});
 }
 for(const o of objects.values()){
  o.owners=sorted(o.owners);o.assetIds=sorted(o.assetIds);
  if(o.owners.length===1)o.ownerBundleId=o.owners[0];
  else{
   const first=policy(o.owners[0]),id='ab-shared-'+digest(scope(first)).slice(0,12);
   guard(!bm.has(id),'generated shared ID conflicts with authored bundle');
   if(!logical.has(id))logical.set(id,{id,dependencies:[],policy:{bundleId:id,scope:first.scope,channel:first.channel,activation:'on-demand'},generated:true});
   const gen=logical.get(id);if(o.owners.some(b=>policy(b).activation==='boot'))gen.policy.activation='boot';
   for(const b of o.owners){const owner=logical.get(b);owner.dependencies=sorted([...owner.dependencies,id]);}
   o.ownerBundleId=id;
  }
 }
 // Only physical group membership changes between modes. No asset identity
 // changes and no remote/local/channel mixing. Unassigned groups individually.
 const routes=new Map(),assigned=new Set();
 function group(id,memberIds){
  guard(slug(id)&&!routes.has(id)&&memberIds.length>0,'duplicate archive alias '+id);
  const members=sorted(memberIds);guard(members.length===memberIds.length,'duplicate member in archive');
  for(const b of members)guard(logical.has(b)&&!assigned.has(b),'stale/duplicate archive assignment '+b);
  const scopes=new Set(members.map(b=>scope(logical.get(b).policy)));guard(scopes.size===1,'mixed delivery scope in archive '+id);
  for(const b of members)assigned.add(b);
  routes.set(id,{id,alias:id+'.data',bundleIds:members,scope:scope(logical.get(members[0]).policy),containsBoot:members.some(b=>logical.get(b).policy.activation==='boot'),sourceBytes:0,objectCount:0});
 }
 if(p.packingMode==='pack-all')group(p.packAllName,[...logical.keys()]);
 else{
  if(p.packingMode==='custom')for(const g of [...p.archiveGroups].sort(compare))group(g.id,g.bundleIds);
  for(const b of [...logical.keys()].sort(order))if(!assigned.has(b))group(b,[b]);
 }
 const ownerRoute=new Map();for(const a of routes.values())for(const b of a.bundleIds)ownerRoute.set(b,a.id);
 const objectRows=[...objects.values()].sort(compare);
 for(const o of objectRows){o.archiveId=ownerRoute.get(o.ownerBundleId);const a=routes.get(o.archiveId);a.sourceBytes+=o.sourceBytes;a.objectCount++;}
 const catalog={version:1,packageId:p.packageId,generation:p.generation,target:'web-webgl2',mode:p.mode,abi:digest(['AB1-source-only-contract-v1',p.packageId]),packingMode:p.packingMode,
  bundles:[...logical.values()].sort(compare).map(b=>({id:b.id,archiveId:ownerRoute.get(b.id),dependencies:b.dependencies})),
  archives:[...routes.values()].sort(compare).map(({id,alias,bundleIds})=>({id,alias,bundleIds})),
  assets:rows.map(a=>({id:a.uuid+':',uuid:a.uuid,subasset:null,type:'source:'+a.kind,address:a.address,labels:a.labels,bundleId:a.bundle,objectId:a.planObjectId,dependencies:sorted(adjacency.get(a.uuid)).map(x=>x+':')}))};
 validateCatalog(Buffer.from(canon(catalog)));
 for(const a of routes.values())a.metadataOnly=a.objectCount===0;
 const logicalFingerprint=digest({assets:catalog.assets,bundles:[...logical.values()].sort(compare),objects:objectRows.map(({archiveId,...o})=>o)});
 const summary={logicalBundles:logical.size,physicalArchives:routes.size,sourceAssets:rows.length,sourceBytes:rows.reduce((n,a)=>n+a.bytes,0),uniquePlannedSourceBytes:objectRows.reduce((n,o)=>n+o.sourceBytes,0),bootArchives:[...routes.values()].filter(a=>a.containsBoot).length,excludedScripts:i.excludedScripts};
 const body={version:1,status:'archive-layout-advisory',buildQualified:false,profileId:p.id,sourceFingerprint:r.sourceFingerprint,configFingerprint:digest(r.config),logicalFingerprint,catalog,objects:objectRows,archives:[...routes.values()].sort(compare),summary,limitations:['Source-based plan only. No actual imported/encoded bytes, runtime ABI, physical .data files, load/download or feature admission.','Generated shared source objects require compatible source kind/import identity and delivery scope. AB2 must revalidate actual imported outputs.','Empty candidate archive needs an explicit metadata object at AB2; counts are plans, not actual files.']};
 return {...body,fingerprint:digest(body)};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const [path]=process.argv.slice(2);guard(path&&isAbsolute(path)&&process.argv.length===3,'usage: ab1-planner.mjs <absolute request>');const meta=await lstat(path);guard(meta.isFile()&&!meta.isSymbolicLink()&&meta.size<=4*1024*1024,'request quota');const raw=await readFile(path);guard(raw.length===meta.size,'changed request');const r=plan(parseCanonical(raw));const out=canon(r);guard(Buffer.byteLength(out)<=8*1024*1024,'plan quota');process.stdout.write(out+'\n');}catch(e){console.error(e.message);process.exitCode=1;}
}
