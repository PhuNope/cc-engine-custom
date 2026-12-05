'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadRuntime,fakeDevice}=require('./gfx-runtime-test-support.cjs');
const member={name:'value',type:'f32x4',offset:0,arrayCount:null,arrayStride:null,matrixStride:null,rowMajor:false};
const buffer=(set,binding,kind='uniform-buffer')=>({set,binding,descriptorType:kind==='uniform-buffer'?'UNIFORM_BUFFER':'STORAGE_BUFFER',
    count:1,stageFlags:['COMPUTE'],resourceKind:kind,minBytes:16,bufferLayout:[{...member}]});
const request=()=>({target:'linux-vulkan',kind:'compute',setCount:3,gfx:{bindings:[buffer(2,4,'storage-buffer'),buffer(0,1)],
    workgroupSize:[16,8,1]}});
test('actual GFX info classes preserve set gaps and create/destroy in ownership order',async()=>{
    const {gfx,runtime}=await loadRuntime(),f=fakeDevice(gfx);
    const lease=runtime.createReflectedPipelineLayout(f.device,request());
    assert.deepEqual(f.calls,['set:0','set:1','set:2','pipeline']);
    assert.ok(f.infos.every(info=>info instanceof gfx.DescriptorSetLayoutInfo));
    assert.equal(f.infos[1].bindings.length,0);
    const b=f.infos[2].bindings[0];
    assert.ok(b instanceof gfx.DescriptorSetLayoutBinding);
    assert.equal(b.descriptorType,gfx.DescriptorType.STORAGE_BUFFER);
    assert.equal(b.access,gfx.MemoryAccessBit.READ_WRITE);
    assert.equal(b.stageFlags,gfx.ShaderStageFlagBit.COMPUTE);
    assert.equal(lease.layout.setLayouts.length,3);
    lease.destroy();lease.destroy();
    assert.deepEqual(f.calls.slice(4),['destroy:pipeline','destroy:set:2','destroy:set:1','destroy:set:0']);
    assert.throws(()=>lease.layout,/released/);
});
test('reject backend, device caps, stage mismatch, missing set and malformed range before allocation',async()=>{
    const {gfx,runtime}=await loadRuntime();
    for(const [mutate,error] of [
        [(r,f)=>f.device.gfxAPI=gfx.API.WEBGPU,/Vulkan backend/],
        [(r,f)=>f.device.hasFeature=()=>false,/Compute shader/],
        [(r,f)=>f.device.capabilities.maxComputeWorkGroupInvocations=64,/workgroup invocations/],
        [(r,f)=>f.device.capabilities.maxUniformBlockSize=8,/uniform buffer range/],
        [(r,f)=>f.device.capabilities.maxShaderStorageBufferBindings=0,/storage bindings/],
        [(r,f)=>f.device.bindingMappingInfo.setIndices=[0,2],/outside renderer binding mapping/],
        [r=>r.gfx.bindings[0].stageFlags=['VERTEX'],/stage flags/],
        [r=>r.gfx.bindings[0].descriptorType='UNIFORM_BUFFER',/descriptor type mismatch/],
        [r=>r.gfx.bindings[0].runtimeArray={offset:0,stride:8},/runtime array range/],
        [r=>r.gfx.bindings.push(r.gfx.bindings[0]),/Duplicate/],
        [r=>delete r.gfx.bindings[0].bufferLayout,/typed buffer evidence/]
    ]){const f=fakeDevice(gfx),r=request();mutate(r,f);assert.throws(()=>runtime.createReflectedPipelineLayout(f.device,r),error);assert.deepEqual(f.calls,[]);}
});
test('combined/separate texture policies are explicit and Vulkan descriptor types remain distinct',async()=>{
    const {gfx,runtime}=await loadRuntime(),f=fakeDevice(gfx);
    const b=(binding,resourceKind,descriptorType)=>({set:0,binding,resourceKind,descriptorType,count:1,stageFlags:['FRAGMENT'],minBytes:0});
    const r={target:'linux-vulkan',kind:'graphics',setCount:1,gfx:{bindings:[
        b(2,'combined-texture-2d-float','SAMPLER_TEXTURE'),b(3,'separate-texture-2d-float','TEXTURE'),b(4,'separate-sampler','SAMPLER')]}};
    assert.throws(()=>runtime.createReflectedPipelineLayout(f.device,r),/Missing explicit texture sample policy/);
    r.textureSampleTypes=[{set:0,binding:2,sampleType:'float'},{set:0,binding:3,sampleType:'unfilterable-float'}];
    const lease=runtime.createReflectedPipelineLayout(f.device,r);
    const bindings=f.infos[0].bindings;
    assert.deepEqual(bindings.map(b=>b.descriptorType),[gfx.DescriptorType.SAMPLER_TEXTURE,gfx.DescriptorType.TEXTURE,gfx.DescriptorType.SAMPLER]);
    assert.equal(bindings[1].sampleType,gfx.SampleType.UNFILTERABLE_FLOAT);
    assert.equal(bindings[0].viewDimension,gfx.ViewDimension.TEX2D);
    lease.destroy();
});
test('partial creation rolls back owned sets; release attempts all cleanup even on error',async()=>{
    const {gfx,runtime}=await loadRuntime();
    let f=fakeDevice(gfx,{failSet:2});
    assert.throws(()=>runtime.createReflectedPipelineLayout(f.device,request()),/set creation failed/);
    assert.deepEqual(f.calls,['set:0','set:1','set:2','destroy:set:1','destroy:set:0']);
    f=fakeDevice(gfx,{failPipeline:true});
    assert.throws(()=>runtime.createReflectedPipelineLayout(f.device,request()),/pipeline creation failed/);
    assert.deepEqual(f.calls.slice(4),['destroy:set:2','destroy:set:1','destroy:set:0']);
    f=fakeDevice(gfx,{failDestroy:1});
    const lease=runtime.createReflectedPipelineLayout(f.device,request());
    assert.throws(()=>lease.destroy(),/set cleanup failed/);
    assert.deepEqual(f.calls.slice(4),['destroy:pipeline','destroy:set:2','destroy:set:1','destroy:set:0']);
    lease.destroy();assert.equal(f.calls.length,8);
});
