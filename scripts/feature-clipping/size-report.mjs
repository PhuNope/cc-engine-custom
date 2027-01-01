// FC6 actual measured inventory/encoded bodies. Full managed V2 baseline
// comparison only on identical saved content, quality, backend and compiler.
import {readFile,lstat,realpath} from 'node:fs/promises';
import {join,isAbsolute,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {loadExport,encodeArtifact,compressionPolicy,servedPath} from '../managed-game/export-server.mjs';
import {expandedFeatures} from './physical-selection.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const same=(a,b)=>JSON.stringify(a,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x)===JSON.stringify(b,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const check=(ok,s)=>{if(!ok)throw Error('FC6 '+s);};
const SHA=/^[0-9a-f]{64}$/;
const order=(a,b)=>a<b?-1:a>b?1:0;
const totalsKeys=['installedBytes','rawTransferBytes','gzipTransferBytes','brotliTransferBytes'];
const categories=['engine-js','gameplay-js','runtime-js','native','wasm','shader','texture','audio','font','content','shared-mixed','declarations','metadata','launcher','other'];
const metricKeys=[...totalsKeys,...categories.map(x=>x+'.rawBytes')];
const memoryKeys=['residentPeakSampledBytes','jsHeapPeakSampledBytes'];
// These describe actual source/packet categories, not guessed shares of the
// single monolithic Engine ESM. Shared bytes are deliberately not apportioned.
function typeForSource(path){
 const p=path.toLowerCase();
 if(/\.(wasm)$/.test(p))return 'wasm';
 if(/\.(dll|exe|so(?:\.\d+)*|dylib|node|a|lib)$/.test(p))return 'native';
 if(/\.(png|jpe?g|webp|gif|bmp|ktx2?|tga|dds|rgba)$/.test(p))return 'texture';
 if(/\.(wav|ogg|mp3|aac|flac|wavpack)$/.test(p))return 'audio';
 if(/\.(ttf|otf|woff2?|fnt)$/.test(p))return 'font';
 if(/\.(effect|chunk|shadergraph|mtl|renderer|spv|glsl|hlsl|wgsl)$/.test(p))return 'shader';
 return 'content';
}
function category(path,aliases){
 if(aliases.has(path)){const kinds=new Set(aliases.get(path).map(a=>typeForSource(a.url)));return kinds.size===1?[...kinds][0]:'shared-mixed';}
 if(/\.wasm$/.test(path))return 'wasm';
 if(/\.(dll|exe|so(?:\.\d+)*|dylib|node|a|lib)$/.test(path))return 'native';
 if(path.startsWith('engine/')&&/\.(js|mjs)$/.test(path))return 'engine-js';
 if(path.startsWith('gameplay/')&&/\.(js|mjs)$/.test(path)||path==='bundle.mjs')return 'gameplay-js';
 if(path.startsWith('types/')||path.endsWith('.d.ts'))return 'declarations';
 if(['export-server.mjs','run-web.cmd'].includes(path))return 'launcher';
 if(/^(effects\.json|effect-settings\.bin|sprite-pass\.json|sprite-material\.json)$/.test(path)||/\.(spv|glsl|hlsl|wgsl)$/.test(path))return 'shader';
 if(/\.(js|mjs)$/.test(path))return 'runtime-js';
 if(/\.(rgba|png|jpe?g|webp|ktx2?)$/.test(path))return 'texture';
 if(/\.(wavpack|wav|ogg|mp3|aac)$/.test(path))return 'audio';
 if(/\.(ttf|otf|woff2?|fnt)$/.test(path))return 'font';
 if(path==='scene.json')return 'content';
 if(/\.(json|html|map)$/.test(path))return 'metadata';
 return 'other';
}
async function file(path,max){
 const meta=await lstat(path);check(meta.isFile()&&!meta.isSymbolicLink()&&meta.size<=max,'invalid bounded input');
 const out=await readFile(path);check(out.length===meta.size,'input changed');return out;
}
function json(files,path){const b=files.get(path);check(b,'missing '+path);return JSON.parse(b);}
const excludeBaked=p=>p.startsWith('engine/')||p.startsWith('types/')||p.startsWith('resources/')||['config.json','fc3-receipt.json','fc4-plan.json','fc5-installed.json','fc6-context.json','resource-manifest.json','run-web.cmd','export-server.mjs'].includes(p);
function checkContext(pkg,c){
 const r=pkg.receipt;
 check(c.version===1&&c.target==='webgl2'&&['clipped','full-baseline','independent'].includes(c.kind)&&c.sourceSha256===r.source_sha256&&SHA.test(c.settingsSha256)&&c.sceneUrl===r.scene_url&&c.sceneUuid===r.preset.scene_uuid&&c.mode===r.preset.mode&&same(c.bundles,r.preset.bundles),'context receipt mismatch');
 const config=json(pkg.files,'config.json');delete config.fc5InstalledSha256;
 check(same(config,c.config),'baked configuration changed');
 const actual=r.files.filter(f=>!excludeBaked(f.path)).map(f=>({path:f.path,bytes:f.bytes,sha256:f.sha256})).sort((a,b)=>order(a.path,b.path));
 check(same(actual,c.baked),'baked content inventory mismatch');
 if(c.kind==='independent'){check(!r.feature_profile&&!c.compiler&&!c.quality,'unexpected independent compiler metadata');return;}
 const fc3=json(pkg.files,'fc3-receipt.json'),fc4=json(pkg.files,'fc4-plan.json');
 check(!!r.feature_profile&&fc3.cacheKey===r.feature_profile.cache_key&&fc3.profileId===r.feature_profile.profile_id&&fc3.fullBaseline===(c.kind==='full-baseline')&&!!r.preset.size?.fullBaseline===(c.kind==='full-baseline'),'baseline build intent mismatch');
 const compiler=Object.fromEntries(['compilerSourceSha256','catalogFingerprint','ccConfigSha256','mappingSha256','engineToolVersion','typescriptVersion','target','architecture','distribution','mode','flags','remoteContent'].map(k=>[k,fc3[k]]));
 check(same(c.compiler,compiler)&&same(c.quality,fc3.quality)&&SHA.test(compiler.compilerSourceSha256)&&fc3.engineFile.sha256===sha(pkg.files.get('engine/cc.js')),'compiler/quality/actual ESM mismatch');
 if(c.kind==='full-baseline')check(same(fc3.features,[...expandedFeatures])&&fc4.rows.every(row=>row.decision==='keep')&&fc4.summary.prunedBytes===0,'not an actual full managed baseline');
}
function comparisonIdentity(c){return {sourceSha256:c.sourceSha256,settingsSha256:c.settingsSha256,target:c.target,sceneUrl:c.sceneUrl,sceneUuid:c.sceneUuid,mode:c.mode,bundles:c.bundles,config:c.config,baked:c.baked,compiler:c.compiler,quality:c.quality};}
const zero=()=>({files:0,rawBytes:0,rawTransferBytes:0,gzipTransferBytes:0,brotliTransferBytes:0});
export async function analyzeExport(root,memoryFile=null){
 root=await realpath(root);const pkg=await loadExport(root),context=json(pkg.files,'fc6-context.json');checkContext(pkg,context);
 const receiptBytes=await file(join(root,'export-receipt.json'),2*1024*1024);check(sha(receiptBytes)===pkg.receiptSha256,'receipt changed');
 const aliasRows=json(pkg.files,'resource-manifest.json'),aliases=new Map();
 for(const a of aliasRows){const list=aliases.get(a.path)??[];list.push(a);aliases.set(a.path,list);}
 const all=new Map(pkg.files);all.set('export-receipt.json',receiptBytes);
 const rows=[],groups=new Map();for(const [path,bytes] of [...all.entries()].sort(([a],[b])=>order(a,b))){
  const kind=category(path,aliases),served=servedPath(path),rawBytes=bytes.length;
  const gzip=served?encodeArtifact(bytes,'gzip'):null,br=served?encodeArtifact(bytes,'br'):null;
  const r={path,category:kind,sha256:sha(bytes),rawBytes,served,rawTransferBytes:served?rawBytes:0,gzipTransferBytes:gzip?.bytes.length??0,brotliTransferBytes:br?.bytes.length??0,
   gzipEncoding:gzip?.encoding??null,brotliEncoding:br?.encoding??null,aliases:(aliases.get(path)??[]).map(a=>({uuid:a.uuid,url:a.url,bundle:a.bundle}))};
  rows.push(r);const g=groups.get(kind)??zero();g.files++;for(const k of Object.keys(g))if(k!=='files')g[k]+=r[k];groups.set(kind,g);
 }
 const groupsList=[...groups.entries()].sort(([a],[b])=>order(a,b)).map(([name,v])=>({name,...v}));
 const totals={installedBytes:rows.reduce((n,r)=>n+r.rawBytes,0),rawTransferBytes:rows.reduce((n,r)=>n+r.rawTransferBytes,0),gzipTransferBytes:rows.reduce((n,r)=>n+r.gzipTransferBytes,0),brotliTransferBytes:rows.reduce((n,r)=>n+r.brotliTransferBytes,0)};
 check(totals.installedBytes===pkg.receipt.total_bytes+receiptBytes.length,'installed inventory sum differs');
 let memory={status:'not-measured',residentPeakSampledBytes:null,jsHeapPeakSampledBytes:null,gpuAllocationBytes:null,reason:'Run actual Chromium qualification; no estimates.'};
 if(memoryFile){const m=JSON.parse(await file(memoryFile,128*1024));check(m.version===1&&m.receiptSha256===pkg.receiptSha256&&m.sampleCount>0&&m.scope==='isolated-chromium-sampled'&&[m.residentPeakSampledBytes,m.jsHeapPeakSampledBytes,m.gpuAllocationBytes].every(x=>x===null||Number.isSafeInteger(x)&&x>=0),'memory evidence identity/shape mismatch');memory=m;}
 const fc3=pkg.files.has('fc3-receipt.json')?json(pkg.files,'fc3-receipt.json'):null,fc4=pkg.files.has('fc4-plan.json')?json(pkg.files,'fc4-plan.json'):null;
 return {version:1,status:'measured',receiptSha256:pkg.receiptSha256,kind:context.kind,context,compression:{...compressionPolicy,node:process.versions.node,zlib:process.versions.zlib,scope:'actual encoded bodies for full served inventory, not HTTP wire overhead or boot subset'},totals,categories:groupsList,files:rows,
  features:fc3?{logical:fc3.requested,compiler:fc3.features,omittedCompiler:fc3.omittedCompilerFeatures,publicExportCount:fc3.publicExports.length,reasonTree:context.featureRows,limitation:'Engine ESM is monolithic; per-feature byte attribution is not inferred.'}:null,
  resources:fc4?{summary:fc4.summary,rows:fc4.rows}:null,memory,comparison:null,budget:{passed:true,violations:[]}};
}
function metrics(r){const m={...r.totals};for(const c of categories)m[c+'.rawBytes']=r.categories.find(x=>x.name===c)?.rawBytes??0;for(const k of memoryKeys)m[k]=r.memory[k];return m;}
export function compare(candidate,baseline){
 check(candidate.kind==='clipped'&&['full-baseline','clipped'].includes(baseline.kind),'comparison requires clipped candidate and qualified managed baseline');
 check(same(comparisonIdentity(candidate.context),comparisonIdentity(baseline.context)),'NOT_COMPARABLE: source/content/quality/backend/toolchain or baked scene differs');
 check(same(candidate.compression,baseline.compression),'NOT_COMPARABLE: measurement toolchain differs');
 const a=metrics(candidate),b=metrics(baseline),deltas=Object.fromEntries(metricKeys.map(k=>[k,a[k]-b[k]]));
 const comparableMemory=candidate.memory.hostPlatform===baseline.memory.hostPlatform&&candidate.memory.browser===baseline.memory.browser;
 if(comparableMemory)for(const k of memoryKeys)if(a[k]!==null&&b[k]!==null)deltas[k]=a[k]-b[k];
 const oldPaths=new Map(baseline.files.map(x=>[x.path,x.sha256])),newPaths=new Map(candidate.files.map(x=>[x.path,x.sha256]));
 const oldHashes=new Set(baseline.files.filter(f=>f.path.startsWith('resources/')).map(f=>f.sha256));
 const seen=new Set(),reused=[],changed=[];let reusableResourceBytes=0,newUniqueResourceBytes=0;
 for(const f of candidate.files.filter(f=>f.path.startsWith('resources/'))){if(seen.has(f.sha256))continue;seen.add(f.sha256);
  if(oldHashes.has(f.sha256)){reusableResourceBytes+=f.rawBytes;reused.push(f.sha256);}else{newUniqueResourceBytes+=f.rawBytes;changed.push(f.sha256);}}
 return {baselineReceiptSha256:baseline.receiptSha256,baselineKind:baseline.kind,baseline:baseline.totals,baselineMemory:baseline.memory,deltas,reusableResourceBytes,newUniqueResourceBytes,
  changedPaths:[...newPaths].filter(([p,h])=>oldPaths.get(p)!==h).length,removedPaths:[...oldPaths.keys()].filter(p=>!newPaths.has(p)).length,reusedHashes:reused.sort(),newHashes:changed.sort()};
}
export function enforce(report,baseline,policy){
 const violations=[],a=metrics(report);
 const maps=[policy.limits??{},policy.maxIncreaseBytes??{},policy.maxIncreaseBps??{}];
 for(const [i,m] of maps.entries())check(m&&typeof m==='object'&&!Array.isArray(m)&&Object.entries(m).every(([k,v])=>[...metricKeys,...memoryKeys].includes(k)&&Number.isSafeInteger(v)&&v>=0&&v<=(i===2?100000:1024*1024*1024)),'invalid budget metric/limit');
 if(baseline){
  if(policy.baselineSha256)check(SHA.test(policy.baselineSha256)&&baseline.receiptSha256===policy.baselineSha256,'pinned baseline receipt changed');
  report.comparison=compare(report,baseline);
 }else check(!policy.baselineSha256,'missing baseline archive');
 if(Object.keys(maps[1]).length||Object.keys(maps[2]).length)check(baseline&&policy.baselineSha256,'regression budgets require a pinned comparable baseline');
 for(const [k,v] of Object.entries(maps[0])){check(a[k]!==null,'requested budget metric not measured: '+k);if(a[k]>v)violations.push({metric:k,kind:'absolute',actual:a[k],limit:v});}
 if(baseline){const b=metrics(baseline);for(const [k,v] of Object.entries(maps[1])){check(Object.hasOwn(report.comparison.deltas,k),'requested regression metric not comparable: '+k);if(a[k]-b[k]>v)violations.push({metric:k,kind:'increase-bytes',actual:a[k]-b[k],limit:v});}
  for(const [k,v] of Object.entries(maps[2])){check(Object.hasOwn(report.comparison.deltas,k),'requested regression metric not comparable: '+k);if(Math.max(0,a[k]-b[k])*10000>b[k]*v)violations.push({metric:k,kind:'increase-basis-points',actualIncreaseBytes:a[k]-b[k],baselineBytes:b[k],limit:v});}}
 report.budget={passed:violations.length===0,violations};return report;
}
export async function evaluate(root,request={}){
 check(request&&typeof request==='object'&&!Array.isArray(request)&&Object.keys(request).every(k=>['baseline','baselineSha256','limits','maxIncreaseBytes','maxIncreaseBps','memoryFile','baselineMemoryFile'].includes(k)),'invalid analysis request');
 for(const path of [root,request.baseline,request.memoryFile,request.baselineMemoryFile].filter(Boolean))check(typeof path==='string'&&isAbsolute(path),'absolute archive/evidence paths required');
 const report=await analyzeExport(root,request.memoryFile),baseline=request.baseline?await analyzeExport(request.baseline,request.baselineMemoryFile):null;
 if(baseline&&baseline.receiptSha256===report.receiptSha256)check(false,'cannot compare package with itself');
 return enforce(report,baseline,request);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [root,req]=process.argv.slice(2);check(root&&process.argv.length<=4,'usage: size-report.mjs <absolute archive> [absolute request.json]');
  const request=req?JSON.parse(await file(req,128*1024)):{};
  const report=await evaluate(root,request);
  const raw=JSON.stringify(report);check(Buffer.byteLength(raw)<=16*1024*1024,'report quota');
  process.stdout.write(raw+'\n');
  if(!report.budget.passed){console.error('FC6 size budget exceeded: '+JSON.stringify(report.budget.violations));process.exitCode=2;}
 }catch(e){console.error(e.message);process.exitCode=1;}
}
