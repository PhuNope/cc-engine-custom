import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {stageGame,CAMERA_PROFILE} from '../managed-game/stage.mjs';
import {hash} from './physical-selection.mjs';
const here=dirname(fileURLToPath(import.meta.url)),engine=resolve(here,'../..');
const ts=process.env.COCOS_FEATURE_TYPESCRIPT;
const scene=JSON.stringify({root:1,nodes:{1:{components:[{type_id:'cc.Camera',enabled:true,props:{}}]}}});
const make=(id,selection)=>({version:1,id,label:id,target:'web-webgl2',architecture:'browser',distribution:'static-web',mode:'release',template:id==='expanded'?'ui-only':'custom',quality:{tier:'medium',renderScalePercent:100,particleBudget:1024,textureBudgetMiB:256},selection});
async function seal(out,id){
 const files=[];let total_bytes=0;
 await writeFile(join(out,'resource-manifest.json'),'[]');await writeFile(join(out,'run-web.cmd'),'fixture');
 await writeFile(join(out,'export-server.mjs'),await readFile(join(engine,'scripts/managed-game/export-server.mjs')));
 async function walk(p,prefix=''){for(const e of await readdir(p,{withFileTypes:true})){const rel=prefix+e.name;if(e.isDirectory())await walk(join(p,e.name),rel+'/');else{const b=await readFile(join(p,e.name));total_bytes+=b.length;files.push({path:rel,bytes:b.length,sha256:hash(b)});}}}
 await walk(out);files.sort((a,b)=>a.path<b.path?-1:1);
 await writeFile(join(out,'export-receipt.json'),JSON.stringify({version:1,target:'webgl2',preset:{id,mode:'Release'},feature_profile:{profile_id:id},files,total_bytes}));
}
test('FC3 real ccbuild same-mode minimal vs expanded, strict declarations and Chromium camera boot', {timeout:900000},async t=>{
 const root=await mkdtemp(join(tmpdir(),'fc3-physical-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const project=join(root,'project');await mkdir(join(project,'assets'),{recursive:true});await writeFile(join(project,'assets','Main.scene'),scene);
 const native=JSON.parse(await readFile(join(engine,'scripts/managed-game/fixtures/camera.scene.json'),'utf8'));
 const cam=native.find(x=>x.__type__==='cc.Camera');Object.assign(cam._color,{r:83,g:101,b:149,a:255});
 const nativePath=join(root,'native.json');await writeFile(nativePath,JSON.stringify(native));
 const reports=[];
 const cases=[['minimal',{}],['expanded',{audio:'enable',animation:'enable','input-ui':'enable'}]];
 const one=process.env.COCOS_FC3_CASE;
 assert.ok(!one||cases.some(([id])=>id===one),'Unknown FC3 local case');
 for(const [id,selection] of cases.filter(([id])=>!one||id===one)){
  const request=join(root,id+'.json');await writeFile(request,JSON.stringify(make(id,selection)));
  const args=[join(here,'plan-project-cli.mjs'),'--profile',project,ts,request];
  const result=spawnSync(process.execPath,args,{encoding:'utf8',maxBuffer:2*1024*1024,timeout:120000});assert.equal(result.status,0,result.stderr);
  const advisory=JSON.parse(result.stdout);assert.equal(advisory.discovery.openFindings,0);
  const receiptPath=join(root,id+'-snapshot.json');await writeFile(receiptPath,result.stdout.trim());
  const out=join(root,id);await mkdir(out);
  await stageGame({scenePath:nativePath,assets:out,width:640,height:480,profile:CAMERA_PROFILE,exportRelease:true,featureProfilePath:receiptPath,featureTypeScript:ts});
  const r=JSON.parse(await readFile(join(out,'fc3-receipt.json'),'utf8'));assert.equal(r.cacheKey,advisory.cacheKey);
  assert.equal(r.status,'compiled-selected-webgl2');assert.equal(r.strictConsumerDiagnostics,0);assert.deepEqual(r.flags,{DEBUG:false,NATIVE_CODE_BUNDLE_MODE:2});
  const js=await readFile(join(out,'engine','cc.js'));assert.equal(hash(js),r.engineFile.sha256);
  assert.equal(r.publicExports.includes('AudioSource'),id==='expanded');assert.equal(r.publicExports.includes('Animation'),id==='expanded');
  assert.equal(r.publicExports.includes('VideoPlayer'),id==='expanded');
  assert.ok(!r.publicExports.includes('RigidBody')&&!r.publicExports.includes('PhysicsSystem2D'));
  await seal(out,id);
  if(process.env.COCOS_TEST_CHROME){
   const real=spawnSync(process.execPath,[join(engine,'scripts/managed-game/qualify-export.mjs'),out],{encoding:'utf8',timeout:120000,maxBuffer:1024*1024});
   assert.equal(real.status,0,real.stdout+'\n'+real.stderr);
  }else throw Error('Actual Chromium path required for FC3');
  reports.push(r);
 }
 if(one){
  assert.equal(reports.length,1);console.log('FC3 actual '+one+' '+reports[0].engineFile.bytes+' bytes / '+reports[0].publicExports.length+' exports / Chromium pass');
  if(process.env.COCOS_FC3_EVIDENCE)await writeFile(process.env.COCOS_FC3_EVIDENCE,JSON.stringify({version:1,case:one,chromiumCamera:'pass',report:reports[0]}));
  return;
 }
 assert.ok(reports[0].engineFile.bytes<reports[1].engineFile.bytes,'selected module bytes must actually decrease');
 const metric={version:1,mode:'release',minimalBytes:reports[0].engineFile.bytes,expandedBytes:reports[1].engineFile.bytes,
  deltaBytes:reports[1].engineFile.bytes-reports[0].engineFile.bytes,minimalExports:reports[0].publicExports.length,expandedExports:reports[1].publicExports.length,chromiumCamera:'pass',reports};
 console.log('FC3 '+JSON.stringify({...metric,reports:undefined}));
 if(process.env.COCOS_FC3_EVIDENCE)await writeFile(process.env.COCOS_FC3_EVIDENCE,JSON.stringify(metric));
});
