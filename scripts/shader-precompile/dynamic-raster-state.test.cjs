'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {Dynamic,splitDynamicRasterState,projectDynamicDrawCommands,normalizeDynamicPipelineState}=require('./dynamic-raster-state.cjs');
const {resolveRenderPolicy,applyUiMaskStencil}=require('./material-render-policy.cjs');
const context={vertexBuffers:[],colorFormats:['rgba8unorm'],depthFormat:'depth24plus-stencil8',sampleCount:1};
const base=()=>resolveRenderPolicy({rasterizerState:{depthBiasEnabled:true,depthBias:2,depthBiasSlop:1.5,depthBiasClamp:0.5},
    depthStencilState:{depthTest:false,depthWrite:false}}, {},context);
test('split dynamic depth bias and stencil values with exact GFX command argument order',()=>{
    const fixed=applyUiMaskStencil(base(),'enabled',3),original=structuredClone(fixed);
    const {policy,drawState}=splitDynamicRasterState(fixed,50);
    assert.deepEqual(fixed,original);assert.equal(policy.dynamicStates,50);
    assert.deepEqual(policy.depthBias,{constantFactor:0,slopeFactor:0,clamp:0});
    assert.deepEqual(projectDynamicDrawCommands(policy,drawState),[
        {method:'setDepthBias',args:[2,0.5,1.5]},
        {method:'setStencilWriteMask',args:[1,4]},{method:'setStencilCompareMask',args:[1,7,7]},
        {method:'setStencilWriteMask',args:[2,4]},{method:'setStencilCompareMask',args:[2,7,7]}
    ]);
    const other=splitDynamicRasterState(applyUiMaskStencil(base(),'enabled',1),50);
    assert.deepEqual(policy,other.policy);assert.notDeepEqual(drawState,other.drawState);
    assert.deepEqual(splitDynamicRasterState(fixed,0),{policy:fixed,drawState:{}});
});
test('partial dynamic stencil flags keep remaining fixed fields and validate every draw value',()=>{
    const fixed=applyUiMaskStencil(base(),'enabled',2);
    const {policy,drawState}=splitDynamicRasterState(fixed,Dynamic.STENCIL_COMPARE_MASK);
    assert.equal(policy.depthStencil.stencil.front.writeMask,2);
    assert.deepEqual(projectDynamicDrawCommands(policy,drawState),[
        {method:'setStencilCompareMask',args:[1,3,3]},{method:'setStencilCompareMask',args:[2,3,3]}]);
    assert.throws(()=>projectDynamicDrawCommands(policy,{}),/Invalid dynamic draw state/);
    drawState.stencil.back.reference=256;
    assert.throws(()=>projectDynamicDrawCommands(policy,drawState),/Invalid dynamic stencil value/);
    for(const flag of [1,4,8,64,-1,2.5])assert.throws(()=>splitDynamicRasterState(fixed,flag),/Unsupported dynamic state flags/);
    assert.throws(()=>splitDynamicRasterState(base(),16),/requires per-face stencil/);
    assert.throws(()=>splitDynamicRasterState({...fixed,depthBias:null},2),/requires enabled bias/);
    assert.throws(()=>splitDynamicRasterState(fixed,50,'web-webgpu'),/requires linux-vulkan/);
    assert.throws(()=>normalizeDynamicPipelineState({...fixed,dynamicStates:50},'linux-vulkan'),/zero PSO placeholders/);
});
