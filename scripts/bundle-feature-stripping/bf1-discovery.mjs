// BF1 detached exact saved-bundle demand. FC1 is the semantic authority, AB1
// is the logical/physical ownership authority, BF0 is the capability audit.
// No feature policy writes, pruning, compiler selection or runtime admission.
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {plan as planAddressables} from '../content-addressables/ab1-planner.mjs';
import {HOST_FEATURES,mapping} from '../feature-clipping/physical-selection.mjs';
import {resolveEngineFeatures} from './bf6-policy.mjs';
import {parseCanonical} from '../content-addressables/ab0-contract.mjs';
const require=createRequire(import.meta.url),catalog=require('../feature-clipping/feature-catalog.json'),model=require('../feature-clipping/project-feature-plan.cjs'),{fullProject}=require('../feature-clipping/full-project-discovery.cjs'),{mandatoryFeatures}=require('../feature-clipping/feature-plan.cjs');
const sha=b=>createHash('sha256').update(b).digest('hex'),order=(a,b)=>a<b?-1:a>b?1:0,sorted=xs=>[...new Set(xs)].sort(order);
export const canonical=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort(order).map(k=>[k,v[k]])):v);
export const digest=x=>sha(canonical(x));
const check=(v,m)=>{if(!v)throw Error('BF1 '+m);},same=(a,b)=>canonical(a)===canonical(b),hashOk=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const unique=xs=>[...new Map(xs.map(x=>[canonical(x),x])).values()].sort((a,b)=>order(canonical(a),canonical(b)));
const own=(o,k)=>Object.hasOwn(o,k),script=p=>/\.(ts|tsx|js|jsx|mjs|cjs)$/i.test(p),asset=p=>p.startsWith('assets/')&&!p.endsWith('.meta');
const sourcePath=url=>typeof url==='string'&&url.startsWith('db://assets/')?url.slice(5):null;
const noSize={compiledBytes:null,physicalFeatureBytes:null};
const fileDigest=path=>sha(Buffer.from(readFileSync(new URL(path,import.meta.url),'utf8').replace(/\r\n/g,'\n')));
export function checkedBF0(){
 const s=JSON.parse(readFileSync(new URL('./bf0-capabilities.json',import.meta.url),'utf8')),{fingerprint,...body}=s;
 check(hashOk(fingerprint)&&digest(body)===fingerprint&&s.version===1&&s.status==='source-inventory-advisory'&&s.buildQualified===false&&s.lazyEnabled===false,'invalid BF0 capability inventory');
 check(s.toolchain.ccConfigSha256===fileDigest('../../cc.config.json')&&s.toolchain.featureCatalogSha256===fileDigest('../feature-clipping/feature-catalog.json'),'BF0 config/catalog stale; regenerate source inventory');
 return s;
}
// Only reviewed exact subjects narrow coarse logical FC1 mapping. A missing
// subject, type-only uncertainty, synthetic/serialized metadata or explicit
// preserve remains conservative. No new compiler flag can be inferred.
const hints=new Map();
for(const [ids,units] of [
 [['Animation','AnimationClip','AnimationState'],['animation']],
 [['SkeletalAnimation','SkinnedMeshRenderer','Skeleton'],['animation','skeletal-animation']],
 [['Tween','tween','easing'],['tween']],
 [['AudioSource','AudioClip','AudioSourceComponent','AudioMixer','AudioBus'],['audio']],
 [['Graphics'],['graphics']],[['Sorting2D','SortingLayers'],['sorting-2d']],
 [['Mask'],['mask']],[['RichText'],['rich-text']],[['VideoPlayer','VideoClip'],['video']],[['WebView'],['webview']],
 [['Sprite','SpriteRenderer','SpriteComponent','SpriteAtlas','UIStaticBatch','Label','LabelOutline','LabelShadow','Button','Toggle','ToggleContainer','Slider','ScrollView','PageView','PageViewIndicator','BlockInputEvents','EditBox'],[]]
])for(const id of ids){hints.set(id,units);hints.set('cc.'+id,units);}
const explicitlyUnqualified=new Set(['AnimationController','cc.AnimationController','AnimationGraph','cc.AnimationGraph','TextMeshPro','cc.TextMeshPro','TiledLayer','cc.TiledLayer']);
export function compilerHint(feature,subject,kind){
 const m=mapping[feature];check(m,'unknown logical feature '+feature);
 if(explicitlyUnqualified.has(subject))return {kind:'unsupported-subject',units:sorted(m.add),reason:'Exact source subject has no admitted managed WebGL2 adapter'};
 if(subject&&hints.has(subject)&&!['preserve','type-symbol'].includes(kind)){
  const units=sorted(hints.get(subject).filter(id=>m.add.includes(id)));
  return {kind:'subject-observed',units,reason:'Exact class/symbol witness; candidate only, not compiled proof'};
 }
 return {kind:'conservative-logical',units:sorted(m.add),reason:'Logical/ambiguous/type/preserve demand retains all mapped FC3 optional units'};
}
function readSnapshot(snapshot,ts){const files=new Map(snapshot.files.map(f=>[f.path,Buffer.from(f.bytes)]));return{files,json:p=>files.has(p)?model.strictJson(files.get(p).toString('utf8'),ts):null};}
function rootsForBundle(config,report,files){
 const roots=new Map(),deps=new Map([['main',sorted(config.main_dependencies)]]);
 for(const b of config.bundles){
  const ref=report.references.find(r=>r.source==='settings/asset-bundles.json'&&r.location==='bundle:'+b.id),p=ref?.target;
  check(p&&report.directories.includes(p),'unverified bundle root '+b.id);
  check(![...roots.values()].some(x=>x===p||x.startsWith(p+'/')||p.startsWith(x+'/')),'overlapping saved bundle roots');roots.set(b.id,p);deps.set(b.id,sorted(b.dependencies));
 }
 return {roots,deps,owner:p=>asset(p)?[...roots].find(([,root])=>p.startsWith(root+'/'))?.[0]??'main':null};
}
function bindRequest(snapshot,report,ts,req){
 check(req&&Object.keys(req).sort().join(',')==='addressables,presetId,savedRevision,target,version'&&req.version===1&&req.target==='web-webgl2'&&hashOk(req.savedRevision)&&typeof req.presetId==='string','request shape');
 const {files,json}=readSnapshot(snapshot,ts),ab=req.addressables,doc=json('settings/asset-bundles.json'),project=json('settings/project.json');
 check(doc?.version===2&&sha(files.get('settings/asset-bundles.json'))===req.savedRevision&&same(doc.addressables,ab?.config),'saved Addressables settings changed; Analyze again');
 check(ab.version===1&&ab.profileId===doc.addressables.selected&&digest(ab.inventory)===ab.sourceFingerprint,'AB1 request/source fingerprint mismatch');
 const preset=project?.export_presets?.presets?.find(p=>p.id===req.presetId),profile=ab.config.profiles.find(p=>p.id===ab.profileId);
 check(preset&&preset.target==='webgl2'&&profile&&preset.mode?.toLowerCase()===profile.mode,'saved WebGL2 preset and Addressables profile mode must match');
 const scene=report.references.find(r=>r.source==='settings/project.json'&&r.location==='export_presets:'+preset.id&&r.id===preset.scene_uuid)?.target;
 check(scene&&files.has(scene)&&/\.(scene|fire)$/i.test(scene),'selected preset scene unresolved');
 const ownership=rootsForBundle(doc,report,files),manifest=new Map(report.files.map(f=>[f.path,f])),identityTable=json('settings/asset-identities.json'),ids=new Map((identityTable?.rows??[]).filter(r=>!r.is_dir).map(r=>[sourcePath(r.url),r.uuid]));
 const byPath=new Map(),byUuid=new Map(),unknown=[];
 check(Array.isArray(ab.inventory.assets)&&Array.isArray(ab.inventory.bundles)&&Array.isArray(ab.inventory.edges)&&Array.isArray(ab.inventory.issues),'invalid AB1 captured inventory');
 check(same(ab.inventory.bundles.map(b=>({id:b.id,dependencies:sorted(b.dependencies)})).sort((a,b)=>order(a.id,b.id)),[...ownership.deps].map(([id,dependencies])=>({id,dependencies})).sort((a,b)=>order(a.id,b.id))),'saved logical dependency snapshot changed');
 for(const row of ab.inventory.assets){
  const p=sourcePath(row.url),f=manifest.get(p);check(p&&f&&f.bytes===row.bytes&&f.sha256===row.sourceSha256&&!byPath.has(p)&&!byUuid.has(row.uuid),'stale/duplicate AB1 source row '+row.url);
  check(row.bundle===ownership.owner(p)&&row.uuid===(identityTable?ids.get(p):model.legacyUuid(row.url)),'AB1 owner/UUID changed '+row.url);
  byPath.set(p,row);byUuid.set(row.uuid,p);
 }
 for(const p of files.keys())if(asset(p)&&!script(p)&&!byPath.has(p))unknown.push({code:'unbound-asset-source',source:p,location:'AB1',detail:'FC1 captured source is absent from AB1 physical inventory; not silently stripped'});
 const excludedScripts=[...files.keys()].filter(p=>asset(p)&&script(p)).length;
 if(excludedScripts!==ab.inventory.excludedScripts)unknown.push({code:'script-inventory-mismatch',source:'settings/asset-bundles.json',location:'AB1',detail:'FC1 and AB1 script exclusions differ; review asset type coverage'});
 return {files,json,ab,doc,project,preset,profile,scene,ownership,byPath,byUuid,unknown,manifest};
}
function graphFor(report,bound){
 const map=new Map([...bound.files.keys()].map(p=>[p,[]]));
 const add=e=>{if(map.has(e.source)&&map.has(e.target)&&e.source!==e.target)map.get(e.source).push(e);};
 for(const e of report.closure.edges){
  // Project settings include other export presets; only the selected
  // startup scene is a root/edge in this audit. Keep actual settings refs.
  if(e.source==='settings/project.json'&&/^(export_presets:|game_start_scene)/.test(e.location)&&e.target!==bound.scene)continue;
  add(e);
 }
 for(const e of bound.ab.inventory.edges){const source=bound.byUuid.get(e.from),target=bound.byUuid.get(e.to);if(source&&target)add({source,target,kind:'ab1-typed-reference',location:e.from+' -> '+e.to});}
 for(const [p,es] of map)map.set(p,unique(es));
 return map;
}
function dependencyClosure(graph,id){
 const seen=new Set(),queue=[id];for(let i=0;i<queue.length;i++)for(const d of graph.get(queue[i])??[])if(d!==id&&!seen.has(d)){seen.add(d);queue.push(d);}return [...seen].sort(order);
}
function layoutFor(bound){
 const {ab,ownership,profile}=bound;let result=null,error=null;
 try{result=planAddressables(ab);}catch(e){error=e.message;}
 const rows=new Map(),policy=new Map(profile.policies.map(x=>[x.bundleId,x]));
 const getPolicy=id=>policy.get(id)??{bundleId:id,scope:'local',channel:'builtin',activation:id==='main'?'boot':'on-demand'};
 if(result){
  for(const b of result.catalog.bundles){const generated=!ownership.deps.has(b.id),owners=generated?sorted(result.objects.filter(x=>x.ownerBundleId===b.id).flatMap(x=>x.owners)):[];
   const p=generated?{...getPolicy(owners[0]),bundleId:b.id,activation:owners.some(x=>getPolicy(x).activation==='boot')?'boot':'on-demand'}:getPolicy(b.id);
   rows.set(b.id,{id:b.id,generated,archiveId:b.archiveId,dependencies:b.dependencies,policy:p,roots:new Map(),owners});
  }
  for(const a of result.catalog.assets){const p=bound.byUuid.get(a.uuid);rows.get(a.bundleId).roots.set(p,'owned-asset');}
  for(const o of result.objects)if(rows.get(o.ownerBundleId)?.generated)for(const a of o.assetIds){const p=bound.byUuid.get(a.split(':')[0]);if(p)rows.get(o.ownerBundleId).roots.set(p,'shared-source-object');}
 }else{
  // Blocked AB1 is a diagnostic, never fallback authorization. Show declared
  // logical owners only (no fabricated generated bundles or packing).
  for(const [id,dependencies] of ownership.deps)rows.set(id,{id,generated:false,archiveId:null,dependencies,policy:getPolicy(id),roots:new Map(),owners:[]});
  for(const [p,a] of bound.byPath)rows.get(a.bundle)?.roots.set(p,'owned-asset');
 }
 for(const p of bound.files.keys())if(asset(p)&&script(p)){const owner=ownership.owner(p);rows.get(owner)?.roots.set(p,'owned-script');}
 const deps=new Map([...rows].map(([id,r])=>[id,r.dependencies])),boot=new Set([...rows.values()].filter(r=>r.policy.activation==='boot').map(r=>r.id));for(const id of [...boot])for(const d of dependencyClosure(deps,id))if(rows.has(d))boot.add(d);
 return {result,error,rows,deps,boot};
}
function walk(graph,roots){
 const found=new Map(),queue=[];for(const r of roots)if(graph.has(r.path)&&!found.has(r.path)){found.set(r.path,{root:r.path,rootKind:r.kind,rootOwner:r.owner??null,edge:null});queue.push(r.path);}
 for(let i=0;i<queue.length;i++)for(const e of graph.get(queue[i])??[])if(!found.has(e.target)){
  const p=found.get(e.source);found.set(e.target,{root:p.root,rootKind:p.rootKind,rootOwner:p.rootOwner,edge:e});queue.push(e.target);
 }return found;
}
function trace(found,p){const out=[];let row=found.get(p),count=0;while(row?.edge){out.unshift(row.edge);row=found.get(row.edge.source);if(++count>4096)throw Error('BF1 trace cycle/quota');}return {root:found.get(p)?.root??p,rootKind:found.get(p)?.rootKind??'global',rootOwner:found.get(p)?.rootOwner??null,edges:out.slice(0,64),truncated:out.length>64};}
function witnessIndex(report,subjects){
 const sub=new Map();for(const x of subjects)for(const f of x.features){const key=canonical([x.source,x.location,x.kind,f]);(sub.get(key)??(sub.set(key,[]),sub.get(key))).push(x.subject);}
 const bySource=new Map();for(const w of report.witnesses){const key=canonical([w.source,w.location,w.kind,w.feature]),names=sorted(sub.get(key)??[]);
  (bySource.get(w.source)??(bySource.set(w.source,[]),bySource.get(w.source))).push({...w,subjects:names});
 }return bySource;
}
function featureChains(root){const out=new Map(),queue=[[root]];for(let i=0;i<queue.length;i++){const p=queue[i],id=p.at(-1);check(own(catalog.features,id),'unknown catalog feature '+id);if(out.has(id))continue;out.set(id,p);for(const d of sorted(catalog.features[id].requires??[])){check(!p.includes(d),'feature dependency cycle');queue.push([...p,d]);}}return out;}
function scopedDemand({id,found,roots,bySource,report,bf0,globalDemand,ownPaths,issueSet,disable}){
 const rows=new Map(),compiler=new Map(),conflicts=[],unknown=[];
 const featureBy=new Map(bf0.logical.map(f=>[f.id,f])),compilerBy=new Map(bf0.compiler.map(f=>[f.id,f]));
 const addCompiler=(unit,reason)=>{check(compilerBy.has(unit),'unknown BF0 compiler unit '+unit);const r=compiler.get(unit)??{id:unit,status:compilerBy.get(unit).status,observedCount:0,conservativeCount:0,reasonSamples:[]};if(reason.kind==='subject-observed')r.observedCount++;else r.conservativeCount++;if(r.reasonSamples.length<6)r.reasonSamples.push(reason);compiler.set(unit,r);};
 const add=(w,kind)=>{
  const src=w.source,t=trace(found,src),direct=kind==='global'||kind==='mandatory'||ownPaths.has(src)&&t.edges.length===0;
  const subjects=w.subjects?.length?w.subjects:[null],hintRows=subjects.map(subject=>({subject,...compilerHint(w.feature,subject,w.kind)}));
  for(const hint of hintRows){if(hint.kind==='unsupported-subject')conflicts.push({code:'unsupported-specific-subject',source:src,location:w.location,detail:hint.subject});for(const unit of hint.units)addCompiler(unit,{kind:hint.kind,subject:hint.subject,logicalFeature:w.feature,source:src,location:w.location});}
  for(const [feature,path] of featureChains(w.feature)){
   const f=featureBy.get(feature);check(f,'logical BF0 mismatch');const entry=rows.get(feature)??{id:feature,status:f.status,staticMapping:mapping[feature].status,direct:false,witnessCount:0,reasonSamples:[]};
   entry.direct||=direct&&path.length===1;entry.witnessCount++;
   const reason={kind:path.length>1?'feature-dependency':kind==='mandatory'?'mandatory':kind==='global'?'global-preserve':direct?'direct-source':'transitive-source',rootFeature:w.feature,featurePath:path,source:src,location:w.location,witnessKind:w.kind,sourceSha256:w.sha256??null,subjects:w.subjects??[],sourceTrace:t};
   // Always retain one direct and one transitive example when present.
   if(entry.reasonSamples.length<8)entry.reasonSamples.push(reason);else if(!entry.reasonSamples.some(r=>r.kind===reason.kind))entry.reasonSamples[7]=reason;
   rows.set(feature,entry);
   if(disable.has(feature))conflicts.push({code:'disabled-required-feature',source:src,location:w.location,detail:path.join(' -> ')});
   if(mapping[feature].status==='unsupported'||(catalog.features[feature].capabilities??[]).some(c=>!catalog.targets['web-webgl2'].includes(c)))conflicts.push({code:'unsupported-managed-feature',source:src,location:w.location,detail:path.join(' -> ')});
   // Nonresident dependency with no independent subject is conservative.
   if(path.length>1&&mapping[feature].host.length===0)for(const unit of mapping[feature].add)addCompiler(unit,{kind:'conservative-logical',subject:null,logicalFeature:feature,source:src,location:'feature dependency '+path.join(' -> ')});
  }
 };
 for(const p of [...found.keys()].sort(order))for(const w of bySource.get(p)??[])add(w,'source');
 for(const w of globalDemand)add(w,'global');
 for(const f of mandatoryFeatures)add({feature:f,source:'engine://fc1-mandatory',location:'mandatory runtime baseline',kind:'mandatory',subjects:[]},'mandatory');
 for(const issue of issueSet)if(found.has(issue.source))unknown.push({code:issue.code,source:issue.source,location:issue.location,detail:issue.detail});
 const features=[...rows.values()].sort((a,b)=>order(a.id,b.id)),required=features.map(f=>f.id),direct=features.filter(f=>f.direct).map(f=>f.id);
 return {id,rootCount:roots.length,reachableFiles:found.size,directFeatures:direct,transitiveFeatures:required.filter(x=>!direct.includes(x)),requiredFeatures:required,features,compilerDemand:[...compiler.values()].sort((a,b)=>order(a.id,b.id)),unknown:unique(unknown),conflicts:unique(conflicts)};
}
export function discover(snapshot,request,ts,bf0=checkedBF0()){
 const subjects=[],report=fullProject({...snapshot,target:'web-webgl2'},ts,{onEngineDemand:x=>{check(subjects.length<16000,'semantic subject quota');subjects.push(x);}});
 const bound=bindRequest(snapshot,report,ts,request),layout=layoutFor(bound),graph=graphFor(report,bound),bySource=witnessIndex(report,subjects),globalUnknown=[...bound.unknown],globalConflicts=[];
 const open=report.issues.filter(i=>!i.reviewed&&!i.resolved),preserve=bound.json('settings/feature-preserve.json')??{},disable=new Set(preserve.disable??[]);
 if(layout.error)globalUnknown.push({code:'ab1-layout-blocked',source:'settings/asset-bundles.json',location:'layout',detail:layout.error});
 for(const i of bound.ab.inventory.issues)globalUnknown.push({code:'ab1-'+i.kind,source:i.owner,location:'inventory',detail:i.detail});
 if(layout.result&&(!bound.byPath.has(bound.scene)||!layout.rows.has(bound.ownership.owner(bound.scene))))globalConflicts.push({code:'startup-scene-outside-layout',source:bound.scene,location:'selected preset',detail:'Startup scene must be inside selected Addressables logical content'});
 if(report.conflict)globalConflicts.push({code:'fc1-union-conflict',source:'settings/feature-preserve.json',location:'FC1',detail:report.conflict});
 // Cross-resource dependencies must be declared. Semantic code edges retain
 // demand without pretending the script itself is physically in a .data.
 const cross=[];for(const [src,es] of graph)for(const e of es){
  const a=bound.ownership.owner(src),b=bound.ownership.owner(e.target);if(!a||!b||a===b||!layout.rows.has(a))continue;
  const resource=!script(e.target)&&['asset-reference','ab1-typed-reference','gltf-resource','font-page','shader-include'].includes(e.kind);
  const declared=dependencyClosure(layout.deps,a).includes(b),selected=layout.rows.has(b);cross.push({from:a,to:b,source:src,target:e.target,kind:e.kind,declared,selected,resource});
  if(resource&&(!declared||!selected))globalConflicts.push({code:'undeclared-resource-dependency',source:src,location:e.location,detail:a+' -> '+b+' ('+e.target+')'});
  else if(!selected)globalUnknown.push({code:'cross-unselected-source',source:src,location:e.location,detail:e.target+' is outside selected logical bundles'});
 }
 const globalDemand=[];
 for(const f of sorted([...(preserve.enable??[]),...(preserve.preserve??[])]))globalDemand.push({feature:f,source:'settings/feature-preserve.json',location:'explicit global enable/preserve',kind:'preserve',sha256:bound.manifest.get('settings/feature-preserve.json')?.sha256??null,subjects:[]});
 // Preserve declared future/remote features in the installed app; not a
 // request to execute a downloaded module. Source-bound reviews stay local.
 const future=report.witnesses.filter(w=>w.kind==='preserve'&&w.source==='settings/feature-future-content.json');
 const globalPreserve=sorted([...report.preserve,...(preserve.enable??[])]);
 const scoped=[],reach=new Map(),startupRoots=[{path:bound.scene,kind:'selected-startup-scene',owner:bound.ownership.owner(bound.scene)}];
 for(const p of ['settings/project.json','settings/runtime-systems.json','settings/audio-mixer.json','settings/physics-web.json'])if(bound.files.has(p))startupRoots.push({path:p,kind:'startup-settings',owner:null});
 for(const r of report.closure.roots)if(['startup-module','conservative-script-root','additive-content'].includes(r.kind))startupRoots.push({path:r.file,kind:r.kind,owner:bound.ownership.owner(r.file)});
 for(const b of [...layout.rows.values()].sort((a,b)=>order(a.id,b.id))){
  const ownPaths=new Set(b.roots.keys()),roots=[...b.roots].sort(([a],[b])=>order(a,b)).map(([path,kind])=>({path,kind,owner:b.id}));
  for(const d of dependencyClosure(layout.deps,b.id))for(const [path] of layout.rows.get(d)?.roots??[])roots.push({path,kind:'logical-bundle-dependency',owner:d});
  const found=walk(graph,roots),d=scopedDemand({id:b.id,found,roots,bySource,report,bf0,globalDemand:b.policy.scope==='remote'?[{feature:'remote-content',source:'settings/asset-bundles.json',location:'remote data-only policy '+b.id,kind:'preserve',sha256:request.savedRevision,subjects:[]}]:[],ownPaths,issueSet:open,disable});
  reach.set(b.id,found);scoped.push({...d,generated:b.generated,owners:b.owners,archiveId:b.archiveId,dependencies:b.dependencies,activation:b.policy.activation,deliveryScope:b.policy.scope,bootReach:layout.boot.has(b.id),rootSamples:roots.slice(0,12),...noSize});
  if(layout.boot.has(b.id))for(const [path] of b.roots)startupRoots.push({path,kind:'boot-logical-bundle',owner:b.id});
 }
 const startFound=walk(graph,startupRoots),startup=scopedDemand({id:'startup',found:startFound,roots:startupRoots,bySource,report,bf0,globalDemand,ownPaths:new Set(startupRoots.map(r=>r.path)),issueSet:open,disable});
 startup.hostCompilerFeatures=sorted(HOST_FEATURES);startup.selectedScene=bound.scene;startup.rootSamples=startupRoots.slice(0,16);startup.bootBundles=[...layout.boot].sort(order);
 // FC1 union remains the existing static build authority. Unattributed
 // authored sources are explicitly retained as conservative union evidence.
 const reachedAny=new Set([...startFound.keys(),...[...reach.values()].flatMap(m=>[...m.keys()])]);
 for(const i of open)if(!reachedAny.has(i.source))globalUnknown.push({code:'outside-scope-'+i.code,source:i.source,location:i.location,detail:i.detail});
 const scopedRequired=sorted([...startup.requiredFeatures,...scoped.flatMap(b=>b.requiredFeatures)]),outsideUnion=report.required.filter(f=>!scopedRequired.includes(f));
 const unscopedPreserve=globalPreserve.filter(f=>!scopedRequired.includes(f));
 // Explicit selected future package assets get scope evidence but are data-only.
 const rawFuture=bound.json('settings/feature-future-content.json')?.packages;const futurePackages=(Array.isArray(rawFuture)?rawFuture:[]).filter(p=>p&&typeof p.id==='string'&&Array.isArray(p.features)&&p.features.every(f=>own(catalog.features,f))&&Array.isArray(p.assets)&&p.assets.every(x=>typeof x==='string')).map(p=>({id:p.id,features:sorted(p.features),assets:p.assets.map(path=>({path,bundle:bound.ownership.owner(path),selected:layout.rows.has(bound.ownership.owner(path))})),dataOnly:true}));
 for(const pkg of futurePackages)for(const f of pkg.features){if(disable.has(f)||mapping[f]?.status==='unsupported')globalConflicts.push({code:'future-preserve-conflict',source:'settings/feature-future-content.json',location:pkg.id,detail:f});}
 // A reviewed dynamic preserve must belong to an analyzed source or remain
 // in conservative installed union. Never infer unloaded code from review.
 const installedRequired=sorted([...report.required,...globalPreserve,...scopedRequired,...future.map(w=>w.feature)].flatMap(f=>[...featureChains(f).keys()]));
 const unscopedCompilerDemand=sorted([...outsideUnion,...globalPreserve]).map(f=>({feature:f,units:sorted(mapping[f].add),reason:globalPreserve.includes(f)?'Explicit installed preserve retains all mapped candidates, even if a scoped subject is narrower':'FC1 union outside analyzed bundle closure; no strip admission'}));
 const groups=[startup,...scoped],sharedFeatures=bF=>{const keys=sorted(groups.flatMap(b=>bF(b)));return keys.map(id=>({id,requestedBy:scoped.filter(b=>bF(b).includes(id)).map(b=>b.id).sort(order),startup:bF(startup).includes(id)}));};
 const logicalDemand=sharedFeatures(b=>b.requiredFeatures),compilerDemand=sharedFeatures(b=>sorted([...b.compilerDemand.map(x=>x.id),...(b.id==='startup'?HOST_FEATURES:[])]));
 const sourceRequests=new Map();for(const [id,paths] of reach)for(const p of paths.keys())(sourceRequests.get(p)??(sourceRequests.set(p,[]),sourceRequests.get(p))).push(id);
 const sharedSources=[...sourceRequests].filter(([,owners])=>owners.length>1).sort(([a],[b])=>order(a,b)).map(([source,owners])=>({source,owner:bound.ownership.owner(source),requestedBy:sorted(owners),boot:startFound.has(source)}));
 // Findings are exact FC1 unreviewed issues, including project settings.
 for(const i of open)if(i.source.startsWith('settings/')||!bound.files.has(i.source))globalUnknown.push({code:i.code,source:i.source,location:i.location,detail:i.detail});
 const bf6=bound.profile.engineFeatures?resolveEngineFeatures({startup,bundles:scoped,installedRequired,unscopedCompilerDemand},bound.profile.engineFeatures,bf0.compiler):null;
 if(bf6)for(const c of bf6.conflicts)globalConflicts.push({code:'bf6-policy-conflict',source:'settings/asset-bundles.json',location:c.scope,detail:c.feature+': '+c.reason});
 const unknownCount=unique(globalUnknown).length+groups.reduce((n,b)=>n+b.unknown.length,0),conflictCount=unique(globalConflicts).length+groups.reduce((n,b)=>n+b.conflicts.length,0);
 for(const b of groups)b.status=b.unknown.length?'unknown':b.conflicts.length?'conflict':'checked';
 const complete=!unknownCount&&!conflictCount&&!layout.error;
 const body={version:1,status:complete?'bundle-discovery-advisory':'review-required',target:'web-webgl2',buildQualified:false,stripAllowed:false,lazyEnabled:false,discoveryComplete:complete,
  pins:{savedRevision:request.savedRevision,sourceFingerprint:bound.ab.sourceFingerprint,configFingerprint:digest(bound.ab.config),layoutFingerprint:layout.result?.fingerprint??null,logicalFingerprint:layout.result?.logicalFingerprint??null,presetId:bound.preset.id,presetFingerprint:digest(bound.preset),fc1Fingerprint:report.fingerprint,bf0Fingerprint:bf0.fingerprint,bf0SourceSha256:bf0.sourceSha256,projectSettingsSha256:bound.manifest.get('settings/project.json')?.sha256??null},
  profile:{id:bound.profile.id,packageId:bound.profile.packageId,packingMode:bound.profile.packingMode,mode:bound.profile.mode,generation:bound.profile.generation},layoutStatus:layout.error?'blocked':'checked',...(bf6?{bf6}:{}),startup,bundles:scoped,logicalDemand,compilerDemand,installedRequired,outsideSelectedUnion:outsideUnion,unscopedPreserve,unscopedCompilerDemand,futurePackages,globalUnknown:unique(globalUnknown),globalConflicts:unique(globalConflicts),crossBundleDependencies:unique(cross),sharedSources:sharedSources.slice(0,1024),sharedSourceCount:sharedSources.length,unknownCount,conflictCount,
  limitations:['Advisory BF1; never strip or authorize executable loading. FC1 full union remains static build authority.','Selected saved preset and logical boot policies determine conservative startup demand; physical PackAll grouping does not make every lazy feature a startup demand.','Type and ambiguous sources conservatively retain mapped candidates. Exact subject hints are source evidence, not compiled proof.','Source-bound future content remains data only; unselected/unresolved scope and reviewed preserves remain explicit. Shared source grouping is AB1 advisory.','Reason samples bounded; required feature closure and finding counts computed over all captured evidence. No compiled byte estimates.']};
 const result={...body,fingerprint:digest(body)};check(Buffer.byteLength(canonical(result))<=8*1024*1024,'report quota; reduce project scope');return result;
}
export function parseRequest(raw){return parseCanonical(raw);}
