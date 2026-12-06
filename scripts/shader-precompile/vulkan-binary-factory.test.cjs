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
