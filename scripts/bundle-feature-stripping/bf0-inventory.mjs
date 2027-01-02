// BF0: audited source graph of the actual FC3 ccbuild input, not a compiled
// chunk graph or a claim of lazy execution. No engine/game code evaluated.
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync,readdirSync,lstatSync,realpathSync} from 'node:fs';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,relative,dirname,join,sep,isAbsolute,posix} from 'node:path';
import {fileURLToPath} from 'node:url';
import {HOST_FEATURES,expandedFeatures,mapping} from '../feature-clipping/physical-selection.mjs';
const require=createRequire(import.meta.url);
const sha=b=>createHash('sha256').update(b).digest('hex');
const normalized=b=>Buffer.from(b.toString('utf8').replace(/\r\n/g,'\n'));
const order=(a,b)=>a<b?-1:a>b?1:0,sorted=xs=>[...new Set(xs)].sort(order);
const canon=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort(order).map(k=>[k,v[k]])):v);
const digest=x=>sha(canon(x));
const check=(v,m)=>{if(!v)throw Error('BF0 '+m);};
const slash=p=>p.split(sep).join('/');
const safe=p=>typeof p==='string'&&p.length>0&&p.length<=512&&!p.includes('\\')&&!p.includes(':')&&!p.split('/').some(x=>!x||x==='.'||x==='..')&&!p.includes('{{');
const pinnedTS='5.8.3',pinnedCCBuild='2.3.16';
const hostSet=new Set(HOST_FEATURES),staticSet=new Set(expandedFeatures);
const categories=['class-registration','serialization-metadata','system-registration','init-subscription','asset-registration','legacy-global','native-symbol','wasm-boundary','backend-call'];
const external=/^(?:@cocos\/|@types\/|@babel\/|@electron\/|node:|external:|native:|@[^/]+\/|[A-Za-z][\w-]*(?:\/[^:]+)?$)/;
const flags=Object.freeze({HTML5:true,NATIVE:false,MINIGAME:false,RUNTIME_BASED:false,NOT_PACK_PHYSX_LIBS:false,MARIONETTE:false,PROCEDURAL_ANIMATION:false,SPINE_3_8:false,SPINE_4_2:false,USE_VENDOR_GOOGLE:false});
const predicates=new Map([['true',true],["context.mode === 'BUILD'",true],['!context.buildTimeConstants.NATIVE',true],['context.buildTimeConstants.NATIVE',false],
 ...Object.entries(flags).map(([k,v])=>['context.buildTimeConstants && context.buildTimeConstants.'+k,v]),
 ...['MARIONETTE','PROCEDURAL_ANIMATION'].map(k=>['!context.buildTimeConstants.'+k,true]),
 ...['SPINE_3_8','SPINE_4_2','USE_VENDOR_GOOGLE'].map(k=>['context.buildTimeConstants.'+k,false])]);
export function targetMatrix(catalog){
 const rows=Object.keys(catalog.targets).sort(order).map(id=>({id,status:id==='web-webgl2'?'audit-only':'unsupported',lazyEnabled:false,
  tooltip:id==='web-webgl2'?'HTML/WebGL2: BF0 source inventory only. BF3/BF4 must qualify executable splitting and initialization.':id==='web-webgpu'?'WebGPU unqualified; only HTML/WebGL2 is planned first.':'Only works on HTML/Web; native runtime dynamic Engine modules are not qualified.'}));
 rows.push({id:'mini-game',status:'unsupported',lazyEnabled:false,tooltip:'Only works on HTML/Web; mini-game package and dynamic module rules are unqualified.'});
 return rows.sort((a,b)=>order(a.id,b.id));
}
export function validateOverrides(config,root,query){
 const rows=[],active=new Map();
 for(const [index,r] of config.moduleOverrides.entries()){
  check(predicates.has(r.test)&&typeof r.isVirtualModule==='boolean','unknown override predicate; review BF0 '+r.test);
  const selected=predicates.get(r.test),mappings=[];
  for(const [from,to] of Object.entries(r.overrides).sort(([a],[b])=>order(a,b))){
   check((r.isVirtualModule?/^(?:internal:native|pal\/[a-z-]+)$/.test(from):safe(from))&&(safe(to)||!selected&&r.test==='context.buildTimeConstants && context.buildTimeConstants.MINIGAME'&&to==='pal/minigame/{{context.platform.toLowerCase()}}.ts'),'unreviewed override path '+from);
   mappings.push({from,to});if(selected)active.set(r.isVirtualModule?from:from,to);
  }
  rows.push({index,predicate:r.test,virtual:r.isVirtualModule,selected,mappings});
 }
 // The upstream StatsQuery evaluates predicates with Function. Only the
 // exact audited literal predicate grammar and literal safe paths above can
 // pass this boundary; never evaluate new config expressions or templates.
 const evaluated=query.evaluateModuleOverrides({mode:'BUILD',platform:'HTML5',buildTimeConstants:flags});
 const actual=Object.fromEntries(Object.entries(evaluated).map(([a,b])=>[isAbsolute(a)?slash(relative(root,a)):a,slash(relative(root,b))]));
 check(canon(actual)===canon(Object.fromEntries(active)),'ccbuild override selection differs from checked BF0 context');
 return {rows,active};
}
function toolRoot(root,env,name,relativePath){
 const candidate=env?realpathSync(env):dirname(require.resolve(name+'/package.json',{paths:[root]}));
 const pkg=JSON.parse(readFileSync(join(candidate,'package.json'),'utf8'));check(pkg.name===name,'tool identity '+name);
 return {root:candidate,pkg,entry:join(candidate,relativePath)};
}
function fileList(root){
 const files=new Set();
 function walk(rel,depth=0){check(depth<48&&files.size<15000,'source inventory quota');for(const d of readdirSync(join(root,rel),{withFileTypes:true}).sort((a,b)=>order(a.name,b.name))){
  if(d.name==='node_modules'||d.name==='.git'||d.isSymbolicLink())continue;
  const p=rel+'/'+d.name;if(d.isDirectory())walk(p,depth+1);else if(d.isFile()&&/\.(?:ts|js|mjs|json)$/.test(p))files.add(p);
 }}
 for(const dir of ['exports','cocos','pal','vendor','engine-features','extensions','external']){try{if(lstatSync(join(root,dir)).isDirectory())walk(dir);}catch(e){if(e.code!=='ENOENT')throw e;}}
 files.add('predefine.ts');files.add('DebugInfos.json');return files;
}
function resolveLocal(path,spec,files,overrides){
 if(overrides.has(spec))return {kind:'local',target:overrides.get(spec)};
 if(spec==='cc.decorator')return {kind:'local',target:'cocos/core/data/decorators/index.ts'};
 if(['internal:constants','internal:dynamic-constants','cc/env'].includes(spec))return{kind:'compiler-virtual',target:null};
 if(spec==='cc')return{kind:'compiler-index',target:null};
 if(!spec.startsWith('.'))return {kind:/wasm|asmjs|jsb|external:|native:|physx|ammo|box2d/i.test(spec)?'external-native-or-wasm':external.test(spec)?'external-package':'unresolved-alias',target:null};
 const stem=posix.normalize(posix.join(posix.dirname(path),spec));if(stem.startsWith('../')||stem==='..'||stem.startsWith('/'))return {kind:'outside-source-root',target:null};
 const candidates=[stem,...(/\.js$/.test(stem)?[stem.slice(0,-3)+'.ts']:[]),stem+'.ts',stem+'.js',stem+'.mjs',stem+'.json',stem+'/index.ts',stem+'/index.js'];
 for(const p of candidates)if(files.has(p)){const dest=overrides.get(p)??p;return files.has(dest)?{kind:'local',target:dest}:{kind:'missing-override',target:null};}
 if(files.has(stem+'.d.ts'))return{kind:'declaration-only-boundary',target:null};
 return {kind:stem.startsWith('native/')||/\.(wasm|asmjs|bin)$/.test(stem)?'external-native-or-wasm':'unresolved-relative',target:null};
}
export function scanAst(ts,path,source,resolveSpec){
 const sf=ts.createSourceFile(path,source,ts.ScriptTarget.Latest,true,path.endsWith('.mjs')||path.endsWith('.js')?ts.ScriptKind.JS:ts.ScriptKind.TS);
 const edges=[],witnesses=[];
 const line=n=>sf.getLineAndCharacterOfPosition(n.getStart(sf)).line+1;
 function scope(n){for(let p=n.parent;p;p=p.parent)if(ts.isFunctionLike(p))return 'function';return 'module';}
 function witness(n,kind,detail){witnesses.push({line:line(n),kind,scope:scope(n),detail:detail.slice(0,100)});}
 function edge(n,kind,spec){const r=spec===null?{kind:'computed',target:null}:resolveSpec(spec);edges.push({line:line(n),kind,specifier:spec,resolution:r.kind,target:r.target});
  if(r.kind==='external-native-or-wasm'||spec&&/\.wasm$|pal\/wasm|asmjs|jsb/i.test(spec))witness(n,'wasm-boundary',spec??'computed');}
 const typeImport=n=>{const c=n.importClause;if(!c)return false;if(c.isTypeOnly)return true;if(c.name||!c.namedBindings||!ts.isNamedImports(c.namedBindings))return false;return c.namedBindings.elements.length>0&&c.namedBindings.elements.every(e=>e.isTypeOnly);};
 const typeExport=n=>n.isTypeOnly||n.exportClause&&ts.isNamedExports(n.exportClause)&&n.exportClause.elements.length>0&&n.exportClause.elements.every(e=>e.isTypeOnly);
 function visit(n){
  if(ts.isImportDeclaration(n)&&ts.isStringLiteralLike(n.moduleSpecifier))edge(n,typeImport(n)?'type':'static',n.moduleSpecifier.text);
  else if(ts.isExportDeclaration(n)&&n.moduleSpecifier&&ts.isStringLiteralLike(n.moduleSpecifier))edge(n,typeExport(n)?'type':'static',n.moduleSpecifier.text);
  else if(ts.isImportEqualsDeclaration(n)&&ts.isExternalModuleReference(n.moduleReference)&&n.moduleReference.expression&&ts.isStringLiteralLike(n.moduleReference.expression))edge(n,n.isTypeOnly?'type':'static',n.moduleReference.expression.text);
  else if(ts.isImportTypeNode(n)&&ts.isLiteralTypeNode(n.argument)&&ts.isStringLiteralLike(n.argument.literal))edge(n,'type',n.argument.literal.text);
  if(ts.isDecorator(n)){
   const e=ts.isCallExpression(n.expression)?n.expression.expression:n.expression,t=e.getText(sf);
   if(/(?:^|\.)ccclass$/.test(t))witness(n,'class-registration',t);
   if(/(?:^|\.)(property|serializable|serializeReference|serializableEvent)$/.test(t))witness(n,'serialization-metadata',t);
  }
  if(ts.isCallExpression(n)){
   const e=n.expression,t=e.getText(sf),a=n.arguments[0];
   if(e.kind===ts.SyntaxKind.ImportKeyword||t==='require')edge(n,t==='require'?'require':'dynamic',a&&ts.isStringLiteralLike(a)?a.text:null);
   if(/(?:^|\.)(?:setClassName|_setClassId|setClassId|registerClass|registerCallable|getClassById|hydrateNativeManagedOwners)$/.test(t))witness(n,'class-registration',t);
   if(/\.registerSystem$/.test(t))witness(n,'system-registration',t);
   if(/(?:game|director|legacyCC\.game|legacyCC\.director)\.(?:on|once)$|\.on(?:Pre|Post)[A-Za-z]+InitDelegate\.add$/.test(t))witness(n,'init-subscription',t);
   if(/(?:downloader|parser|factory|assetManager|loader)\.(?:register|registerFactory)$/.test(t))witness(n,'asset-registration',t);
   if(/(?:^|\.)(?:instantiateWasm|instantiateStreaming|WebAssembly\.instantiate|loadWasmModule)$/.test(t))witness(n,'wasm-boundary',t);
   if(/(?:deviceManager|shaderLib|programLib|pipeline|selector)\.(?:init|register|switchTo|compile|createShader)$/.test(t))witness(n,'backend-call',t);
  }
  if(ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.EqualsToken&&/^(?:legacyCC|cclegacy)\./.test(n.left.getText(sf)))witness(n,'legacy-global',n.left.getText(sf));
  if(ts.isIdentifier(n)&&['jsb','WebAssembly'].includes(n.text)&&(!n.parent||!ts.isPropertyAccessExpression(n.parent)||n.parent.expression===n))witness(n,n.text==='jsb'?'native-symbol':'wasm-boundary',n.text);
  ts.forEachChild(n,visit);
 }
 visit(sf);return {edges,witnesses,parseDiagnostics:sf.parseDiagnostics?.length??0};
}
const runtime=e=>e.kind==='static'||e.kind==='require'; // require is conservatively static even inside branches
function closure(roots,graph){const found=new Set(),stack=[...roots];while(stack.length){const p=stack.pop();if(found.has(p)||!graph.has(p))continue;found.add(p);for(const e of graph.get(p).edges)if(runtime(e)&&e.target)stack.push(e.target);}return found;}
function cycles(graph){
 const index=new Map(),low=new Map(),stack=[],on=new Set(),out=[];let n=0;
 function visit(p){index.set(p,n);low.set(p,n++);stack.push(p);on.add(p);
  for(const e of graph.get(p).edges){if(!runtime(e)||!e.target||!graph.has(e.target))continue;const q=e.target;if(!index.has(q)){visit(q);low.set(p,Math.min(low.get(p),low.get(q)));}else if(on.has(q))low.set(p,Math.min(low.get(p),index.get(q)));}
  if(low.get(p)===index.get(p)){const group=[];let q;do{q=stack.pop();on.delete(q);group.push(q);}while(q!==p);if(group.length>1||graph.get(p).edges.some(e=>runtime(e)&&e.target===p))out.push(group.sort(order));}}
 for(const p of [...graph.keys()].sort(order))if(!index.has(p))visit(p);return out.sort((a,b)=>order(a[0],b[0]));
}
const countKinds=rows=>Object.fromEntries(categories.map(k=>[k,rows.filter(x=>x.kind===k).length]));
function moduleAnalysis(id,entry,graph,boot,cycleMap,entryMap,bootParents){
 const reached=closure([entry],graph),row=graph.get(entry),direct=sorted(row.edges.filter(e=>runtime(e)&&e.target).map(e=>e.target)),overlap=[...reached].filter(p=>boot.has(p));
 const witnesses=[...reached].sort(order).flatMap(p=>graph.get(p).witnesses.map(w=>({path:p,...w})));
 const edges=[...reached].flatMap(p=>graph.get(p).edges),unresolved=edges.filter(e=>runtime(e)&&['computed','unresolved-relative','unresolved-alias','missing-override','outside-source-root','compiler-index','declaration-only-boundary'].includes(e.resolution));
 const externalNative=edges.filter(e=>runtime(e)&&e.resolution==='external-native-or-wasm');
 const blockers=[];if(unresolved.length)blockers.push('unresolved-static-boundary');if(externalNative.length)blockers.push('external-native-or-wasm');if(witnesses.some(w=>w.kind==='class-registration'||w.kind==='serialization-metadata'))blockers.push('registry-before-deserialization');if(witnesses.some(w=>w.kind==='system-registration'||w.kind==='init-subscription'))blockers.push('init-order-adapter');if(overlap.length)blockers.push('shared-resident-dependency');
 if(witnesses.some(w=>w.kind==='asset-registration'))blockers.push('asset-loader-registration');if(witnesses.some(w=>w.kind==='legacy-global'))blockers.push('legacy-singleton-side-effect');
 const directBoot=direct.filter(p=>boot.has(p)),bootWitnessPaths=directBoot.map(target=>{const path=[];let p=target;while(p){path.unshift(p);p=bootParents.get(p);}return {target,path};}),staticUnitDependencies=[...entryMap].filter(([u,p])=>u!==id&&reached.has(p)).map(([u])=>u).sort(order),sccs=sorted([...reached].map(p=>cycleMap.get(p)).filter(Boolean));
 return {id,entry,sourceCount:reached.size,bootOverlapCount:overlap.length,exclusiveSourceCount:reached.size-overlap.length,entryInBoot:boot.has(entry),directRuntimeTargets:direct,directBootTargets:directBoot,allDirectTargetsInBoot:direct.length>0&&directBoot.length===direct.length,staticUnitDependencies,bootWitnessPaths,closureSha256:digest([...reached].sort(order).map(p=>[p,graph.get(p).sha256])),cycleGroups:sccs,unresolvedStatic:unresolved.length,externalNativeOrWasm:externalNative.length,dynamicImports:edges.filter(e=>e.kind==='dynamic').length,witnessCounts:countKinds(witnesses),ownWitnesses:row.witnesses.length,
  // Sample exclusive witnesses first, avoiding core overlap obscuring plugin-specific registrations.
  witnesses:[...witnesses.filter(w=>!boot.has(w.path)),...witnesses.filter(w=>boot.has(w.path))].filter((w,i,x)=>x.findIndex(v=>v.kind===w.kind)===i).slice(0,9),blockers};
}
export function classifyFeature(id,config,modules){
 const units=sorted(config.modules??[]),rows=units.map(u=>modules.get(u));check(rows.every(Boolean),'missing feature unit '+id);
 const resident=hostSet.has(id)||staticSet.has(id)&&rows.length>0&&rows.every(r=>r.entryInBoot||r.allDirectTargetsInBoot);
 const status=resident?'resident':staticSet.has(id)&&rows.length?'lazy-candidate':'unsupported';
 const reason=hostSet.has(id)?'Mandatory FC3 managed boot host; keep resident.':resident?'All direct runtime payload roots already reached by the conservative boot graph; whole-feature split is unsafe.':status==='lazy-candidate'?'FC3 statically admitted optional feature; BF1–BF4 must prove its exclusive code, dependencies and initialization.':'Not an admitted FC3 managed WebGL2 compiler feature; no lazy executable adapter.';
 return {id,status,reason,units,dependentModules:sorted(config.dependentModules??[]),dependentAssets:sorted(config.dependentAssets??[]),overrideConstants:config.overrideConstants??{},intrinsicFlags:config.intrinsicFlags??{},blockers:sorted([...rows.flatMap(r=>r.blockers),...(Object.keys(config.overrideConstants??{}).length||Object.keys(config.intrinsicFlags??{}).length?['compile-time-constant-or-flag']:[])]),byteEstimate:null,lazyEnabled:false};
}
function anchor(root,path,needle,label){
 const b=normalized(readFileSync(join(root,path))).toString('utf8'),at=b.indexOf(needle);check(at>=0,'source anchor drift '+label+' '+path);return{label,path,line:b.slice(0,at).split('\n').length,sha256:sha(b)};
}
export async function inventory(root,{typescriptRoot=process.env.COCOS_FEATURE_TYPESCRIPT,ccbuildRoot=process.env.COCOS_BF0_CCBUILD}={}){
 root=realpathSync(root);const cfgRaw=normalized(readFileSync(join(root,'cc.config.json'))),cfg=JSON.parse(cfgRaw),catalogRaw=normalized(readFileSync(join(root,'scripts/feature-clipping/feature-catalog.json'))),catalog=JSON.parse(catalogRaw);
 const tsTool=toolRoot(root,typescriptRoot,'typescript','lib/typescript.js'),ccTool=toolRoot(root,ccbuildRoot,'@cocos/ccbuild','modules/stats-query/lib/index.js');
 check(tsTool.pkg.version===pinnedTS&&ccTool.pkg.version===pinnedCCBuild,'BF0 pinned TS/ccbuild version differs');
 const lock=JSON.parse(readFileSync(join(root,'package-lock.json')));check(lock.packages['node_modules/@cocos/ccbuild'].version===pinnedCCBuild,'engine ccbuild lock drift');
 const ts=require(tsTool.entry),{StatsQuery}=require(ccTool.entry),query=await StatsQuery.create(root),features=sorted(query.getFeatures()),unitIds=sorted(query.getFeatureUnits());
 check(canon(features)===canon(Object.keys(cfg.features).sort(order)),'ccbuild feature inventory drift');
 for(const id of features){check(canon(sorted(query.getUnitsOfFeatures([id])))===canon(sorted(cfg.features[id].modules)),'ccbuild module list mismatch '+id);check(canon(query.getOverriddenConstantsOfFeatures([id]))===canon(cfg.features[id].overrideConstants??{}),'constant overrides differ '+id);}
 const files=fileList(root),entryMap=new Map(unitIds.map(id=>[id,slash(relative(root,query.getFeatureUnitFile(id)))]));check([...entryMap.values()].every(p=>files.has(p)),'ccbuild entry path not plain source');
 const {rows:overrides,active}=validateOverrides(cfg,root,query),hostUnits=sorted(query.getUnitsOfFeatures(HOST_FEATURES)),roots=hostUnits.map(id=>entryMap.get(id));
 const graph=new Map(),queue=[...entryMap.values()].sort(order);let totalBytes=0;
 while(queue.length){const p=queue.pop();if(graph.has(p))continue;check(files.has(p)&&graph.size<10000,'graph path/quota');const stat=lstatSync(join(root,p));check(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<=8*1024*1024,'source file size/type '+p);
  const raw=readFileSync(join(root,p)),b=normalized(raw);check(raw.length===stat.size&&(totalBytes+=b.length)<=160*1024*1024,'source inventory byte quota');
  const scan=p.endsWith('.json')?{edges:[],witnesses:[],parseDiagnostics:0}:scanAst(ts,p,b.toString('utf8'),spec=>resolveLocal(p,spec,files,active));
  graph.set(p,{path:p,sha256:sha(b),bytes:b.length,...scan});for(const e of scan.edges)if(e.kind!=='type'&&e.target&&!graph.has(e.target))queue.push(e.target);
 }
 const boot=closure(roots,graph),bootParents=new Map(roots.map(p=>[p,null])),bootQueue=[...roots];for(let i=0;i<bootQueue.length;i++){const p=bootQueue[i];for(const e of graph.get(p).edges)if(runtime(e)&&e.target&&!bootParents.has(e.target)){bootParents.set(e.target,p);bootQueue.push(e.target);}}
 const sccs=cycles(graph),cycleMap=new Map();for(const g of sccs){const id=digest(g).slice(0,16);for(const p of g)cycleMap.set(p,id);}
 const moduleRows=unitIds.map(id=>moduleAnalysis(id,entryMap.get(id),graph,boot,cycleMap,entryMap,bootParents)),modules=new Map(moduleRows.map(r=>[r.id,r]));
 const compiler=features.map(id=>classifyFeature(id,cfg.features[id],modules));
 const compilerMap=new Map(compiler.map(x=>[x.id,x])),logical=Object.keys(catalog.features).sort(order).map(id=>{
  const m=mapping[id],ids=sorted([...m.host,...m.add]),status=m.host.length?'resident':m.status==='unsupported'||!ids.length?'unsupported':ids.every(x=>compilerMap.get(x)?.status==='resident')?'resident':'lazy-candidate';
  return {id,status,reason:m.host.length?'Current FC3 managed host retains this logical feature; optional compiler additions are shown separately.':!ids.length&&m.status!=='unsupported'?'Managed adapter/data-only behavior, no independent executable compiler unit.':m.status==='unsupported'?'No admitted FC3 managed WebGL2 mapping.':'See exact compiler units; executable lazy loading remains unqualified.',compilerFeatures:ids,requires:sorted(catalog.features[id].requires??[]),lazyEnabled:false};
 });
 const anchors=[
  anchor(root,'exports/base.ts',"import '../predefine'","predefine before core exports"),
  ...[['EVENT_PRE_BASE_INIT','pre-base delegate'],['EVENT_POST_BASE_INIT','post-base delegate'],['EVENT_PRE_INFRASTRUCTURE_INIT','pre-infrastructure'],['deviceManager.init(this.canvas','graphics device initialization'],['assetManager.init()','asset manager initialization'],['EVENT_PRE_SUBSYSTEM_INIT','pre-subsystems'],['director.init()','Director initialization'],['EVENT_POST_SUBSYSTEM_INIT','post-subsystems'],['EVENT_ENGINE_INITED','engine inited'],['EVENT_PRE_PROJECT_INIT','pre-project data'],['EVENT_POST_PROJECT_INIT','post-project data']].map(([needle,label])=>anchor(root,'cocos/game/game.ts',needle.startsWith('EVENT_')?'this.emit(Game.'+needle:needle,label)),
  anchor(root,'cocos/core/data/class.ts','js.setClassName(className, ctor)','class name registry'),anchor(root,'cocos/core/data/class.ts','js._setClassId(uuid, cls)','class ID registry'),
  anchor(root,'cocos/serialization/deserialize-dynamic.ts','options.classFinder || js.getClassById','deserializer class lookup'),
  anchor(root,'cocos/asset/asset-manager/deserialize.ts','deserialize(json','AssetManager deserialize'),
  anchor(root,'cocos/animation/animation-manager.ts','director.registerSystem(AnimationManager.ID','animation system registration'),
  anchor(root,'cocos/tween/tween-system.ts','director.registerSystem(TweenSystem.ID','tween system registration'),
  anchor(root,'cocos/audio/audio-downloader.ts','downloader.register','audio download registration'),
  anchor(root,'cocos/audio/audio-downloader.ts','factory.register','audio factory registration'),
  anchor(root,'engine-features/ManagedGraph.ts','export class ManagedGraphRegistry','SerializeReference / Record / Map registry'),
  anchor(root,'engine-features/CallableRegistry.ts','export class CallableRegistry','SerializableEvent callable registry'),
  anchor(root,'engine-features/ManagedNativeRuntime.ts','export function hydrateNativeManagedOwners','managed native object hydration'),
  anchor(root,'cocos/physics/physx/instantiate.ts',"selector.register('physx'",'3D physics backend selection'),
  anchor(root,'cocos/physics-2d/box2d-wasm/instantiate.ts',"selector.register('box2d-wasm'",'2D WASM backend selection'),
  anchor(root,'pal/wasm/wasm-web.ts','WebAssembly.instantiate(arrayBuffer','HTML5 WASM executable boundary'),
  anchor(root,'cocos/rendering/custom/web-program-library.ts','device.createShader(shaderInfo)','Web shader pipeline creation'),
  ...['config','engine-import','game-init','camera-builtin','scene-deserialize','game-run','scene-active'].map(x=>anchor(root,'scripts/managed-game/game-entry.mjs',"phase('"+x+"')",'managed player '+x))
 ];
 const graphRows=[...graph.values()].sort((a,b)=>order(a.path,b.path)),boundaryMap=new Map();
 for(const row of graphRows)for(const e of row.edges)if(e.resolution!=='local'&&e.kind!=='type'){
  const key=e.resolution+'|'+(e.specifier??'<computed>');let b=boundaryMap.get(key);
  if(!b){const spec=e.specifier??'',packageName=spec.startsWith('@')?spec.split('/').slice(0,2).join('/'):spec.split('/')[0];b={resolution:e.resolution,specifier:e.specifier,edges:0,bootEdges:0,lockedVersion:lock.packages['node_modules/'+packageName]?.version??null,firstWitness:{path:row.path,line:e.line}};boundaryMap.set(key,b);}
  b.edges++;if(boot.has(row.path)&&runtime(e))b.bootEdges++;
 }
 const boundaries=[...boundaryMap.values()].sort((a,b)=>order(a.resolution+'|'+a.specifier,b.resolution+'|'+b.specifier)),stats={sourceFiles:graphRows.length,sourceBytes:totalBytes,staticEdges:graphRows.reduce((n,r)=>n+r.edges.filter(runtime).length,0),typeEdges:graphRows.reduce((n,r)=>n+r.edges.filter(e=>e.kind==='type').length,0),dynamicEdges:graphRows.reduce((n,r)=>n+r.edges.filter(e=>e.kind==='dynamic').length,0),bootSourceFiles:boot.size,cycleGroups:sccs.length,parseDiagnostics:graphRows.reduce((n,r)=>n+r.parseDiagnostics,0),witnessCounts:countKinds(graphRows.flatMap(r=>r.witnesses))};
 const sourceSha256=digest({ccConfig:sha(cfgRaw),catalog:sha(catalogRaw),selection:sha(normalized(readFileSync(join(root,'scripts/feature-clipping/physical-selection.mjs')))),files:graphRows.map(r=>[r.path,r.sha256]),anchors:anchors.map(a=>[a.path,a.sha256])});
 const body={version:1,status:'source-inventory-advisory',buildQualified:false,lazyEnabled:false,sourceSha256,toolchain:{typescript:pinnedTS,ccbuild:pinnedCCBuild,ccbuildLockIntegrity:lock.packages['node_modules/@cocos/ccbuild'].integrity,ccConfigSha256:sha(cfgRaw),featureCatalogSha256:sha(catalogRaw),indexModuleSha256:sha(query.evaluateIndexModuleSource(hostUnits))},context:{platform:'HTML5',mode:'BUILD',target:'web-webgl2',overrideAuditConstants:flags,scope:'conservative source graph, UTF-8 LF-normalized source hashes and bytes, not optimized or evaluated code'},hostFeatures:sorted(HOST_FEATURES),hostUnits,stats,targets:targetMatrix(catalog),compiler,logical,modules:moduleRows,overrides,anchors,boundaries,backendGroups:{graphics:features.filter(id=>id.startsWith('gfx-')),physics3d:features.filter(id=>id.startsWith('physics-')&&!id.startsWith('physics-2d')),physics2d:features.filter(id=>id.startsWith('physics-2d')),shaderPipeline:features.filter(id=>id.includes('pipeline')),media:features.filter(id=>['audio','video','webview'].includes(id))},limitations:['Static source edges include conditional value imports and require; dynamic and type-only edges are reported separately. No tree-shaking or compiled byte attribution.','External packages, generated virtual constants, conditional alternatives and unresolved imports are not proven by source traversal.','Resident overlap is conservative; lazy-candidate is not executable approval, requires BF1–BF4 and exact installed ABI.','Never use this report as a Build or Addressables setting; BF6 owns saved authoring.']};
 const summary={...body,fingerprint:digest(body)},full={summary,files:graphRows,bootFiles:[...boot].sort(order),sourceCycles:sccs};
 return {summary,full};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const [root,summaryPath,fullPath]=process.argv.slice(2);check(root&&isAbsolute(root),'usage: bf0-inventory.mjs <absolute-engine> [summary.json|-] [full.json]');
  const r=await inventory(root);if(summaryPath&&summaryPath!=='-')await writeFile(summaryPath,JSON.stringify(r.summary,null,2)+'\n');else console.log(JSON.stringify(r.summary,null,2));if(fullPath)await writeFile(fullPath,JSON.stringify(r.full,null,2)+'\n');
 }catch(e){console.error(e.stack??e.message);process.exitCode=1;}
}
