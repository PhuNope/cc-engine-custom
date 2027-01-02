'use strict';
const {createHash}=require('node:crypto');
const path=require('node:path').posix;
const catalog=require('./feature-catalog.json');
const {planFeatures}=require('./feature-plan.cjs');
const mapping=require('./project-feature-map.cjs');
const hash=b=>createHash('sha256').update(b).digest('hex');
const order=(a,b)=>a<b?-1:a>b?1:0;
const sorted=a=>[...new Set(a)].sort(order);
const own=(o,k)=>Object.hasOwn(o,k);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const safePath=s=>typeof s==='string'&&s.length<=512&&!s.includes('\\')&&!s.includes(':')&&!s.split('/').some(x=>!x||x==='.'||x==='..'||/[\u0000-\u001f]/.test(x));
const scriptFile=f=>/\.(?:[cm]?[jt]sx?)$/i.test(f)&&!/\.d\.[cm]?ts$/i.test(f);
const settings=new Set(['settings/feature-discovery.json','settings/feature-future-content.json','settings/interface-ids.json','settings/project.json','settings/asset-identities.json','settings/asset-bundles.json','settings/feature-preserve.json','settings/physics-web.json','settings/runtime-systems.json','settings/audio-mixer.json','tsconfig.json','package.json','package-lock.json']);
const MAX_FILES=4096,MAX_TOTAL=256*1024*1024,MAX_FILE=32*1024*1024,MAX_EVIDENCE=12000,MAX_NODES=200000,MAX_DEPTH=64;
// Match Rust Mixer::default exactly. An inert default does not establish
// audio demand; any changed/unknown setting remains conservative.
function defaultMixer(v){
 if(!object(v)||Object.keys(v).length!==3||v.version!==1||!Array.isArray(v.buses)||v.buses.length!==1||!object(v.routes)||Object.keys(v.routes).length!==0)return false;
 const b=v.buses[0];
 return object(b)&&Object.keys(b).length===8&&b.id==='Master'&&b.label==='Master'&&b.parent===null&&b.gain_db===0&&b.mute===false&&b.solo===false&&Array.isArray(b.sends)&&!b.sends.length&&Array.isArray(b.effects)&&!b.effects.length;
}
function legacyUuid(url){
 let a=0xcbf29ce484222325n,b=0x84222325cbf29ce4n;
 for(const n of Buffer.from(url)){a=BigInt.asUintN(64,(a^BigInt(n))*0x100000001b3n);b=BigInt.asUintN(64,(b^BigInt(n))*0x1000193000001b3n);}
 const x=a.toString(16).padStart(16,'0')+b.toString(16).padStart(16,'0');
 return x.slice(0,8)+'-'+x.slice(8,12)+'-'+x.slice(12,16)+'-'+x.slice(16,20)+'-'+x.slice(20);
}
function text(bytes){return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
function strictJson(value,ts){
 const parsed=JSON.parse(value);
 // JSON.parse is syntax authority; the pinned TS JSON AST additionally rejects
 // duplicate object keys instead of accepting last-write-wins feature loss.
 const ast=ts.parseJsonText('snapshot.json',value),pending=[ast];let visits=0;
 while(pending.length){const n=pending.pop();if(++visits>MAX_NODES)throw Error('JSON structure quota');
  if(ts.isObjectLiteralExpression(n)){const seen=new Set();for(const prop of n.properties){
   if(!ts.isPropertyAssignment(prop)||!ts.isStringLiteral(prop.name)||seen.has(prop.name.text))throw Error('Duplicate or invalid JSON key');
   seen.add(prop.name.text);
  }}
  ts.forEachChild(n,x=>{pending.push(x);});
 }
 return parsed;
}
function snapshotIdentity(s){return JSON.stringify({excluded:sorted(s.excluded??[]),directories:sorted(s.directories??[]),files:s.files.map(f=>[f.path,f.bytes.length,hash(f.bytes)]).sort((a,b)=>order(a[0],b[0]))});}
function assertSameSnapshot(first,second){if(snapshotIdentity(first)!==snapshotIdentity(second))throw Error('Project changed during FC1b audit; retry after Save All');}
function featureList(x,label){if(!Array.isArray(x)||x.length>128||x.some(v=>typeof v!=='string'||!own(catalog.features,v))||new Set(x).size!==x.length)throw Error('Invalid feature list: '+label);return sorted(x);}
function inspectProject({files,excluded=[],directories:directoryPaths=[],target='web-webgl2',onClassUse,onConverterUse,onEngineDemand},ts){
 if(ts.version!=='5.8.3')throw Error('FC1b requires pinned TypeScript 5.8.3');
 if(!Array.isArray(files)||files.length>MAX_FILES||!Array.isArray(excluded)||excluded.length>MAX_FILES||!Array.isArray(directoryPaths)||directoryPaths.length>MAX_FILES||!own(catalog.targets,target))throw Error('FC1b inventory or target limit');
 const byPath=new Map(), fold=new Set(), manifest=[], refs=[], witnesses=[], issues=[], custom=new Set(), usedCustom=[], moduleRefs=[];
 let total=0,visits=0;
 const limit=()=>{if(witnesses.length+issues.length+refs.length+usedCustom.length+moduleRefs.length>=MAX_EVIDENCE)throw Error('FC1b witness budget exceeded');};
 for(const f of files){
  if(!safePath(f?.path)||(!f.path.startsWith('assets/')&&!f.path.startsWith('node_modules/')&&!f.path.startsWith('types/')&&!/\.d\.[cm]?ts$/i.test(f.path)&&!settings.has(f.path))||fold.has(f.path.toLowerCase())||!(f.bytes instanceof Uint8Array)||f.bytes.length>MAX_FILE||(total+=f.bytes.length)>MAX_TOTAL)throw Error('FC1b invalid/duplicate file or byte budget');
  const bytes=Buffer.from(f.bytes);fold.add(f.path.toLowerCase());byPath.set(f.path,bytes);manifest.push({path:f.path,bytes:bytes.length,sha256:hash(bytes)});
 }
 const exclude=sorted(excluded);if(exclude.some(p=>!safePath(p)||!p.startsWith('assets/')||byPath.has(p)))throw Error('Invalid excluded directory');
 manifest.sort((a,b)=>order(a.path,b.path));const digests=new Map(manifest.map(f=>[f.path,f.sha256]));
 const read=p=>byPath.has(p)?strictJson(text(byPath.get(p)),ts):undefined;
 const witness=(feature,source,location,kind)=>{
  limit();if(!own(catalog.features,feature)||!digests.has(source)||typeof location!=='string'||location.length>1000)throw Error('Invalid FC1b feature witness');
  witnesses.push({feature,source,location,kind,sha256:digests.get(source)});
 };
 const issue=(code,source,location,detail,reviewable=false)=>{limit();issues.push({code,source,location,detail:String(detail).slice(0,512),reviewable});};
 const classRoot=(id,p,loc)=>{if(typeof id!=='string'||!id||id.length>128){issue('invalid-class',p,loc,'Invalid class ID');return;}const roots=own(mapping.classes,id)?mapping.classes[id]:undefined;if(roots){for(const f of roots)witness(f,p,loc,'class');onEngineDemand?.({subject:id,source:p,location:loc,kind:'class',features:roots});}else if(id.startsWith('cc.')||id.startsWith('v2.'))issue('unknown-engine-class',p,loc,id,true);else{limit();usedCustom.push({id,p,loc});if(onClassUse)onClassUse({id,source:p,location:loc});}};
 let policy={version:1,enable:[],disable:[],preserve:[],reviews:[]};
 if(byPath.has('settings/feature-preserve.json')){
  const p=read('settings/feature-preserve.json');
  if(!object(p)||p.version!==1||Object.keys(p).some(k=>!['version','enable','disable','preserve','reviews'].includes(k)))throw Error('Invalid FC1b preserve settings');
  policy={version:1,enable:featureList(p.enable??[],'enable'),disable:featureList(p.disable??[],'disable'),preserve:featureList(p.preserve??[],'preserve'),reviews:p.reviews??[]};
 }
 const reviews=new Map();
 if(!Array.isArray(policy.reviews)||policy.reviews.length>512)throw Error('Invalid FC1b reviews');
 for(const r of policy.reviews){
  if(!object(r)||Object.keys(r).length!==4||!safePath(r.source)||!r.source.startsWith('assets/')||!/^([a-f0-9]{64})$/.test(r.sha256)||typeof r.reason!=='string'||!r.reason.trim()||r.reason.length>256||reviews.has(r.source))throw Error('Invalid exact source review');
  reviews.set(r.source,{...r,features:featureList(r.features,'review features')});
  if(!r.features.length)throw Error('Review requires explicit preserve roots');
 }
 const preserve=[...policy.preserve];
 if(byPath.has('settings/feature-preserve.json'))for(const f of policy.preserve)witness(f,'settings/feature-preserve.json','preserve','preserve');
 const mark=(names,p,loc,kind='symbol')=>{for(const id of names){const roots=mapping.symbols[id];if(roots){for(const f of roots)witness(f,p,loc+':'+id,kind);onEngineDemand?.({subject:id,source:p,location:loc+':'+id,kind,features:roots});}else issue('unknown-cc-symbol',p,loc,id,true);}};
 // All captured runtime source modules are roots (not a claim of runtime reachability).

 const moduleEdge=(specifier,p,loc)=>{
  if(specifier==='cc')return;
  if(specifier==='cc/env'){witness('core',p,loc,'compile-env');return;}
  if(specifier.startsWith('.')||specifier.startsWith('db://assets/')){
   const base=specifier.startsWith('db://assets/')?specifier.slice(5):path.normalize(path.join(path.dirname(p),specifier));
   if(!base.startsWith('assets/')||!safePath(base)){issue('invalid-import',p,loc,specifier);return;}
   const candidates=sorted([base,...['.ts','.tsx','.js','.mjs','.cjs','.json','/index.ts','/index.js'].map(ext=>base+ext)]).filter(c=>byPath.has(c));
   if(candidates.length!==1){issue('unresolved-import',p,loc,specifier,true);return;}
   moduleRefs.push({source:p,location:loc,target:candidates[0]});limit();
  }else issue('external-module',p,loc,specifier,true);
 };
 for(const p of manifest.map(f=>f.path).filter(p=>p.startsWith('assets/')&&scriptFile(p))){
  let ast;try{ast=ts.createSourceFile(p,text(byPath.get(p)),ts.ScriptTarget.Latest,true);}catch(e){issue('invalid-source',p,'$',e.message);continue;}
  if(ast.parseDiagnostics.length){issue('invalid-source',p,'$',ts.flattenDiagnosticMessageText(ast.parseDiagnostics[0].messageText,' '));continue;}
  const namespaces=new Set(),ccclassNames=new Set(),decoratorObjects=new Set();
  const position=n=>{const q=ast.getLineAndCharacterOfPosition(n.getStart(ast));return (q.line+1)+':'+(q.character+1);};
  for(const node of ast.statements){
   if(ts.isImportDeclaration(node)&&ts.isStringLiteral(node.moduleSpecifier)){
    const spec=node.moduleSpecifier.text,cl=node.importClause,loc=position(node);
    if(spec!=='cc'){moduleEdge(spec,p,loc);continue;}
    if(!cl||cl.name){issue('whole-engine-import',p,loc,'Side effect/default cc import',true);}
    if(cl?.namedBindings&&ts.isNamedImports(cl.namedBindings))for(const item of cl.namedBindings.elements){
     const name=(item.propertyName??item.name).text;mark([name],p,position(item),cl.isTypeOnly||item.isTypeOnly?'type-symbol':'symbol');
     if(!cl.isTypeOnly&&!item.isTypeOnly&&name==='_decorator')decoratorObjects.add(item.name.text);
     if(!cl.isTypeOnly&&!item.isTypeOnly&&name==='ccclass')ccclassNames.add(item.name.text);
    }else if(cl?.namedBindings&&ts.isNamespaceImport(cl.namedBindings)){namespaces.add(cl.namedBindings.name.text);issue('namespace-import',p,loc,'Namespace may escape static member analysis',true);}
   }else if(ts.isExportDeclaration(node)&&node.moduleSpecifier&&ts.isStringLiteral(node.moduleSpecifier)){
    const spec=node.moduleSpecifier.text;
    if(spec==='cc'){if(node.exportClause&&ts.isNamedExports(node.exportClause))for(const item of node.exportClause.elements)mark([(item.propertyName??item.name).text],p,position(item),'re-export');else issue('whole-engine-export',p,position(node),'Wildcard cc export',true);}
    else moduleEdge(spec,p,position(node));
   }
  }
  for(const node of ast.statements)if(ts.isVariableStatement(node))for(const dec of node.declarationList.declarations){
   if(ts.isObjectBindingPattern(dec.name)&&dec.initializer&&((ts.isIdentifier(dec.initializer)&&decoratorObjects.has(dec.initializer.text))||(ts.isPropertyAccessExpression(dec.initializer)&&ts.isIdentifier(dec.initializer.expression)&&namespaces.has(dec.initializer.expression.text)&&dec.initializer.name.text==='_decorator')))
    for(const bind of dec.name.elements)if(ts.isIdentifier(bind.name)&&(bind.propertyName??bind.name).getText(ast)==='ccclass')ccclassNames.add(bind.name.text);
  }
  // Syntactic conservative scan of all branches, not execution or TypeScript emit.
  const pending=[ast];
  while(pending.length){
   const n=pending.pop();if(++visits>MAX_NODES)throw Error('AST inspection quota');
   if(ts.isClassDeclaration(n)||ts.isClassExpression(n))for(const dec of ts.getDecorators(n)??[]){
    if(!ts.isCallExpression(dec.expression))continue;
    const call=dec.expression, e=call.expression;
    if((ts.isIdentifier(e)&&ccclassNames.has(e.text))||(ts.isPropertyAccessExpression(e)&&e.name.text==='ccclass'&&((ts.isIdentifier(e.expression)&&decoratorObjects.has(e.expression.text))||(ts.isPropertyAccessExpression(e.expression)&&e.expression.name.text==='_decorator'&&ts.isIdentifier(e.expression.expression)&&namespaces.has(e.expression.expression.text))))){
     if(call.arguments.length===1&&ts.isStringLiteral(call.arguments[0])){const id=call.arguments[0].text;if(custom.has(id))issue('duplicate-class',p,position(n),id);custom.add(id);}
     else issue('dynamic-class-id',p,position(n),'Nonliteral ccclass identity',true);
    }
   }
   if(ts.isPropertyAccessExpression(n)&&ts.isIdentifier(n.expression)&&namespaces.has(n.expression.text))mark([n.name.text],p,position(n),'namespace-symbol');
   if(ts.isElementAccessExpression(n)&&ts.isIdentifier(n.expression)&&namespaces.has(n.expression.text)){
    if(ts.isStringLiteral(n.argumentExpression))mark([n.argumentExpression.text],p,position(n),'namespace-symbol');else issue('dynamic-cc-member',p,position(n),'Computed engine member',true);
   }
   if(ts.isCallExpression(n)){
    const e=n.expression,loc=position(n),name=ts.isIdentifier(e)?e.text:ts.isPropertyAccessExpression(e)?e.name.text:ts.isElementAccessExpression(e)&&ts.isStringLiteral(e.argumentExpression)?e.argumentExpression.text:'';
    if(e.kind===ts.SyntaxKind.ImportKeyword||name==='require'){
     if(n.arguments.length!==1||!ts.isStringLiteral(n.arguments[0]))issue('dynamic-import',p,loc,'Nonliteral module load',true);
     else if(n.arguments[0].text==='cc')issue('whole-engine-import',p,loc,'Dynamic/require cc namespace',true);else moduleEdge(n.arguments[0].text,p,loc);
    }else if(['getComponent','getComponents','getComponentInChildren','getComponentsInChildren','addComponent','getClassByName','getClassById','getClassName','getClassId','load','loadAny','loadDir','loadBundle','loadRemote','getBundle','registerClass','eval','Function'].includes(name)){
     if(['load','loadAny','loadDir','loadBundle','loadRemote','getBundle'].includes(name))witness('content',p,loc,'dynamic');
     if(['loadRemote','loadBundle'].includes(name))witness('remote-content',p,loc,'dynamic');
     if(n.arguments[0]&&ts.isStringLiteral(n.arguments[0])&&['getClassByName','getClassById','getComponent','getComponents','addComponent','getComponentInChildren','getComponentsInChildren'].includes(name))classRoot(n.arguments[0].text,p,loc);
     else issue('dynamic-runtime-access',p,loc,name,true);
    }
   }
   if(ts.isImportEqualsDeclaration(n)&&ts.isExternalModuleReference(n.moduleReference)&&ts.isStringLiteral(n.moduleReference.expression)){if(n.moduleReference.expression.text==='cc')issue('whole-engine-import',p,position(n),'Import equals cc namespace',true);else moduleEdge(n.moduleReference.expression.text,p,position(n));}
   ts.forEachChild(n,x=>{pending.push(x);});
  }
 }
 // Exact saved asset identity table. URL-derived IDs only if project has not migrated.
 const identities=new Map(), retired=new Set(), registered=new Map();
 const idPath='settings/asset-identities.json';
 if(byPath.has(idPath)){
  const t=read(idPath);if(!object(t)||t.version!==1||!Array.isArray(t.rows)||t.rows.length>40000||!Array.isArray(t.retired??[]))throw Error('Invalid asset identity table');
  if((t.retired??[]).length>40000)throw Error('Retired identity quota');
  for(const id of t.retired??[]){if(!uuid.test(id)||retired.has(id))throw Error('Invalid retired asset ID');retired.add(id);}
  const names=new Set();for(const r of t.rows){if(!object(r)||typeof r.url!=='string'||!r.url.startsWith('db://assets/')||!safePath(r.url.slice(5))||!uuid.test(r.uuid)||retired.has(r.uuid)||typeof r.is_dir!=='boolean'||names.has(r.url.toLowerCase()))throw Error('Invalid identity row');registered.set(r.url.slice(5),r);names.add(r.url.toLowerCase());}
 }
 const directories=new Set(directoryPaths);if([...directories].some(p=>!safePath(p)||!p.startsWith('assets/')||byPath.has(p)))throw Error('Invalid directory inventory');for(const p of byPath.keys())if(p.startsWith('assets/')){let q=path.dirname(p);while(q.startsWith('assets/')){directories.add(q);q=path.dirname(q);}}
 for(const p of [...manifest.map(f=>f.path).filter(p=>p.startsWith('assets/')&&!p.endsWith('.meta')), ...directories]){
  if(byPath.has(idPath)&&!registered.has(p)){issue('unregistered-asset',p,'$','Registered identity missing');continue;}
  const item=registered.get(p);if(item&&item.is_dir!==directories.has(p)){issue('identity-kind',p,'$','Identity kind changed');continue;}
  const id=item?.uuid??legacyUuid('db://'+p);if(retired.has(id))issue('retired-identity',p,'$',id);
  if(identities.has(id)){issue('ambiguous-identity',p,'$',id);identities.set(id,null);}else identities.set(id,p);
 }
 for(const [p,r] of registered)if(!byPath.has(p)&&!directories.has(p)&&!exclude.some(e=>p===e||p.startsWith(e+'/')))issue('missing-registered-asset',idPath,'rows',r.url);
 const effectIds=new Map();
 for(const p of manifest.map(f=>f.path).filter(p=>p.endsWith('.effect'))){
  const meta=p+'.meta';
  try{const v=read(meta);if(!object(v)||v.importer!=='effect'||!uuid.test(v.uuid))throw Error('Missing or invalid Effect .meta');
   if(effectIds.has(v.uuid)){effectIds.set(v.uuid,null);issue('ambiguous-effect-uuid',meta,'uuid',v.uuid);}else effectIds.set(v.uuid,p);
  }catch(e){issue('invalid-effect-meta',p,'$',e.message);}
 }
 function ref(id,p,loc,nativeEffect=false){
  limit();if(typeof id!=='string'||!uuid.test(id)){issue('invalid-reference',p,loc,'Noncanonical asset ID');return;}
  const dest=(nativeEffect?effectIds:identities).get(id);refs.push({source:p,location:loc,id,target:dest??null});
  if(!dest)issue('unresolved-asset-reference',p,loc,id);
 }
 const walk=(v,p,loc,depth)=>{
  if(++visits>MAX_NODES||depth>MAX_DEPTH||loc.length>1000)throw Error('Asset traversal quota: '+p);
  if(Array.isArray(v)){v.forEach((x,i)=>walk(x,p,loc+'['+i+']',depth+1));return;}
  if(!object(v))return;
  if(v.t==='asset'&&v.v!=null)ref(v.v,p,loc);
  if(v.__uuid__!==undefined)ref(v.__uuid__,p,loc+'.__uuid__',v.__expectedType__==='cc.EffectAsset');
  if(v.t==='external_ref'&&['asset','scriptable'].includes(v.v?.kind))ref(v.v.id,p,loc);
  if(v.t==='event'){witness('serialized-events',p,loc,'managed-event');if(!object(v.v)||!Array.isArray(v.v.bindings))issue('invalid-event',p,loc,'Malformed event document');else for(const b of v.v.bindings){if(b?.method?.declaringTypeId)classRoot(b.method.declaringTypeId,p,loc+'.method');if(b?.target?.kind==='scriptable'&&b.target.id!=='self')ref(b.target.id,p,loc+'.target');if(Array.isArray(b?.arguments))for(const a of b.arguments)if(a?.source==='converted'&&onConverterUse)onConverterUse({id:a.converterId,source:p,location:loc+'.converter'});}}
  if(typeof v.type_id==='string')classRoot(v.type_id,p,loc+'.type_id');
  if(typeof v.type==='string'&&own(v,'nth')&&(own(v,'props')||own(v,'enabled')))classRoot(v.type,p,loc+'.type');
  if(v.prefab?.asset){ref(v.prefab.asset,p,loc+'.prefab');for(const id of Object.keys(v.prefab.outer_scopes??{}))ref(id,p,loc+'.outer_scopes');}
  if(v.__editor_managed_document_v1!==undefined){
   const slot=v.__editor_managed_document_v1;
   if(slot?.t!=='string'||typeof slot.v!=='string')issue('invalid-managed-carrier',p,loc,'Invalid slot');else try{
    const managed=strictJson(slot.v,ts);if(managed.version!==1||managed.document?.serialization_version!==1)throw Error('Unsupported managed graph');
    classRoot(managed.host,p,loc+'.managed.host');walk(managed.document,p,loc+'.managed',depth+1);
   }catch(e){issue('invalid-managed-carrier',p,loc,e.message);}
  }
  for(const key of Object.keys(v).sort(order))if(key!=='__editor_managed_document_v1')walk(v[key],p,loc+'/'+key,depth+1);
 };
 const extRoots={
  '.advancedmesh':['renderer-3d'],'.fbx':['renderer-3d'],'.mesh':['renderer-3d'],'.gltf':['renderer-3d'],'.glb':['renderer-3d'],'.effect':['shader-custom'],'.chunk':['shader-custom'],'.mtl':['shader-custom'],'.renderer':['shader-custom'],'.shadergraph':['shader-custom'],
  '.anim':['animation'],'.animclip':['animation'],'.wav':['audio'],'.mp3':['audio'],'.ogg':['audio'],'.aac':['audio'],'.fnt':['text-core'],'.ttf':['text-core'],'.otf':['text-core'],'.woff':['text-core'],'.woff2':['text-core'],
  '.txt':['content'],'.md':['content'],'.csv':['content'],'.png':['content'],'.jpg':['content'],'.jpeg':['content'],'.webp':['content'],'.bmp':['content'],'.gif':['content'],'.ktx':['content'],'.ktx2':['content'],'.uitheme':['ui'],'.uilocale':['text-ui'],'.tilemap':['tilemap'],'.tileset':['tilemap'],'.tmx':['tilemap'],'.tsxmap':['tilemap'],'.particle':['particle-cpu'],'.vfx':['vfx-graph'],
 };
 const jsonAssets=new Set(['.scene','.fire','.prefab','.asset','.mtl','.renderer','.shadergraph','.animclip','.advancedmesh','.uitheme','.uilocale','.tilemap','.tileset','.particle','.vfx']);
 for(const p of manifest.map(x=>x.path)){
  if(!p.startsWith('assets/')||scriptFile(p)||p.endsWith('.meta')||/\.d\.[cm]?ts$/i.test(p))continue;
  const ext=path.extname(p).toLowerCase();
  for(const f of extRoots[ext]??[])witness(f,p,'$','asset-kind');
  if(p.endsWith('.feature-content.json')||path.basename(p)==='content-capabilities.json'){
   try{
    const v=read(p);if(!object(v)||v.version!==1)throw Error('Invalid content demand');
    if(p.endsWith('.feature-content.json')){
     if(Object.keys(v).some(k=>!['version','id','required','preserve','assets','entries'].includes(k))||typeof v.id!=='string'||!v.id||v.id.length>128)throw Error('Invalid content declaration');
     for(const f of featureList(v.required??[],'content required'))witness(f,p,'required','content');
     for(const f of featureList(v.preserve??[],'content preserve')){preserve.push(f);witness(f,p,'preserve','preserve');}
    }else{if(v.abi!=='cocos-native-event-content-capabilities-v1'||v.registryAbi!==1||typeof v.preserveRemoteEvents!=='boolean')throw Error('Unknown native content ABI');witness('serialized-events',p,'abi','content');if(v.preserveRemoteEvents){preserve.push('serialized-event-content');witness('serialized-event-content',p,'preserveRemoteEvents','preserve');}}
    witness('remote-content',p,'$','content');issue('unverified-content',p,'$','Demand declaration only; signatures/artifacts are not admitted by FC1b');
   }catch(e){issue('invalid-content',p,'$',e.message);}
  }else if(jsonAssets.has(ext)){
   try{
    const v=read(p);if(!object(v))throw Error('Expected authored object');
    if(ext==='.scene'||ext==='.fire'){
     if(!object(v.nodes)||!Number.isSafeInteger(v.root))throw Error('Expected editor scene');
     if(v.animation?.clips?.length)witness('animation',p,'animation.clips','scene');
     const ui=v.runtime_ui;if(ui){if(Object.keys(ui).length)witness('ui',p,'runtime_ui','scene');if(Object.keys(ui.controls??{}).length||Object.keys(ui.panels??{}).length)witness('input-ui',p,'runtime_ui.controls/panels','scene');if(Object.keys(ui.texts??{}).length)witness('text-ui',p,'runtime_ui.texts','scene');if(Object.values(ui.texts??{}).some(x=>x.kind==='input'))witness('text-input',p,'runtime_ui.texts.input','scene');if(Object.keys(ui.particles??{}).length)witness('particle-ui',p,'runtime_ui.particles','scene');}
    }else if(ext==='.prefab'){
     if(v.__type__==='prefab-variant'){ref(v.base,p,'base');if(!object(v.overrides))throw Error('Missing variant overrides');}
     else if(v.__type__!=='prefab'||!Array.isArray(v.nodes))throw Error('Expected prefab or variant');
    }else if(ext==='.advancedmesh'){if(v.body?.source_uuid)ref(v.body.source_uuid,p,'body.source_uuid');}else if(ext==='.asset'){classRoot(v.__type__,p,'__type__');witness('serialization',p,'$','asset-kind');}
    walk(v,p,'$',0);
   }catch(e){issue('invalid-authored-asset',p,'$',e.message);}
  }else if(!own(extRoots,ext)){issue('unknown-asset-kind',p,'$',ext||'(no extension)',true);}
 }
 const baseEdges=new Map(refs.filter(r=>r.location==='base'&&r.target).map(r=>[r.source,r.target]));
 for(const source of baseEdges.keys()){let p=source;const seen=new Set();while(baseEdges.has(p)){if(seen.has(p)){issue('prefab-cycle',source,'base','Variant base cycle');break;}seen.add(p);p=baseEdges.get(p);}}
 for(const {id,p,loc} of usedCustom)if(!custom.has(id))issue('unindexed-custom-class',p,loc,id,true);
 if(byPath.has('package.json')){
  try{const pkg=read('package.json');if(!object(pkg))throw Error('Expected package manifest');
   for(const key of ['dependencies','optionalDependencies','peerDependencies']){
    if(pkg[key]!==undefined&&!object(pkg[key]))throw Error('Invalid package dependency table');
    for(const name of Object.keys(pkg[key]??{}).sort(order))issue('external-package-declaration','package.json',key,name);
   }
  }catch(e){issue('invalid-package-manifest','package.json','$',e.message);}
 }
 const projectPath='settings/project.json';
 if(byPath.has(projectPath)){
  try{
   const v=read(projectPath);if(!object(v))throw Error('Expected project settings object');
   if(v.game_start_scene!=null)ref(v.game_start_scene,projectPath,'game_start_scene');
   for(const preset of v.export_presets?.presets??[])ref(preset.scene_uuid,projectPath,'export_presets:'+preset.id);
   if(v.runtime_systems&&(v.runtime_systems.actions?.length||v.runtime_systems.services?.length||v.runtime_systems.navigation))witness('input',projectPath,'runtime_systems','settings');
   if(v.audio_mixer){if(!defaultMixer(v.audio_mixer))witness('audio',projectPath,'audio_mixer','settings');for(const id of Object.keys(v.audio_mixer.routes??{}))ref(id,projectPath,'audio_mixer.routes');}
  }catch(e){issue('invalid-project-settings',projectPath,'$',e.message);}
 }
 const bundlePath='settings/asset-bundles.json';
 if(byPath.has(bundlePath)){
  try{
   const v=read(bundlePath);if(![1,2].includes(v.version)||!Array.isArray(v.bundles)||v.bundles.length>64||!Array.isArray(v.main_dependencies))throw Error('Invalid bundle config');
   const names=new Set(['main']);for(const b of v.bundles){if(!object(b)||typeof b.id!=='string'||names.has(b.id)||!Array.isArray(b.dependencies))throw Error('Invalid bundle row');names.add(b.id);ref(b.root?.uuid,bundlePath,'bundle:'+b.id);}
   if(v.version===2){
    if(Object.keys(v).sort().join(',')!=='addressables,bundles,main_dependencies,version')throw Error('Invalid AB1 bundle settings shape');
    require('../content-addressables/ab1-config.cjs').validateConfig(v.addressables,names);
    for(const entry of v.addressables.entries)if(entry.address!==null||entry.labels.length)ref(entry.uuid,bundlePath,'addressable:'+entry.uuid);
   }
   const graph=new Map([{id:'main',dependencies:v.main_dependencies},...v.bundles].map(b=>[b.id,b.dependencies]));
   for(const [id,deps] of graph){
    if(new Set(deps).size!==deps.length)issue('invalid-bundle-dependency',bundlePath,id,'duplicate dependency');
    for(const d of deps)if(d===id||!names.has(d))issue('invalid-bundle-dependency',bundlePath,id,d);
    const pending=[...deps],seen=new Set();while(pending.length){const d=pending.pop();if(d===id){issue('bundle-cycle',bundlePath,id,'Dependency cycle');break;}if(seen.has(d))continue;seen.add(d);pending.push(...(graph.get(d)??[]));}
   }
   witness('content',bundlePath,'bundles','settings');
  }catch(e){issue('invalid-bundles',bundlePath,'$',e.message);}
 }
 for(const [p,f] of [['settings/physics-web.json','physics-2d'],['settings/runtime-systems.json','input'],['settings/audio-mixer.json','audio']])if(byPath.has(p)){try{const v=read(p);if(!object(v))throw Error('Expected settings object');if(f!=='audio'||!defaultMixer(v))witness(f,p,'$','settings');}catch(e){issue('invalid-settings',p,'$',e.message);}}
 for(const [source,review] of reviews){
  if(digests.get(source)!==review.sha256){issue('stale-review','settings/feature-preserve.json',source,'Source hash changed or missing');continue;}
  if(!issues.some(i=>i.source===source&&i.reviewable)){issue('unused-review','settings/feature-preserve.json',source,'No matching reviewable finding');continue;}
  for(const f of review.features){preserve.push(f);witness(f,source,'explicit-review: '+review.reason,'preserve');}
  for(const i of issues)if(i.source===source&&i.reviewable)i.reviewed=true;
 }
 const compare=(a,b)=>order(JSON.stringify(a),JSON.stringify(b));
 const unique=rows=>[...new Map(rows.map(r=>[JSON.stringify(r),r])).values()].sort(compare);
 const roots=sorted(witnesses.filter(w=>w.kind!=='preserve').map(w=>w.feature));
 let plan=null,conflict=null;
 try{plan=planFeatures({version:1,target,enable:policy.enable,disable:policy.disable,required:roots,preserve:sorted(preserve)});}catch(e){conflict=e.message;}
 const result={version:1,status:'project-roots-advisory',complete:false,buildQualified:false,target,typescript:ts.version,mappingSha256:hash(JSON.stringify(mapping)),catalogSha256:hash(JSON.stringify(catalog)),files:manifest,directories:sorted(directories),excluded:exclude,witnesses:unique(witnesses),references:unique(refs),modules:unique(moduleRefs),issues:unique(issues),required:roots,preserve:sorted(preserve),plan,conflict,limitations:['Conservative saved-project union, not runtime-reachable closure or compiler export mapping.','No runtime code executed; AST import analysis is not TypeChecker/module-package qualification.','Unrecognized asset/script/remote content demands remain reviewable or blocking. External package bytes and signed activation not qualified.','No physical clipping, native device qualification, or build/publication authorization.']};
 const report={...result,fingerprint:hash(JSON.stringify(result))};
 if(Buffer.byteLength(JSON.stringify(report))>4*1024*1024)throw Error('FC1b report exceeds 4 MiB');
 return report;
}
module.exports={inspectProject,legacyUuid,assertSameSnapshot,strictJson,MAX_FILES,MAX_TOTAL,MAX_FILE,settings};
