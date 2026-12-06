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
        {dynamicStates:1},{primitive:8},{rasterizerState:{isDiscard:true}},
        {depthStencilState:{unknownStencil:true}},{blendState:{blendColor:{}}},
        {blendState:{targets:[{blend:true,blendSrc:11}]}},{phase:'other'},
        {depthStencilState:{depthTest:false}}
    ])assert.throws(()=>resolveRenderPolicy({},override,ctx),/Unsupported/);
    assert.throws(()=>resolveRenderPolicy({}, {},{...ctx,depthFormat:null}),/requires renderer depth/);
    assert.throws(()=>resolveRenderPolicy({}, {},{...ctx,colorFormats:Array(5).fill('rgba8unorm')}),/up to four color attachments/);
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

test('shared MRT blend expands target zero and keeps attachment order and independent snapshots',()=>{
    const context={...ctx,colorFormats:['rgba8unorm','rgba16float','rgba8unorm-srgb']};
    const effect={blendState:{targets:[{blend:true,blendSrc:'src_alpha',blendDst:'one_minus_src_alpha'}]}};
    const p=resolveRenderPolicy(effect,{},context);
    assert.deepEqual(p.colorTargets.map(x=>x.format),context.colorFormats);
    assert.ok(p.colorTargets.every(x=>x.writeMask===15&&x.blend.color.src==='src-alpha'));
    p.colorTargets[0].blend.color.src='zero';
    assert.equal(p.colorTargets[1].blend.color.src,'src-alpha');
    const explicit={blendState:{isIndepend:true,targets:Array.from({length:3},()=>({...effect.blendState.targets[0]}))}};
    assert.deepEqual(resolveRenderPolicy(explicit,{},context),resolveRenderPolicy(effect,{},context));
});
test('independent MRT targets merge overrides by index and validate attachment coverage',()=>{
    const context={...ctx,colorFormats:['rgba16float','rgba16float','rgba16float']};
    const effect={blendState:{isIndepend:true,targets:[{blend:true,blendSrc:2,blendDst:4},{blend:false},{blendColorMask:7}]}};
    const override={blendState:{targets:[{}, {blend:true,blendSrc:1,blendDst:1}]}};
    const p=resolveRenderPolicy(effect,override,context);
    assert.equal(p.colorTargets[0].blend.color.src,'src-alpha');
    assert.deepEqual(p.colorTargets[1].blend.color,{src:'one',dst:'one',op:'add'});
    assert.deepEqual(p.colorTargets[2],{format:'rgba16float',writeMask:7,blend:null});
    assert.throws(()=>resolveRenderPolicy(effect,{blendState:{isIndepend:false}},context),/Conflicting blend targets/);
    assert.throws(()=>resolveRenderPolicy({blendState:{isIndepend:true,targets:[{}]}},{},context),/explicit state for each/);
    assert.throws(()=>resolveRenderPolicy(effect,{},ctx),/count exceeds/);
    assert.throws(()=>resolveRenderPolicy({blendState:{targets:[{},,{blend:false}]}},{},context),/Sparse blend targets/);
    assert.throws(()=>resolveRenderPolicy(effect,{blendState:{isIndepend:'true'}},context),/Invalid independent blend/);
    assert.throws(()=>resolveRenderPolicy(effect,{blendState:{targets:[{},{},{blendColorMask:16}]}},context),/Invalid color write mask/);
});

test('alpha-to-coverage and depth bias resolve Effect state and partial Material overrides',()=>{
    const effect={blendState:{isA2C:true},rasterizerState:{depthBiasEnabled:true,depthBias:2,
        depthBiasSlop:1.25,depthBiasClamp:0.5}};
    const context={...ctx,sampleCount:4};
    const a=resolveRenderPolicy(effect,{rasterizerState:{depthBias:-3}},context);
    assert.equal(a.alphaToCoverage,true);
    assert.deepEqual(a.depthBias,{constantFactor:-3,slopeFactor:1.25,clamp:0.5});
    assert.equal(a.colorTargets[0].blend,null);
    const off=resolveRenderPolicy(effect,{blendState:{isA2C:false},rasterizerState:{depthBiasEnabled:false}},context);
    assert.deepEqual(off,resolveRenderPolicy({}, {},context));
    assert.throws(()=>resolveRenderPolicy(effect,{},ctx),/requires MSAA 4x/);
    assert.throws(()=>resolveRenderPolicy(effect,{}, {...context,colorFormats:[]}),/requires MSAA 4x/);
    assert.throws(()=>resolveRenderPolicy({}, {rasterizerState:{depthBiasEnabled:true}}, {...ctx,depthFormat:null}),/requires renderer depth/);
    assert.throws(()=>resolveRenderPolicy({primitive:'line_list',rasterizerState:{depthBiasEnabled:true}}, {},ctx),/requires triangle topology/);
    for(const coefficient of [NaN,Infinity,1e7,'2'])assert.throws(
        ()=>resolveRenderPolicy({}, {rasterizerState:{depthBias:coefficient}},ctx),/Invalid depth bias coefficient/);
    const rounded=resolveRenderPolicy({rasterizerState:{depthBiasEnabled:true,depthBias:0.1,depthBiasSlop:-0}}, {},ctx);
    assert.equal(rounded.depthBias.constantFactor,Math.fround(0.1));
    assert.equal(Object.is(rounded.depthBias.slopeFactor,-0),false);
});
test('UI mask policy preserves supported advanced raster state',()=>{
    const {applyUiMaskStencil}=require('./material-render-policy.cjs');
    const base=resolveRenderPolicy({blendState:{isA2C:true},rasterizerState:{depthBiasEnabled:true,depthBias:2}}, {},
        {...ctx,depthFormat:'depth24plus-stencil8',sampleCount:4});
    const masked=applyUiMaskStencil(base,'enabled',2);
    assert.deepEqual(masked.depthBias,base.depthBias);assert.equal(masked.alphaToCoverage,true);
    assert.equal(masked.depthStencil.stencil.front.reference,3);
});
