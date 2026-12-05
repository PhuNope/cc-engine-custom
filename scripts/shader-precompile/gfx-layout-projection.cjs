'use strict';
// Symbolic projection of the current cocos/gfx/base/define.ts contract.
// Intentionally NOT a DescriptorSetLayoutBinding/Attribute constructor:
// access, sampler properties, device capabilities and native ABI are
// resolved by a later runtime adapter, never inferred from enum names.
const descriptorTypes=Object.freeze({
    'uniform-buffer':'UNIFORM_BUFFER',
    'storage-buffer':'STORAGE_BUFFER',
    'read-only-storage-buffer':'STORAGE_BUFFER',
    'combined-texture-2d-float':'SAMPLER_TEXTURE',
    'separate-texture-2d-float':'TEXTURE',
    'texture-2d-float':'TEXTURE',
    'texture-2d-unfilterable-float':'TEXTURE',
    'texture-2d-depth':'TEXTURE',
    'separate-sampler':'SAMPLER',
    'sampler':'SAMPLER',
    'non-filtering-sampler':'SAMPLER',
    'comparison-sampler':'SAMPLER',
    'storage-texture-2d-rgba8unorm-write':'STORAGE_IMAGE'
});
const stageFlags=Object.freeze({vertex:'VERTEX',fragment:'FRAGMENT',compute:'COMPUTE'});
const vertexFormats=Object.freeze({
    float32:['f32','R32F'],float32x2:['f32x2','RG32F'],
    float32x3:['f32x3','RGB32F'],float32x4:['f32x4','RGBA32F'],
    uint32:['u32','R32UI'],uint32x2:['u32x2','RG32UI'],uint32x4:['u32x4','RGBA32UI'],
    unorm8x4:['f32x4','RGBA8']
});
const colorFormats=Object.freeze({
    rgba8unorm:'RGBA8','rgba8unorm-srgb':'SRGB8_A8',bgra8unorm:'BGRA8',
    // GFX Format has no distinct BGRA8 sRGB enum: do not silently map.
    rgba16float:'RGBA16F'
});
const own=(obj,key)=>Object.hasOwn(obj,key);
function projectBindings(bindings) {
    return bindings.map(b=>{
        if(!own(descriptorTypes,b.kind)||b.visibility.some(v=>!own(stageFlags,v)))
            throw Error('Unsupported GFX resource projection');
        return {set:b.group,binding:b.binding,descriptorType:descriptorTypes[b.kind],
            count:1,stageFlags:b.visibility.map(v=>stageFlags[v]).sort(),
            // Preserve exact source kind and layout rather than claiming the
            // GFX enum contains all necessary texture/buffer semantics.
            resourceKind:b.kind,minBytes:b.minBytes,
            ...(b.runtimeArray?{runtimeArray:structuredClone(b.runtimeArray)}:{}),
            ...(b.bufferLayout?{bufferLayout:structuredClone(b.bufferLayout)}:{})};
    });
}
function projectGraphics(descriptor,stages) {
    const vertex=stages.find(s=>s.role==='vertex'),fragment=stages.find(s=>s.role==='fragment');
    const inputs=new Map(vertex.inputs.map(i=>[i.location,i.type]));
    const attributes=[];
    for(const buffer of descriptor.vertexBuffers)for(const attribute of buffer.attributes) {
        const {location,format,offset}=attribute,formatInfo=vertexFormats[format];
        if(!own(vertexFormats,format)||inputs.get(location)!==formatInfo[0])
            throw Error('PSO vertex input mismatch at location '+location);
        inputs.delete(location);
        attributes.push({location,format:formatInfo[1],stream:buffer.slot,offset,stride:buffer.stride,
            isNormalized:format==='unorm8x4',isInstanced:buffer.stepMode==='instance'});
    }
    if(inputs.size)throw Error('Missing PSO vertex input at location '+Math.min(...inputs.keys()));
    const outputs=new Map(fragment.outputs.map(o=>[o.location,o.type]));
    const colorTargets=descriptor.colorTargets.map((color,location)=>{
        if(outputs.get(location)!=='f32x4')throw Error('PSO fragment output mismatch at location '+location);
        outputs.delete(location);
        if(!own(colorFormats,color.format))throw Error('Unsupported GFX color target projection: '+color.format);
        return {location,format:colorFormats[color.format]};
    });
    if(outputs.size)throw Error('Missing PSO color target at location '+Math.min(...outputs.keys()));
    return {attributes:attributes.sort((a,b)=>a.location-b.location),colorTargets};
}
module.exports={projectBindings,projectGraphics};
