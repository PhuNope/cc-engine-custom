'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {stripTypeScriptTypes}=require('node:module');
const source=fs.readFileSync(path.join(__dirname,'../../cocos/asset/asset-manager/shader-delivery-trust.ts'),'utf8');
const runtime=import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'transform'})).toString('base64'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const json=v=>Buffer.from(JSON.stringify(v));
const h=n=>n.repeat(64);
function fixture(){
    const keys=crypto.generateKeyPairSync('ed25519');
    const keyId=sha(keys.publicKey.export({type:'spki',format:'der'}));
    const policy={version:1,publisher:'studio',channel:'stable',minimumSequence:5,
        keys:[{keyId,publicKeyPem:keys.publicKey.export({type:'spki',format:'pem'})}]};
    const group=(key,binary)=>({groupKey:h(key),files:{'request.json':h('1'),'preparation.json':h('2'),
        'prepared-bundle.json':h('3'),'compiled/shader-artifacts.json':h('4'),['compiled/'+h(binary)+'.spv']:h(binary)}});
    const manifest={version:2,status:'shader-delivery-published',target:'linux-vulkan',toolchainSha256:h('a'),
        sourceIndexSha256:h('5'),discoverySha256:h('6'),buildQualified:false,runtimeQualified:false,
        plan:{packages:[{id:'core',phase:'boot',dependencies:[],directGroups:[h('b')],requiredGroups:[h('b')]},
            {id:'dlc',phase:'on-demand',dependencies:['core'],directGroups:[h('c')],requiredGroups:[h('b'),h('c')]}],bootGroups:[h('b')]},
        groups:[group('b','7'),group('c','8')],packageManifests:{core:h('9'),dlc:h('d')},
        objects:Object.fromEntries(['1','2','3','4','5','6','7','8','9','d'].map(n=>[h(n),10])),uniqueBytes:100};
    function input(m=manifest,sequence=7,scope={kind:'boot'}){
        const bytes=json(m);
        const e={version:1,algorithm:'Ed25519',publisher:'studio',channel:'stable',sequence,keyId,
            manifestSha256:sha(bytes),manifestBytes:bytes.length};
        // Exact Editor SP3e.1 wire contract; actual Ed25519, no mock crypto.
        const payload=json(['cocos.shader-delivery.signature.v1',1,'Ed25519',e.publisher,e.channel,e.sequence,e.keyId,e.manifestSha256,e.manifestBytes]);
        e.signature=crypto.sign(null,payload,keys.privateKey).toString('base64');
        return {manifest:bytes,signature:json(e),trustedPolicy:json(policy),scope};
    }
    return {manifest,input,policy};
}
function store(){
    const state=new Map();
    return {state,async read(k){return state.get(k)||null;},
        async compareAndSet(k,expected,next){
            if(JSON.stringify(state.get(k)||null)!==JSON.stringify(expected))return false;
            state.set(k,{...next});return true;
        }};
}
async function admission(s=store()){
    const {ShaderDeliveryAdmission,WebCryptoDeliveryCrypto}=await runtime;
    return new ShaderDeliveryAdmission(new WebCryptoDeliveryCrypto(crypto.webcrypto.subtle),s,'game',h('a'));
}
test('real Ed25519 admission and scoped graph without audit or unrelated DLC',async()=>{
    const f=fixture(),s=store(),a=await admission(s);
    const boot=await a.inspect(f.input());
    assert.deepEqual(boot.packages,['core']);
    assert.equal(boot.objects.length,6);
    assert.equal(boot.runtimeQualified,false);
    assert.ok(!boot.objects.some(o=>o.sha256===h('5')||o.sha256===h('8')));
    const dlc=await a.inspect(f.input(f.manifest,7,{kind:'package',id:'dlc'}));
    assert.deepEqual(dlc.packages,['core','dlc']);
    assert.equal(dlc.objects.length,8);
    assert.equal(s.state.size,0);
    await assert.rejects(a.inspect(f.input(f.manifest,7,{kind:'package',id:'unknown'})),/Unknown selected/);
});
test('rejects wrong key, tamper, channel, toolchain and malformed signed graph',async()=>{
    const f=fixture(),a=await admission();
    const tampered=f.input(); tampered.manifest[10]^=1;
    await assert.rejects(a.inspect(tampered),/SHA-256/);
    const wrong=f.input(); wrong.trustedPolicy=json(fixture().policy);
    await assert.rejects(a.inspect(wrong),/not trusted/);
    const channel=f.input(); channel.trustedPolicy=json({...f.policy,channel:'beta'});
    await assert.rejects(a.inspect(channel),/channel/);
    await assert.rejects(a.inspect(f.input({...f.manifest,toolchainSha256:h('e')})),/Incompatible/);
    const bad=structuredClone(f.manifest);bad.plan.packages[0].dependencies=['dlc'];
    await assert.rejects(a.inspect(f.input(bad)),/boot dependency|cycle/);
    const extra=structuredClone(f.manifest);extra.objects[h('f')]=10;extra.uniqueBytes+=10;
    await assert.rejects(a.inspect(f.input(extra)),/Unreferenced/);
    const altered=structuredClone(f.manifest);altered.plan.packages[1].requiredGroups=[h('c')];
    await assert.rejects(a.inspect(f.input(altered)),/closure/);
});
test('explicit acceptance, reopen, rollback, same-sequence conflict and CAS failure',async()=>{
    const f=fixture(),s=store(),a=await admission(s);
    await a.recordAcceptance(f.input());
    const reopened=await admission(s);
    await reopened.inspect(f.input());
    await assert.rejects(reopened.inspect(f.input(f.manifest,6)),/rollback/);
    // Same sequence with different valid signed root is forbidden.
    const changed=structuredClone(f.manifest);changed.objects[h('8')]=11;changed.uniqueBytes+=1;
    await assert.rejects(reopened.inspect(f.input(changed)),/same-sequence/);
    await reopened.recordAcceptance(f.input(changed,8));
    await assert.rejects(a.inspect(f.input()),/rollback/);
    const conflict=await admission({read:async()=>null,compareAndSet:async()=>false});
    await assert.rejects(conflict.recordAcceptance(f.input()),/Concurrent/);
    const corrupt=await admission({read:async()=>({sequence:0,manifestSha256:'bad'}),compareAndSet:async()=>true});
    await assert.rejects(corrupt.inspect(f.input()),/integer/);
});
