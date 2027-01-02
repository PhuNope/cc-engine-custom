import test from 'node:test';import assert from 'node:assert/strict';import {generateKeyPairSync,createHash,sign} from 'node:crypto';
import {bytes,sha,DOMAIN,authenticate,signaturePayload,validateTransition,validateChangedBytes,trustPolicy} from './ab6-contract.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
test('AB6 Ed25519 binds exact publisher/channel/sequence and manifest bytes',async()=>{
 const {privateKey,publicKey}=generateKeyPairSync('ed25519'),der=publicKey.export({format:'der',type:'spki'}),keyId=hash(der);
 const m=bytes({publisher:'fixture',channel:'stable',sequence:2}),e={version:1,algorithm:'Ed25519',publisher:'fixture',channel:'stable',sequence:2,keyId,manifestSha256:hash(m),manifestBytes:m.length};e.signature=sign(null,signaturePayload(e),privateKey).toString('base64');
 const p={version:1,publisher:'fixture',channel:'stable',minimumSequence:1,keys:[{keyId,spki:der.toString('base64')}]};
 assert.equal((await authenticate(m,bytes(e),p)).manifest.sequence,2);
 await assert.rejects(authenticate(bytes({publisher:'fixture',channel:'stable',sequence:3}),bytes(e),p),/mismatch/);
 await assert.rejects(authenticate(m,bytes(e),{...p,minimumSequence:3}),/mismatch/);await assert.rejects(authenticate(m,bytes(e),{...p,channel:'beta'}));
 await assert.rejects(authenticate(m,bytes({...e,signature:(e.signature[0]==='A'?'B':'A')+e.signature.slice(1)}),p),/verification/);
});
function fixture(){
 const asset={id:'1:',uuid:'1',subasset:null,bundleId:'main',type:'source:text',objectId:'a'.repeat(64),address:'x',labels:[],dependencies:[]};
 const protectedAsset={...asset,id:'2:',uuid:'2',type:'source:scene',objectId:'b'.repeat(64),address:null};
 const base={catalog:{abi:'c'.repeat(64),packageId:'p',generation:1,target:'web-webgl2',mode:'release',packingMode:'pack-all',bundles:[{id:'main',archiveId:'game',dependencies:[]}],archives:[{id:'game',alias:'game.data',bundleIds:['main']}],assets:[asset,protectedAsset]},receipt:{runtime:[{path:'scene.json',objectId:'d'.repeat(64)}],bundlePolicies:[],assets:[{id:'1:',archiveId:'game'},{id:'2:',archiveId:'game'}]},pins:{archives:[{bytes:100}]}};
 const candidate=structuredClone(base);candidate.catalog.generation=2;candidate.catalog.assets[0].objectId='e'.repeat(64);return {base,candidate};
}
test('AB6 delta changes known data only, rejects ABI/downgrade/routes/native changes',()=>{
 const {base,candidate}=fixture();assert.deepEqual(validateTransition(base,base,candidate),['1:']);
 for(const modify of [c=>c.catalog.abi='f'.repeat(64),c=>c.catalog.generation=1,c=>c.catalog.assets[1].objectId='f'.repeat(64),c=>c.catalog.assets[0].address='renamed',c=>c.receipt.runtime[0].objectId='f'.repeat(64),c=>c.receipt.assets[0].archiveId='other']){
  const c=structuredClone(candidate);modify(c);assert.throws(()=>validateTransition(base,base,c));}
});
test('AB6 data allowlist rejects executable signatures, protected type and absent capabilities',()=>{
 const {candidate}=fixture(),manifest={changes:[{id:'1:',path:'assets/level.txt'}]};
 validateChangedBytes(manifest,candidate,new Map([['1:',new TextEncoder().encode('safe')]]),['content']);
 assert.throws(()=>validateChangedBytes(manifest,candidate,new Map([['1:',Uint8Array.of(0,97,115,109,1)]]),['content']),/NEW_APP_REQUIRED/);
 assert.throws(()=>validateChangedBytes({changes:[{id:'1:',path:'assets/game.js'}]},candidate,new Map([['1:',new TextEncoder().encode('safe')]]),['content']));
 const audio=structuredClone(candidate);audio.catalog.assets[0].type='source:audio';assert.throws(()=>validateChangedBytes({changes:[{id:'1:',path:'assets/a.wav'}]},audio,new Map([['1:',Uint8Array.of(1,2,3)]]),['content']),/audio feature removed/);
});
