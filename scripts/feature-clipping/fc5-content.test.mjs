import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {generateKeyPairSync,createHash} from 'node:crypto';
import {buildPatch,validatePatch,validateInstalled,INSTALLED_ABI,objectPath,patchPath} from '../managed-game/fc5-contract.mjs';
import {openInstalledSession} from '../managed-game/fc5-resource-loader.mjs';
import {signPatch,policy} from './fc5-content-cli.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const bytes=new Map([['base',Buffer.from('base data')],['new',Buffer.from('new signed resource')],['evil',Buffer.from('evil')]]);
const row=(n,content,deps=[])=>({uuid:id(n),source:'assets/'+n+'.txt',bundle:'main',bytes:bytes.get(content).length,sha256:hash(bytes.get(content)),dependencies:deps});
const record=(path,b)=>({path,bytes:b.length,sha256:hash(b)});
const runtime=new Map([['engine/cc.js',Buffer.from('trusted engine fixture')],['fc5-contract.mjs',Buffer.from('trusted contract fixture')],['fc5-resource-loader.mjs',Buffer.from('trusted loader fixture')]]);
const manifest=(enabled=true,extra=false,rows=[row(1,'base')])=>({version:1,abi:INSTALLED_ABI,enabled,profileId:'fc5',cacheKey:'a'.repeat(64),discoveryFingerprint:'b'.repeat(64),
 toolchain:{target:'web-webgl2',architecture:'browser',distribution:'static-web',mode:'release',catalogFingerprint:'c'.repeat(64),mappingSha256:'d'.repeat(64),compilerSourceSha256:'e'.repeat(64),ccConfigSha256:'f'.repeat(64),engineToolVersion:'2.3.16',typescriptVersion:'5.8.3',flags:{DEBUG:false,NATIVE_CODE_BUNDLE_MODE:2}},
 capabilities:{logical:[...(extra?['audio']:[]),'content','core',...(enabled?['remote-content']:[]),'serialization'],compiler:[...(extra?['audio']:[]),'base','gfx-webgl2'],exports:[...(extra?['AudioSource']:[]),'Camera','Node']},
 engine:record('engine/cc.js',runtime.get('engine/cc.js')),loaders:enabled?['fc5-contract.mjs','fc5-resource-loader.mjs'].map(p=>record(p,runtime.get(p))):[],resourceManifestSha256:'1'.repeat(64),resourcePlanSha256:'2'.repeat(64),resources:rows});
const request=(sequence=1,roots=[id(2),id(3)])=>({bundleId:'patch',publisher:'game',channel:'stable',sequence,roots});
const raw=v=>Buffer.from(JSON.stringify(v));
const base=manifest(true,false),candidate=manifest(false,false,[row(1,'base'),row(2,'new',[id(1)]),row(3,'base')]);
const baseSha=hash(raw(base));
test('FC5 exact installed ABI, feature/compiler/export subset, immutable UUID and dependency/object closure',()=>{
 const p=buildPatch(base,baseSha,candidate,hash(raw(candidate)),request());
 assert.equal(p.totalDownloadBytes,bytes.get('new').length);assert.equal(p.reusedBytes,bytes.get('base').length);
 assert.deepEqual(p.baseDependencies,[row(1,'base')]);assert.equal(p.objects.length,2);
 assert.equal(p.objects.filter(x=>x.path===null).length,1);assert.equal(p.assets.length,2);
 assert.throws(()=>buildPatch(base,baseSha,manifest(false,true,candidate.resources),baseSha,request()),/NEW_APP_REQUIRED.*audio/);
 const changed=structuredClone(candidate);changed.toolchain.compilerSourceSha256='0'.repeat(64);assert.throws(()=>buildPatch(base,baseSha,changed,baseSha,request()),/NEW_APP_REQUIRED.*ABI/);
 const wrong=structuredClone(candidate);wrong.resources[0].sha256=hash('different');assert.throws(()=>buildPatch(base,baseSha,wrong,baseSha,request()),/immutable base UUID/);
 const bad=structuredClone(candidate);bad.resources[1].source='assets/module.js';assert.throws(()=>buildPatch(base,baseSha,bad,baseSha,request()),/unsupported data-only/);
 const broken=structuredClone(p);broken.baseDependencies=[];assert.throws(()=>validatePatch(base,baseSha,broken),/missing dependency/);
 assert.throws(()=>buildPatch(manifest(false),baseSha,candidate,baseSha,request()),/NEW_APP_REQUIRED/);
 const dup=structuredClone(base);dup.resources.push(dup.resources[0]);assert.throws(()=>validateInstalled(dup),/duplicate UUID/);
});
test('FC5 signed bytes install atomically; wrong key, tamper, feature upgrade, replay and restart rejected',async t=>{
 const {privateKey,publicKey}=generateKeyPairSync('ed25519'),trusted=policy(publicKey,'game','stable',1);
 const p=buildPatch(base,baseSha,candidate,hash(raw(candidate)),request());
 const second={...p,sequence:2};const badFeature=structuredClone(second);badFeature.required.logical=['audio',...badFeature.required.logical];badFeature.required.compiler=['audio',...badFeature.required.compiler];badFeature.required.exports=['AudioSource',...badFeature.required.exports];
 const tamperedCandidate=manifest(false,false,[row(1,'base'),row(4,'evil')]);
 const tampered=buildPatch(base,baseSha,tamperedCandidate,hash(raw(tamperedCandidate)),request(2,[id(4)]));
 const routes=new Map([['/base/fc5-installed.json',raw(base)],...Array.from(runtime,([path,b])=>['/base/'+path,b]),['/base/'+objectPath(row(1,'base').sha256),bytes.get('base')]]);
 function add(prefix,m,corrupt=false,key=privateKey){const manifest=raw(m);routes.set('/'+prefix+'/manifest.json',manifest);routes.set('/'+prefix+'/signature.json',raw(signPatch(manifest,m,key)));for(const o of m.objects)if(o.path){routes.set('/'+prefix+'/'+o.path,corrupt?Buffer.alloc(o.bytes,1):[...bytes.values()].find(b=>hash(b)===o.sha256));}}
 add('good',p);add('tamper',tampered,true);add('feature',badFeature);add('unknown',second,false,generateKeyPairSync('ed25519').privateKey);add('second',second);
 const server=createServer((req,res)=>{const b=routes.get(req.url);if(!b){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Length':b.length});res.end(b);});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));t.after(()=>{server.closeAllConnections();return new Promise(ok=>server.close(ok));});
 const url='http://127.0.0.1:'+server.address().port+'/',store=new Map(),journal={commit:async(k,v)=>{const old=store.get(k);if(old&&(v.channel!==old.channel||v.sequence<=old.sequence))throw Error('persistent generation replay');store.set(k,v);}};
 const open=()=>openInstalledSession({base:url+'base/',expectedSha256:baseSha,journal,origin:url});
 const s=await open();assert.deepEqual(Buffer.from(await s.read(id(1))),bytes.get('base'));
 await assert.rejects(s.read(id(2)),/unknown resource/);
 assert.equal((await s.install(url+'good/',trusted)).sequence,1);
 assert.deepEqual(Buffer.from(await s.read(id(2))),bytes.get('new'));assert.deepEqual(Buffer.from(await s.read(id(3))),bytes.get('base'));
 const copy=await s.read(id(2));copy[0]=0;assert.deepEqual(Buffer.from(await s.read(id(2))),bytes.get('new'));
 await assert.rejects(s.install(url+'good/',trusted),/replay/);
 await assert.rejects(s.install(url+'tamper/',trusted),/SHA mismatch/);await assert.rejects(s.read(id(4)),/unknown resource/);
 await assert.rejects(s.install(url+'feature/',trusted),/NEW_APP_REQUIRED/);
 await assert.rejects(s.install(url+'unknown/',trusted),/untrusted publisher/);
 assert.equal(s.active().sequence,1);
 const restarted=await open();await assert.rejects(restarted.install(url+'good/',trusted),/persistent generation replay/);assert.equal(restarted.active(),null);
 assert.equal((await restarted.install(url+'second/',trusted)).sequence,2);assert.deepEqual(Buffer.from(await restarted.read(id(2))),bytes.get('new'));
});
