// Real same-content, same-quality, same-mode WebGL2 clipped/full managed
// baseline with actual ccbuild, sealed package, Chromium and measured bodies.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm,cp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {request as http} from 'node:http';
import {stageGame,CAMERA_PROFILE} from '../managed-game/stage.mjs';
import {hash,expandedFeatures} from './physical-selection.mjs';
import model from './project-feature-plan.cjs';
import {buildInstalled} from '../managed-game/fc5-contract.mjs';
import {serveExport} from '../managed-game/export-server.mjs';
import {evaluate} from './size-report.mjs';
const {legacyUuid}=model;
const here=dirname(fileURLToPath(import.meta.url)),engine=resolve(here,'../..'),ts=process.env.COCOS_FEATURE_TYPESCRIPT;
const profile={version:1,id:'fc6',label:'Same content baseline',target:'web-webgl2',architecture:'browser',distribution:'static-web',mode:'release',template:'custom',quality:{tier:'medium',renderScalePercent:100,particleBudget:1024,textureBudgetMiB:256},selection:{}};
const scene=Buffer.from(JSON.stringify({root:1,nodes:{1:{components:[{type_id:'cc.Camera',enabled:true,props:{}}]}}}));
const src=[['assets/Main.scene',scene],['assets/keep.txt',Buffer.from('retained identical data')],['assets/alias.txt',Buffer.from('retained identical data')],['assets/unused.txt',Buffer.from('unreferenced baseline fixture bytes '.repeat(8192))],['assets/unused.chunk',Buffer.from('// unused shader source\n')]];
const uuid=legacyUuid('db://assets/Main.scene');
const row=(path,b)=>({path,bytes:b.length,sha256:hash(b)});
const compilerKeys=['compilerSourceSha256','catalogFingerprint','ccConfigSha256','mappingSha256','engineToolVersion','typescriptVersion','target','architecture','distribution','mode','flags','remoteContent'];
const sourceSha=hash(JSON.stringify(src.map(([p,b])=>row(p,b)).sort((a,b)=>a.path<b.path?-1:1)));
const settingsSha=hash(JSON.stringify({sceneUuid:uuid,mode:'Release',bundles:[],design:{width:640,height:480},quality:profile.quality}));
async function walk(root,prefix=''){const files=[];for(const d of await readdir(root,{withFileTypes:true})){const rel=prefix+d.name;if(d.isDirectory())files.push(...await walk(join(root,d.name),rel+'/'));else files.push(row(rel,await readFile(join(root,d.name))));}return files.sort((a,b)=>a.path<b.path?-1:1);}
function rawRequest(url,encoding){return new Promise((ok,bad)=>{const r=http(url,{headers:{'Accept-Encoding':encoding}},res=>{let n=0;res.on('data',b=>n+=b.length);res.on('end',()=>ok({bytes:n,encoding:res.headers['content-encoding']??'identity'}));});r.on('error',bad);r.end();});}
test('FC6 actual same-source managed full versus clipped build, encoded bodies, memory and budget gate',{timeout:900000},async t=>{
 const root=await mkdtemp(join(tmpdir(),'fc6-actual-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const project=join(root,'project');await mkdir(join(project,'assets'),{recursive:true});await mkdir(join(project,'settings'));
 for(const [path,b] of src)await writeFile(join(project,path),b);
 await writeFile(join(project,'settings','feature-discovery.json'),JSON.stringify({version:1,preserveAssets:['assets/keep.txt','assets/alias.txt']}));
 const profilePath=join(root,'profile.json');await writeFile(profilePath,JSON.stringify(profile));
 const cli=join(here,'plan-project-cli.mjs'),invoke=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:120000,maxBuffer:4*1024*1024});
 const found=invoke('--profile',project,ts,profilePath);assert.equal(found.status,0,found.stderr);
 const advisory=JSON.parse(found.stdout);assert.equal(advisory.discovery.openFindings,0);const snapshot=join(root,'snapshot.json');await writeFile(snapshot,found.stdout.trim());
 const native=JSON.parse(await readFile(join(engine,'scripts/managed-game/fixtures/camera.scene.json'),'utf8'));
 const cam=native.find(x=>x.__type__==='cc.Camera');Object.assign(cam._color,{r:83,g:101,b:149,a:255});
 const nativePath=join(root,'native.json');await writeFile(nativePath,JSON.stringify(native));
 const all=[];
 for(const [id,full] of [['clipped',false],['full-baseline',true]]){
  const out=join(root,id);await mkdir(out);
  await stageGame({scenePath:nativePath,assets:out,width:640,height:480,profile:CAMERA_PROFILE,exportRelease:true,featureProfilePath:snapshot,featureTypeScript:ts,fullBaseline:full});
  const physical=JSON.parse(await readFile(join(out,'fc3-receipt.json')));assert.equal(physical.fullBaseline,full);
  if(full)assert.deepEqual(physical.features,[...expandedFeatures]);else assert.ok(!physical.features.includes('audio'));
  const baked=(await walk(out)).filter(f=>!f.path.startsWith('engine/')&&!f.path.startsWith('types/')&&!['fc3-receipt.json','config.json'].includes(f.path));
  const config=JSON.parse(await readFile(join(out,'config.json')));
  const request=join(root,id+'.json');await writeFile(request,JSON.stringify({profile,scene:'assets/Main.scene',assets:src.map(([path,b])=>({path,uuid:legacyUuid('db://'+path),bundle:'main',bytes:b.length})),packs:full?['main']:[],edges:[]}));
  const response=invoke('--resources',project,ts,request,advisory.cacheKey);assert.equal(response.status,0,response.stderr);const plan=JSON.parse(response.stdout);const planBytes=Buffer.from(response.stdout.trim());await writeFile(join(out,'fc4-plan.json'),planBytes);
  const aliases=[],objects=new Set();for(const r of plan.rows.filter(r=>r.decision==='keep')){const b=await readFile(join(project,r.path));assert.equal(hash(b),r.sha256);
   if(!objects.has(r.artifact)){objects.add(r.artifact);await mkdir(dirname(join(out,r.artifact)),{recursive:true});await writeFile(join(out,r.artifact),b);}
   aliases.push({uuid:r.uuid,url:'db://'+r.path,bundle:r.bundle,path:r.artifact,bytes:r.bytes,sha256:r.sha256});}
  const aliasesBytes=Buffer.from(JSON.stringify(aliases));await writeFile(join(out,'resource-manifest.json'),aliasesBytes);
  assert.equal(full?plan.summary.prunedBytes:plan.summary.retainedCount,full?0:3);
  const installed=buildInstalled(physical,plan,await walk(out),hash(aliasesBytes),hash(planBytes));assert.equal(installed.enabled,false);await writeFile(join(out,'fc5-installed.json'),JSON.stringify(installed));
  const context={version:1,kind:id,target:'webgl2',sourceSha256:sourceSha,settingsSha256:settingsSha,sceneUrl:'db://assets/Main.scene',sceneUuid:uuid,mode:'Release',bundles:[],config,baked,
   compiler:Object.fromEntries(compilerKeys.map(k=>[k,physical[k]])),quality:physical.quality,featureRows:advisory.rows};
  await writeFile(join(out,'fc6-context.json'),JSON.stringify(context));
  await writeFile(join(out,'export-server.mjs'),await readFile(join(engine,'scripts/managed-game/export-server.mjs')));await writeFile(join(out,'run-web.cmd'),'@echo off\r\nnode "%~dp0export-server.mjs" --open\r\n');
  const files=await walk(out),total_bytes=files.reduce((n,f)=>n+f.bytes,0);
  const receipt=Buffer.from(JSON.stringify({version:1,target:'webgl2',feature_profile:{profile_id:profile.id,cache_key:advisory.cacheKey},preset:{id,target:'webgl2',scene_uuid:uuid,mode:'Release',bundles:[],size:{fullBaseline:full}},scene_url:context.sceneUrl,source_sha256:sourceSha,settings_sha256:settingsSha,files,total_bytes}));
  await writeFile(join(out,'export-receipt.json'),receipt);
  const memory=join(root,id+'-memory.json');
  const real=spawnSync(process.execPath,[join(engine,'scripts/managed-game/qualify-export.mjs'),out],{encoding:'utf8',timeout:120000,maxBuffer:1024*1024,env:{...process.env,COCOS_FC6_MEMORY_EVIDENCE:memory}});
  assert.equal(real.status,0,real.stdout+'\n'+real.stderr);assert.match(real.stdout,/FC6 measured memory/);
  const m=JSON.parse(await readFile(memory));assert.equal(m.receiptSha256,hash(receipt));assert.ok(m.sampleCount>=3);
  const report=await evaluate(out,{memoryFile:memory});
  const server=await serveExport(out);try{
   const engineRow=report.files.find(f=>f.path==='engine/cc.js');
   for(const [enc,key] of [['identity','rawTransferBytes'],['gzip','gzipTransferBytes'],['br','brotliTransferBytes']]){
    const wire=await rawRequest(server.url+'engine/cc.js',enc);assert.equal(wire.bytes,engineRow[key],enc);
   }
  }finally{server.server.closeAllConnections();await new Promise(ok=>server.server.close(ok));}
  all.push({id,out,report,memory,receiptSha:hash(receipt),physical});
  if(process.env.COCOS_FC6_OUTPUT){const dest=resolve(process.env.COCOS_FC6_OUTPUT,id);await cp(out,dest,{recursive:true,errorOnExist:true,force:false});await cp(memory,resolve(process.env.COCOS_FC6_OUTPUT,id+'-memory.json'),{force:false,errorOnExist:true});}
  console.log('FC6 '+id+' '+JSON.stringify({totals:report.totals,memory:report.memory,engineBytes:physical.engineFile.bytes}));
 }
 const [clipped,baseline]=all;
 const report=await evaluate(clipped.out,{baseline:baseline.out,baselineSha256:baseline.receiptSha,memoryFile:clipped.memory,baselineMemoryFile:baseline.memory,maxIncreaseBytes:{installedBytes:0,'engine-js.rawBytes':0},limits:{'native.rawBytes':0,'wasm.rawBytes':0}});
 assert.equal(report.budget.passed,true);assert.equal(report.comparison.baselineKind,'full-baseline');assert.ok(report.comparison.deltas.installedBytes<0&&report.comparison.deltas['engine-js.rawBytes']<0);
 const bad=await evaluate(clipped.out,{baseline:baseline.out,baselineSha256:baseline.receiptSha,limits:{installedBytes:1}});assert.equal(bad.budget.passed,false);
 const evidence={candidate:report,baseline:baseline.report,actualChromium:'pass-both-camera',actualWire:'gzip-br-identity-pass'};
 console.log('FC6 same content comparison '+JSON.stringify({candidate:report.totals,baseline:baseline.report.totals,delta:report.comparison.deltas,cache:{reused:report.comparison.reusableResourceBytes,new:report.comparison.newUniqueResourceBytes}}));
 if(process.env.COCOS_FC6_EVIDENCE)await writeFile(process.env.COCOS_FC6_EVIDENCE,JSON.stringify(evidence));
 if(process.env.COCOS_FC6_OUTPUT)await writeFile(resolve(process.env.COCOS_FC6_OUTPUT,'size-comparison.json'),JSON.stringify(evidence,null,2));
});
