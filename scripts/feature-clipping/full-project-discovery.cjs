'use strict';
const path=require('node:path').posix,{createHash}=require('node:crypto');
const {inspectProject,strictJson}=require('./project-feature-plan.cjs');
const {parsePolicy,analyzeSemantic,safe,packageName}=require('./full-project-semantic.cjs');
const {planFeatures}=require('./feature-plan.cjs');
const sha=b=>createHash('sha256').update(b).digest('hex');
const order=(a,b)=>a<b?-1:a>b?1:0,sorted=a=>[...new Set(a)].sort(order);
const uniq=a=>[...new Map(a.map(x=>[JSON.stringify(x),x])).values()].sort((a,b)=>order(JSON.stringify(a),JSON.stringify(b)));
function fullProject(snapshot,ts,{onEngineDemand}={}){
 const uses=[],converterUses=[];
 const base=inspectProject({...snapshot,onClassUse:r=>uses.push(r),onConverterUse:r=>converterUses.push(r),onEngineDemand},ts);
 const files=new Map(snapshot.files.map(f=>[f.path,Buffer.from(f.bytes)]));const policy=parsePolicy(files,ts);
 const semantic=analyzeSemantic(files,policy,ts),registry=semantic.registry,converterRegistry=semantic.converterRegistry,derivedClasses=semantic.derivedClasses;delete semantic.registry;delete semantic.converterRegistry;delete semantic.derivedClasses;
 const hashes=new Map(base.files.map(f=>[f.path,f.sha256]));
 const issues=[...base.issues,...semantic.issues],witnesses=[...base.witnesses],modules=[...base.modules],roots=[],edges=[];
 const issue=(code,source,location,detail,reviewable=false)=>issues.push({code,source,location,detail:String(detail).slice(0,512),reviewable});
 if(!['web-webgl2','web-webgpu'].includes(base.target))issue('non-web-semantic-profile','settings/feature-discovery.json','target','Captured module resolution uses Web/browser conditions; native profile separately gated');
 const edge=(source,target,kind,location)=>{if(!files.has(source)||!files.has(target))return;edges.push({source,target,kind,location});};
 const root=(file,kind,source)=>{if(files.has(file))roots.push({file,kind,source});else if(base.directories.includes(file)){for(const p of files.keys())if(p.startsWith(file+'/')&&!p.endsWith('.meta'))roots.push({file:p,kind,source});}
  else issue('missing-selected-root',source,'root',file);};
 const read=p=>files.has(p)?strictJson(files.get(p).toString('utf8'),ts):undefined;
 for(const w of semantic.symbols){for(const feature of w.features)witnesses.push({feature,source:w.source,location:w.location+':'+w.symbol,kind:'semantic-symbol',sha256:hashes.get(w.source)});onEngineDemand?.({subject:w.symbol,source:w.source,location:w.location+':'+w.symbol,kind:'semantic-symbol',features:w.features});}
 for(const m of semantic.edges){
  if(m.runtime&&!m.typeOnly){edge(m.source,m.runtime,'runtime-import',m.location);modules.push({source:m.source,location:m.location,target:m.runtime});}
  if(m.types)edge(m.source,m.types,'type-import',m.location);
 }
 for(const m of base.modules)edge(m.source,m.target,'lexical-import',m.location);
 for(const r of base.references)if(r.target){
   if(files.has(r.target))edge(r.source,r.target,'asset-reference',r.location);
   else if(base.directories.includes(r.target))for(const p of files.keys())if(p.startsWith(r.target+'/')&&!p.endsWith('.meta'))edge(r.source,p,'bundle-member',r.location);
 }
 for(const u of uses){const cls=registry.get(u.id);if(cls){edge(u.source,cls.source,'registered-class',u.location);if(/\.[cm]?[jt]sx?$/i.test(u.source))for(const child of derivedClasses.get(u.id)??[])edge(u.source,child.source,'registered-derived-class',u.location);
   for(const i of issues)if(i.code==='unindexed-custom-class'&&i.source===u.source&&i.location===u.location&&i.detail===u.id)i.resolved=true;
 }}
 for(const use of converterUses){
  if(['ev2:bool-to-string','ev2:number-to-string'].includes(use.id))continue;
  const converter=converterRegistry.get(use.id);if(converter)edge(use.source,converter.source,'registered-converter',use.location);
  else issue('unresolved-converter-root',use.source,use.location,use.id??'missing converter ID');
 }
 for(const g of semantic.generic){for(const target of g.targets)edge(g.source,target,'generic-interface-class',g.location);
   for(const i of issues)if(i.code==='dynamic-runtime-access'&&i.source===g.source&&i.location===g.location)i.resolved=true;
 }
 for(const m of semantic.edges)if(m.runtime&&m.types){for(const i of issues)if(i.source===m.source&&i.location===m.location&&['external-module','unresolved-import'].includes(i.code)&&i.detail===m.specifier)i.resolved=true;}
 // Authored package declaration is satisfied only by exact captured package metadata.
 const installed=new Set(semantic.packages.map(p=>p.name));
 for(const pkg of semantic.packages){
  const data=read(pkg.source);for(const kind of ['dependencies','optionalDependencies','peerDependencies'])for(const name of Object.keys(data?.[kind]??{})){
   if(!packageName(name)){issue('invalid-package-dependency',pkg.source,kind,name);continue;}
   let dir=path.dirname(pkg.source),found=false;
   while(dir!=='.'){if(files.has(path.join(dir,'node_modules',name,'package.json'))){found=true;break;}dir=path.dirname(dir);}
   if(!found&&files.has('node_modules/'+name+'/package.json'))found=true;
   if(!found)issue('missing-transitive-package',pkg.source,kind,name);
  }
 }
 for(const i of issues)if(i.code==='external-package-declaration'&&installed.has(i.detail))i.resolved=true;
 for(const p of policy.packages)if(!installed.has(p))issue('missing-installed-package','settings/feature-discovery.json','packages',p);
 for(const f of files.keys())if(f.startsWith('node_modules/')&&/\.(node|dll|so|dylib|wasm)$/i.test(f))issue('native-package-artifact',f,'$','Native/WASM package requires separate backend qualification');
 // Preserve review already validated in FC1b; semantic findings from the same
 // exact source are reviewable using the same declared policy, never guessed.
 const reviewFile=read('settings/feature-preserve.json');
 const preserve=[...base.preserve];
 for(const review of reviewFile?.reviews??[]){
  if(hashes.get(review.source)===review.sha256&&Array.isArray(review.features)&&review.features.length){
   const matching=issues.filter(i=>i.source===review.source&&i.reviewable);
   if(matching.length){
    for(const f of review.features){preserve.push(f);witnesses.push({feature:f,source:review.source,location:'explicit-review: '+review.reason,kind:'preserve',sha256:review.sha256});}
    for(const i of matching)i.reviewed=true;
    for(const i of issues)if(i.code==='unused-review'&&i.location===review.source)i.resolved=true;
   }
  }
 }
 const selectedSources='settings/feature-discovery.json';
 for(const p of policy.entries)root(p,'startup-module',selectedSources);
 for(const p of policy.additive)root(p,'additive-content',selectedSources);
 for(const p of policy.preserveAssets)root(p,'preserved-asset',selectedSources);
 // FC5 local future-content declarations are authoring roots, not proof of
 // any remote signature. Only explicit data-only asset paths and feature IDs.
 const futurePath='settings/feature-future-content.json';
 if(files.has(futurePath)){
  try{
   const doc=read(futurePath),catalog=require('./feature-catalog.json');
   if(!doc||doc.version!==1||Object.keys(doc).sort().join(',')!=='packages,version'||!Array.isArray(doc.packages)||doc.packages.length>128)throw Error('Invalid FC5 future content document');
   const ids=new Set();
   for(const pkg of doc.packages){
    if(!pkg||Object.keys(pkg).sort().join(',')!=='assets,features,id'||typeof pkg.id!=='string'||!/^[a-z0-9][a-z0-9-]{0,63}$/.test(pkg.id)||ids.has(pkg.id)||!Array.isArray(pkg.assets)||pkg.assets.length>256||new Set(pkg.assets).size!==pkg.assets.length||pkg.assets.some(p=>!safe(p)||!p.startsWith('assets/')||/\.[cm]?[jt]sx?$/i.test(p))||!Array.isArray(pkg.features)||pkg.features.length>128||new Set(pkg.features).size!==pkg.features.length||pkg.features.some(f=>!Object.hasOwn(catalog.features,f)||f==='gameplay-update'||f==='serialized-event-content'))throw Error('Invalid FC5 data-only future package');
    ids.add(pkg.id);
    for(const p of pkg.assets)root(p,'future-content',futurePath);
    for(const f of sorted(['remote-content',...pkg.features])){preserve.push(f);witnesses.push({feature:f,source:futurePath,location:'future package '+pkg.id,kind:'preserve',sha256:hashes.get(futurePath)});}
   }
  }catch(e){issue('invalid-future-content',futurePath,'$',e.message);}
 }

 for(const r of base.references)if(r.source==='settings/project.json'&&r.target&&(/^(game_start_scene|export_presets:)/.test(r.location)))root(r.target,'saved-scene',r.source);
 for(const r of base.references)if(r.source==='settings/asset-bundles.json'&&r.target)root(r.target,r.location.startsWith('addressable:')?'addressable-entry':'declared-bundle',r.source);
 if(!roots.some(r=>r.kind==='saved-scene'||r.kind==='additive-content')){
  const scenes=[...files.keys()].filter(p=>p.startsWith('assets/')&&/\.(scene|fire)$/i.test(p));for(const p of scenes)root(p,'all-saved-scenes','settings/project.json');
 }
 if(!policy.entries.length){for(const p of [...files.keys()].filter(p=>p.startsWith('assets/')&&/\.[cm]?[jt]sx?$/i.test(p)&&!/\.d\.[cm]?ts$/i.test(p)))root(p,'conservative-script-root',selectedSources);}
 for(const p of semantic.declarations)root(p,'declaration','typescript');

 // Bound actual side dependencies of glTF, fonts and shader includes, without
 // fetching remote URIs or pretending that a shader variant was compiled.
 const fileRef=(source,value,kind,location)=>{
  if(typeof value!=='string'||!value)return;
  if(value.startsWith('data:'))return;
  if(/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)||value.startsWith('/')||value.includes('\\')){issue('external-resource-uri',source,location,value,true);return;}
  let decoded;try{decoded=decodeURIComponent(value);}catch{issue('invalid-resource-uri',source,location,value);return;}
  const dest=path.normalize(path.join(path.dirname(source),decoded));
  if(!safe(dest)||!dest.startsWith('assets/')||!files.has(dest)){issue('unresolved-resource-file',source,location,value,true);return;}
  edge(source,dest,kind,location);
 };
 for(const [p,b] of files){
  if(!p.startsWith('assets/'))continue;
  if(/\.feature-content\.json$/.test(p)||p.endsWith('/content-capabilities.json')){
   root(p,'future-content-declaration',p);
   try{const c=read(p);for(const group of ['assets','entries']){const a=c[group]??[];if(!Array.isArray(a)||a.length>256||a.some(v=>!safe(v)||!v.startsWith('assets/')))throw Error('Invalid content paths');for(const value of a)root(value,'future-content',p);}}catch(e){issue('invalid-content-roots',p,'$',e.message);}
  }else if(p.endsWith('.gltf')){
   try{const v=read(p);for(const group of ['buffers','images'])for(const [i,row] of (v[group]??[]).entries())fileRef(p,row.uri,'gltf-resource',group+'['+i+']');}catch(e){issue('invalid-gltf',p,'$',e.message);}
  }else if(/\.(effect|chunk)$/i.test(p)){
   try{const source=new TextDecoder('utf-8',{fatal:true}).decode(b);for(const [i,line] of source.split(/\r?\n/).entries()){
    const m=/^\s*#\s*include\s*[<"]([^>"]+)[>"]/.exec(line);if(!m)continue;
    const name=m[1],baseName=name.endsWith('.chunk')?name:name+'.chunk';
    const candidates=sorted([path.normalize(path.join(path.dirname(p),name)),path.normalize(path.join(path.dirname(p),baseName)),'assets/chunks/'+baseName]).filter(x=>safe(x)&&files.has(x));
    if(candidates.length===1)edge(p,candidates[0],'shader-include','line '+(i+1));else issue('shader-include-unresolved',p,'line '+(i+1),name,true);
   }}catch(e){issue('invalid-shader-source',p,'$',e.message);}
  }else if(p.endsWith('.fnt')){
   try{const source=new TextDecoder('utf-8',{fatal:true}).decode(b);let count=0;for(const [i,line] of source.split(/\r?\n/).entries()){
    const m=/^\s*page\s+.*?file="([^"]+)"/.exec(line);if(m){fileRef(p,m[1],'font-page','line '+(i+1));count++;}}
    if(!count)issue('font-page-unresolved',p,'$','Unsupported bitmap-font descriptor',true);
   }catch(e){issue('invalid-font-source',p,'$',e.message);}
  }
 }
 if(roots.length>8192||edges.length>24000||issues.length>12000)throw Error('FC1 dependency evidence quota');
 const canonicalRoots=uniq(roots),canonicalEdges=uniq(edges),adj=new Map();
 for(const e of canonicalEdges)(adj.get(e.source)??(adj.set(e.source,[]),adj.get(e.source))).push(e);
 const reached=new Map(),queue=[];for(const r of canonicalRoots)if(!reached.has(r.file)){reached.set(r.file,{file:r.file,root:r.file,via:null,kind:r.kind});queue.push(r.file);}
 for(let i=0;i<queue.length;i++){const p=queue[i];for(const e of adj.get(p)??[])if(!reached.has(e.target)){reached.set(e.target,{file:e.target,root:reached.get(p).root,via:p,kind:e.kind});queue.push(e.target);}}
 const reachable=[...reached.values()].sort((a,b)=>order(a.file,b.file));
 const notReached=base.files.map(f=>f.path).filter(p=>(p.startsWith('assets/')&&!p.endsWith('.meta')||p.startsWith('node_modules/')&&/\.[cm]?[jt]s$/i.test(p)&&!/\.d\.[cm]?ts$/i.test(p))&&!reached.has(p)).sort(order);
 const required=sorted(witnesses.filter(w=>w.kind!=='preserve').map(w=>w.feature));
 const candidateRequired=sorted(witnesses.filter(w=>w.kind!=='preserve'&&(reached.has(w.source)||w.source.startsWith('settings/'))).map(w=>w.feature));
 const explicit=reviewFile??{};
 let plan=null,conflict=null,candidatePlan=null,candidateConflict=null;
 const request={version:1,target:base.target,enable:explicit.enable??[],disable:explicit.disable??[],preserve:sorted(preserve)};
 try{plan=planFeatures({...request,required});}catch(e){conflict=e.message;}
 try{candidatePlan=planFeatures({...request,required:candidateRequired});}catch(e){candidateConflict=e.message;}
 const cleanIssues=uniq(issues);const open=cleanIssues.filter(i=>!i.reviewed&&!i.resolved).length;
 const {fingerprint,...prior}=base;
 const result={...prior,version:2,status:'project-roots-advisory',required,preserve:sorted(preserve),witnesses:uniq(witnesses),modules:uniq(modules),issues:cleanIssues,plan,conflict,
  semantic:{profile:'captured-typescript-web-discovery-v1',...semantic},closure:{status:open||conflict||candidateConflict?'review-required':'captured-closure-checked',roots:canonicalRoots,edges:canonicalEdges,reachable,notReached,candidateRequired,candidatePlan,candidateConflict,openFindings:open},
  limitations:['Conservative union remains authoritative for advisory FC1; candidate reachability never authorizes removal.','Captured TypeScript Program resolves exact symbols with available declarations; missing, external, dynamic and compiler configuration limitations remain findings.','Package/browser exports and local resource edges are captured analysis, not runtime module qualification or signed content admission.','No compiler feature mapping, physical clipping, device or build/publication authorization.']};
 const report={...result,fingerprint:sha(JSON.stringify(result))};
 if(report.witnesses.length+report.references.length+report.issues.length+report.modules.length>12000)throw Error('FC1 full evidence quota');
 if(Buffer.byteLength(JSON.stringify(report))>4*1024*1024)throw Error('FC1 full report exceeds 4 MiB');
 return report;
}
module.exports={fullProject};
