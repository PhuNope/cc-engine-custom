'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const {validatePreparedMetadata,publishPreparedBundle,openPreparedBundle}=require('./prepared-shader-bundle.cjs');
const {writeCompiledBundle}=require('./compiled-artifact-bundle.cjs');
const hash=b=>createHash('sha256').update(b).digest('hex');
const json=v=>Buffer.from(JSON.stringify(v));
const h=c=>c.repeat(64);
function fixture() {
    const descriptor={kind:'graphics',topology:'triangle-list',depthBias:{constantFactor:0,slopeFactor:0,clamp:0},
        depthStencil:{format:'depth24plus',depthWrite:true,depthCompare:'less',stencil:null},dynamicStates:2,stages:{
            vertex:{sourceKey:h('a'),entryPoint:'main'},fragment:{sourceKey:h('b'),entryPoint:'main'}}};
    const pipeline={...descriptor,package:'core',id:'p',stages:{vertex:{planKey:h('a'),entryPoint:'main'},fragment:{planKey:h('b'),entryPoint:'main'}}};
    const effect={package:'core',id:'fx',sha256:h('c')},toolchainSha256=h('d');
    const request={version:1,request:{features:{target:'linux-vulkan'},toolchainSha256},effectDescriptor:{...effect,externals:[]},
        artifactManifest:{},sourceManifest:{},pipelineManifest:{version:1,pipelines:[{technique:0,pass:0,pipeline}]}};
    const preparation={version:1,requestSha256:hash(json(request)),catalogSha256:h('e'),discoveryFingerprint:h('f'),groupKey:h('1'),
        sourceFingerprint:h('2'),mode:'dynamic-material',variants:[{pipelineId:'p',consumers:[
            {kind:'material',package:'core',id:'mat',drawState:{depthBias:{constantFactor:2,slopeFactor:1,clamp:0}}}]}]};
    const bytes=Buffer.alloc(20);bytes.writeUInt32LE(0x07230203,0);const id=hash(bytes);
    const stages=['vertex','fragment'].map((role,i)=>({inputKey:h(i?'4':'3'),compileIdentity:h('5'),role,sourceEntryPoint:'main',
        binaryEntryPoint:'main',sourceKey:descriptor.stages[role].sourceKey,artifactSha256:id,bytes:20}));
    const gfx={bindings:[]},pipelineKey=hash(json({version:1,target:'linux-vulkan',descriptor})),reflectionKey=h('6');
    const key=hash(json({version:1,target:'linux-vulkan',pipelineKey,reflectionKey,gfx}));
    const manifest={version:1,status:'compiled-stages-exported',target:'linux-vulkan',binaryFormat:'spirv-vulkan1.1',buildQualified:false,
        runtimeQualified:false,effect,toolchainSha256,pipelineFingerprint:h('7'),stages,artifacts:[{sha256:id,bytes:20}],
        pipelines:[{key,pipelineKey,reflectionKey,phase:'boot',descriptor,gfx,stageRefs:stages.map(({role,inputKey,sourceEntryPoint,sourceKey})=>
            ({role,inputKey,sourceEntryPoint,sourceKey})),consumers:[{package:'core',id:'p',technique:0,pass:0}]}]};
    function metadata() {
        const requestBytes=json(request);preparation.requestSha256=hash(requestBytes);const preparationBytes=json(preparation);
        return {requestBytes,preparationBytes,requestSha256:hash(requestBytes),preparationSha256:hash(preparationBytes)};
    }
    function validate() {const m=metadata();return validatePreparedMetadata(m.requestBytes,m.preparationBytes,m.requestSha256,m.preparationSha256);}
    function compile(out) {return {manifestSha256:writeCompiledBundle(out,manifest,new Map([[id,bytes]])),metrics:{}};}
    return {request,preparation,manifest,metadata,validate,compile,id};
}
test('prepared metadata rejects missing, duplicate or foreign provenance and invalid draw state',()=>{
    let f=fixture();assert.equal(f.validate().entries.size,1);
    f.preparation.variants[0].pipelineId='foreign';assert.throws(f.validate,/Unknown or duplicate preparation pipeline/);
    f=fixture();f.preparation.variants[0].consumers.push(f.preparation.variants[0].consumers[0]);assert.throws(f.validate,/Duplicate or excessive/);
    f=fixture();delete f.preparation.variants[0].consumers[0].drawState;assert.throws(f.validate,/Invalid preparation consumer/);
    f=fixture();f.preparation.variants[0].consumers[0].drawState.depthBias.constantFactor='bad';assert.throws(f.validate,/Invalid depth bias/);
    f=fixture();const m=f.metadata();assert.throws(()=>validatePreparedMetadata(m.requestBytes,m.preparationBytes,h('0'),m.preparationSha256),/Prepared request SHA-256 mismatch/);
});
test('prepared publication binds exact files, checks compiled mapping and preserves existing outputs',t=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-prepared-bundle-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const f=fixture(),out=path.join(dir,'out'),m=f.metadata();
    const result=publishPreparedBundle(out,m,f.compile),opened=openPreparedBundle(out,result.bundleSha256);
    assert.deepEqual(opened.preparation,f.preparation);assert.equal(opened.readBinary(f.id).length,20);
    assert.throws(()=>publishPreparedBundle(out,m,f.compile),/EEXIST/);
    const prep=path.join(out,'preparation.json');fs.appendFileSync(prep,'\n');
    assert.throws(()=>openPreparedBundle(out,result.bundleSha256),/Preparation provenance SHA-256 mismatch/);
    fs.writeFileSync(prep,m.preparationBytes);fs.writeFileSync(path.join(out,'extra'),'x');
    assert.throws(()=>openPreparedBundle(out,result.bundleSha256),/Unexpected prepared bundle directory entries/);
    fs.rmSync(path.join(out,'extra'));assert.deepEqual(openPreparedBundle(out,result.bundleSha256).index,result.index);
    f.manifest.pipelines[0].consumers[0].id='foreign';
    const bad=path.join(dir,'bad');assert.throws(()=>publishPreparedBundle(bad,m,f.compile),/pipeline mapping mismatch/);
    assert.equal(fs.existsSync(bad),false);
});
