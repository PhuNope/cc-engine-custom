'use strict';
const {normalizeDepthBias}=require('./advanced-raster-state.cjs');
// Match GFX DynamicStateFlagBit and StencilFace. In Cocos the compare
// command sets reference AND compare mask, so they are inseparable here.
const Dynamic=Object.freeze({DEPTH_BIAS:2,STENCIL_WRITE_MASK:16,STENCIL_COMPARE_MASK:32});
const allowed=2|16|32,stencilFlags=16|32;
const own=(o,k)=>Object.hasOwn(o,k);
const faces=['front','back'];
const zeroBias=()=>({constantFactor:0,slopeFactor:0,clamp:0});
function flags(value) {
    if(!Number.isSafeInteger(value)||value<0||value>allowed||(value&~allowed)!==0)
        throw Error('Unsupported dynamic state flags');
    return value;
}
function record(v,keys,label) {
    if(!v||typeof v!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(v))||
        Object.keys(v).length!==keys.length||keys.some(k=>!own(v,k)))throw Error('Invalid '+label);
}
function byte(v) {
    if(!Number.isInteger(v)||v<0||v>255)throw Error('Invalid dynamic stencil value');
    return v===0?0:v;
}
function validateApplicability(policy,mask,target) {
    if(mask&&target!=='linux-vulkan')throw Error('Dynamic state requires linux-vulkan');
    if(mask&Dynamic.DEPTH_BIAS) {
        if(!policy.depthBias||policy.topology!=='triangle-list'||!policy.depthStencil)
            throw Error('Dynamic depth bias requires enabled bias, triangle topology and depth attachment');
    }
    if(mask&stencilFlags) {
        if(policy.depthStencil?.format!=='depth24plus-stencil8'||policy.depthStencil.stencil?.mode!=='static-per-face')
            throw Error('Dynamic stencil requires per-face stencil state');
    }
}
// Planner accepts only canonical placeholders; a caller cannot silently
// drop nonzero draw values by adding a dynamic flag to a fixed descriptor.
function normalizeDynamicPipelineState(policy,target) {
    const mask=flags(own(policy,'dynamicStates')?policy.dynamicStates:0);
    validateApplicability(policy,mask,target);
    if(mask&Dynamic.DEPTH_BIAS) {
        if(Object.values(policy.depthBias).some(v=>v!==0))
            throw Error('Dynamic depth bias requires zero PSO placeholders');
    }
    if(mask&stencilFlags)for(const face of faces) {
        const s=policy.depthStencil.stencil[face];
        if((mask&Dynamic.STENCIL_WRITE_MASK)&&s.writeMask!==0||
            (mask&Dynamic.STENCIL_COMPARE_MASK)&&(s.readMask!==0||s.reference!==0))
            throw Error('Dynamic stencil requires zero PSO placeholders');
    }
    return mask?{dynamicStates:mask}:{};
}
// Split an already resolved fixed graphics policy; retain all authored
// dynamic values in a separate draw-state object, never in the PSO key.
function splitDynamicRasterState(policy,requested,target='linux-vulkan') {
    const mask=flags(requested),out=structuredClone(policy),drawState={};
    if(own(out,'dynamicStates'))throw Error('Expected fixed render policy');
    validateApplicability(out,mask,target);
    if(mask&Dynamic.DEPTH_BIAS) {
        drawState.depthBias=normalizeDepthBias(out.depthBias);
        out.depthBias=zeroBias();
    }
    if(mask&stencilFlags) {
        drawState.stencil={};
        for(const face of faces) {
            const s=out.depthStencil.stencil[face],values={};
            if(mask&Dynamic.STENCIL_WRITE_MASK){values.writeMask=byte(s.writeMask);s.writeMask=0;}
            if(mask&Dynamic.STENCIL_COMPARE_MASK){
                values.reference=byte(s.reference);values.readMask=byte(s.readMask);s.reference=0;s.readMask=0;
            }
            drawState.stencil[face]=values;
        }
    }
    if(mask)out.dynamicStates=mask;
    normalizeDynamicPipelineState(out,target);
    return {policy:out,drawState};
}
// Pure command recipe for a future renderer adapter. Exact argument
// order follows CommandBuffer, and both faces are always set to avoid
// inheriting stale state. This function does not execute GPU commands.
function projectDynamicDrawCommands(policy,drawState,target='linux-vulkan') {
    const {dynamicStates:mask=0}=normalizeDynamicPipelineState(policy,target);
    const keys=[...(mask&Dynamic.DEPTH_BIAS?['depthBias']:[]),...(mask&stencilFlags?['stencil']:[])];
    record(drawState,keys,'dynamic draw state');
    const commands=[];
    if(mask&Dynamic.DEPTH_BIAS) {
        const bias=normalizeDepthBias(drawState.depthBias);
        if(!bias)throw Error('Missing dynamic depth bias');
        commands.push({method:'setDepthBias',args:[bias.constantFactor,bias.clamp,bias.slopeFactor]});
    }
    if(mask&stencilFlags) {
        record(drawState.stencil,faces,'dynamic stencil faces');
        for(let i=0;i<faces.length;i++) {
            const v=drawState.stencil[faces[i]],face=i+1;
            record(v,[...(mask&Dynamic.STENCIL_WRITE_MASK?['writeMask']:[]),
                ...(mask&Dynamic.STENCIL_COMPARE_MASK?['reference','readMask']:[])],'dynamic stencil face');
            if(mask&Dynamic.STENCIL_WRITE_MASK)commands.push({method:'setStencilWriteMask',args:[face,byte(v.writeMask)]});
            if(mask&Dynamic.STENCIL_COMPARE_MASK)commands.push({method:'setStencilCompareMask',args:[face,byte(v.reference),byte(v.readMask)]});
        }
    }
    return commands;
}
module.exports={Dynamic,normalizeDynamicPipelineState,splitDynamicRasterState,projectDynamicDrawCommands};
