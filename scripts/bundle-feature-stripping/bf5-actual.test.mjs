import test from 'node:test';import assert from 'node:assert/strict';import {readFile,writeFile,mkdtemp,mkdir,rm,cp} from 'node:fs/promises';import {join,resolve,isAbsolute} from 'node:path';import {tmpdir} from 'node:os';
import {qualifySaved} from './bf4-qualify-cli.mjs';
import {createBinding,sealBinding} from './bf5-binding-cli.mjs';
import {fixtureArchive} from './bf5-fixture.mjs';
import {qualifyBF5} from './bf5-browser.mjs';
const root=process.env.COCOS_BF4_BF3,ts=process.env.COCOS_FEATURE_TYPESCRIPT,chrome=process.env.COCOS_TEST_CHROME;
test('BF5 actual packed ResourcePackage native AssetManager automatic feature admission, three packing modes and refs',{timeout:600000},async t=>{
 assert.ok(root&&ts&&chrome&&[root,ts,chrome].every(isAbsolute),'exact compiled BF3, TS and Chromium required');
 const temp=await mkdtemp(join(tmpdir(),'bf5-actual-'));t.after(()=>rm(temp,{recursive:true,force:true}));const engine=join(temp,'engine'),pin=JSON.parse(await readFile(join(root,'bf3-manifest.json'))).fingerprint;
 const bf4=await qualifySaved(root,pin,ts,null,engine,{sealOnly:true}),manifest=JSON.parse(await readFile(join(engine,'bf4-admission.json')));
 const badDir=join(temp,'bad'),bad=await fixtureArchive(badDir,manifest,'per-bundle',{unknown:true});await assert.rejects(createBinding(engine,bf4.fingerprint,badDir,bad.receiptSha256),/unqualified class cc.RigidBody/);
 const evidence=join(temp,'evidence');await mkdir(evidence);const results=[];
 for(const mode of ['per-bundle','pack-all','custom']){
  const archive=join(temp,'archive-'+mode),p=await fixtureArchive(archive,manifest,mode),bindingDir=join(temp,'binding-'+mode);
  const first=await createBinding(engine,bf4.fingerprint,archive,p.receiptSha256),second=await createBinding(engine,bf4.fingerprint,archive,p.receiptSha256);assert.equal(first.pin,second.pin);assert.equal(first.binding.assets.length,6);
  await assert.rejects(createBinding(engine,'0'.repeat(64),archive,p.receiptSha256),/receipt pin/);
  await assert.rejects(createBinding(engine,bf4.fingerprint,archive,'0'.repeat(64)),/receipt pin/);
  const r=await sealBinding(engine,bf4.fingerprint,archive,p.receiptSha256,bindingDir);assert.equal(r.bindingSha256,first.pin);assert.equal(r.runtimeQualified,false);
  await assert.rejects(sealBinding(engine,bf4.fingerprint,archive,p.receiptSha256,bindingDir),/fresh output/);
  const result=await qualifyBF5({bf4:engine,bf4Receipt:bf4,archive,archivePin:p.receiptSha256,bindingDir,receipt:r,chrome,out:evidence,mode});
  results.push({...result,archived:p.summary,receipt:r});
  await cp(archive,join(evidence,'archive-'+mode),{recursive:true});await cp(bindingDir,join(evidence,'binding-'+mode),{recursive:true});
 }
 await cp(engine,join(evidence,'installed-engine'),{recursive:true});const report={version:1,status:'bf5-native-addressables-qualified-fixture',target:'web-webgl2',runtimeQualified:true,playerBuildQualified:false,nativeQualified:false,bf4Fingerprint:bf4.fingerprint,compiledAbiSha256:manifest.compiledAbiSha256,results};
 await writeFile(join(evidence,'bf5-browser.json'),JSON.stringify(report,null,2));if(process.env.COCOS_BF5_EVIDENCE){const out=resolve(process.env.COCOS_BF5_EVIDENCE);await mkdir(out,{recursive:true});await cp(evidence,join(out,'qualified'),{recursive:true,errorOnExist:true,force:false});}
 console.log('BF5 evidence '+JSON.stringify(results.map(r=>({mode:r.mode,cases:r.cases.map(c=>c.name),archives:r.archived.archives,bytes:r.archived.archiveBytes}))));
});
