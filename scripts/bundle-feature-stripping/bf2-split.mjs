// BF2 source split planning only: no JS artifact publication or runtime admission.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {canonical,digest,checkedBF0} from './bf1-discovery.mjs';
import {HOST_FEATURES,expandedFeatures,mapping} from '../feature-clipping/physical-selection.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex'),order=(a,b)=>a<b?-1:a>b?1:0,sorted=x=>[...new Set(x)].sort(order);
const check=(ok,m)=>{if(!ok)throw Error('BF2 '+m)},eq=(a,b)=>canonical(a)===canonical(b),hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const pathOk=p=>typeof p==='string'&&p.length<=512&&!p.includes('\\')&&!p.includes(':')&&p.split('/').every(x=>x&&x!=='.'&&x!=='..');
const staticEdge=e=>e.kind==='static'||e.kind==='require';
const modeIds=['full-engine','project-clipped','bundle-lazy'];
const chunkIdOk=id=>id==='boot'||typeof id==='string'&&/^chunk-[a-f0-9]{20}$/.test(id);
function fileHash(root,path){return hash(Buffer.from(readFileSync(join(root,path),'utf8').replace(/\r\n/g,'\n')));}
function closure(graph,roots){
 const reached=new Set(),queue=[...roots];while(queue.length){const p=queue.pop();if(reached.has(p))continue;check(graph.has(p),'missing graph source '+p);reached.add(p);for(const e of graph.get(p).edges)if(staticEdge(e)&&e.target)queue.push(e.target);}
 return reached;
}
function addAll(to,from){for(const x of from)to.add(x);return to;}
function scc(nodes,adj){
 const indices=new Map(),low=new Map(),stack=[],on=new Set(),out=[];let index=0;
 function visit(n){indices.set(n,index);low.set(n,index++);stack.push(n);on.add(n);
  for(const d of adj(n)){if(!indices.has(d)){visit(d);low.set(n,Math.min(low.get(n),low.get(d)));}else if(on.has(d))low.set(n,Math.min(low.get(n),indices.get(d)));}
  if(low.get(n)===indices.get(n)){const group=[];let v;do{v=stack.pop();on.delete(v);group.push(v);}while(v!==n);out.push(sorted(group));}
 }for(const n of sorted(nodes))if(!indices.has(n))visit(n);return out;
}
function dagOrder(rows){const done=new Set(),visiting=new Set(),out=[];function visit(id){check(rows.has(id),'missing chunk dependency '+id);if(done.has(id))return;check(!visiting.has(id),'chunk cycle');visiting.add(id);for(const d of sorted(rows.get(id).dependencies))visit(d);visiting.delete(id);done.add(id);out.push(id);}for(const id of sorted(rows.keys()))visit(id);return out;}
/** Partition using exact requester signatures, then coalesce multi-entry features
 * and quotient-graph SCCs. Every source and each feature entry has a single owner. */
export function partitionSources(graph,bootRoots,featureRoots,extraRoots=new Map()){
 const boot=closure(graph,bootRoots),scopes=new Map();
 for(const [f,roots] of featureRoots){check(roots.length,'empty feature entry '+f);scopes.set(f,closure(graph,[...roots,...(extraRoots.get(f)??[])]));}
 // Any feature with one resident entry must keep its entire entry group/core
 // resident. Repeat because shared units can propagate residency.
 let changed=true;while(changed){changed=false;for(const [f,roots] of featureRoots)if(roots.some(p=>boot.has(p))){const n=boot.size;addAll(boot,scopes.get(f));changed||=boot.size!==n;}}
 const demand=new Map();for(const [f,paths] of scopes)for(const p of paths){if(!demand.has(p))demand.set(p,new Set());demand.get(p).add(f);}
 for(const p of boot)if(!demand.has(p))demand.set(p,new Set());
 const buckets=new Map(),initial=new Map();
 for(const p of sorted(demand.keys())){const k=boot.has(p)?'boot':'scope:'+canonical(sorted(demand.get(p)));if(!buckets.has(k))buckets.set(k,new Set());buckets.get(k).add(p);initial.set(p,k);}
 // Deterministic union-find on source bucket keys.
 const parent=new Map([...buckets.keys()].map(k=>[k,k]));
 const find=k=>{let p=parent.get(k);while(parent.get(p)!==p)p=parent.get(p);while(parent.get(k)!==p){const q=parent.get(k);parent.set(k,p);k=q;}return p;};
 function merge(a,b){a=find(a);b=find(b);if(a===b)return;check(a!=='boot'&&b!=='boot','unexpected core merge');if(order(a,b)>0)[a,b]=[b,a];parent.set(b,a);}
 for(const roots of featureRoots.values())for(const p of roots.slice(1))if(initial.get(p)!==initial.get(roots[0]))merge(initial.get(p),initial.get(roots[0]));
 const quotient=()=>{const rows=new Map();for(const [p,k] of initial){const id=find(k);if(!rows.has(id))rows.set(id,{sources:new Set(),dependencies:new Set()});rows.get(id).sources.add(p);}
  for(const [id,row] of rows)for(const p of row.sources)for(const e of graph.get(p).edges)if(staticEdge(e)&&e.target){check(initial.has(e.target),'uncovered static dependency '+e.target);const d=find(initial.get(e.target));if(d!==id)row.dependencies.add(d);}return rows;};
 let rows=quotient();const cycles=scc(rows.keys(),n=>rows.get(n).dependencies).filter(g=>g.length>1);for(const group of cycles)for(const n of group.slice(1))merge(group[0],n);rows=quotient();
 const ids=new Map([...rows].map(([id,r])=>[id,id==='boot'?'boot':'chunk-'+digest(sorted(r.sources)).slice(0,20)]));check(new Set(ids.values()).size===ids.size,'chunk ID collision');
 const owner=new Map([...initial].map(([p,k])=>[p,ids.get(find(k))])),chunks=new Map();
 for(const [id,row] of rows){const cid=ids.get(id),sources=sorted(row.sources),dependencies=sorted([...row.dependencies].map(d=>ids.get(d)));
  check(cid!=='boot'||dependencies.length===0,'boot depends on deferred chunk');
  chunks.set(cid,{id:cid,sources,dependencies,requestedBy:sorted(sources.flatMap(p=>[...demand.get(p)]))});}
 const owners=new Map([...featureRoots].map(([f,roots])=>{const id=owner.get(roots[0]);check(roots.every(p=>owner.get(p)===id),'feature entry split '+f);return[f,id]}));
 return {chunks:[...chunks.values()].sort((a,b)=>order(a.id,b.id)),order:dagOrder(chunks),owners,sourceOwners:owner,coalescedCycles:cycles.length};
}
function bindGraph(full,root,bf1){
 const s=checkedBF0(),{summary,files,bootFiles,sourceCycles}=full;
 check(eq(s,summary)&&s.fingerprint===bf1.pins.bf0Fingerprint&&s.sourceSha256===bf1.pins.bf0SourceSha256,'stale BF0 graph inventory');
 check(Array.isArray(files)&&files.length===s.stats.sourceFiles&&files.length<=10000&&Array.isArray(bootFiles)&&Array.isArray(sourceCycles),'graph shape');
 const graph=new Map();let bytes=0;
 for(const f of files){check(pathOk(f.path)&&hex(f.sha256)&&Number.isSafeInteger(f.bytes)&&f.bytes>=0&&!graph.has(f.path)&&Array.isArray(f.edges)&&Array.isArray(f.witnesses),'graph source row');bytes+=f.bytes;graph.set(f.path,f);}
 check(bytes===s.stats.sourceBytes&&digest({ccConfig:s.toolchain.ccConfigSha256,catalog:s.toolchain.featureCatalogSha256,selection:fileHash(root,'scripts/feature-clipping/physical-selection.mjs'),files:sorted(graph.keys()).map(p=>[p,graph.get(p).sha256]),anchors:s.anchors.map(a=>[a.path,a.sha256])})===s.sourceSha256,'source graph SHA mismatch');
 const units=new Map(s.modules.map(m=>[m.id,m])),features=new Map(s.compiler.map(f=>[f.id,f]));
 for(const m of units.values()){const cl=closure(graph,[m.entry]);check(cl.size===m.sourceCount&&digest(sorted(cl).map(p=>[p,graph.get(p).sha256]))===m.closureSha256,'graph module closure mismatch '+m.id);}
 const boot=closure(graph,s.hostUnits.map(u=>units.get(u).entry));check(eq(sorted(boot),bootFiles),'graph boot mismatch');
 const actualCycles=scc(graph.keys(),p=>graph.get(p).edges.filter(e=>staticEdge(e)&&e.target).map(e=>e.target)).filter(g=>g.length>1||graph.get(g[0]).edges.some(e=>staticEdge(e)&&e.target===g[0])).sort((a,b)=>order(a[0],b[0]));
 check(eq(actualCycles,sourceCycles),'graph SCC mismatch');
 return {summary:s,graph,units,features,boot};
}
const registryPaths=['engine-features/CallableRegistry.ts','engine-features/ManagedEventRuntime.ts','engine-features/ManagedGraph.ts','engine-features/ManagedNativeRuntime.ts','engine-features/ManagedWireGuard.ts','engine-features/SerializableEvent.ts','engine-features/SerializableMap.ts','cocos/core/data/class.ts','cocos/serialization/deserialize-dynamic.ts','cocos/asset/asset-manager/deserialize.ts','scripts/native-events/production-loader.mjs','scripts/native-events/content-loader.mjs','scripts/managed-game/game-entry.mjs'];
function registry(root,graph){const rows=registryPaths.map(path=>({path,sha256:fileHash(root,path)}));for(const row of rows)if(graph.has(row.path))check(row.sha256===graph.get(row.path).sha256,'registry source drift '+row.path);return {contract:'bf2-source-registry-v1',sources:rows,sha256:digest(rows),artifactSha256:null};}
function scopeCompiler(b){return sorted(b.compilerDemand.map(x=>x.id));}
function installedCompiler(bf1){return sorted([...HOST_FEATURES,...bf1.compilerDemand.map(x=>x.id),...bf1.unscopedCompilerDemand.flatMap(x=>x.units)]);}
function clippedCompiler(bf1){return sorted([...HOST_FEATURES,...bf1.installedRequired.flatMap(x=>mapping[x]?.add??[])]);}
function declaredEntry(f,ctx){
 const units=sorted([...f.units,...f.dependentModules]);check(units.every(u=>ctx.units.has(u)),'unknown dependent unit '+f.id);
 return {units,roots:sorted(f.units.map(u=>ctx.units.get(u).entry)),extraRoots:sorted(f.dependentModules.map(u=>ctx.units.get(u).entry)),declaredUnits:sorted(f.units)};
}
function compileFlags(selected,ctx,mode){const overrides={},intrinsics={};let conflicts=[];for(const id of selected){const f=ctx.features.get(id);for(const [name,src,dest] of [['constant',f.overrideConstants,overrides],['intrinsic',f.intrinsicFlags,intrinsics]])for(const [k,v] of Object.entries(src)){if(Object.hasOwn(dest,k)&&!eq(dest[k],v))conflicts.push(name+' '+k+' conflict');dest[k]=v;}}
 return {platform:'HTML5',moduleFormat:'esm',buildMode:mode,flags:{DEBUG:mode==='debug',NATIVE_CODE_BUNDLE_MODE:2},overrides,intrinsics,conflicts:sorted(conflicts)};}
function candidate(mode,bf1,ctx,registryPin,root){
 const isLazy=mode==='bundle-lazy',policy=isLazy?bf1.bf6:null,selected=policy?policy.selected:mode==='full-engine'?[...expandedFeatures]:mode==='project-clipped'?clippedCompiler(bf1):installedCompiler(bf1);
 const blockers=[];if(!bf1.discoveryComplete)blockers.push('BF1 Unknown/conflict must be resolved; no fallback');
 for(const f of selected)if(!ctx.features.has(f)||ctx.features.get(f).status==='unsupported')blockers.push('Unsupported compiler feature '+f);
 for(const f of bf1.installedRequired)if(mapping[f]?.status==='unsupported')blockers.push('Unsupported installed logical feature '+f);
 const buildMode=bf1.profile.mode??null; // exact saved mode, never an implicit fallback
 check(['debug','release'].includes(buildMode),'missing saved build mode');
 const empty={mode,status:'blocked',optInRequired:isLazy,buildQualified:false,lazyEnabled:false,blockers:sorted(blockers),chunks:[],featureOwners:[],bundles:[],initializationOrder:[],abi:null,manifestSha256:null,sizes:{startupSourceBytes:null,totalSourceBytes:null,deferredSourceBytes:null,compiledStartupBytes:null,compiledTotalBytes:null}};
 if(blockers.length)return empty;
 const entries=new Map(selected.map(id=>[id,declaredEntry(ctx.features.get(id),ctx)])),flags=compileFlags(selected,ctx,buildMode);
 if(flags.conflicts.length)return {...empty,blockers:flags.conflicts};
 const bootDemand=new Set(HOST_FEATURES);addAll(bootDemand,scopeCompiler(bf1.startup));if(policy)addAll(bootDemand,policy.forceBoot);
 // Unattributed and explicit installed preserves stay resident rather than
 // inventing an unscoped lazy trigger. Constants/intrinsic flags also remain boot.
 for(const f of bf1.unscopedCompilerDemand)addAll(bootDemand,f.units);
 for(const id of selected){const f=ctx.features.get(id);if(!isLazy||f.status==='resident'||Object.keys(f.overrideConstants).length||Object.keys(f.intrinsicFlags).length)bootDemand.add(id);}
 const bootRoots=new Set(ctx.boot);for(const id of bootDemand)if(entries.has(id))addAll(bootRoots,[...entries.get(id).roots,...entries.get(id).extraRoots]);
 const featureRoots=new Map([...entries].map(([id,e])=>[id,e.roots])),p=partitionSources(ctx.graph,bootRoots,featureRoots,new Map([...entries].map(([id,e])=>[id,e.extraRoots])));
 const abiBody={contract:'bf2-source-abi-v1',target:'web-webgl2',selectedFeatures:selected,units:sorted([...entries.values()].flatMap(e=>e.units)),compiler:flags,toolchain:ctx.summary.toolchain,sourceGraphSha256:ctx.summary.sourceSha256,registrySourceSha256:registryPin.sha256,lockSha256:fileHash(root,'package-lock.json'),mode,
  ownership:[...p.owners].map(([id,chunkId])=>({id,chunkId})).sort((a,b)=>order(a.id,b.id)),chunkIds:p.chunks.map(c=>c.id)};
 const abi={...abiBody,sourceAbiSha256:digest(abiBody),registryArtifactSha256:null,declarationsSha256:null,installedAbiSha256:null};
 const chunks=p.chunks.map(c=>{
  const sources=c.sources.map(path=>{const {sha256,bytes}=ctx.graph.get(path);return{path,sha256,bytes};});
  const boundaryCounts={};for(const path of c.sources)for(const e of ctx.graph.get(path).edges)if(e.kind!=='type'&&(e.kind==='dynamic'||e.resolution!=='local')){const k=e.kind+':'+e.resolution;boundaryCounts[k]=(boundaryCounts[k]??0)+1;}
  const sourceBytes=sources.reduce((n,f)=>n+f.bytes,0),features=selected.filter(id=>p.owners.get(id)===c.id),sourcePlanSha256=digest({abi:abi.sourceAbiSha256,id:c.id,sources,dependencies:c.dependencies,features});
  return {id:c.id,placement:c.id==='boot'?'resident':'deferred-candidate',features,requestedBy:c.requestedBy,dependencies:c.dependencies,sources,sourceBytes,boundaryCounts,sourcePlanSha256,path:'engine/features/'+c.id+'-'+sourcePlanSha256.slice(0,24)+'.mjs',executableSha256:null,compiledBytes:null};
 });
 const byId=new Map(chunks.map(c=>[c.id,c]));
 const featureOwners=selected.map(id=>{const chunkId=p.owners.get(id),f=ctx.features.get(id);return{id,chunkId,units:entries.get(id).units,entrySources:entries.get(id).roots,placement:chunkId==='boot'?'resident':'deferred-candidate',reason:!isLazy?'static mode':bootDemand.has(id)?'startup/resident/constant/installed-preserve demand':chunkId==='boot'?'coalesced shared entry or static core closure':'candidate with source/init boundaries; BF3/BF4 required',blockers:f.blockers};});
 const requests=[bf1.startup,...bf1.bundles].map(b=>{
  const requestedFeatures=(policy?policy.scopes.find(s=>s.id===b.id).requested:b.id==='startup'?sorted([...HOST_FEATURES,...scopeCompiler(b)]):scopeCompiler(b)).filter(x=>entries.has(x)),ids=new Set(['boot']);
  function visit(id){if(ids.has(id))return;ids.add(id);for(const d of byId.get(id).dependencies)visit(d)}
  for(const f of requestedFeatures){visit(p.owners.get(f));for(const c of chunks)if(c.requestedBy.includes(f))visit(c.id);}
  return {id:b.id,requestedFeatures,chunks:p.order.filter(id=>ids.has(id)),sourceBytes:p.order.filter(id=>ids.has(id)).reduce((n,id)=>n+byId.get(id).sourceBytes,0)};
 });
 const startupSourceBytes=byId.get('boot').sourceBytes,totalSourceBytes=chunks.reduce((n,c)=>n+c.sourceBytes,0),sizes={startupSourceBytes,totalSourceBytes,deferredSourceBytes:totalSourceBytes-startupSourceBytes,compiledStartupBytes:null,compiledTotalBytes:null};
 const manifest={mode,status:'source-plan-only',optInRequired:isLazy,buildQualified:false,lazyEnabled:false,blockers:isLazy?['BF3 actual compiled split and BF4 runtime registry admission required']:[],abi,chunks,featureOwners,bundles:requests,initializationOrder:p.order,coalescedCycles:p.coalescedCycles,sizes};
 return {...manifest,manifestSha256:digest(manifest)};
}
export function planSplit(bf1,full,root){
 const {fingerprint,...body}=bf1;check(hex(fingerprint)&&digest(body)===fingerprint&&bf1.version===1&&bf1.target==='web-webgl2'&&bf1.stripAllowed===false&&bf1.buildQualified===false&&bf1.lazyEnabled===false,'invalid BF1 input');
 const ctx=bindGraph(full,root,bf1),reg=registry(root,ctx.graph),modes=modeIds.map(mode=>candidate(mode,bf1,ctx,reg,root));
 const value={version:1,status:modes.some(m=>m.status==='blocked')?'review-required':'split-source-advisory',target:'web-webgl2',buildQualified:false,lazyEnabled:false,stripAllowed:false,
  pins:{...bf1.pins,bf1Fingerprint:bf1.fingerprint},profile:bf1.profile,...(bf1.bf6?{bf6:bf1.bf6}:{}),registry:reg,unknownCount:bf1.unknownCount,conflictCount:bf1.conflictCount,
  modes,limitations:['Full Engine is the existing managed WebGL2 FC6 baseline, not every native/unsupported compiler feature.','Source bytes are exact normalized LF unique Engine source bytes, not compiled/gzip/transfer size. Compiled startup and total bytes are null until BF3.','Paths and hashes identify source plans only. No executable manifest, registry artifacts, declaration ABI or lazy admission exists before BF3/BF4.','Opt-in preview only. No saved policy edits before BF6 and existing AB8 Build unchanged.']};
 const r={...value,fingerprint:digest(value)};validatePlan(r);check(Buffer.byteLength(canonical(r))<=8*1024*1024,'report quota');return r;
}
export function validatePlan(r){
 const {fingerprint,...body}=r;check(hex(fingerprint)&&digest(body)===fingerprint&&r.version===1&&r.target==='web-webgl2'&&r.buildQualified===false&&r.lazyEnabled===false&&r.stripAllowed===false,'report fingerprint/admission');
 check(eq(r.modes.map(m=>m.mode),modeIds)&&r.registry.artifactSha256===null&&eq(r.registry.sources.map(s=>s.path),registryPaths)&&r.registry.sources.every(s=>hex(s.sha256))&&digest(r.registry.sources)===r.registry.sha256,'mode/registry pin');
 for(const m of r.modes){
  check(m.buildQualified===false&&m.lazyEnabled===false&&m.optInRequired===(m.mode==='bundle-lazy')&&m.sizes.compiledStartupBytes===null&&m.sizes.compiledTotalBytes===null,'mode admission');
  if(m.status==='blocked'){check(m.chunks.length===0&&m.featureOwners.length===0&&m.abi===null&&m.manifestSha256===null&&m.blockers.length,'blocked mode');continue;}
  const {manifestSha256,...manifest}=m;check(hex(manifestSha256)&&digest(manifest)===manifestSha256&&m.status==='source-plan-only','manifest pin');
  const {sourceAbiSha256,registryArtifactSha256,declarationsSha256,installedAbiSha256,...abi}=m.abi;
  check(hex(sourceAbiSha256)&&digest(abi)===sourceAbiSha256&&registryArtifactSha256===null&&declarationsSha256===null&&installedAbiSha256===null&&abi.registrySourceSha256===r.registry.sha256,'source ABI pin');
  const rows=new Map(),sources=new Set(),owners=new Map();let total=0;for(const c of m.chunks){
   check(chunkIdOk(c.id)&&!rows.has(c.id)&&c.compiledBytes===null&&c.executableSha256===null&&c.placement===(c.id==='boot'?'resident':'deferred-candidate'),'invalid chunk');
   check(c.sourceBytes===c.sources.reduce((n,f)=>n+f.bytes,0),'source size mismatch');total+=c.sourceBytes;
   for(const f of c.sources){check(pathOk(f.path)&&hex(f.sha256)&&Number.isSafeInteger(f.bytes)&&f.bytes>=0&&!sources.has(f.path),'duplicate/invalid source ownership');sources.add(f.path);}
   for(const id of c.features){check(!owners.has(id),'duplicate feature ownership');owners.set(id,c.id);}
   const pin=digest({abi:sourceAbiSha256,id:c.id,sources:c.sources,dependencies:c.dependencies,features:c.features});
   check(c.sourcePlanSha256===pin&&c.path==='engine/features/'+c.id+'-'+pin.slice(0,24)+'.mjs','chunk path/hash');rows.set(c.id,c);
  }
  check(rows.has('boot')&&rows.get('boot').dependencies.length===0&&eq(dagOrder(rows),m.initializationOrder)&&m.initializationOrder[0]==='boot','dependency DAG/boot');
  check(eq(sorted(owners.keys()),abi.selectedFeatures)&&eq(sorted(rows.keys()),abi.chunkIds)&&eq([...owners].map(([id,chunkId])=>({id,chunkId})).sort((a,b)=>order(a.id,b.id)),abi.ownership)&&m.featureOwners.length===owners.size&&m.featureOwners.every(f=>owners.get(f.id)===f.chunkId&&f.entrySources.every(p=>rows.get(f.chunkId).sources.some(s=>s.path===p))),'feature ownership');
  check(m.sizes.totalSourceBytes===total&&m.sizes.startupSourceBytes===rows.get('boot').sourceBytes&&m.sizes.deferredSourceBytes===total-rows.get('boot').sourceBytes,'size accounting');
  for(const b of m.bundles){check(b.chunks.includes('boot')&&b.chunks.every(id=>rows.has(id)&&rows.get(id).dependencies.every(d=>b.chunks.includes(d)))&&b.requestedFeatures.every(f=>b.chunks.includes(owners.get(f))&&m.chunks.filter(c=>c.requestedBy.includes(f)).every(c=>b.chunks.includes(c.id)))&&b.sourceBytes===b.chunks.reduce((n,id)=>n+rows.get(id).sourceBytes,0),'bundle closure');}
 }
 check(r.status===(r.modes.some(m=>m.status==='blocked')?'review-required':'split-source-advisory'),'status mismatch');return r;
}
