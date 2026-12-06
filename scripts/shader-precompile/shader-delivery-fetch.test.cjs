'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {stripTypeScriptTypes}=require('node:module');
const load=name=>import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(
    fs.readFileSync(path.join(__dirname,'../../cocos/asset/asset-manager',name+'.ts'),'utf8'),{mode:'transform'})).toString('base64'));
const runtime=load('shader-delivery-fetch');
const trust=load('shader-delivery-trust');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const json=v=>Buffer.from(JSON.stringify(v));
function fixture(){
    const objects=new Map();
    const put=s=>{const bytes=Buffer.from(s);const id=sha(bytes);objects.set(id,bytes);return id;};
    const group='a'.repeat(64), toolchain='b'.repeat(64);
    const binary=put('compiled binary');
    const files={'request.json':put('request'),'preparation.json':put('preparation'),
        'prepared-bundle.json':put('bundle'),'compiled/shader-artifacts.json':put('compiled'),['compiled/'+binary+'.spv']:binary};
    const pkg=put('package');
    const manifest={version:2,status:'shader-delivery-published',target:'linux-vulkan',toolchainSha256:toolchain,
        sourceIndexSha256:put('audit index'),discoverySha256:put('audit discovery'),buildQualified:false,runtimeQualified:false,
        plan:{packages:[{id:'core',phase:'boot',dependencies:[],directGroups:[group],requiredGroups:[group]}],bootGroups:[group]},
        groups:[{groupKey:group,files}],packageManifests:{core:pkg},objects:Object.fromEntries([...objects].map(([id,b])=>[id,b.length])),
        uniqueBytes:[...objects.values()].reduce((n,b)=>n+b.length,0)};
    const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
    const keyId=sha(publicKey.export({type:'spki',format:'der'}));
    const policy={version:1,publisher:'studio',channel:'stable',minimumSequence:1,keys:[{keyId,publicKeyPem:publicKey.export({type:'spki',format:'pem'})}]};
    const bytes=json(manifest), envelope={version:1,algorithm:'Ed25519',publisher:'studio',channel:'stable',sequence:7,
        keyId,manifestSha256:sha(bytes),manifestBytes:bytes.length};
    envelope.signature=crypto.sign(null,json(['cocos.shader-delivery.signature.v1',1,'Ed25519','studio','stable',7,keyId,
        envelope.manifestSha256,envelope.manifestBytes]),privateKey).toString('base64');
    return {objects,binary,toolchain,input:{manifest:bytes,signature:json(envelope),trustedPolicy:json(policy),scope:{kind:'boot'}}};
}
async function setup(){
    const f=fixture(),{ShaderDeliveryAdmission,WebCryptoDeliveryCrypto}=await trust,{ShaderDeliveryStager}=await runtime;
    const crypt=new WebCryptoDeliveryCrypto(crypto.webcrypto.subtle);
    let accepted=null;
    const admission=new ShaderDeliveryAdmission(crypt,{read:async()=>accepted,compareAndSet:async(_,__,next)=>{accepted=next;return true;}},'game',f.toolchain);
    const values=new Map(),requests=[];
    const cache={read:async id=>values.get(id)||null,put:async(id,b)=>values.set(id,new Uint8Array(b))};
    const fetcher={fetch:async o=>{requests.push(o.sha256);return f.objects.get(o.sha256);}};
    return {...f,crypt,admission,cache,fetcher,values,requests,accepted:()=>accepted,
        stager:new ShaderDeliveryStager(admission,crypt,cache,fetcher),ShaderDeliveryStager};
}
test('signed scoped staging repairs invalid bytes and reuses warm cache without advancing sequence',async()=>{
    const s=await setup();
    s.values.set(s.binary,new Uint8Array([0]));
    const cold=await s.stager.stage(s.input);
    assert.equal(cold.downloadedObjects,6);
    assert.equal(cold.invalidCacheObjects,1);
    assert.equal(cold.runtimeQualified,false);
    assert.equal(s.accepted(),null);
    const warm=await s.stager.stage(s.input);
    assert.equal(warm.reusedObjects,6);
    assert.equal(warm.downloadedObjects,0);
    assert.equal(s.requests.length,6);
    assert.equal(cold.downloadedBytes,warm.reusedBytes);
});
test('bad signature, corrupted download, cache write failure and cancellation never accept',async()=>{
    const s=await setup();
    const bad={...s.input,signature:Buffer.from('{}')};
    await assert.rejects(s.stager.stage(bad));
    assert.equal(s.requests.length,0);
    const corrupt=new s.ShaderDeliveryStager(s.admission,s.crypt,s.cache,{fetch:async o=>new Uint8Array(o.bytes)});
    await assert.rejects(corrupt.stage(s.input),/hash or size/);
    assert.equal(s.values.size,0);
    const failed=new s.ShaderDeliveryStager(s.admission,s.crypt,{read:async()=>null,put:async()=>{throw Error('quota');}},s.fetcher);
    await assert.rejects(failed.stage(s.input),/quota/);
    const c=new AbortController();
    const cancelled=new s.ShaderDeliveryStager(s.admission,s.crypt,s.cache,{fetch:async o=>{c.abort();return s.objects.get(o.sha256);}});
    await assert.rejects(cancelled.stage(s.input,c.signal),/cancelled/);
    assert.equal(s.values.size,0);
    assert.equal(s.accepted(),null);
});
test('HTTPS fetch enforces fixed origin, status, streaming bounds and cancellation',async()=>{
    const {HttpsShaderObjectFetcher}=await runtime;
    const object={sha256:'a'.repeat(64),bytes:3};
    let called;
    const f=new HttpsShaderObjectFetcher('https://cdn.example/objects/',async(url,opts)=>{
        called={url,opts};return new Response(new Uint8Array([1,2,3]));
    });
    assert.deepEqual([...await f.fetch(object)],[1,2,3]);
    assert.equal(called.url,'https://cdn.example/objects/'+object.sha256);
    assert.equal(called.opts.credentials,'omit');
    assert.equal(called.opts.redirect,'error');
    assert.throws(()=>new HttpsShaderObjectFetcher('http://cdn.example/objects/',fetch));
    for(const response of [new Response('1234'),new Response('12'),new Response('123',{status:404})]){
        const bad=new HttpsShaderObjectFetcher('https://cdn.example/objects/',async()=>response);
        await assert.rejects(bad.fetch(object));
    }
    const c=new AbortController();c.abort();
    await assert.rejects(f.fetch(object,c.signal),/cancelled/);
    const timeout=new HttpsShaderObjectFetcher('https://cdn.example/objects/',async(_,opts)=>new Promise((_,reject)=>{
        opts.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true});
    }),10);
    await assert.rejects(timeout.fetch(object),/aborted/);
});
