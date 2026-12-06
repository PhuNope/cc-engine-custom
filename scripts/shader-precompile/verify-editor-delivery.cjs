'use strict';
// Cross-repo CI bridge: accepts real Editor-exported delivery plus its
// independently returned digest and pinned Editor host signer. Test only.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {stripTypeScriptTypes}=require('node:module');
const dir=path.join(__dirname,'../../cocos/asset/asset-manager');
const uris=new Map();
function uri(name){
    if(!uris.has(name)){
        const src=stripTypeScriptTypes(fs.readFileSync(path.join(dir,name+'.ts'),'utf8'),{mode:'transform'})
            .replace(/from ['"]\.\/(shader-delivery-[a-z]+)['"]/g,(_,dep)=>'from '+JSON.stringify(uri(dep)));
        uris.set(name,'data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
    }
    return uris.get(name);
}
async function main(){
    const [delivery,digest,signerPath]=process.argv.slice(2);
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
    console.log(JSON.stringify({status:'editor-delivery-runtime-verified',manifestSha256:digest,packages,objects:cache.size,runtimeQualified:false}));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
