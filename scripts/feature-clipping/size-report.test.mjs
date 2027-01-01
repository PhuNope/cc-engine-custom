import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {request as http} from 'node:http';
import {evaluate,compare,enforce} from './size-report.mjs';
import {serveExport,encodeArtifact} from '../managed-game/export-server.mjs';
import {expandedFeatures} from './physical-selection.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const sceneUuid='00000000-0000-4000-8000-000000000001';
const physicalBase={status:'compiled-selected-webgl2',profileId:'profile',cacheKey:'a'.repeat(64),compilerSourceSha256:'b'.repeat(64),catalogFingerprint:'c'.repeat(64),ccConfigSha256:'d'.repeat(64),mappingSha256:'e'.repeat(64),engineToolVersion:'2.3.16',typescriptVersion:'5.8.3',target:'web-webgl2',architecture:'browser',distribution:'static-web',mode:'release',flags:{DEBUG:false,NATIVE_CODE_BUNDLE_MODE:2},remoteContent:false,quality:{tier:'medium',renderScalePercent:100,particleBudget:1024,textureBudgetMiB:256},requested:['content','core','render-core','serialization'],omittedCompilerFeatures:[],publicExports:['Camera','Node']};
const compilerKeys=['compilerSourceSha256','catalogFingerprint','ccConfigSha256','mappingSha256','engineToolVersion','typescriptVersion','target','architecture','distribution','mode','flags','remoteContent'];
const row=(path,b)=>({path,bytes:b.length,sha256:sha(b)});
async function fixture(root,full=false,source='f'.repeat(64)){
 await mkdir(root,{recursive:true});
 const config={version:1,profile:'managed-game-webgl-scene-v1',entry:'/engine/cc.js',design:{width:640,height:480}};
 const eng=Buffer.from('export const Node=1;\n'.repeat(full?300:100)),scene=Buffer.from('camera scene fixture'),live=Buffer.from('kept resource');
 const unused=Buffer.from('not used '.repeat(100)),resources=[];
 const data={uuid:'00000000-0000-4000-8000-000000000002',path:'assets/keep.txt',bundle:'main',bytes:live.length,sha256:sha(live),decision:'keep',kind:'asset',artifact:'resources/shared/'+sha(live)+'.bin',dependencies:[]};
 const other={uuid:'00000000-0000-4000-8000-000000000003',path:'assets/unused.txt',bundle:'main',bytes:unused.length,sha256:sha(unused),decision:full?'keep':'prune',kind:'asset',artifact:full?'resources/shared/'+sha(unused)+'.bin':null,dependencies:[]};
 const physical={...physicalBase,fullBaseline:full,features:full?[...expandedFeatures]:['2d','3d','base','custom-pipeline','gfx-webgl2','ui'],engineFile:row('engine/cc.js',eng)};
 const planBody={version:1,status:'physical-resource-plan',target:'web-webgl2',profileId:'profile',cacheKey:physical.cacheKey,scene:'assets/Main.scene',packs:full?['main']:[],conservative:false,rows:[data,other],summary:{sourceBytes:live.length+unused.length,retainedBytes:live.length+(full?unused.length:0),physicalBytes:live.length+(full?unused.length:0),prunedBytes:full?0:unused.length,deduplicatedBytes:0,sourceCount:2,retainedCount:full?2:1,objectCount:full?2:1}};
 // The actual full archive fixture includes the startup scene as raw data.
 const sceneRow={uuid:sceneUuid,path:'assets/Main.scene',bundle:'main',bytes:scene.length,sha256:sha(scene),decision:'keep',kind:'asset',artifact:'resources/shared/'+sha(scene)+'.bin',dependencies:[]};
 planBody.rows.unshift(sceneRow);for(const key of ['sourceBytes','retainedBytes','physicalBytes'])planBody.summary[key]+=scene.length;for(const key of ['sourceCount','retainedCount','objectCount'])planBody.summary[key]++;
 const map=new Map([['index.html',Buffer.from('<html>fixture</html>')],['game-entry.mjs',Buffer.from('fixture')],['config.json',Buffer.from(JSON.stringify(config))],['scene.json',scene],['engine/cc.js',eng],['export-server.mjs',Buffer.from('fixture')],['run-web.cmd',Buffer.from('fixture')],['fc3-receipt.json',Buffer.from(JSON.stringify(physical))]]);
 for(const r of planBody.rows.filter(x=>x.decision==='keep')){const b=r===data?live:r===other?unused:scene;map.set(r.artifact,b);resources.push({uuid:r.uuid,url:'db://'+r.path,bundle:'main',path:r.artifact,bytes:r.bytes,sha256:r.sha256});}
 const planRaw=JSON.stringify({...planBody,fingerprint:sha(JSON.stringify(planBody))});
 map.set('fc4-plan.json',Buffer.from(planRaw));map.set('resource-manifest.json',Buffer.from(JSON.stringify(resources)));
 const baked=['game-entry.mjs','index.html','scene.json'].map(p=>row(p,map.get(p)));
 const context={version:1,kind:full?'full-baseline':'clipped',target:'webgl2',sourceSha256:source,settingsSha256:'0'.repeat(64),sceneUrl:'db://assets/Main.scene',sceneUuid,mode:'Release',bundles:[],config,baked,compiler:Object.fromEntries(compilerKeys.map(k=>[k,physical[k]])),quality:physical.quality,featureRows:[]};
 map.set('fc6-context.json',Buffer.from(JSON.stringify(context)));
 const files=[...map.entries()].sort(([a],[b])=>a<b?-1:1).map(([p,b])=>row(p,b));
 for(const [p,b] of map){await mkdir(join(root,p,'..'),{recursive:true});await writeFile(join(root,p),b);}
 const receipt=Buffer.from(JSON.stringify({version:1,target:'webgl2',feature_profile:{profile_id:'profile',cache_key:physical.cacheKey},preset:{id:full?'full':'clip',scene_uuid:sceneUuid,mode:'Release',bundles:[],size:{fullBaseline:full}},scene_url:context.sceneUrl,source_sha256:source,settings_sha256:'0'.repeat(64),files,total_bytes:files.reduce((n,f)=>n+f.bytes,0)}));
 await writeFile(join(root,'export-receipt.json'),receipt);return {receiptSha:sha(receipt),eng,bytes:receipt.length+files.reduce((n,f)=>n+f.bytes,0)};
}
function wire(url,encoding){return new Promise((ok,reject)=>{const r=http(url,{headers:{'Accept-Encoding':encoding}},res=>{let n=0;res.on('data',b=>n+=b.length);res.on('end',()=>ok({n,encoding:res.headers['content-encoding']??'identity'}));});r.on('error',reject);r.end();});}
test('FC6 exact sealed bytes, categories, raw wire gzip/br and installed baseline comparison',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'fc6-size-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const candidate=join(dir,'candidate'),baseline=join(dir,'baseline');const a=await fixture(candidate),b=await fixture(baseline,true);
 const measured=await evaluate(candidate,{baseline,baselineSha256:b.receiptSha,maxIncreaseBytes:{installedBytes:0},maxIncreaseBps:{brotliTransferBytes:0}});
 assert.equal(measured.totals.installedBytes,a.bytes);assert.equal(measured.comparison.baseline.installedBytes,b.bytes);
 assert.ok(measured.comparison.deltas.installedBytes<0);assert.equal(measured.budget.passed,true);assert.ok(measured.comparison.reusableResourceBytes>0);
 assert.equal(measured.categories.find(c=>c.name==='engine-js').rawBytes,a.eng.length);
 const service=await serveExport(candidate);try{
  const file=measured.files.find(f=>f.path==='engine/cc.js');
  for(const [encoding,key] of [['identity','rawTransferBytes'],['gzip','gzipTransferBytes'],['br','brotliTransferBytes']]){
   const got=await wire(service.url+file.path,encoding);assert.equal(got.n,file[key]);assert.equal(got.encoding,encodeArtifact(a.eng,encoding).encoding);
  }
 }finally{service.server.closeAllConnections();await new Promise(ok=>service.server.close(ok));}
 const denied=await evaluate(candidate,{limits:{installedBytes:1}});assert.equal(denied.budget.passed,false);
 await assert.rejects(evaluate(candidate,{baseline,baselineSha256:'0'.repeat(64),maxIncreaseBytes:{installedBytes:0}}),/pinned baseline/);
 await assert.rejects(evaluate(candidate,{baseline,maxIncreaseBytes:{installedBytes:0}}),/pinned comparable/);
 const changed=join(dir,'changed');await fixture(changed,true,'a'.repeat(64));await assert.rejects(evaluate(candidate,{baseline:changed}),/NOT_COMPARABLE/);
 await assert.rejects(evaluate(candidate,{limits:{gpuAllocationBytes:0}}),/invalid budget/);
 await assert.rejects(evaluate(candidate,{limits:{residentPeakSampledBytes:0}}),/not measured/);
 const mem=join(dir,'sample.json');await writeFile(mem,JSON.stringify({version:1,receiptSha256:a.receiptSha,scope:'isolated-chromium-sampled',sampleCount:2,residentPeakSampledBytes:1024,jsHeapPeakSampledBytes:512,gpuAllocationBytes:null,hostPlatform:'test-fixture',browser:'test-fixture'}));
 assert.equal((await evaluate(candidate,{memoryFile:mem,limits:{residentPeakSampledBytes:1024}})).budget.passed,true);
});
