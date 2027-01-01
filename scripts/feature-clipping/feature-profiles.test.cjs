'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const {profileCatalog,normalizeProfile,evaluateProfile}=require('./feature-profiles.cjs'),{fullProject}=require('./full-project-discovery.cjs');
const compiler=process.env.COCOS_FEATURE_TYPESCRIPT;if(!compiler||!path.isAbsolute(compiler))throw Error('FC2 pinned TypeScript module required');
const ts=require(compiler),file=(path,data)=>({path,bytes:Buffer.from(typeof data==='string'?data:JSON.stringify(data))});
const make=(changes={})=>({version:1,id:'ui-preview',label:'UI preview',target:'web-webgl2',architecture:'browser',distribution:'static-web',mode:'debug',template:'ui-only',quality:{tier:'medium',renderScalePercent:100,particleBudget:1024,textureBudgetMiB:256},selection:{},...changes});
const scene={root:1,nodes:{1:{components:[{type_id:'cc.Button',enabled:false,props:{}}]}}};
const fixture=()=>[file('assets/Main.scene',scene),file('settings/feature-preserve.json',{version:1,preserve:['serialized-event-content'],enable:['audio']})];
const discovery=(files=fixture(),target='web-webgl2')=>fullProject({files,target},ts);
test('Engine catalog, exact profile schema, separate target/quality candidates',()=>{
 const c=profileCatalog();assert.equal(c.buildQualified,false);assert.ok(c.targets.every(t=>t.qualification==='not-qualified'));
 assert.ok(c.features.find(x=>x.id==='core').mandatory);assert.ok(c.templates.find(x=>x.id==='vfx-compute').enable.includes('vfx-graph'));
 const p=normalizeProfile(make());assert.deepEqual(p,make());
 for(const bad of [make({architecture:'x64'}),make({distribution:'play-store'}),make({target:'ios-metal',architecture:'arm64-simulator',distribution:'app-store'}),make({id:'../bad'}),make({quality:{...p.quality,renderScalePercent:0}}),make({selection:{invented:'enable'}}),make({selection:{audio:'auto'}}),make({buildQualified:true})])assert.throws(()=>normalizeProfile(bad),/Invalid|unavailable/);
 assert.doesNotThrow(()=>normalizeProfile(make({target:'android-vulkan',architecture:'arm64',distribution:'play-store'})));
});
test('required, template, global enable, preservation and deterministic advisory rows',()=>{
 const d=discovery(),p=make({selection:{'physics-3d':'disable','renderer-2d':'enable','serialized-events':'preserve'}});
 const r=evaluateProfile(p,d,{enable:['audio']});assert.equal(r.buildQualified,false);assert.equal(r.conflict,null);
 for(const f of ['core','serialization','content','ui','input-ui','serialized-events','serialized-event-content','remote-content','audio','renderer-2d'])assert.ok(r.plan.included.includes(f),f);
 const row=id=>r.rows.find(x=>x.id===id);
 assert.equal(row('core').state,'mandatory');assert.equal(row('serialized-events').state,'preserved');assert.equal(row('physics-3d').state,'disabled');assert.equal(row('particle-gpu').state,'unsupported');
 assert.ok(row('remote-content').reasons.some(x=>x.chain[0]==='serialized-event-content'));assert.ok(row('serialized-events').witnessCount>0);
 assert.equal(r.cacheKey,evaluateProfile(p,d,{enable:['audio']},r.cacheKey).cacheKey);
 for(const edited of [{mode:'release'},{quality:{...p.quality,renderScalePercent:90}},{selection:{...p.selection,audio:'preserve'}},{label:'Different'}])assert.throws(()=>evaluateProfile({...p,...edited},d,{enable:['audio']},r.cacheKey),/stale/);
 const changed=discovery([...fixture(),file('assets/New.png','new')]);assert.throws(()=>evaluateProfile(p,changed,{enable:['audio']},r.cacheKey),/stale/);
 assert.throws(()=>evaluateProfile(p,{...d,buildQualified:true}),/requires/);
 assert.throws(()=>evaluateProfile(p,{...d,required:[]}),/fingerprint/);
});
test('all conflicts, no silent fallback or candidate-only clipping',()=>{
 const d=discovery();
 let r=evaluateProfile(make({template:'vfx-compute',selection:{'input-ui':'disable','core':'disable'}}),d,{enable:['audio']});
 assert.equal(r.plan,null);assert.ok(r.conflicts.some(c=>/compute/.test(c.message)));assert.ok(r.conflicts.some(c=>/Disabled required feature/.test(c.message)));assert.ok(r.rows.every(r=>r.included===null));
 r=evaluateProfile(make({selection:{'serialized-event-content':'disable'}}),d,{enable:['audio']});assert.equal(r.plan,null);assert.match(r.conflict,/Disabled required feature/);
 const mobile=discovery(fixture(),'android-gles3');r=evaluateProfile(make({target:'android-gles3',architecture:'arm64',distribution:'play-store',template:'custom',selection:{'gameplay-update':'preserve'}}),mobile);
 assert.equal(r.plan,null);assert.ok(r.conflicts.some(c=>/remote-code/.test(c.message)));
 const windows=discovery(fixture(),'windows-vulkan');r=evaluateProfile(make({target:'windows-vulkan',architecture:'x64',distribution:'store',template:'custom',selection:{'gameplay-update':'enable'}}),windows);assert.equal(r.plan,null);assert.match(r.conflict,/Distribution store/);
});
test('real FC2 project CLI read-only and exact snapshot verification',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fc2-root-'));const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'fc2-request-'));
 try{
  for(const f of fixture()){const p=path.join(root,f.path);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,f.bytes);}
  const profilePath=path.join(scratch,'request.json');fs.writeFileSync(profilePath,JSON.stringify(make()));
  const cli=path.join(__dirname,'plan-project-cli.mjs'),run=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',maxBuffer:2*1024*1024,timeout:60000});
  const c=run('--catalog');assert.equal(c.status,0,c.stderr);assert.equal(JSON.parse(c.stdout).fingerprint,profileCatalog().fingerprint);
  const a=run('--profile',root,compiler,profilePath);assert.equal(a.status,0,a.stderr);
  const report=JSON.parse(a.stdout);assert.ok(report.plan.included.includes('serialized-event-content'));assert.ok(report.plan.included.includes('audio'));
  const b=run('--profile',root,compiler,profilePath,report.cacheKey);assert.equal(b.status,0,b.stderr);assert.equal(b.stdout,a.stdout);
  if(process.env.COCOS_FC2_EVIDENCE){fs.writeFileSync(process.env.COCOS_FC2_EVIDENCE, a.stdout);fs.writeFileSync(process.env.COCOS_FC2_EVIDENCE+'.catalog.json',c.stdout);}
  for(const f of fixture())assert.deepEqual(fs.readFileSync(path.join(root,f.path)),f.bytes);
  assert.ok(!fs.existsSync(path.join(root,'build')));assert.ok(!fs.existsSync(path.join(root,'settings/feature-build-profiles.json')));
  fs.writeFileSync(path.join(root,'assets/Main.scene'),JSON.stringify({...scene,extra:'changed'}));
  const stale=run('--profile',root,compiler,profilePath,report.cacheKey);assert.notEqual(stale.status,0);assert.match(stale.stderr,/stale/);
 }finally{fs.rmSync(root,{recursive:true,force:true});fs.rmSync(scratch,{recursive:true,force:true});}
});
