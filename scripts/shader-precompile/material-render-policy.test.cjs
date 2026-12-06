'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {resolveRenderPolicy}=require('./material-render-policy.cjs');
const ctx={vertexBuffers:[],colorFormats:['rgba8unorm'],depthFormat:'depth24plus',sampleCount:1};
test('GFX defaults and numeric/symbolic state resolve to same policy',()=>{
    const defaults=resolveRenderPolicy({}, {},ctx);
    assert.equal(defaults.topology,'triangle-list');assert.equal(defaults.cullMode,'back');
    assert.deepEqual(defaults.depthStencil,{format:'depth24plus',depthWrite:true,depthCompare:'less',stencil:null});
    const effect={primitive:'line_list',rasterizerState:{cullMode:'none',isFrontFaceCCW:false},
        depthStencilState:{depthTest:false,depthWrite:false},
        blendState:{targets:[{blend:true,blendSrc:'src_alpha',blendDst:'one_minus_src_alpha',blendDstAlpha:'one_minus_src_alpha'}]}};
    const numeric={primitive:1,rasterizerState:{cullMode:0,isFrontFaceCCW:false},depthStencilState:{depthTest:false,depthWrite:false},
        blendState:{targets:[{blend:true,blendSrc:2,blendDst:4,blendDstAlpha:4}]}};
    const a=resolveRenderPolicy(effect,{},ctx);
    assert.deepEqual(a,resolveRenderPolicy({},numeric,ctx));
    assert.equal(a.frontFace,'cw');assert.equal(a.depthStencil.depthCompare,'always');
    assert.deepEqual(a.colorTargets[0].blend,{color:{src:'src-alpha',dst:'one-minus-src-alpha',op:'add'},
        alpha:{src:'one',dst:'one-minus-src-alpha',op:'add'}});
    const overridden=resolveRenderPolicy(effect,{blendState:{targets:[{blendColorMask:7}]}},ctx);
    assert.equal(overridden.colorTargets[0].writeMask,7);assert.deepEqual(overridden.colorTargets[0].blend,a.colorTargets[0].blend);
    assert.equal(resolveRenderPolicy(effect,{blendState:{targets:[{blend:false}]}},ctx).colorTargets[0].blend,null);
});
test('unsupported state fails closed before reflection',()=>{
    for(const override of [
        {dynamicStates:1},{primitive:8},{rasterizerState:{depthBiasEnabled:true}},
        {depthStencilState:{stencilTestFront:true}},{blendState:{isA2C:true}},
        {blendState:{targets:[{blend:true,blendSrc:11}]}},{phase:'other'},
        {depthStencilState:{depthTest:false}}
    ])assert.throws(()=>resolveRenderPolicy({},override,ctx),/Unsupported/);
    assert.throws(()=>resolveRenderPolicy({}, {},{...ctx,depthFormat:null}),/requires renderer depth/);
    assert.throws(()=>resolveRenderPolicy({}, {},{...ctx,colorFormats:['rgba8unorm','rgba8unorm']}),/single color attachment/);
});
