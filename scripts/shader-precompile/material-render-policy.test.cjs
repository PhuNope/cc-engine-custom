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
        {depthStencilState:{unknownStencil:true}},{blendState:{isA2C:true}},
        {blendState:{targets:[{blend:true,blendSrc:11}]}},{phase:'other'},
        {depthStencilState:{depthTest:false}}
    ])assert.throws(()=>resolveRenderPolicy({},override,ctx),/Unsupported/);
    assert.throws(()=>resolveRenderPolicy({}, {},{...ctx,depthFormat:null}),/requires renderer depth/);
    assert.throws(()=>resolveRenderPolicy({}, {},{...ctx,colorFormats:['rgba8unorm','rgba8unorm']}),/single color attachment/);
});

test('per-face material stencil overrides preserve authored state and normalize GFX masks',()=>{
    const context={...ctx,depthFormat:'depth24plus-stencil8'};
    const effect={depthStencilState:{depthTest:false,depthWrite:false,stencilTestFront:true,stencilFuncFront:'equal',
        stencilPassOpFront:'replace',stencilRefFront:3,stencilWriteMaskFront:2}};
    const override={depthStencilState:{stencilTestBack:true,stencilFuncBack:0,stencilFailOpBack:0,stencilRefBack:1}};
    const stencil=resolveRenderPolicy(effect,override,context).depthStencil.stencil;
    assert.deepEqual(stencil,{mode:'static-per-face',
        front:{compare:'equal',fail:'keep',depthFail:'keep',pass:'replace',readMask:255,writeMask:2,reference:3},
        back:{compare:'never',fail:'zero',depthFail:'keep',pass:'keep',readMask:255,writeMask:255,reference:1}});
    const single=resolveRenderPolicy(effect,{},context).depthStencil.stencil;
    assert.deepEqual(single.back,{compare:'always',fail:'keep',depthFail:'keep',pass:'keep',readMask:0,writeMask:0,reference:0});
    assert.equal(resolveRenderPolicy(effect,{depthStencilState:{stencilTestFront:false}},context).depthStencil.stencil,null);
    assert.throws(()=>resolveRenderPolicy(effect,{},ctx),/Stencil requires stencil attachment/);
    assert.throws(()=>resolveRenderPolicy(effect,{depthStencilState:{stencilRefFront:256}},context),/Invalid stencil reference/);
});
test('UI mask stages match eight-bit nesting patterns and preserve depth and blend',()=>{
    const {applyUiMaskStencil}=require('./material-render-policy.cjs');
    const base=resolveRenderPolicy({depthStencilState:{depthTest:false,depthWrite:false}}, {},{...ctx,depthFormat:'depth24plus-stencil8'});
    for(let depth=1;depth<=8;depth++) {
        const bit=1<<(depth-1),ref=(1<<depth)-1;
        for(const [stage,compare,fail] of [['clear','never','zero'],['clear-inverted','never','replace'],
            ['enter','never','replace'],['enter-inverted','never','zero'],['enabled','equal','keep']]) {
            const p=applyUiMaskStencil(base,stage,depth),s=p.depthStencil.stencil,enabled=stage==='enabled';
            assert.deepEqual(s.front,{compare,fail,depthFail:'keep',pass:'keep',readMask:enabled?ref:bit,
                writeMask:bit,reference:enabled?ref:bit});
            assert.deepEqual(s.front,s.back);assert.equal(p.depthStencil.depthWrite,false);
            assert.deepEqual(p.colorTargets,base.colorTargets);
        }
    }
    assert.equal(base.depthStencil.stencil,null);
    assert.equal(applyUiMaskStencil(base,'disabled',0).depthStencil.stencil,null);
    for(const [stage,depth] of [['enabled',0],['enter',9],['exit',1],['disabled',1]])
        assert.throws(()=>applyUiMaskStencil(base,stage,depth),/Invalid UI mask/);
    assert.throws(()=>applyUiMaskStencil({...base,depthStencil:null},'enabled',1),/requires stencil attachment/);
});
