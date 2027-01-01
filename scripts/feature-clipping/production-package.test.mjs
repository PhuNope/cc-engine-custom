import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,copyFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {generateKeyPairSync} from 'node:crypto';
import {hash,digest,mapping,HOST_FEATURES} from './physical-selection.mjs';
import {localProfile,platformMatrix,publishPackage,verifyPackage,promoteStaged} from './production-package.mjs';
const row=(path,b)=>({path,bytes:b.length,sha256:hash(b)}),sha='a'.repeat(64);
const uuid='00000000-0000-4000-8000-000000000001';
async function fixture(root,opts={}){
 await mkdir(root);
 const data=Buffer.from(opts.scene??'synthetic scene');
 const map=new Map(Object.entries({'index.html':'<html>fixture</html>','game-entry.mjs':'fixture','config.json':'{}','scene.json':data,'engine/cc.js':'export const Node=1;','export-server.mjs':'fixture','run-web.cmd':'fixture','types/cc.d.ts':'fixture','types/engine-types.json':'{}','types/unpack.mjs':'fixture'}).map(([p,b])=>[p,Buffer.from(b)]));
 const physical={version:1,status:'compiled-selected-webgl2',scope:'managed-camera-webgl2',buildQualified:false,profileId:'profile',cacheKey:sha,discoveryFingerprint:sha,compilerSourceSha256:sha,catalogFingerprint:sha,ccConfigSha256:sha,mappingSha256:digest(mapping),engineToolVersion:'2.3.16',typescriptVersion:'5.8.3',target:'web-webgl2',architecture:'browser',distribution:'static-web',mode:'release',compress:true,flags:{DEBUG:false,NATIVE_CODE_BUNDLE_MODE:2},remoteContent:false,fullBaseline:false,requested:['content','core','serialization'],features:[...HOST_FEATURES].sort(),publicExports:['Node'],strictConsumerDiagnostics:0,engineFile:row('engine/cc.js',map.get('engine/cc.js')),typedFiles:['types/cc.d.ts','types/engine-types.json','types/unpack.mjs'].map(p=>row(p,map.get(p))),...opts.physical};
 const physicalRaw=Buffer.from(JSON.stringify({...physical,fingerprint:digest(physical)}));map.set('fc3-receipt.json',physicalRaw);
 const object='resources/shared/'+hash(data)+'.bin';map.set(object,data);
 const asset={path:'assets/Main.scene',uuid,bundle:'main',bytes:data.length,sha256:hash(data),decision:'keep',artifact:object,dependencies:[]};
 const body={version:1,status:'physical-resource-plan',target:'web-webgl2',profileId:'profile',cacheKey:sha,scene:'assets/Main.scene',packs:[],conservative:false,rows:[asset],summary:{sourceBytes:data.length,retainedBytes:data.length,physicalBytes:data.length,prunedBytes:0,deduplicatedBytes:0,sourceCount:1,retainedCount:1,objectCount:1}};
 const plan={...body,fingerprint:digest(body)},planRaw=Buffer.from(JSON.stringify(plan)),aliases=Buffer.from(JSON.stringify([{uuid,url:'db://assets/Main.scene',bundle:'main',path:object,bytes:data.length,sha256:hash(data)}]));
 map.set('fc4-plan.json',planRaw);map.set('resource-manifest.json',aliases);
 const installed={version:1,abi:'cocos-fc5-installed-v1',enabled:false,profileId:physical.profileId,cacheKey:physical.cacheKey,discoveryFingerprint:physical.discoveryFingerprint,
  toolchain:Object.fromEntries(['target','architecture','distribution','mode','catalogFingerprint','mappingSha256','compilerSourceSha256','ccConfigSha256','engineToolVersion','typescriptVersion','flags'].map(k=>[k,physical[k]])),
  capabilities:{logical:physical.requested,compiler:physical.features,exports:physical.publicExports},engine:physical.engineFile,loaders:[],resourceManifestSha256:hash(aliases),resourcePlanSha256:hash(planRaw),resources:[{uuid,source:asset.path,bundle:asset.bundle,bytes:asset.bytes,sha256:asset.sha256,dependencies:[]}]};
 map.set('fc5-installed.json',Buffer.from(JSON.stringify(installed)));
 map.set('fc6-context.json',Buffer.from(JSON.stringify({kind:'clipped',target:'webgl2',mode:'Release',sourceSha256:sha,sceneUrl:'db://assets/Main.scene',compiler:{compilerSourceSha256:sha}})));
 for(const [name,b] of Object.entries(opts.extra??{}))map.set(name,Buffer.from(b));
 for(const [p,b] of map){await mkdir(dirname(join(root,p)),{recursive:true});await writeFile(join(root,p),b);}
 const files=[...map].sort(([a],[b])=>a<b?-1:1).map(([p,b])=>row(p,b)),receipt=Buffer.from(JSON.stringify({version:1,target:'webgl2',feature_profile:{profile_id:'profile',cache_key:sha},preset:{id:'release',mode:'Release',size:{fullBaseline:false},...opts.preset},scene_url:'db://assets/Main.scene',source_sha256:sha,settings_sha256:sha,files,total_bytes:files.reduce((n,f)=>n+f.bytes,0)}));
 await writeFile(join(root,'export-receipt.json'),receipt);return hash(receipt);
}
async function work(t){const dir=await mkdtemp(join(tmpdir(),'fc8-'));t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100}));return dir;}
test('FC8 engine-owned SDK matrix has eight targets, no fabricated device pass',async()=>{
 const report=await platformMatrix();assert.equal(report.targets.length,8);assert.equal(new Set(report.targets.map(t=>t.target)).size,8);
 assert.ok(report.targets.every(t=>t.device==='not-qualified'&&t.sdk.length>0));
 assert.deepEqual(report.targets.filter(t=>t.packager.startsWith('local')).map(t=>t.target),['web-webgl2']);
});
test('FC8 exact pinned candidate, staged replacement, stale source leaves old package',async t=>{
 const dir=await work(t),a=join(dir,'source'),b=join(dir,'new'),out=join(dir,'release'),profile=localProfile('release');
 const first=await fixture(a),next=await fixture(b,{scene:'changed scene'});
 const p=await publishPackage(a,out,profile,first);
 assert.equal(p.manifest.receiptSha256,first);assert.equal(p.manifest.qualification.device,'not-qualified');assert.equal(p.manifest.qualification.deployment,'not-authorized');
 assert.deepEqual(await verifyPackage(out,{expectedManifest:p.manifestSha256}),p);
 await assert.rejects(publishPackage(b,out,profile,first),/receipt changed/i);
 assert.deepEqual(await verifyPackage(out,{expectedManifest:p.manifestSha256}),p);
 const second=await publishPackage(b,out,profile,next);assert.notEqual(second.manifestSha256,p.manifestSha256);
 await assert.rejects(verifyPackage(out,{expectedManifest:p.manifestSha256}),/pin mismatch/);
 assert.deepEqual(await verifyPackage(out,{expectedManifest:second.manifestSha256}),second);
 await writeFile(join(b,'engine/cc.js'),'corrupt');await assert.rejects(publishPackage(b,out,profile,next),/receipt mismatch/);
 assert.deepEqual(await verifyPackage(out,{expectedManifest:second.manifestSha256}),second);
});
test('FC8 optional signed envelope verifies independent public-key pin, rejects downgrade and tampering',async t=>{
 const dir=await work(t),a=join(dir,'source'),out=join(dir,'release'),pin=await fixture(a),profile=localProfile('release','ed25519');
 const {privateKey}=generateKeyPairSync('ed25519');
 const p=await publishPackage(a,out,profile,pin,{privateKey});
 const signer=p.manifest.signerSha256;assert.match(signer,/^[a-f0-9]{64}$/);
 await assert.rejects(verifyPackage(out,{expectedManifest:p.manifestSha256}),/public-key pin/);
 await assert.rejects(verifyPackage(out,{expectedManifest:p.manifestSha256,expectedSigner:sha}),/public-key pin/);
 assert.deepEqual(await verifyPackage(out,{expectedManifest:p.manifestSha256,expectedSigner:signer}),p);
 await assert.rejects(publishPackage(a,out,localProfile('release'),pin),/profile\/signer/);
 await assert.rejects(publishPackage(a,out,profile,pin,{privateKey:generateKeyPairSync('ed25519').privateKey}),/profile\/signer/);
 const file=join(out,'signature.json'),s=JSON.parse(await readFile(file));s.signature=Buffer.alloc(64).toString('base64');await writeFile(file,JSON.stringify(s));
 await assert.rejects(verifyPackage(out,{expectedManifest:p.manifestSha256,expectedSigner:signer}),/signature verification/);
});
test('FC8 production policy rejects debug, native, baseline, unsupported demands and unsealed artifact',async t=>{
 const dir=await work(t),profile=localProfile('release'),out=join(dir,'release');
 for(const [i,opts,pattern] of [[0,{preset:{mode:'Debug'}},/clipped Release/],[1,{preset:{size:{fullBaseline:true}}},/full baseline/],
 [2,{physical:{flags:{DEBUG:true,NATIVE_CODE_BUNDLE_MODE:2}}},/Release mismatch/],[3,{physical:{requested:['content','core','serialization','gameplay-update']}},/unqualified logical/],
 [4,{extra:{'game-entry.mjs.map':'debugger'}},/debug\/legacy/],[5,{physical:{requested:['core']}},/dependency closure/]]){
  const source=join(dir,'source'+i),pin=await fixture(source,opts);await assert.rejects(publishPackage(source,out,profile,pin),pattern);
 }
 const source=join(dir,'good'),pin=await fixture(source);
 for(const p of [{...profile,target:'android-vulkan'},{...profile,distribution:'development'},{...profile,mode:'debug'},{...profile,architecture:'x64'}])await assert.rejects(publishPackage(source,out,p,pin),/not admitted/);
 await mkdir(out);await writeFile(join(out,'user-data'),'keep');
 await assert.rejects(publishPackage(source,out,profile,pin));assert.equal(await readFile(join(out,'user-data'),'utf8'),'keep');
 await rm(out,{recursive:true});await mkdir(join(dir,'.release.fc8-publish'));await writeFile(join(dir,'.release.fc8-publish','recovery'),'old');
 await assert.rejects(publishPackage(source,out,profile,pin));assert.equal(await readFile(join(dir,'.release.fc8-publish','recovery'),'utf8'),'old');
});

test('FC8 actual directory promotion restores previous after failed rename or final readback',async t=>{
 const dir=await work(t),dest=join(dir,'published'),stage=join(dir,'stage'),previous=join(dir,'previous'),failed=join(dir,'failed');
 await mkdir(dest);await writeFile(join(dest,'value'),'old');
 let retain=false;
 const args={dest,stage,previous,failed,exists:true},retention=v=>{retain=v;};
 await assert.rejects(promoteStaged(args,async()=>assert.fail('missing stage cannot be verified'),retention));
 assert.equal(retain,false);assert.equal(await readFile(join(dest,'value'),'utf8'),'old');
 await mkdir(stage);await writeFile(join(stage,'value'),'new');
 await assert.rejects(promoteStaged(args,async()=>{assert.equal(await readFile(join(dest,'value'),'utf8'),'new');throw Error('readback rejected');},retention),/readback rejected/);
 assert.equal(retain,false);assert.equal(await readFile(join(dest,'value'),'utf8'),'old');assert.equal(await readFile(join(failed,'value'),'utf8'),'new');
});
