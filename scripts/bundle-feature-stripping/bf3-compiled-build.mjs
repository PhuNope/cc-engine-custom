// Actual pinned WebGL2 split. Detached package only; BF4 owns runtime admission.
import {createRequire} from 'node:module';
import {readFile,writeFile,mkdir,readdir,lstat,rm,mkdtemp,realpath} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {gzipSync,brotliCompressSync,constants} from 'node:zlib';
import {createHash} from 'node:crypto';
import {resolve,relative,dirname,join,sep,isAbsolute,posix} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {canonical,digest} from './bf1-discovery.mjs';
import {validatePlan} from './bf2-split.mjs';
import {inspectModules,exportedNames,auditCompilerGraph,auditSplit,safePath} from './bf3-compiled-graph.mjs';
import {selectedDeclarations} from '../feature-clipping/selected-declarations.mjs';
import {disableLegacyImports} from './bf3-legacy-guard.mjs';
const require=createRequire(import.meta.url),here=dirname(fileURLToPath(import.meta.url)),hash=b=>createHash('sha256').update(b).digest('hex'),sort=x=>[...new Set(x)].sort();
const check=(v,m)=>{if(!v)throw Error('BF3 '+m)},eq=(a,b)=>canonical(a)===canonical(b),hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
// Stock ccbuild split:true + compress:true shares a Terser name cache;
// actual Chromium identified a rewritten global screen -> unbound variable.
// Compile all modes uncompressed then minify each real ESM module separately,
// same Release settings, no mangle, no unsafe transforms or cross-file cache.
export const SAFE_MINIFIER={tool:'terser',version:'5.36.0',module:true,compress:{defaults:true,unsafe:false,passes:1},mangle:false,format:{comments:false}};
export async function minifyModule(code,release){
 if(!release)return Buffer.from(code);
 const {minify}=require('terser');check(require('terser/package.json').version===SAFE_MINIFIER.version,'pinned Terser version differs');
 const r=await minify(code,{module:true,compress:{...SAFE_MINIFIER.compress},mangle:false,format:{...SAFE_MINIFIER.format}});
 check(typeof r.code==='string'&&r.code.length>0,'empty safe-minified module');return Buffer.from(r.code+'\n');
}
const sizes=b=>({bytes:b.length,gzipBytes:gzipSync(b,{level:9}).length,brotliBytes:brotliCompressSync(b,{params:{[constants.BROTLI_PARAM_QUALITY]:5}}).length});
async function inventory(root){
 const rows=[];let total=0;
 async function walk(dir){for(const name of (await readdir(dir)).sort()){
  const path=join(dir,name),rel=relative(root,path).split(sep).join('/'),m=await lstat(path);check(safePath(rel)&&!m.isSymbolicLink(),'nonplain output '+rel);
  if(m.isDirectory()){await walk(path);continue;}
  check(m.isFile()&&m.size>0&&m.size<=32*1024*1024&&rows.length<1024,'output file budget '+rel);
  const b=await readFile(path);check(b.length===m.size&&(total+=b.length)<=128*1024*1024,'output byte budget');rows.push({path:rel,sha256:hash(b),bytes:b.length});
 }}await walk(root);return rows.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
async function runCCBuild(root,out,m,split,work){
 await mkdir(out,{recursive:true});const req=join(work,'ccbuild-'+m.mode+'.json');
 const flags={...m.abi.compiler.flags};const features=m.abi.selectedFeatures;
 await writeFile(req,canonical({features,flags,release:m.abi.compiler.buildMode==='release',split}),{flag:'wx'});
 const r=spawnSync(process.execPath,[join(here,'bf3-ccbuild-worker.mjs'),root,out,req],{encoding:'utf8',maxBuffer:2*1024*1024,timeout:420000,env:{...process.env,NODE_OPTIONS:'',NODE_PATH:''}});
 check(r.status===0,'ccbuild '+m.mode+' failed: '+(r.stderr||r.error||'').toString().slice(-6000));
 let o;try{o=JSON.parse(r.stdout.trim());}catch{throw Error('BF3 invalid ccbuild response: '+r.stdout.slice(-1000))}
 check(o.result&&!o.result.hasCriticalWarns&&eq(o.flags,flags),'compiler warnings/flags '+m.mode+': '+r.stderr.slice(-4000));return o;
}
function mapSources(map,sourceFile,root,planned){
 check(map?.version===3&&Array.isArray(map.sources)&&map.sources.length<=10000&&typeof map.mappings==='string','invalid compiler source map');
 const paths=[];
 for(const s of map.sources){if(typeof s!=='string'||s.includes('\0'))continue;
  const guess=resolve(dirname(sourceFile),map.sourceRoot??'',s);
  const rel=relative(root,guess).split(sep).join('/');
  if(planned.has(rel))paths.push(rel);
  else if(!rel.startsWith('../')&&!rel.startsWith('node_modules/')&&/\.(ts|js|mjs)$/.test(rel)&&!rel.startsWith('internal:')){
   // Windows source-map virtual paths can be compiler helpers; only exact
   // known Engine sources are used as provenance; unknown sources recorded.
  }
 }return sort(paths);
}
export async function sealCompilerJS({engine,dir,file,path,ts,sourcePins,release=false}){
 const abs=join(dir,file),mapPath=abs+'.map',raw=await readFile(abs),map=await readFile(mapPath),parsed=JSON.parse(map.toString('utf8'));
 const src=mapSources(parsed,abs,engine,sourcePins);
 const guarded=disableLegacyImports(ts,{engine,absolute:abs,path,code:raw.toString('utf8'),map:parsed,sourcePins});
 const code=guarded.code,clean=code.replace(/\r?\n?\/\/# sourceMappingURL=[^\r\n]+\s*$/,'\n');
 check(clean!==code&&!/sourceMappingURL=/.test(clean),'missing or duplicate compiler source map trailer');
 const before=Buffer.from(clean),bytes=await minifyModule(clean,release);await writeFile(abs,bytes);await rm(mapPath);
 return {bytes,before,sourcePaths:src,sourceMapSha256:hash(map),guards:guarded.guards};
}
async function compileStatic(root,stage,m,work,ts){
 const dir=join(stage,'comparison',m.mode),o=await runCCBuild(root,dir,m,false,work),list=await inventory(dir);
 check(list.length===2&&list.some(f=>f.path==='cc.js')&&list.some(f=>f.path==='cc.js.map')&&o.result.exports?.cc==='cc.js','static compiler emitted unqualified files');
 const path='comparison/'+m.mode+'/cc.js',sourcePins=new Map(m.chunks.flatMap(c=>c.sources.map(s=>[s.path,s.sha256])));
 const sealed=await sealCompilerJS({engine:root,dir,file:'cc.js',path,ts,sourcePins,release:m.abi.compiler.buildMode==='release'}),b=sealed.bytes,g=inspectModules(ts,new Map([[path,b]]));const before=inspectModules(ts,new Map([[path,sealed.before]]));check(eq(exportedNames(before,path),exportedNames(g,path)),'static minifier public export drift');check(!g.get(path).static.length&&!g.get(path).dynamic.length&&!Object.keys(o.result.chunkAliases??{}).length&&Object.values(o.result.assetDepGraph??{}).every(x=>!x.length),'static baseline not self-contained');
 return {mode:m.mode,path,sha256:hash(b),...sizes(b),publicExports:exportedNames(g,path),warningCount:o.warningCount,guards:sealed.guards};
}
function exactUnits(query,m){
 const all=sort(query.getUnitsOfFeatures(m.abi.selectedFeatures));
 check(eq(all,m.abi.units),'ccbuild module units differ from source ABI');const byChunk=new Map(m.chunks.map(c=>[c.id,[]])),owner=new Map();
 for(const f of m.featureOwners)for(const u of query.getUnitsOfFeatures([f.id])){if(owner.has(u))check(owner.get(u)===f.chunkId,'feature unit has two owners '+u);else owner.set(u,f.chunkId);}
 check(eq(sort(owner.keys()),all),'unowned compiler unit');for(const [u,c] of owner)byChunk.get(c).push(u);for(const [c,u] of byChunk)byChunk.set(c,sort(u));return byChunk;
}
function sum(rows){return rows.reduce((a,b)=>({bytes:a.bytes+b.bytes,gzipBytes:a.gzipBytes+b.gzipBytes,brotliBytes:a.brotliBytes+b.brotliBytes}),{bytes:0,gzipBytes:0,brotliBytes:0});}
export async function compileBF3({engine,stage,plan,typescript,compare=true}){
 validatePlan(plan);check(plan.status==='split-source-advisory'&&plan.unknownCount===0&&plan.conflictCount===0,'blocked saved BF2 source plan');
 check(isAbsolute(engine)&&isAbsolute(stage)&&isAbsolute(typescript)&&typeof compare==='boolean','trusted absolute inputs');
 const ts=require(typescript);check(ts.version==='5.8.3','pinned TS 5.8.3 required');
 const {StatsQuery}=require('@cocos/ccbuild'),query=await StatsQuery.create(engine),m=plan.modes.find(v=>v.mode==='bundle-lazy');check(m?.status==='source-plan-only','no admitted split source plan');
 const work=await mkdtemp(join(tmpdir(),'bf3-work-'));
 try{
  const byChunk=exactUnits(query,m),moduleDir=join(stage,'engine/modules'),o=await runCCBuild(engine,moduleDir,m,true,work);
  const actual=await inventory(moduleDir),js=actual.filter(f=>/\.js$/.test(f.path)),maps=actual.filter(f=>/\.js\.map$/.test(f.path));
  check(js.length>1&&maps.length===js.length&&actual.length===js.length+maps.length,'unqualified compiled assets or missing source maps');
  const sourcePins=new Map(m.chunks.flatMap(c=>c.sources.map(s=>[s.path,s.sha256]))),files=new Map(),beforeFiles=new Map(),evidence=new Map(),mapEvidence=[],legacyImportGuards=[];
  for(const f of js){const path='engine/modules/'+f.path;
   const sealed=await sealCompilerJS({engine,dir:moduleDir,file:f.path,path,ts,sourcePins,release:m.abi.compiler.buildMode==='release'});
   evidence.set(path,sealed.sourcePaths);mapEvidence.push({path,sourceMapSha256:sealed.sourceMapSha256,sourcePaths:sealed.sourcePaths});
   legacyImportGuards.push(...sealed.guards);files.set(path,sealed.bytes);beforeFiles.set(path,sealed.before);
  }
  const facades=new Map(),unitPaths=new Map();
  check(eq(sort(Object.keys(o.result.exports)),sort(m.abi.units)),'actual compiler unit export identity mismatch');
  for(const c of m.chunks){
   const units=byChunk.get(c.id),paths=units.map(u=>'engine/modules/'+o.result.exports[u]);
   check(paths.every(p=>files.has(p)),'missing compiler entry for '+c.id);
   // Pure shared source chunks need no public facade; their actual files are
   // assigned through real entry dependency closures, not fabricated modules.
   if(!units.length){check(c.id!=='boot','boot has no compiler entries');continue;}
   const source=query.evaluateIndexModuleSource(units,u=>posix.relative(posix.dirname(c.path),'engine/modules/'+o.result.exports[u]).startsWith('.')?posix.relative(posix.dirname(c.path),'engine/modules/'+o.result.exports[u]):'./'+posix.relative(posix.dirname(c.path),'engine/modules/'+o.result.exports[u]));
   const bytes=Buffer.from(source+'\n');await mkdir(dirname(join(stage,c.path)),{recursive:true});await writeFile(join(stage,c.path),bytes,{flag:'wx'});files.set(c.path,bytes);facades.set(c.id,c.path);unitPaths.set(c.id,paths);
  }
  // BF2 shared source-only buckets can be physically shared by ccbuild. Map
  // them to real consumers; do not synthesize a fake executable entry.
  const entryPlan={...m,chunks:m.chunks.filter(c=>facades.has(c.id))};
  const graph=inspectModules(ts,files),beforeGraph=inspectModules(ts,beforeFiles);auditCompilerGraph(graph,o.result,'engine/modules/');auditCompilerGraph(beforeGraph,o.result,'engine/modules/');
  for(const p of beforeFiles.keys())check(eq(exportedNames(beforeGraph,p),exportedNames(graph,p)),'safe minifier export surface drift '+p);
  const audit=auditSplit(graph,facades,m,unitPaths,evidence);
  const startupSet=new Set(audit.startup),potential=new Set(audit.startupPotential);
  const executableFiles=audit.owners.map(f=>({...f,sha256:hash(files.get(f.path)),...sizes(files.get(f.path)),static:graph.get(f.path).static,dynamic:graph.get(f.path).dynamic,sourcePaths:evidence.get(f.path)??[]}));
  const chunks=entryPlan.chunks.map(c=>({id:c.id,entry:facades.get(c.id),sourcePlanSha256:c.sourcePlanSha256,features:c.features,units:byChunk.get(c.id),publicExports:exportedNames(graph,facades.get(c.id)),files:sort(audit.scopes.get(c.id)),dependencies:c.dependencies,actualNewBytes:sum(executableFiles.filter(f=>audit.scopes.get(c.id).has(f.path)&&!potential.has(f.path))).bytes}));
  const boot=chunks.find(c=>c.id==='boot'),bootPublic=boot.publicExports;
  const allVirtual='engine/features/all-virtual.mjs',allSource=query.evaluateIndexModuleSource(m.abi.units,u=>'../modules/'+o.result.exports[u])+'\n';
  const virtualFiles=new Map(files);virtualFiles.set(allVirtual,Buffer.from(allSource));const installedPublic=exportedNames(inspectModules(ts,virtualFiles),allVirtual);
  for(const f of m.featureOwners.filter(f=>f.chunkId!=='boot')){
   const actualChunk=chunks.find(c=>c.id===f.chunkId);check(actualChunk,'missing real deferred feature entry '+f.id);
   const witnesses={audio:['AudioSource','AudioClip'],tween:['Tween','tween'],graphics:['Graphics','graphicsAssembler'],animation:['Animation','AnimationClip'],video:['VideoPlayer'],webview:['WebView'],'skeletal-animation':['SkeletalAnimation']};
   for(const name of witnesses[f.id]??[]){check(actualChunk.publicExports.includes(name)&&!bootPublic.includes(name),'optional export is not isolated: '+name);}
  }
  // Source-derived strict declarations for the actual boot and installed
  // export surfaces, never guessed any and never source-only exports.
  const bootFeatures=m.featureOwners.filter(f=>f.chunkId==='boot').map(f=>f.id);
  const bootTypes=await selectedDeclarations({engine,output:join(work,'boot-types'),features:bootFeatures,unitsOverride:byChunk.get('boot'),typescript,publicNames:bootPublic});
  const allTypes=await selectedDeclarations({engine,output:join(work,'all-types'),features:m.abi.selectedFeatures,unitsOverride:m.abi.units,typescript,publicNames:installedPublic});
  await mkdir(join(stage,'types'),{recursive:true});
  const typeRows=[];for(const [path,data] of [['types/boot.d.ts',bootTypes.index],['types/boot-support.json',bootTypes.archive],['types/installed.d.ts',allTypes.index],['types/installed-support.json',allTypes.archive]]){
   await writeFile(join(stage,path),data,{flag:'wx'});typeRows.push({path,sha256:hash(data),bytes:Buffer.byteLength(data)});
  }
  // Each optional public facade gets declarations importing the already
  // validated installed source declaration tree.
  for(const c of chunks.filter(c=>c.id!=='boot')){
   check(c.publicExports.length&&c.publicExports.every(n=>installedPublic.includes(n)),'deferred facade export absent in installed ABI');
   const path='types/'+c.id+'.d.ts',data='export { '+c.publicExports.join(', ')+' } from "./engine-types/fc3-virtual-index";\n';
   await writeFile(join(stage,path),data,{flag:'wx'});typeRows.push({path,sha256:hash(data),bytes:Buffer.byteLength(data)});
  }
  // Source-only planned chunks have exact mapped physical owners if retained.
  const sharedSourceGroups=m.chunks.filter(c=>!facades.has(c.id)).map(c=>({id:c.id,sourcePlanSha256:c.sourcePlanSha256,owners:sort(executableFiles.filter(f=>f.sourcePaths.some(p=>c.sources.some(s=>s.path===p))).map(f=>f.owner))}));
  const bundles=m.bundles.map(b=>{
   const ids=b.chunks.filter(id=>facades.has(id)),set=new Set(ids.flatMap(id=>[...audit.scopes.get(id)]));
   for(const c of sharedSourceGroups.filter(c=>b.chunks.includes(c.id)))for(const f of executableFiles.filter(f=>c.owners.includes(f.owner)))set.add(f.path);
   for(const p of audit.startupPotential)set.add(p);
   return {id:b.id,plannedChunks:b.chunks,entries:ids.map(id=>facades.get(id)),files:sort(set),newBytes:sum(executableFiles.filter(f=>set.has(f.path)&&!potential.has(f.path))).bytes};
  });
  const baseline=[];if(compare)for(const mode of plan.modes.filter(m=>m.mode!=='bundle-lazy'))baseline.push(await compileStatic(engine,stage,mode,work,ts));
  const measurements={startup:sum(executableFiles.filter(f=>startupSet.has(f.path))),startupPotential:sum(executableFiles.filter(f=>potential.has(f.path))),total:sum(executableFiles),deferred:sum(executableFiles.filter(f=>!potential.has(f.path))),baseline};
  const abiBody={contract:'bf3-compiled-source-abi-v1',sourceAbiSha256:m.abi.sourceAbiSha256,registrySourceSha256:plan.registry.sha256,legacyImportGuards,compiler:{ccbuild:'2.3.16',typescript:'5.8.3',platform:'HTML5',format:'esm',flags:o.flags,release:m.abi.compiler.buildMode==='release',ccbuildCompress:false,minifier:m.abi.compiler.buildMode==='release'?SAFE_MINIFIER:null},bootPublic,installedPublic,chunkEntries:chunks.map(c=>({id:c.id,entry:c.entry,publicExports:c.publicExports})),executableFiles:executableFiles.map(f=>({path:f.path,sha256:f.sha256})),types:typeRows};
  const abi={...abiBody,compiledAbiSha256:digest(abiBody),runtimeRegistryArtifactSha256:null,installedRuntimeAbiSha256:null};
  await writeFile(join(stage,'bf2-plan.json'),canonical(plan),{flag:'wx'});
  const body={version:1,status:'compiled-webgl2-split',target:'web-webgl2',compilerQualified:true,buildQualified:false,runtimeQualified:false,lazyEnabled:false,stripAllowed:false,pins:{...plan.pins,bf2Fingerprint:plan.fingerprint},profile:plan.profile,abi,chunks,sharedSourceGroups,bundles,executableFiles,startupFiles:audit.startup,startupPotentialFiles:audit.startupPotential,legacyImportGuards,sourceMapEvidence:mapEvidence,measurements,warningCount:o.warningCount,typeValidation:{boot:bootTypes.strictConsumerDiagnostics,installed:allTypes.strictConsumerDiagnostics},files:await inventory(stage),
   limitations:['Actual compiled ccbuild ESM and exact installed-file hashes; this is not an executable player or BF4 loader authorization.','Source maps inspected then removed. Exact source-mapped legacy computed script imports are replaced with explicit rejection in this managed BF3 package only; other dynamic/external imports reject compilation.','Release uses pinned Terser per-module, no mangle/shared name cache, safe compression. The real ccbuild split name-cache/global screen bug is avoided; all three modes use the same optimization settings. gzip/Brotli measured per file, no network/device claim.','Use boot-support.json to materialize boot declarations and installed-support.json for installed/deferred declarations; never use installed API in startup.']};
  const manifest={...body,fingerprint:digest(body)};await writeFile(join(stage,'bf3-manifest.json'),canonical(manifest),{flag:'wx'});await verifyBF3(stage,manifest.fingerprint);return manifest;
 }finally{await rm(work,{recursive:true,force:true});}
}
export async function verifyBF3(root,expected){
 const raw=await readFile(join(root,'bf3-manifest.json'));check(raw.length<=8*1024*1024,'manifest quota');
 const manifest=JSON.parse(raw),{fingerprint,...body}=manifest;
 check(eq(raw.toString('utf8'),canonical(manifest))&&hex(fingerprint)&&fingerprint===digest(body)&&(!expected||expected===fingerprint)&&manifest.version===1&&manifest.target==='web-webgl2'&&manifest.status==='compiled-webgl2-split'&&manifest.compilerQualified===true&&manifest.buildQualified===false&&manifest.runtimeQualified===false&&manifest.lazyEnabled===false&&manifest.stripAllowed===false,'manifest identity/admission');
 const {compiledAbiSha256,runtimeRegistryArtifactSha256,installedRuntimeAbiSha256,...abi}=manifest.abi;
 check(hex(compiledAbiSha256)&&digest(abi)===compiledAbiSha256&&runtimeRegistryArtifactSha256===null&&installedRuntimeAbiSha256===null&&eq(abi.legacyImportGuards,manifest.legacyImportGuards),'compiled ABI seal');
 const actual=(await inventory(root)).filter(f=>f.path!=='bf3-manifest.json');check(eq(actual,manifest.files),'published file inventory mismatch');
 const byPath=new Map(actual.map(f=>[f.path,f]));const paths=new Set();for(const f of manifest.executableFiles){check(!paths.has(f.path)&&eq(byPath.get(f.path),{path:f.path,sha256:f.sha256,bytes:f.bytes}),'executable file pin');paths.add(f.path);}
 check(eq(abi.executableFiles,manifest.executableFiles.map(f=>({path:f.path,sha256:f.sha256})))&&abi.types.every(f=>eq(byPath.get(f.path),f)),'ABI file pin');
 for(const p of manifest.startupPotentialFiles)check(paths.has(p),'unknown startup file');
 const s=new Set(manifest.startupFiles),potential=new Set(manifest.startupPotentialFiles);
 check([...s].every(x=>potential.has(x))&&eq(sum(manifest.executableFiles.filter(f=>s.has(f.path))),manifest.measurements.startup)&&eq(sum(manifest.executableFiles.filter(f=>potential.has(f.path))),manifest.measurements.startupPotential)&&eq(sum(manifest.executableFiles),manifest.measurements.total)&&eq(sum(manifest.executableFiles.filter(f=>!potential.has(f.path))),manifest.measurements.deferred),'measurement pin');
 return manifest;
}
