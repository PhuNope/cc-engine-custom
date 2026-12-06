'use strict';
// Cross-repo CI bridge: accepts real Editor-exported delivery plus its
// independently returned digest and pinned Editor host signer. Test only.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {stripTypeScriptTypes}=require('node:module');
const {spawnSync}=require('node:child_process');
const os=require('node:os');
const dir=path.join(__dirname,'../../cocos/asset/asset-manager');
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const uris=new Map();
function uri(name){
    if(!uris.has(name)){
        const src=stripTypeScriptTypes(fs.readFileSync(path.join(dir,name+'.ts'),'utf8'),{mode:'transform'})
            .replace(/from ['"]\.\/(shader-delivery-[a-z]+)['"]/g,(_,dep)=>'from '+JSON.stringify(uri(dep)));
        uris.set(name,'data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
    }
    return uris.get(name);
}
// Fixture-only process bridge. Native create/dispatch/fence/destruction
// occur inside a short-lived isolated Vulkan process, NOT on the game's
// device. The pool's resource here is a detached projected request.
async function executeComputeFixture(coordinator,manifest,probe){
    assert.ok(path.isAbsolute(probe)&&fs.statSync(probe).isFile(),'Explicit native probe required');
    const {ShaderPipelinePool}=await import(uri('shader-delivery-pipeline-pool'));
    const factorySource=fs.readFileSync(path.join(dir,'../../gfx/base/vulkan-binary-pipeline-factory.ts'),'utf8');
    const {VulkanBinaryComputeFactory}=await import('data:text/javascript;base64,'+
        Buffer.from(stripTypeScriptTypes(factorySource,{mode:'transform'})).toString('base64'));
    const work=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-signed-vulkan-'));
    let created=0,retired=0,dispatches=0,verifiedValues=0;
    const artifacts=new Set(),groups=new Set();
    const resources=new Set();
    const bridge={
        createComputePipeline(request){
            assert.equal(request.binding,1);
            assert.equal(request.minBytes,128);
            assert.deepEqual(request.workgroup,[8,4,1]);
            const resource={request};
            resources.add(resource);created++;
            return resource;
        },
        retireComputePipeline(resource){
            assert.ok(resources.delete(resource),'Retirement must occur once');
            retired++;
        }
    };
    const pool=new ShaderPipelinePool(coordinator,new VulkanBinaryComputeFactory(bridge));
    try{
        // The Editor fixture is on-demand-only. Walk the signed scope and
        // execute all its distinct group/pipeline entries, not arbitrary files.
        assert.equal(manifest.plan.bootGroups.length,0);
        for(const p of manifest.plan.packages){
            const packageLease=await coordinator.loadPackage(p.id);
            try{
                for(const key of packageLease.groups){
                    if(groups.has(key))continue;
                    const g=manifest.groups.find(g=>g.groupKey===key);
                    assert.ok(g);
                    const compiledBytes=await coordinator.readPackageObject(packageLease,g.files['compiled/shader-artifacts.json']);
                    const compiled=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(compiledBytes));
                    for(const pipeline of compiled.pipelines){
                        assert.equal(pipeline.descriptor.kind,'compute');
                        assert.equal(pipeline.stageRefs.length,1);
                        const stage=compiled.stages.find(s=>s.inputKey===pipeline.stageRefs[0].inputKey);
                        assert.ok(stage);
                        const expected=stage.artifactSha256;
                        const before=created;
                        const a=await pool.acquire(p.id,key,pipeline.key);
                        const b=await pool.acquire(p.id,key,pipeline.key);
                        assert.equal(created,before+1,'Identical verified pipeline must share one projected request');
                        assert.equal(pool.referenceCount(a),2);
                        await pool.submit(a,resource=>{
                            assert.ok(resources.has(resource));
                            const words=resource.request.words;
                            const bytes=Buffer.alloc(words.length*4);
                            for(let i=0;i<words.length;i++)bytes.writeUInt32LE(words[i],i*4);
                            assert.equal(hash(bytes),expected,'Native import bytes differ from signed compiled artifact');
                            const file=path.join(work,'stage.spv');
                            fs.writeFileSync(file,bytes,{flag:'wx',mode:0o600});
                            try{
                                const run=spawnSync(probe,[file],{encoding:'utf8',timeout:20000,maxBuffer:1024*1024});
                                assert.equal(run.status,0,String(run.error||'')+' '+run.stderr);
                                const result=JSON.parse(run.stdout);
                                assert.deepEqual(result,{status:'vulkan-compute-readback-verified',values:32});
                                verifiedValues+=result.values;dispatches++;artifacts.add(expected);
                            }finally{fs.unlinkSync(file);}
                        });
                        const priorRetired=retired;
                        assert.ok(await pool.release(a));
                        assert.equal(retired,priorRetired);
                        assert.equal(pool.referenceCount(b),1);
                        assert.ok(await pool.release(b));
                        assert.equal(retired,priorRetired+1);
                        await assert.rejects(pool.submit(a,()=>assert.fail('Released resource submitted')),/Unknown or released/);
                    }
                    groups.add(key);
                }
            }finally{assert.ok(coordinator.releasePackage(packageLease));}
        }
        assert.equal(groups.size,manifest.groups.length);
        assert.ok(dispatches>0);
        assert.equal(resources.size,0);
        assert.equal(created,retired);
        for(const id of artifacts)assert.equal(coordinator.referenceCount(id),0);
        return {groups:groups.size,dispatches,uniqueBinaries:artifacts.size,verifiedValues,created,retired,backend:'vulkan-lavapipe-ci-probe'};
    }finally{
        try{await pool.close();}finally{fs.rmSync(work,{recursive:true,force:true});}
    }
}

async function main(){
    const args=process.argv.slice(2);
    assert.ok(args.length===3||args.length===4,'Usage: verify-editor-delivery <dir> <digest> <signer> [compute-probe]');
    const [delivery,digest,signerPath,probe]=args;
    assert.ok(path.isAbsolute(delivery)&&path.isAbsolute(signerPath)&&/^[a-f0-9]{64}$/.test(digest));
    const {signDelivery,publicKeyId}=require(signerPath);
    const bytes=fs.readFileSync(path.join(delivery,'shader-delivery.json'));
    const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
    const keyId=publicKeyId(publicKey);
    const envelope=signDelivery(bytes,digest,privateKey.export({type:'pkcs8',format:'pem'}),'ci-publisher','stable',1);
    const policy=Buffer.from(JSON.stringify({version:1,publisher:'ci-publisher',channel:'stable',minimumSequence:1,
        keys:[{keyId,publicKeyPem:publicKey.export({type:'spki',format:'pem'})}]}));
    const manifest=JSON.parse(bytes);
    const {ShaderActivationCoordinator}=await import(uri('shader-delivery-activation'));
    const {WebCryptoDeliveryCrypto}=await import(uri('shader-delivery-trust'));
    let active=null;
    const cache=new Map(),requests=[];
    const store={read:async()=>active&&{sequence:active.sequence,manifestSha256:active.manifestSha256},readActive:async()=>active,
        compareAndSet:async()=>{throw Error('Unexpected sequence-only write');},
        commitActive:async(_,before,next)=>{
            if(JSON.stringify(before)!==JSON.stringify(active&&{sequence:active.sequence,manifestSha256:active.manifestSha256}))return false;
            active=structuredClone(next);return true;
        }};
    const cachePort={read:async id=>cache.get(id)||null,put:async(id,b)=>cache.set(id,new Uint8Array(b))};
    const fetcher={fetch:async o=>{assert.match(o.sha256,/^[a-f0-9]{64}$/);requests.push(o.sha256);return fs.readFileSync(path.join(delivery,'objects',o.sha256));}};
    const coordinator=new ShaderActivationCoordinator(new WebCryptoDeliveryCrypto(crypto.webcrypto.subtle),store,cachePort,fetcher,'integration',manifest.toolchainSha256,policy);
    const root=await coordinator.activate(bytes,Buffer.from(JSON.stringify(envelope)));
    assert.equal(root.manifestSha256,digest);assert.equal(root.runtimeQualified,false);
    assert.equal((await coordinator.restore()).manifestSha256,digest);
    let packages=0;
    for(const p of manifest.plan.packages){
        const a=await coordinator.loadPackage(p.id), before=requests.length;
        const b=await coordinator.loadPackage(p.id);
        assert.equal(requests.length,before,'Warm lease should not fetch again');
        const packageHash=manifest.packageManifests[p.id];
        assert.equal(coordinator.referenceCount(packageHash),2);
        await coordinator.readPackageObject(a,packageHash);
        assert.ok(coordinator.releasePackage(a)&&coordinator.releasePackage(b));
        assert.equal(coordinator.referenceCount(packageHash),0);
        packages++;
    }
    assert.equal(active.sequence,1);
    assert.ok(packages>0);
    assert.ok(!requests.includes(manifest.sourceIndexSha256)&&!requests.includes(manifest.discoverySha256));
    const nativeCompute=probe?await executeComputeFixture(coordinator,manifest,probe):null;
    assert.equal(active.sequence,1);
    assert.ok(!requests.includes(manifest.sourceIndexSha256)&&!requests.includes(manifest.discoverySha256));
    console.log(JSON.stringify({status:'editor-delivery-runtime-verified',manifestSha256:digest,packages,objects:cache.size,nativeCompute,runtimeQualified:false}));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
