'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {planShaders}=require('./shader-plan.cjs');
const {planPipelines}=require('./pipeline-plan.cjs');
function fixture(target='web-webgpu') {
    const bytes=new Map(),artifacts=[],sources=[];
    function put(pkg,id,kind,source,includes=[]) {
        const data=Buffer.from(source),sha256=createHash('sha256').update(data).digest('hex');
        bytes.set(sha256,data);artifacts.push({sha256,bytes:data.length,dependencies:includes.map(x=>x.sha256)});
        sources.push({sha256,package:pkg,id,kind,includes});return sha256;
    }
    const shared=put('core','common','chunk','vec4 helper(){return vec4(1.0);}');
    const vert=put('core','vertex','program','#include <common>\nvoid vertexMain(){}',[{name:'common',sha256:shared}]);
    const frag=put('core','fragment','program','void fragmentMain(){}');
    const compute=put('dlc','compute','program','void computeMain(){}');
    const variant=(artifactSha256,program,kind,requires)=>({artifactSha256,program,kind,requires,defines:{}});
    const gpu=target==='web-webgpu';
    const request={version:1,features:{version:1,target,enable:gpu?['ui','particle-gpu']:['ui']},toolchainSha256:'b'.repeat(64),boot:['core'],onDemand:['dlc'],packages:[{id:'core',dependencies:[],variants:[variant(vert,'vertex','raster',['ui']),variant(frag,'fragment','raster',['ui'])]},{id:'dlc',dependencies:['core'],variants:gpu?[variant(compute,'compute','compute',['particle-gpu'])]:[]}]};
    const stage=(program,entryPoint)=>({planKey:planShaders(request).jobs.find(j=>j.variant.program===program).key,entryPoint});
    const graphics={package:'core',id:'sprite',kind:'graphics',stages:{vertex:stage('vertex','vertexMain'),fragment:stage('fragment','fragmentMain')},bindings:[{group:0,binding:1,kind:'texture-2d-float',visibility:['fragment'],minBytes:0},{group:0,binding:0,kind:'uniform-buffer',visibility:['fragment','vertex'],minBytes:64}],vertexBuffers:[{slot:0,stride:20,stepMode:'vertex',attributes:[{location:1,offset:12,format:'float32x2'},{location:0,offset:0,format:'float32x3'}]}],topology:'triangle-list',cullMode:'none',frontFace:'ccw',colorTargets:[{format:'rgba8unorm',writeMask:15,blend:null}],depthStencil:null,sampleCount:1};
    const gpuPipeline=gpu?{package:'dlc',id:'simulate',kind:'compute',stages:{compute:stage('compute','computeMain')},bindings:[{group:0,binding:0,kind:'storage-buffer',visibility:['compute'],minBytes:16}]}:null;
    const manifest={version:1,pipelines:[graphics,...(gpuPipeline?[gpuPipeline]:[])]};let reads=0;
    return {request,artifacts:{version:1,artifacts},sources:{version:1,sources},bytes,manifest,graphics,gpuPipeline,shared,reader:id=>{reads++;return bytes.get(id);},reads:()=>reads};
}
const run=f=>planPipelines(f.request,f.artifacts,f.sources,f.reader,f.manifest);
test('deduplicate graphics states across packages, preserve on-demand compute and boot priority',()=>{
    const f=fixture();f.manifest.pipelines.push({...structuredClone(f.graphics),package:'dlc',id:'sprite-copy'});
    const r=run(f);assert.equal(r.status,'pipelines-planned');assert.equal(r.buildQualified,false);assert.equal(r.jobs.length,2);
    const g=r.jobs.find(j=>j.descriptor.kind==='graphics');assert.equal(g.phase,'boot');assert.deepEqual(g.consumers,[{package:'core',id:'sprite'},{package:'dlc',id:'sprite-copy'}]);
    assert.equal(r.jobs.find(j=>j.descriptor.kind==='compute').phase,'on-demand');
});
test('canonicalize unordered declarations without changing ordered attachments',()=>{
    const f=fixture();f.graphics.colorTargets.push({format:'rgba16float',writeMask:15,blend:null});const first=run(f);
    f.manifest.pipelines.reverse();f.graphics.bindings.reverse();f.graphics.bindings.find(b=>b.binding===0).visibility.reverse();f.graphics.vertexBuffers[0].attributes.reverse();assert.deepEqual(run(f),first);
    f.graphics.colorTargets.reverse();assert.notEqual(run(f).fingerprint,first.fingerprint);
});
test('shader source identity is separate from render state and entry point identity',()=>{
    const f=fixture(),first=run(f),base=first.jobs.find(j=>j.descriptor.kind==='graphics');
    f.graphics.sampleCount=4;let changed=run(f).jobs.find(j=>j.descriptor.kind==='graphics');assert.notEqual(changed.key,base.key);assert.deepEqual(changed.descriptor.stages,base.descriptor.stages);
    f.graphics.sampleCount=1;f.graphics.stages.fragment.entryPoint='anotherMain';changed=run(f).jobs.find(j=>j.descriptor.kind==='graphics');assert.notEqual(changed.key,base.key);
    f.graphics.stages.fragment.entryPoint='fragmentMain';f.sources.sources.find(s=>s.sha256===f.shared).id='common-v2';changed=run(f).jobs.find(j=>j.descriptor.kind==='graphics');assert.notEqual(changed.descriptor.stages.vertex.sourceKey,base.descriptor.stages.vertex.sourceKey);assert.equal(changed.descriptor.stages.fragment.sourceKey,base.descriptor.stages.fragment.sourceKey);
});
test('fail before reads for invalid state, layout and pipeline identities',()=>{
    for(const [mutate,pattern] of [[f=>f.graphics.vertexBuffers[0].attributes[0].offset=4,/overlapping/],[f=>f.graphics.sampleCount=2,/sample count/],[f=>f.graphics.bindings.push(f.graphics.bindings[0]),/Duplicate resource/],[f=>f.graphics.bindings[0].visibility=['compute'],/visibility/],[f=>f.graphics.depthStencil={format:'depth32float',depthWrite:true,depthCompare:'less',stencil:{}},/Stencil requires/],[f=>f.manifest.pipelines.push(f.graphics),/Duplicate pipeline/],[f=>f.graphics.colorTargets=[],/requires attachment/],[f=>f.graphics.extra=true,/Invalid pipeline descriptor/]]){
        const f=fixture();mutate(f);assert.throws(()=>run(f),pattern);assert.equal(f.reads(),0);
    }
});
test('reject wrong shader kind, inaccessible package and unknown key',()=>{
    for(const mutate of [f=>f.graphics.stages.vertex=f.gpuPipeline.stages.compute,f=>{f.gpuPipeline.package='core';},f=>f.graphics.stages.fragment.planKey='f'.repeat(64)]){const f=fixture();mutate(f);assert.throws(()=>run(f),/Unavailable or incompatible pipeline shader/);assert.equal(f.reads(),0);}
});
test('raster target rejects storage layout; graphics with no vertex buffers supports fullscreen',()=>{
    const f=fixture('web-webgl2');f.graphics.vertexBuffers=[];assert.equal(run(f).jobs.length,1);f.graphics.bindings[0].kind='storage-buffer';f.graphics.bindings[0].minBytes=16;assert.throws(()=>run(f),/Unsupported storage binding/);
});
test('blend and stencil state participate in identity with unchanged shader stages',()=>{
    const f=fixture(),get=()=>run(f).jobs.find(j=>j.descriptor.kind==='graphics'),base=get();
    f.graphics.colorTargets[0].blend={color:{src:'src-alpha',dst:'one-minus-src-alpha',op:'add'},alpha:{src:'one',dst:'one-minus-src-alpha',op:'add'}};
    const blended=get();assert.notEqual(blended.key,base.key);assert.deepEqual(blended.descriptor.stages,base.descriptor.stages);
    const face={compare:'equal',fail:'keep',depthFail:'keep',pass:'replace'};
    f.graphics.depthStencil={format:'depth24plus-stencil8',depthWrite:false,depthCompare:'always',stencil:{front:face,back:{...face},readMask:255,writeMask:255}};
    const masked=get();assert.notEqual(masked.key,blended.key);f.graphics.depthStencil.stencil.back.pass='keep';assert.notEqual(get().key,masked.key);
});

test('runtime storage layout participates in pipeline identity and rejects invalid ranges',()=>{
    const f=fixture(),get=()=>run(f).jobs.find(j=>j.descriptor.kind==='compute');
    const fixed=get(),binding=f.gpuPipeline.bindings[0];
    binding.runtimeArray={offset:0,stride:16};
    const runtime=get();assert.notEqual(runtime.key,fixed.key);
    assert.deepEqual(runtime.descriptor.bindings[0].runtimeArray,{offset:0,stride:16});
    binding.runtimeArray={offset:4,stride:12};assert.notEqual(get().key,runtime.key);
    binding.runtimeArray.stride=8;assert.throws(()=>get(),/Invalid runtime storage array range/);
    binding.runtimeArray={offset:0,stride:16};binding.kind='uniform-buffer';
    assert.throws(()=>get(),/Invalid runtime storage array/);
});

test('typed member layouts affect PSO identity and validate offsets and strides',()=>{
    const f=fixture(),get=()=>run(f).jobs.find(j=>j.descriptor.kind==='graphics');
    const original=get(),binding=f.graphics.bindings.find(b=>b.kind==='uniform-buffer');
    binding.bufferLayout=[{name:'m',type:'f32m4x4',offset:0,arrayCount:null,arrayStride:null,matrixStride:16,rowMajor:false}];
    const typed=get();assert.notEqual(typed.key,original.key);
    binding.bufferLayout[0].rowMajor=true;assert.notEqual(get().key,typed.key);
    binding.bufferLayout[0].matrixStride=12;assert.throws(()=>get(),/matrix stride/);
    binding.bufferLayout[0].matrixStride=16;binding.bufferLayout[0].offset=4;assert.throws(()=>get(),/exceeds minimum range/);
});

test('static per-face stencil identity preserves distinct masks and reference without changing stages',()=>{
    const f=fixture('linux-vulkan'),face={compare:'equal',fail:'keep',depthFail:'keep',pass:'replace',
        readMask:3,writeMask:2,reference:3};
    f.graphics.depthStencil={format:'depth24plus-stencil8',depthWrite:false,depthCompare:'always',
        stencil:{mode:'static-per-face',front:face,back:{...face,reference:1}}};
    const a=run(f).jobs[0];face.reference=2;
    const b=run(f).jobs[0];assert.notEqual(a.key,b.key);assert.deepEqual(a.descriptor.stages,b.descriptor.stages);
    assert.equal(b.descriptor.depthStencil.stencil.back.reference,1);
    face.reference=256;assert.throws(()=>run(f),/Invalid stencil reference/);
    face.reference=2;face.readMask=-1;assert.throws(()=>run(f),/Invalid stencil read mask/);
    const legacy=fixture(),other={...face,readMask:3};
    legacy.graphics.depthStencil={format:'depth24plus-stencil8',depthWrite:false,depthCompare:'always',
        stencil:{mode:'static-per-face',front:other,back:other}};
    assert.throws(()=>run(legacy),/requires linux-vulkan/);assert.equal(legacy.reads(),0);
});

test('ordered MRT state changes PSO identity without changing shader stage identity',()=>{
    const f=fixture('linux-vulkan'),get=()=>run(f).jobs[0];
    f.graphics.colorTargets=[{format:'rgba16float',writeMask:15,blend:null},
        {format:'rgba8unorm',writeMask:7,blend:null},{format:'rgba16float',writeMask:15,blend:null}];
    const a=get();
    f.graphics.colorTargets[1].writeMask=15;const b=get();
    assert.notEqual(a.key,b.key);assert.deepEqual(a.descriptor.stages,b.descriptor.stages);
    f.graphics.colorTargets.reverse();assert.equal(get().key,b.key);
    [f.graphics.colorTargets[0],f.graphics.colorTargets[1]]=[f.graphics.colorTargets[1],f.graphics.colorTargets[0]];
    assert.notEqual(get().key,b.key);
    f.graphics.colorTargets.push({...f.graphics.colorTargets[0]},{...f.graphics.colorTargets[0]});
    assert.throws(()=>get(),/Invalid color targets/);
});
test('GL raster targets allow shared MRT state and reject distinct indexed blend or write masks before reads',()=>{
    for(const target of ['web-webgl2','android-gles3']) {
        const f=fixture(target);
        f.graphics.colorTargets.push({format:'rgba16float',writeMask:15,blend:null});
        assert.equal(run(f).jobs.length,1);
        const reads=f.reads();
        f.graphics.colorTargets[1].writeMask=7;
        assert.throws(()=>run(f),/Independent color attachment/);assert.equal(f.reads(),reads);
        f.graphics.colorTargets[1].writeMask=15;
        f.graphics.colorTargets[1].blend={color:{src:'one',dst:'one',op:'add'},alpha:{src:'one',dst:'zero',op:'add'}};
        assert.throws(()=>run(f),/Independent color attachment/);assert.equal(f.reads(),reads);
    }
});

test('advanced raster fields preserve legacy keys when disabled and distinguish enabled PSOs',()=>{
    const f=fixture('linux-vulkan'),get=()=>run(f).jobs[0];
    f.graphics.sampleCount=4;
    f.graphics.depthStencil={format:'depth24plus',depthWrite:true,depthCompare:'less',stencil:null};
    const base=get();
    f.graphics.alphaToCoverage=false;f.graphics.depthBias=null;
    assert.deepEqual(get(),base);
    f.graphics.alphaToCoverage=true;const a=get();assert.notEqual(a.key,base.key);
    assert.equal(a.descriptor.alphaToCoverage,true);
    f.graphics.depthBias={constantFactor:0.1,slopeFactor:1,clamp:0};const b=get();
    assert.notEqual(b.key,a.key);assert.deepEqual(b.descriptor.stages,base.descriptor.stages);
    f.graphics.depthBias.constantFactor=Math.fround(0.1);assert.deepEqual(get(),b);
    f.graphics.depthBias.slopeFactor=-1;assert.notEqual(get().key,b.key);
    f.graphics.depthBias={constantFactor:0,slopeFactor:0,clamp:0};
    assert.ok(get().descriptor.depthBias);
});
test('advanced raster state rejects unsupported backends and invalid combinations before source reads',()=>{
    for(const [target,mutate,pattern] of [
        ['web-webgpu',g=>{g.sampleCount=4;g.alphaToCoverage=true;},/requires linux-vulkan/],
        ['linux-vulkan',g=>{g.alphaToCoverage=true;},/requires MSAA 4x/],
        ['linux-vulkan',g=>{g.alphaToCoverage='true';},/Invalid alpha-to-coverage/],
        ['linux-vulkan',g=>{g.depthBias={constantFactor:1,slopeFactor:1,clamp:0};},/requires triangle topology and a depth attachment/],
        ['linux-vulkan',g=>{g.depthBias={constantFactor:Infinity,slopeFactor:1,clamp:0};},/Invalid depth bias coefficient/],
        ['linux-vulkan',g=>{g.depthBias={constantFactor:1,slopeFactor:1};},/Invalid depth bias state/],
    ]) {
        const f=fixture(target);mutate(f.graphics);assert.throws(()=>run(f),pattern);assert.equal(f.reads(),0);
    }
    const f=fixture();f.gpuPipeline.alphaToCoverage=false;
    assert.throws(()=>run(f),/Invalid pipeline descriptor/);assert.equal(f.reads(),0);
});

test('dynamic state placeholders preserve stage identity and reject unsupported or unsplit state before reads',()=>{
    const f=fixture('linux-vulkan');
    f.graphics.depthStencil={format:'depth24plus',depthWrite:true,depthCompare:'less',stencil:null};
    f.graphics.depthBias={constantFactor:0,slopeFactor:0,clamp:0};
    const fixed=run(f).jobs[0];
    f.graphics.dynamicStates=0;assert.deepEqual(run(f).jobs[0],fixed);
    f.graphics.dynamicStates=2;const dynamic=run(f).jobs[0];
    assert.notEqual(dynamic.key,fixed.key);assert.deepEqual(dynamic.descriptor.stages,fixed.descriptor.stages);
    const reads=f.reads();f.graphics.depthBias.constantFactor=1;
    assert.throws(()=>run(f),/zero PSO placeholders/);assert.equal(f.reads(),reads);
    f.graphics.depthBias.constantFactor=0;f.graphics.dynamicStates=4;
    assert.throws(()=>run(f),/Unsupported dynamic state flags/);assert.equal(f.reads(),reads);
    f.graphics.dynamicStates=16;assert.throws(()=>run(f),/requires per-face stencil/);
    const web=fixture();web.graphics.dynamicStates=2;
    assert.throws(()=>run(web),/requires linux-vulkan/);assert.equal(web.reads(),0);
    const compute=fixture();compute.gpuPipeline.dynamicStates=0;
    assert.throws(()=>run(compute),/Invalid pipeline descriptor/);
});
