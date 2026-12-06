'use strict';
// Subset of cocos/gfx/base/{define,pipeline-sub-state}.ts and
// Pass.fillPipelineInfo. Numeric Material values and authored Effect
// enum tokens map to the same canonical PSO values. Do not guess state
// that cannot be represented by pipeline-plan v1.
const own=(o,k)=>Object.hasOwn(o,k);
function mapping(v,keys,label) {
    if(!v||typeof v!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(v))||
        Object.keys(v).some(k=>!keys.includes(k)))throw Error('Unsupported '+label);
    return v;
}
function choice(v,values,label) {
    const n=typeof v==='string'?values.indexOf(v):v;
    if(!Number.isSafeInteger(n)||n<0||n>=values.length||values[n]===null)
        throw Error('Unsupported '+label+': '+String(v));
    return values[n];
}
function bool(v,label) {
    if(typeof v!=='boolean')throw Error('Invalid '+label);
    return v;
}
const primitive=['point_list','line_list',null,null,null,null,null,'triangle_list'];
const culls=['none','front','back'];
const compare=['never','less','equal','less_equal','greater','not_equal','greater_equal','always'];
const factors=['zero','one','src_alpha','dst_alpha','one_minus_src_alpha','one_minus_dst_alpha',
    'src_color','dst_color','one_minus_src_color','one_minus_dst_color','src_alpha_saturate'];
const factorMap=['zero','one','src-alpha','dst-alpha','one-minus-src-alpha','one-minus-dst-alpha',
    'src','dst','one-minus-src','one-minus-dst','src-alpha-saturated'];
const ops=['add','sub','rev_sub','min','max'];
const opMap=['add','subtract','reverse-subtract','min','max'];
const rasterDefaults={isDiscard:false,polygonMode:0,shadeModel:0,depthBiasEnabled:false,depthBias:0,
    depthBiasClamp:0,depthBiasSlop:0,isDepthClip:true,isMultisample:false,lineWidth:1};
const stencilOps=['zero','keep','replace','incr','decr','invert','incr_wrap','decr_wrap'];
const stencilOpMap=['zero','keep','replace','increment-clamp','decrement-clamp','invert','increment-wrap','decrement-wrap'];
const stencilDefaults=Object.fromEntries(['Front','Back'].flatMap(side=>[
    ['stencilTest'+side,false],['stencilFunc'+side,7],['stencilReadMask'+side,65535],['stencilWriteMask'+side,65535],
    ['stencilFailOp'+side,1],['stencilZFailOp'+side,1],['stencilPassOp'+side,1],['stencilRef'+side,1]
]));
const stateKeys=['primitive','dynamicStates','rasterizerState','depthStencilState','blendState'];
const targetDefaults={blend:false,blendSrc:1,blendDst:0,blendEq:0,blendSrcAlpha:1,blendDstAlpha:0,blendAlphaEq:0,blendColorMask:15};
function defaultOnly(v,defaults,label) {
    for(const k of Object.keys(defaults))if(own(v,k)&&v[k]!==defaults[k])
        throw Error('Unsupported '+label+' '+k);
}
function stencilMask(value,label) {
    if(!Number.isSafeInteger(value)||value<0||value>0xffffffff)throw Error('Invalid '+label);
    // The contract uses an 8-bit stencil attachment. GFX defaults are
    // 0xffff; only the low eight mask bits affect the attachment.
    return value&255;
}
function stencilReference(value) {
    if(!Number.isSafeInteger(value)||value<0||value>255)throw Error('Invalid stencil reference');
    return value;
}
function stencilFace(state,side) {
    const enabled=bool(state['stencilTest'+side],'stencil test');
    const op=key=>stencilOpMap[stencilOps.indexOf(choice(state[key+side],stencilOps,'stencil operation'))];
    const face={compare:choice(state['stencilFunc'+side],compare,'stencil comparison').replaceAll('_','-'),
        fail:op('stencilFailOp'),depthFail:op('stencilZFailOp'),pass:op('stencilPassOp'),
        readMask:stencilMask(state['stencilReadMask'+side],'stencil read mask'),
        writeMask:stencilMask(state['stencilWriteMask'+side],'stencil write mask'),
        reference:stencilReference(state['stencilRef'+side])};
    // Vulkan has one stencilTestEnable. A disabled face is equivalent
    // to an always-pass, no-write face while the other face is enabled.
    return {enabled,face:enabled?face:{compare:'always',fail:'keep',depthFail:'keep',pass:'keep',
        readMask:0,writeMask:0,reference:0}};
}
function resolveStencil(state,format) {
    const front=stencilFace(state,'Front'),back=stencilFace(state,'Back');
    if(!front.enabled&&!back.enabled)return null;
    if(format!=='depth24plus-stencil8')throw Error('Stencil requires stencil attachment');
    return {mode:'static-per-face',front:front.face,back:back.face};
}
function resolveRenderPolicy(effectPass,materialOverride,context) {
    const ctx=mapping(context,['vertexBuffers','colorFormats','depthFormat','sampleCount'],'renderer context');
    if(Object.keys(ctx).length!==4||!Array.isArray(ctx.vertexBuffers)||!Array.isArray(ctx.colorFormats)||
        ctx.colorFormats.length>1||![1,4].includes(ctx.sampleCount)||
        !(ctx.depthFormat===null||typeof ctx.depthFormat==='string'))
        throw Error('Invalid renderer context (single color attachment supported)');
    if(!effectPass||typeof effectPass!=='object')throw Error('Invalid effect render state');
    const override=mapping(materialOverride,stateKeys,'Material state override');
    let topology='triangle-list',cullMode='back',frontFace='ccw',depthTest=true,depthWrite=true,depthCompare='less';
    const target={...targetDefaults},stencilState={...stencilDefaults};
    // Apply authored state then the same pass-index Material override,
    // matching Pass.fillPipelineInfo's partial assignment per blend target.
    for(const layer of [effectPass,override]) {
        if(own(layer,'primitive'))topology=choice(layer.primitive,primitive,'primitive').replaceAll('_','-');
        if(own(layer,'dynamicStates')&&layer.dynamicStates!==0)throw Error('Unsupported dynamic states');
        if(own(layer,'rasterizerState')) {
            const rs=mapping(layer.rasterizerState,['cullMode','isFrontFaceCCW',...Object.keys(rasterDefaults)],'rasterizer state');
            defaultOnly(rs,rasterDefaults,'rasterizer state');
            if(own(rs,'cullMode'))cullMode=choice(rs.cullMode,culls,'cull mode');
            if(own(rs,'isFrontFaceCCW'))frontFace=bool(rs.isFrontFaceCCW,'front face')?'ccw':'cw';
        }
        if(own(layer,'depthStencilState')) {
            const ds=mapping(layer.depthStencilState,['depthTest','depthWrite','depthFunc',...Object.keys(stencilDefaults)],'depth stencil state');
            for(const key of Object.keys(stencilDefaults))if(own(ds,key))stencilState[key]=ds[key];
            if(own(ds,'depthTest'))depthTest=bool(ds.depthTest,'depth test');
            if(own(ds,'depthWrite'))depthWrite=bool(ds.depthWrite,'depth write');
            if(own(ds,'depthFunc'))depthCompare=choice(ds.depthFunc,compare,'depth comparison').replaceAll('_','-');
        }
        if(own(layer,'blendState')) {
            const bs=mapping(layer.blendState,['targets','isA2C','isIndepend','blendColor'],'blend state');
            defaultOnly(bs,{isA2C:false,isIndepend:false},'blend state');
            if(own(bs,'blendColor'))throw Error('Unsupported blend constant');
            if(own(bs,'targets')) {
                if(!Array.isArray(bs.targets)||bs.targets.length>1)throw Error('Unsupported multiple blend targets');
                if(bs.targets.length)Object.assign(target,mapping(bs.targets[0],Object.keys(targetDefaults),'blend target'));
            }
        }
    }
    if(!depthTest&&depthWrite)throw Error('Unsupported depth write with disabled depth test');
    if(ctx.depthFormat===null&&(depthTest||depthWrite))throw Error('Depth state requires renderer depth attachment');
    const stencil=resolveStencil(stencilState,ctx.depthFormat);
    const depthStencil=ctx.depthFormat===null?null:{format:ctx.depthFormat,depthWrite,
        depthCompare:depthTest?depthCompare:'always',stencil};
    if(!Number.isSafeInteger(target.blendColorMask)||target.blendColorMask<0||target.blendColorMask>15)
        throw Error('Invalid color write mask');
    function component(src,dst,op) {
        const a=factorMap[factors.indexOf(choice(target[src],factors,'blend factor'))];
        const b=factorMap[factors.indexOf(choice(target[dst],factors,'blend factor'))];
        const c=opMap[ops.indexOf(choice(target[op],ops,'blend operation'))];
        // min/max ignore factors in Vulkan; canonicalize to the planner's
        // required representation. Other factors remain exact.
        return ['min','max'].includes(c)?{src:'one',dst:'one',op:c}:{src:a,dst:b,op:c};
    }
    const blend=bool(target.blend,'blend enabled')?{
        color:component('blendSrc','blendDst','blendEq'),alpha:component('blendSrcAlpha','blendDstAlpha','blendAlphaEq')
    }:null;
    if(!ctx.colorFormats.length&&(blend||target.blendColorMask!==15))throw Error('Color state requires renderer color attachment');
    return {vertexBuffers:structuredClone(ctx.vertexBuffers),topology,cullMode,frontFace,
        colorTargets:ctx.colorFormats.map(format=>({format,writeMask:target.blendColorMask,blend})),
        depthStencil,sampleCount:ctx.sampleCount};
}
// Opt-in UI mask stage policy, matching StencilManager.setStateFromStage.
// The caller supplies only stages actually needed by a renderer. No
// automatic discovery, dynamic state or EXIT_LEVEL approximation.
function applyUiMaskStencil(policy,stage,depth) {
    if(!['disabled','clear','clear-inverted','enter','enter-inverted','enabled'].includes(stage)||
        !Number.isSafeInteger(depth)||depth<(stage==='disabled'?0:1)||depth>8||
        (stage==='disabled'&&depth!==0))throw Error('Invalid UI mask stage or depth');
    const out=structuredClone(policy);
    if(stage==='disabled') {
        if(out.depthStencil)out.depthStencil.stencil=null;
        return out;
    }
    if(out.depthStencil?.format!=='depth24plus-stencil8')throw Error('UI mask requires stencil attachment');
    const bit=1<<(depth-1),reference=(1<<depth)-1;
    const enabled=stage==='enabled';
    const face={compare:enabled?'equal':'never',
        fail:enabled?'keep':['clear','enter-inverted'].includes(stage)?'zero':'replace',
        depthFail:'keep',pass:'keep',readMask:enabled?reference:bit,writeMask:bit,
        reference:enabled?reference:bit};
    out.depthStencil.stencil={mode:'static-per-face',front:face,back:{...face}};
    return out;
}
module.exports={resolveRenderPolicy,applyUiMaskStencil};
