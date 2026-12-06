'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path');
const {stripTypeScriptTypes}=require('node:module');
const source=fs.readFileSync(path.join(__dirname,'../../cocos/gfx/base/vulkan-binary-pipeline-factory.ts'),'utf8');
const runtime=import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'transform'})).toString('base64'));
const h=c=>c.repeat(64);
function fixture(){
    const bufferLayout=[{name:'value',type:'u32',offset:0,arrayCount:32,arrayStride:4,matrixStride:null,rowMajor:false}];
    const bytes=Buffer.alloc(20);[0x07230203,0x00010300,0,1,0].forEach((w,i)=>bytes.writeUInt32LE(w,i*4));
    return {sequence:1,manifestSha256:h('1'),compiledSha256:h('2'),pipelineKey:h('3'),target:'linux-vulkan',
        descriptor:{kind:'compute',stages:{compute:{sourceKey:h('4'),entryPoint:'kernel'}},
            bindings:[{group:0,binding:1,kind:'storage-buffer',visibility:['compute'],minBytes:128,bufferLayout}]},
        gfx:{bindings:[{set:0,binding:1,descriptorType:'STORAGE_BUFFER',count:1,stageFlags:['COMPUTE'],
            resourceKind:'storage-buffer',minBytes:128,bufferLayout:structuredClone(bufferLayout)}],workgroupSize:[8,4,1]},
        stages:[{role:'compute',entryPoint:'main',artifactSha256:h('5'),bytes}]};
}
test('projects the verified Vulkan compute contract and delegates retirement',async()=>{
    const {VulkanBinaryComputeFactory}=await runtime;
    const input=fixture(),calls=[],resource={};
    const factory=new VulkanBinaryComputeFactory({createComputePipeline:req=>{calls.push(req);return resource;},
        retireComputePipeline:r=>calls.push(r)});
    assert.equal(factory.create(input),resource);
    assert.equal(calls[0].binding,1);
    assert.equal(calls[0].minBytes,128);
    assert.deepEqual(calls[0].workgroup,[8,4,1]);
    assert.deepEqual([...calls[0].words],[0x07230203,0x00010300,0,1,0]);
    input.stages[0].bytes.fill(0);
    assert.equal(calls[0].words[0],0x07230203);
    factory.retire(resource);assert.equal(calls[1],resource);
});
test('unsupported compute layouts or binaries fail before native creation',async()=>{
    const {VulkanBinaryComputeFactory}=await runtime;
    const factory=new VulkanBinaryComputeFactory({createComputePipeline:()=>assert.fail('Unexpected native create'),retireComputePipeline:()=>{}});
    for(const mutate of [
        p=>p.target='web-webgpu',p=>p.descriptor.kind='graphics',p=>p.gfx.bindings[0].binding=3,
        p=>p.descriptor.bindings[0].runtimeArray={offset:0,stride:4},p=>p.gfx.bindings[0].bufferLayout[0].offset=4,
        p=>p.gfx.workgroupSize=[1024,2,1],p=>p.stages[0].entryPoint='kernel',
        p=>p.stages[0].bytes.writeUInt32LE(0,0),p=>p.stages[0].bytes.writeUInt32LE(0x00010600,4)
    ]){const input=fixture();mutate(input);assert.throws(()=>factory.create(input));}
});

function graphicsFixture(){
    const compute=fixture(),stage=compute.stages[0];
    return {...compute,descriptor:{kind:'graphics',stages:{vertex:{sourceKey:h('4'),entryPoint:'main'},fragment:{sourceKey:h('5'),entryPoint:'main'}},
        bindings:[],vertexBuffers:[{slot:0,stride:8,stepMode:'vertex',attributes:[{location:0,offset:0,format:'float32x2'}]}],
        topology:'triangle-list',cullMode:'none',frontFace:'ccw',colorTargets:[{format:'rgba8unorm',writeMask:15,blend:null}],depthStencil:null,sampleCount:1},
        gfx:{bindings:[],attributes:[{location:0,format:'RG32F',stream:0,offset:0,stride:8,isNormalized:false,isInstanced:false}],colorTargets:[{location:0,format:'RGBA8'}]},
        stages:[{...stage,role:'vertex',bytes:Buffer.from(stage.bytes)},{...stage,role:'fragment',bytes:Buffer.from(stage.bytes)}]};
}
test('graphics factory maps two detached stages, vertex input and supported blending',async()=>{
    const {VulkanBinaryGraphicsFactory}=await runtime;
    const input=graphicsFixture(),resource={},calls=[];
    const factory=new VulkanBinaryGraphicsFactory({createGraphicsPipeline:req=>{calls.push(req);return resource;},retireGraphicsPipeline:r=>calls.push(r)});
    assert.equal(factory.create(input),resource);
    assert.equal(calls[0].stride,8);assert.equal(calls[0].alphaBlend,false);
    assert.equal(calls[0].vertexWords[0],0x07230203);
    input.stages[0].bytes.fill(0);assert.equal(calls[0].vertexWords[0],0x07230203);
    const alpha=graphicsFixture();alpha.descriptor.colorTargets[0].blend={color:{src:'src-alpha',dst:'one-minus-src-alpha',op:'add'},alpha:{src:'one',dst:'one-minus-src-alpha',op:'add'}};
    factory.create(alpha);assert.equal(calls[1].alphaBlend,true);
    factory.retire(resource);assert.equal(calls[2],resource);
});
test('graphics projection rejects unsupported state rather than dropping it',async()=>{
    const {projectVulkanGraphics}=await runtime;
    for(const mutate of [
        p=>p.descriptor.depthStencil={},p=>p.descriptor.sampleCount=4,p=>p.descriptor.dynamicStates=32,
        p=>p.descriptor.bindings=[{}],p=>p.descriptor.colorTargets[0].blend={},
        p=>p.descriptor.colorTargets[0].format='rgba16float',p=>p.gfx.attributes[0].format='R32F',
        p=>p.descriptor.vertexBuffers[0].stepMode='instance',p=>p.stages[1].role='vertex',
        p=>p.stages[1].bytes.writeUInt32LE(0,0)
    ]){const p=graphicsFixture();mutate(p);assert.throws(()=>projectVulkanGraphics(p));}
});

test('graphics set-zero uniform and combined sampler must match reflected layout',async()=>{
    const {projectVulkanGraphics}=await runtime;
    const input=graphicsFixture();
    const bufferLayout=[{name:'tint',type:'f32x4',offset:0,arrayCount:null,arrayStride:null,matrixStride:null,rowMajor:false}];
    input.descriptor.bindings=[
        {group:0,binding:0,kind:'uniform-buffer',visibility:['fragment'],minBytes:16,bufferLayout},
        {group:0,binding:1,kind:'combined-texture-2d-float',visibility:['fragment'],minBytes:0}];
    input.gfx.bindings=[
        {set:0,binding:0,descriptorType:'UNIFORM_BUFFER',count:1,stageFlags:['FRAGMENT'],resourceKind:'uniform-buffer',minBytes:16,bufferLayout:structuredClone(bufferLayout)},
        {set:0,binding:1,descriptorType:'SAMPLER_TEXTURE',count:1,stageFlags:['FRAGMENT'],resourceKind:'combined-texture-2d-float',minBytes:0}];
    assert.deepEqual(projectVulkanGraphics(input).bindings,[
        {binding:0,type:'uniform-buffer',stages:['fragment'],minBytes:16},
        {binding:1,type:'combined-texture-2d-float',stages:['fragment'],minBytes:0}]);
    for(const mutate of [
        p=>p.descriptor.bindings[1].group=1,p=>p.descriptor.bindings[1].binding=0,
        p=>p.gfx.bindings[1].count=2,p=>p.gfx.bindings[0].bufferLayout[0].offset=4,
        p=>p.descriptor.bindings[1].kind='separate-sampler',p=>p.descriptor.bindings[0].runtimeArray={}
    ]){const p=structuredClone(input);mutate(p);assert.throws(()=>projectVulkanGraphics(p));}
});
