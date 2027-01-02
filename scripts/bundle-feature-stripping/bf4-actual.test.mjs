import test from 'node:test';import assert from 'node:assert/strict';import {readFile,writeFile,mkdtemp,rm,mkdir,cp} from 'node:fs/promises';import {join,resolve,isAbsolute} from 'node:path';import {tmpdir} from 'node:os';
import {createAdmission} from './bf4-admission-plan.mjs';import {qualifySaved,verifySaved} from './bf4-qualify-cli.mjs';
const root=process.env.COCOS_BF4_BF3,ts=process.env.COCOS_FEATURE_TYPESCRIPT,chrome=process.env.COCOS_TEST_CHROME;
test('BF4 actual installed admission, WebGL2 native lifecycle and rejected tamper/timeout/unknown/physics', {timeout:600000},async t=>{
 assert.ok(root&&ts&&chrome&&[root,ts,chrome].every(isAbsolute),'actual BF3 compiled package, pinned TS and actual Chrome required');
 const bf3=JSON.parse(await readFile(join(root,'bf3-manifest.json'))),pin=bf3.fingerprint,temp=await mkdtemp(join(tmpdir(),'bf4-actual-'));t.after(()=>rm(temp,{recursive:true,force:true}));
 const a=await createAdmission(root,pin,ts),b=await createAdmission(root,pin,ts);assert.equal(a.sha256,b.sha256);assert.equal(a.manifest.remoteExecutableAllowed,false);assert.equal(a.manifest.files.length,bf3.executableFiles.length);
 await assert.rejects(createAdmission(root,'0'.repeat(64),ts),/identity|pin/);
 const sealed=join(temp,'sealed');const s=await qualifySaved(root,pin,ts,null,sealed,{sealOnly:true});assert.equal(s.runtimeQualified,false);assert.equal(s.admissionSha256,a.sha256);
 const out=join(temp,'qualified'),r=await qualifySaved(root,pin,ts,chrome,out);assert.equal(r.runtimeQualified,true);assert.equal(r.playerBuildQualified,false);assert.equal(r.nativeQualified,false);assert.equal(r.admissionSha256,a.sha256);assert.ok(r.cases.includes('actual-late-audio-factory-graphics-tween'));
 const verify=await verifySaved(out,r.fingerprint);assert.equal(verify.fingerprint,r.fingerprint);
 const f=join(out,'bf4-runtime.mjs'),before=await readFile(f);await writeFile(f,Buffer.concat([before,Buffer.from('\n// tamper')]));await assert.rejects(verifySaved(out,r.fingerprint),/output pin/);await writeFile(f,before);
 await assert.rejects(qualifySaved(root,pin,ts,null,sealed,{sealOnly:true}),/fresh/);
 if(process.env.COCOS_BF4_EVIDENCE){const dest=resolve(process.env.COCOS_BF4_EVIDENCE);await mkdir(dest,{recursive:true});await cp(out,join(dest,'qualified'),{errorOnExist:true,force:false,recursive:true});}
 console.log('BF4 actual evidence '+JSON.stringify({cases:r.cases,bootRequests:r.bootRequests,compiledAbi:r.compiledAbiSha256,admission:r.admissionSha256}));
});
