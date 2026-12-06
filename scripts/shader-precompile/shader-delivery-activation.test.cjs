'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), crypto=require('node:crypto');
const fs=require('node:fs'), path=require('node:path');
const {stripTypeScriptTypes}=require('node:module');
const dir=path.join(__dirname,'../../cocos/asset/asset-manager');
const uris=new Map();
function uri(name){
    if(!uris.has(name)){
        const src=stripTypeScriptTypes(fs.readFileSync(path.join(dir,name+'.ts'),'utf8'),{mode:'transform'})
            .replace(/from ['"]\.\/(shader-delivery-[a-z-]+)['"]/g,(_,dep)=>'from '+JSON.stringify(uri(dep)));
        uris.set(name,'data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
    }
    return uris.get(name);
}
const runtime=Promise.all([import(uri('shader-delivery-activation')),import(uri('shader-delivery-trust')),import(uri('shader-delivery-pipeline-pool'))]);
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'), json=v=>Buffer.from(JSON.stringify(v)), h=c=>c.repeat(64);
function fixture(sequence=7, defect='', onDemand=false){
    const objects=new Map();
    const put=b=>{const bytes=Buffer.isBuffer(b)?b:json(b);const id=sha(bytes);objects.set(id,bytes);return id;};
    const target='linux-vulkan',toolchain=h('a'),groupKey=h('b'),effect={package:'core',id:'effect',sha256:h('c')};
    const pipeline={id:'compute',package:'core',kind:'compute'};
    const request=put({version:1,request:{features:{target},toolchainSha256:toolchain},effectDescriptor:effect,
        artifactManifest:{},sourceManifest:{},pipelineManifest:{version:1,pipelines:[{technique:0,pass:0,pipeline}]}});
    const provenance=put({version:1,requestSha256:request,catalogSha256:h('d'),discoveryFingerprint:h('e'),groupKey:defect==='provenance'?h('f'):groupKey,
        sourceFingerprint:h('1'),mode:'reflected',variants:[{pipelineId:'compute',consumers:[{kind:'retained',package:'core',id:'consumer'}]}]});
    const binary=Buffer.alloc(20);binary.writeUInt32LE(defect==='binary'?0:0x07230203);
    const artifact=put(binary),inputKey=h('2'),sourceKey=h('3');
    const stage={inputKey,compileIdentity:h('4'),role:'compute',sourceEntryPoint:'main',binaryEntryPoint:'main',sourceKey,artifactSha256:artifact,bytes:20};
    const compiled=put({version:1,status:'compiled-stages-exported',target,binaryFormat:'spirv-vulkan1.1',buildQualified:false,runtimeQualified:false,
        toolchainSha256:toolchain,effect,pipelineFingerprint:h('5'),artifacts:[{sha256:artifact,bytes:20}],stages:[stage],
        pipelines:[{key:h('6'),pipelineKey:h('7'),reflectionKey:h('8'),phase:'boot',descriptor:{kind:'compute',stages:{compute:{sourceKey,entryPoint:'main'}}},
            gfx:{bindings:[]},stageRefs:[{role:'compute',inputKey,sourceKey,sourceEntryPoint:'main'}],consumers:[{package:'core',id:'compute',technique:0,pass:0}]}]});
    const wrapper=put({version:1,status:'prepared-shaders-published',target,buildQualified:false,runtimeQualified:false,
        requestSha256:request,preparationSha256:provenance,manifestSha256:compiled});
    const group={groupKey,files:{'request.json':request,'preparation.json':provenance,'prepared-bundle.json':wrapper,
        'compiled/shader-artifacts.json':compiled,['compiled/'+artifact+'.spv']:artifact}};
    const pkg={id:'core',phase:onDemand?'on-demand':'boot',dependencies:[],directGroups:[groupKey],requiredGroups:[groupKey]};
    const payload=Object.fromEntries([...objects].map(([id,b])=>[id,b.length]));
    const packageManifest=put({version:1,status:'shader-package-published',target,toolchainSha256:toolchain,package:pkg,groups:[group],
        objects:payload,uniqueBytes:Object.values(payload).reduce((a,b)=>a+b,0)+(defect==='package'?1:0),runtimeQualified:false});
    const sourceIndexSha256=put({audit:1}),discoverySha256=put({audit:2});
    const manifest=json({version:2,status:'shader-delivery-published',target,toolchainSha256:toolchain,sourceIndexSha256,discoverySha256,
        buildQualified:false,runtimeQualified:false,plan:{packages:[pkg],bootGroups:onDemand?[]:[groupKey]},groups:[group],packageManifests:{core:packageManifest},
        objects:Object.fromEntries([...objects].map(([id,b])=>[id,b.length])),uniqueBytes:[...objects.values()].reduce((n,b)=>n+b.length,0)});
    return {objects,manifest,sequence,toolchain,artifact};
}
const keys=crypto.generateKeyPairSync('ed25519'),keyId=sha(keys.publicKey.export({type:'spki',format:'der'}));
const policy=json({version:1,publisher:'studio',channel:'stable',minimumSequence:1,keys:[{keyId,publicKeyPem:keys.publicKey.export({type:'spki',format:'pem'})}]});
function sign(f){
    const e={version:1,algorithm:'Ed25519',publisher:'studio',channel:'stable',sequence:f.sequence,keyId,manifestSha256:sha(f.manifest),manifestBytes:f.manifest.length};
    e.signature=crypto.sign(null,json(['cocos.shader-delivery.signature.v1',1,'Ed25519',e.publisher,e.channel,e.sequence,keyId,e.manifestSha256,e.manifestBytes]),keys.privateKey).toString('base64');
    return json(e);
}
async function setup(){
    const [{ShaderActivationCoordinator},{WebCryptoDeliveryCrypto}]=await runtime;
    let active=null, fail=false;
    const values=new Map(), source=new Map();
    const store={read:async()=>active&&{sequence:active.sequence,manifestSha256:active.manifestSha256},readActive:async()=>active,
        compareAndSet:async()=>{throw Error('Legacy CAS must not run');},
        commitActive:async(_,expected,next)=>{
            const current=active&&{sequence:active.sequence,manifestSha256:active.manifestSha256};
            if(fail||JSON.stringify(current)!==JSON.stringify(expected))return false;
            active=structuredClone(next);return true;
        }};
    const cache={read:async id=>values.get(id)||null,put:async(id,b)=>values.set(id,new Uint8Array(b))};
    const fetcher={fetch:async o=>source.get(o.sha256)};
    const make=()=>new ShaderActivationCoordinator(new WebCryptoDeliveryCrypto(crypto.webcrypto.subtle),store,cache,fetcher,'game',h('a'),policy);
    const activate=async(f,coordinator=make())=>{for(const [id,b] of f.objects)source.set(id,b);return coordinator.activate(f.manifest,sign(f));};
    return {make,activate,values,active:()=>active,fail:()=>{fail=true;}};
}
test('atomic Boot root activation, restore and rollback rejection',async()=>{
    const s=await setup(),old=fixture(),next=fixture(8);
    assert.equal(await s.make().restore(),null);
    const first=await s.activate(old);
    assert.equal(first.runtimeQualified,false);
    assert.equal(s.active().sequence,7);
    assert.equal((await s.make().restore()).manifestSha256,sha(old.manifest));
    await s.activate(next);
    await assert.rejects(s.activate(old),/rollback/);
    assert.equal(s.active().sequence,8);
    s.values.delete(next.artifact);
    await assert.rejects(s.make().restore(),/staged object/);
    assert.equal(s.active().sequence,8);
});
test('signed but semantically inconsistent package, provenance or binary never advances active root',async()=>{
    const s=await setup();await s.activate(fixture());
    for(const [defect,reason] of [['package',/projection/],['provenance',/Preparation identity/],['binary',/SPIR-V/]]){
        await assert.rejects(s.activate(fixture(8,defect)),reason);
        assert.equal(s.active().sequence,7);
    }
    s.fail();
    await assert.rejects(s.activate(fixture(8)),/Concurrent/);
    assert.equal(s.active().sequence,7);
});

test('on-demand leases are scoped, ref-counted, revocable and stale after root changes',async()=>{
    const s=await setup(),old=fixture(7,'',true),next=fixture(8,'',true),c=s.make();
    await assert.rejects(c.loadPackage('core'),/No active/);
    const boot=await s.activate(old,c);
    assert.equal(boot.objects.length,0);
    assert.equal(s.values.size,0);
    const a=await c.loadPackage('core'),b=await c.loadPackage('core');
    assert.equal(s.active().sequence,7);
    assert.equal(c.referenceCount(old.artifact),2);
    assert.deepEqual(Buffer.from(await c.readPackageObject(a,old.artifact)),old.objects.get(old.artifact));
    await assert.rejects(c.readPackageObject({...a},old.artifact),/Unknown or released/);
    await assert.rejects(c.readPackageObject(a,h('f')),/outside package/);
    assert.equal(c.releasePackage(a),true);
    assert.equal(c.releasePackage(a),false);
    assert.equal(c.referenceCount(old.artifact),1);
    await assert.rejects(c.readPackageObject(a,old.artifact),/released/);
    s.values.set(old.artifact,new Uint8Array(20));
    await assert.rejects(c.readPackageObject(b,old.artifact),/hash mismatch/);
    s.values.set(old.artifact,new Uint8Array(old.objects.get(old.artifact)));
    await s.activate(next,c);
    await assert.rejects(c.readPackageObject(b,old.artifact),/stale active root/);
    assert.equal(c.releasePackage(b),true);
    assert.equal(c.referenceCount(old.artifact),0);
    assert.equal(s.active().sequence,8);
    assert.ok(s.values.has(old.artifact)); // release never deletes persistent cache
    const cancel=new AbortController();cancel.abort();
    await assert.rejects(c.loadPackage('core',cancel.signal),/cancelled/);
});

test('binary pipeline pool shares exact compiled resources and retires only after final release',async()=>{
    const s=await setup(),f=fixture(7,'',true),c=s.make();
    await s.activate(f,c);
    const {ShaderPipelinePool}= (await runtime)[2];
    const created=[],retired=[],submitted=[];
    const pool=new ShaderPipelinePool(c,{create:input=>{
        assert.equal(input.target,'linux-vulkan');
        assert.equal(input.stages[0].entryPoint,'main');
        assert.deepEqual(Buffer.from(input.stages[0].bytes),f.objects.get(f.artifact));
        const resource={id:created.length};created.push(resource);return resource;
    },retire:r=>retired.push(r)});
    const [a,b]=await Promise.all([pool.acquire('core',h('b'),h('6')),pool.acquire('core',h('b'),h('6'))]);
    assert.equal(created.length,1);
    assert.equal(pool.referenceCount(a),2);
    await pool.submit(a,r=>{submitted.push(r);});
    assert.deepEqual(submitted,created);
    assert.equal(await pool.release(a),true);
    assert.equal(await pool.release(a),false);
    assert.equal(retired.length,0);
    assert.equal(pool.referenceCount(b),1);
    await assert.rejects(pool.submit({...b},()=>{}),/Unknown or released/);
    await s.activate(fixture(8,'',true),c);
    await assert.rejects(pool.submit(b,()=>{}),/stale active root/);
    const next=await pool.acquire('core',h('b'),h('6'));
    assert.equal(created.length,2);
    await pool.release(b);
    assert.deepEqual(retired,[created[0]]);
    await pool.close();
    assert.deepEqual(retired,created);
    assert.equal(c.referenceCount(f.artifact),0);
    await pool.close();
    await assert.rejects(pool.acquire('core',h('b'),h('6')),/closed/);
    await assert.rejects(pool.submit(next,()=>{}),/closed/);
});
test('pool rejects out-of-scope and failed factory creation without leaking package leases',async()=>{
    const s=await setup(),f=fixture(7,'',true),c=s.make();
    await s.activate(f,c);
    const {ShaderPipelinePool}=(await runtime)[2];
    let created=0;
    const pool=new ShaderPipelinePool(c,{create:()=>{created++;throw Error('device creation failed');},retire:()=>assert.fail('no resource')});
    await assert.rejects(pool.acquire('core',h('f'),h('6')),/outside package lease/);
    await assert.rejects(pool.acquire('core',h('b'),h('f')),/Unknown compiled/);
    assert.equal(created,0);
    await assert.rejects(pool.acquire('core',h('b'),h('6')),/device creation failed/);
    assert.equal(c.referenceCount(f.artifact),0);
    const abort=new AbortController();abort.abort();
    await assert.rejects(pool.acquire('core',h('b'),h('6'),abort.signal),/cancelled/);
    await pool.close();
});
test('retirement failure closes acquisition gate but releases all remaining resources',async()=>{
    const s=await setup(),f=fixture(7,'',true),c=s.make();
    await s.activate(f,c);
    const {ShaderPipelinePool}=(await runtime)[2];
    let n=0;const retired=[];
    const pool=new ShaderPipelinePool(c,{create:()=>({id:++n}),retire:r=>{retired.push(r.id);if(r.id===1)throw Error('retire failed');}});
    const a=await pool.acquire('core',h('b'),h('6'));
    await s.activate(fixture(8,'',true),c);
    const b=await pool.acquire('core',h('b'),h('6'));
    await assert.rejects(pool.release(a),/retire failed/);
    await assert.rejects(pool.submit(b,()=>{}),/retirement failed/);
    await pool.close();
    assert.deepEqual(retired,[1,2]);
    assert.equal(c.referenceCount(f.artifact),0);
});
