'use strict';
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {stripTypeScriptTypes}=require('node:module');
const root=join(__dirname,'../../cocos/gfx/base');
const uri=text=>'data:text/javascript;base64,'+Buffer.from(text).toString('base64');
function compile(text){return stripTypeScriptTypes(text,{mode:'transform'});}
let loaded;
async function loadRuntime() {
    if(!loaded)loaded=(async()=>{
        // Use actual GFX enum and info class definitions. The imports before
        // ICopyable are type references except GCObject, whose GC registration
        // is deliberately stubbed for this isolated host/device-port test.
        const source=readFileSync(join(root,'define.ts'),'utf8');
        const define=source.replace(/^import \{ (Queue|Buffer|Texture|Swapchain|RenderPass|DescriptorSetLayout|Sampler|GeneralBarrier|GCObject) \} from '[^']+';\r?$/gm,
            (_,name)=>name==='GCObject'?'class GCObject {}':'');
        const defines=uri(compile(define));
        const runtime=readFileSync(join(root,'reflected-pipeline-layout.ts'),'utf8').replace("from './define'","from '"+defines+"'");
        return {gfx:await import(defines),runtime:await import(uri(compile(runtime)))};
    })();
    return loaded;
}
function fakeDevice(gfx,{failSet=-1,failPipeline=false,failDestroy=-1}={}) {
    const calls=[],infos=[];
    const caps=new gfx.DeviceCaps();
    Object.assign(caps,{maxUniformBufferBindings:8,maxUniformBlockSize:65536,
        maxShaderStorageBufferBindings:8,maxShaderStorageBlockSize:16777216,maxTextureUnits:16,
        maxComputeWorkGroupInvocations:128,maxComputeWorkGroupSize:new gfx.Size(16,8,1)});
    const device={gfxAPI:gfx.API.VULKAN,capabilities:caps,
        bindingMappingInfo:{setIndices:[0,1,2,3]},hasFeature:feature=>feature===gfx.Feature.COMPUTE_SHADER,
        createDescriptorSetLayout(info) {
            const id=infos.length;infos.push(info);calls.push('set:'+id);
            if(id===failSet)throw Error('set creation failed');
            return {destroy(){calls.push('destroy:set:'+id);if(id===failDestroy)throw Error('set cleanup failed');}};
        },
        createPipelineLayout(info) {
            calls.push('pipeline');
            if(failPipeline)throw Error('pipeline creation failed');
            return {setLayouts:info.setLayouts,destroy(){calls.push('destroy:pipeline');}};
        }
    };
    return {device,calls,infos};
}
module.exports={loadRuntime,fakeDevice};
