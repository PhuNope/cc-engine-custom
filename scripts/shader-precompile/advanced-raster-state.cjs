'use strict';
// Shared optional graphics descriptor fields. Keep disabled state absent
// from normalized v1 descriptors so existing pipeline keys remain stable.
const keys=Object.freeze(['alphaToCoverage','depthBias','dynamicStates']);
const own=(o,k)=>Object.hasOwn(o,k);
function advancedRasterKeys(value) {return keys.filter(k=>own(value??{},k));}
function biasNumber(value) {
    if(typeof value!=='number'||!Number.isFinite(value)||Math.abs(value)>1e6)
        throw Error('Invalid depth bias coefficient');
    // VkPipelineRasterizationStateCreateInfo uses float32. Normalize
    // before hashing so two JS numbers representing one float share a key.
    const n=Math.fround(value);
    return n===0?0:n;
}
function normalizeDepthBias(value) {
    if(value===null)return null;
    const fields=['constantFactor','slopeFactor','clamp'];
    if(!value||typeof value!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(value))||
        Object.keys(value).length!==fields.length||fields.some(k=>!own(value,k)))
        throw Error('Invalid depth bias state');
    return Object.fromEntries(fields.map(k=>[k,biasNumber(value[k])]));
}
function normalizeAdvancedRasterState(value,target) {
    const out={};
    if(own(value,'alphaToCoverage')) {
        if(typeof value.alphaToCoverage!=='boolean')throw Error('Invalid alpha-to-coverage state');
        if(value.alphaToCoverage) {
            if(value.sampleCount!==4||!value.colorTargets.length)
                throw Error('Alpha-to-coverage requires MSAA 4x and a color attachment');
            out.alphaToCoverage=true;
        }
    }
    if(own(value,'depthBias')) {
        const bias=normalizeDepthBias(value.depthBias);
        if(bias!==null) {
            if(value.topology!=='triangle-list'||!value.depthStencil)
                throw Error('Depth bias requires triangle topology and a depth attachment');
            out.depthBias=bias;
        }
    }
    if(Object.keys(out).length&&target!=='linux-vulkan')
        throw Error('Advanced raster state requires linux-vulkan');
    return out;
}
module.exports={advancedRasterKeys,normalizeDepthBias,normalizeAdvancedRasterState};
