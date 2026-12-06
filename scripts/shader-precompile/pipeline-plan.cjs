'use strict';
const {createHash}=require('node:crypto');
const {normalizeBufferLayout}=require('./typed-buffer-layout.cjs');
const {normalizeRuntimeArray}=require('./runtime-storage-layout.cjs');
const {planShaders}=require('./shader-plan.cjs');
const {bindShaderSources}=require('./shader-sources.cjs');
const {advancedRasterKeys,normalizeAdvancedRasterState}=require('./advanced-raster-state.cjs');
const {normalizeDynamicPipelineState}=require('./dynamic-raster-state.cjs');
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const order=(a,b)=>a<b?-1:a>b?1:0;
function record(value,keys,label) {
    if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value))||Object.keys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(value,k)))throw Error('Invalid '+label);
}
function one(value,choices,label) {if(!choices.includes(value))throw Error('Invalid '+label);return value;}
function integer(value,min,max,label) {if(!Number.isSafeInteger(value)||value<min||value>max)throw Error('Invalid '+label);return value;}
function bool(value,label) {return one(value,[true,false],label);}
function array(value,max,label) {if(!Array.isArray(value)||value.length>max)throw Error('Invalid '+label);return value;}
function hash(value) {if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))throw Error('Invalid shader plan key');return value;}
function token(value,label) {if(typeof value!=='string'||!/^[A-Za-z0-9_.:/-]{1,128}$/.test(value))throw Error('Invalid '+label);return value;}
const comparisons=['never','less','equal','less-equal','greater','not-equal','greater-equal','always'];
const stencilOps=['keep','zero','replace','invert','increment-clamp','decrement-clamp','increment-wrap','decrement-wrap'];
const blendFactors=['zero','one','src','one-minus-src','src-alpha','one-minus-src-alpha','dst','one-minus-dst','dst-alpha','one-minus-dst-alpha','src-alpha-saturated'];
const formats={'float32':4,'float32x2':8,'float32x3':12,'float32x4':16,'uint32':4,'uint32x2':8,'uint32x4':16,'unorm8x4':4};
const colorFormats=['rgba8unorm','rgba8unorm-srgb','bgra8unorm','bgra8unorm-srgb','rgba16float'];
function vertexBuffers(value) {
    const slots=new Set(),locations=new Set();
    return array(value,8,'vertex buffers').map(b=>{
        record(b,['slot','stride','stepMode','attributes'],'vertex buffer');
        const slot=integer(b.slot,0,7,'vertex slot'),stride=integer(b.stride,4,2048,'vertex stride');
        if(slots.has(slot)||stride%4)throw Error('Duplicate slot or unaligned stride');slots.add(slot);
        const ranges=[];
        const attributes=array(b.attributes,16,'attributes').map(a=>{
            record(a,['location','offset','format'],'vertex attribute');
            const location=integer(a.location,0,15,'attribute location'),offset=integer(a.offset,0,stride-1,'attribute offset');
            const format=one(a.format,Object.keys(formats),'vertex format'),end=offset+formats[format];
            if(locations.has(location)||offset%4||end>stride||ranges.some(([lo,hi])=>offset<hi&&end>lo))throw Error('Invalid overlapping or unaligned vertex attribute');
            locations.add(location);ranges.push([offset,end]);return {location,offset,format};
        }).sort((a,b)=>a.location-b.location);
        if(!attributes.length)throw Error('Empty vertex buffer');
        return {slot,stride,stepMode:one(b.stepMode,['vertex','instance'],'step mode'),attributes};
    }).sort((a,b)=>a.slot-b.slot);
}
function blendComponent(value) {
    record(value,['src','dst','op'],'blend component');
    const op=one(value.op,['add','subtract','reverse-subtract','min','max'],'blend op');
    const src=one(value.src,blendFactors,'blend source'),dst=one(value.dst,blendFactors,'blend destination');
    if(['min','max'].includes(op)&&(src!=='one'||dst!=='one'))throw Error('Min/max blend requires one factors');
    return {src,dst,op};
}
function colorTarget(value) {
    record(value,['format','writeMask','blend'],'color target');
    let blend=null;
    if(value.blend!==null){record(value.blend,['color','alpha'],'blend');blend={color:blendComponent(value.blend.color),alpha:blendComponent(value.blend.alpha)};}
    return {format:one(value.format,colorFormats,'color format'),writeMask:integer(value.writeMask,0,15,'color write mask'),blend};
}
function stencilFace(value) {
    record(value,['compare','fail','depthFail','pass'],'stencil face');
    return {compare:one(value.compare,comparisons,'stencil compare'),fail:one(value.fail,stencilOps,'stencil fail'),depthFail:one(value.depthFail,stencilOps,'stencil depth fail'),pass:one(value.pass,stencilOps,'stencil pass')};
}
function staticStencilFace(value) {
    record(value,['compare','fail','depthFail','pass','readMask','writeMask','reference'],'static stencil face');
    const {readMask,writeMask,reference,...face}=value;
    return {...stencilFace(face),readMask:integer(readMask,0,255,'stencil read mask'),
        writeMask:integer(writeMask,0,255,'stencil write mask'),reference:integer(reference,0,255,'stencil reference')};
}
function depthStencil(value,target) {
    if(value===null)return null;
    record(value,['format','depthWrite','depthCompare','stencil'],'depth stencil');
    const format=one(value.format,['depth16unorm','depth24plus','depth24plus-stencil8','depth32float'],'depth format');
    let stencil=null;
    if(value.stencil!==null){
        if(format!=='depth24plus-stencil8')throw Error('Stencil requires stencil attachment');
        if(Object.hasOwn(value.stencil,'mode')) {
            record(value.stencil,['mode','front','back'],'static stencil');
            if(value.stencil.mode!=='static-per-face'||target!=='linux-vulkan')
                throw Error('Static per-face stencil requires linux-vulkan');
            stencil={mode:'static-per-face',front:staticStencilFace(value.stencil.front),back:staticStencilFace(value.stencil.back)};
        } else {
            // Preserve legacy contract and identity exactly. Its reference
            // is external to the descriptor; never reinterpret it as static.
            record(value.stencil,['front','back','readMask','writeMask'],'stencil');
            stencil={front:stencilFace(value.stencil.front),back:stencilFace(value.stencil.back),readMask:integer(value.stencil.readMask,0,255,'stencil read mask'),writeMask:integer(value.stencil.writeMask,0,255,'stencil write mask')};
        }
    }
    return {format,depthWrite:bool(value.depthWrite,'depth write'),depthCompare:one(value.depthCompare,comparisons,'depth compare'),stencil};
}
const bindingKinds=['uniform-buffer','read-only-storage-buffer','storage-buffer','sampler','non-filtering-sampler','comparison-sampler','texture-2d-float','texture-2d-unfilterable-float','texture-2d-depth','combined-texture-2d-float','separate-texture-2d-float','separate-sampler','storage-texture-2d-rgba8unorm-write'];
function bindingLayout(value,stages,target) {
    const used=new Set();
    return array(value,64,'resource bindings').map(b=>{
        record(b,['group','binding','kind','visibility','minBytes',...(Object.hasOwn(b??{},'runtimeArray')?['runtimeArray']:[]),...(Object.hasOwn(b??{},'bufferLayout')?['bufferLayout']:[])],'resource binding');
        const group=integer(b.group,0,3,'binding group'),binding=integer(b.binding,0,31,'binding index'),key=group+':'+binding;
        if(used.has(key))throw Error('Duplicate resource binding: '+key);used.add(key);
        const kind=one(b.kind,bindingKinds,'binding kind');
        if(['separate-texture-2d-float','separate-sampler'].includes(kind)&&!target.endsWith('-vulkan'))throw Error('Separate Vulkan resource is unsupported for '+target);
        if(target==='web-webgpu'&&kind==='combined-texture-2d-float')throw Error('Combined texture/sampler is unsupported for '+target);
        if(['web-webgl2','android-gles3'].includes(target)&&kind.includes('storage'))throw Error('Unsupported storage binding for '+target);
        const visibility=array(b.visibility,stages.length,'stage visibility').map(v=>one(v,stages,'stage visibility')).sort(order);
        if(!visibility.length||new Set(visibility).size!==visibility.length)throw Error('Invalid stage visibility');
        const minBytes=integer(b.minBytes,kind.endsWith('-buffer')?1:0,kind.endsWith('-buffer')?16777216:0,'minimum binding bytes');
        const runtimeArray=Object.hasOwn(b,'runtimeArray')?normalizeRuntimeArray(b.runtimeArray,kind,minBytes):undefined;
        return {group,binding,kind,visibility,minBytes,...(runtimeArray?{runtimeArray}:{}),...(Object.hasOwn(b,'bufferLayout')?
            {bufferLayout:normalizeBufferLayout(b.bufferLayout,kind,minBytes,runtimeArray)}:{})};
    }).sort((a,b)=>a.group-b.group||a.binding-b.binding);
}
function normalizePipeline(value,target) {
    const kind=one(value?.kind,['graphics','compute'],'pipeline kind');
    const roles=kind==='graphics'?['vertex','fragment']:['compute'];
    record(value,['package','id','kind','stages','bindings',...(kind==='graphics'?['vertexBuffers','topology','cullMode','frontFace','colorTargets','depthStencil','sampleCount',...advancedRasterKeys(value)]:[])],'pipeline descriptor');
    record(value.stages,roles,'pipeline stages');
    const stages=Object.fromEntries(roles.map(role=>{
        const s=value.stages[role];record(s,['planKey','entryPoint'],'shader stage');
        if(typeof s.entryPoint!=='string'||!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(s.entryPoint))throw Error('Invalid entry point');
        return [role,{planKey:hash(s.planKey),entryPoint:s.entryPoint}];
    }));
    const base={package:token(value.package,'pipeline package'),id:token(value.id,'pipeline ID'),kind,stages,bindings:bindingLayout(value.bindings,roles,target)};
    if(kind==='compute')return base;
    const colorTargets=array(value.colorTargets,4,'color targets').map(colorTarget),depth=depthStencil(value.depthStencil,target);
    if(!colorTargets.length&&!depth)throw Error('Pipeline requires attachment');
    // Contract cap of four is not a device capability claim. Legacy GL
    // backends require an extension for indexed blend/write masks; no
    // device/extension evidence is available at host planning time.
    if(['web-webgl2','android-gles3'].includes(target)&&colorTargets.length>1) {
        const state=c=>JSON.stringify({writeMask:c.writeMask,blend:c.blend});
        if(colorTargets.some(c=>state(c)!==state(colorTargets[0])))
            throw Error('Independent color attachment blend/write mask unsupported for '+target);
    }
    const graphics={...base,vertexBuffers:vertexBuffers(value.vertexBuffers),topology:one(value.topology,['triangle-list','line-list','point-list'],'topology'),cullMode:one(value.cullMode,['none','front','back'],'cull mode'),frontFace:one(value.frontFace,['cw','ccw'],'front face'),colorTargets,depthStencil:depth,sampleCount:one(value.sampleCount,[1,4],'sample count')};
    const advanced=Object.fromEntries(advancedRasterKeys(value).map(k=>[k,value[k]]));
    const normalized={...graphics,...normalizeAdvancedRasterState({...graphics,...advanced},target)};
    const dynamicInput={...normalized,...(Object.hasOwn(advanced,'dynamicStates')?{dynamicStates:advanced.dynamicStates}:{})};
    return {...normalized,...normalizeDynamicPipelineState(dynamicInput,target)};
}
// Host-only descriptor identity. Device feature limits, reflection and compiled
// shader entry points are intentionally not asserted by this planning contract.
function planPipelines(request,artifactManifest,sourceManifest,reader,manifest,metadataRoots=[]) {
    const plan=planShaders(request);
    record(manifest,['version','pipelines'],'pipeline manifest');
    if(manifest.version!==1)throw Error('Invalid pipeline manifest version');
    const packages=new Map(plan.packages.map(p=>[p.id,p])),variants=new Map(plan.jobs.map(j=>[j.key,j])),ids=new Set();
    const descriptors=array(manifest.pipelines,4096,'pipeline count').map(v=>normalizePipeline(v,plan.target));
    for(const d of descriptors){
        const key=JSON.stringify([d.package,d.id]);if(ids.has(key))throw Error('Duplicate pipeline ID: '+d.package+'/'+d.id);ids.add(key);
        if(!packages.has(d.package))throw Error('Pipeline package is not selected: '+d.package);
        const pending=[d.package],reachable=new Set();
        while(pending.length){const id=pending.pop();if(reachable.has(id))continue;reachable.add(id);pending.push(...packages.get(id).dependencies);}
        for(const s of Object.values(d.stages)){
            const variant=variants.get(s.planKey);
            if(!variant||variant.variant.kind!==(d.kind==='graphics'?'raster':'compute')||!variant.packages.some(p=>reachable.has(p)))throw Error('Unavailable or incompatible pipeline shader: '+d.package+'/'+d.id);
        }
    }
    const bound=bindShaderSources(request,artifactManifest,sourceManifest,reader,metadataRoots);
    const sources=new Map(bound.report.jobs.map(j=>[j.planKey,j])),jobs=new Map();
    for(const d of descriptors){
        const {package:pkg,id,stages,...state}=d;
        const resolved=Object.fromEntries(Object.entries(stages).map(([role,s])=>[role,{sourceKey:sources.get(s.planKey).sourceKey,entryPoint:s.entryPoint}]));
        const descriptor={...state,stages:resolved};
        const key=digest({version:1,target:plan.target,descriptor});
        if(!jobs.has(key))jobs.set(key,{key,descriptor,phase:'on-demand',consumers:[]});
        const job=jobs.get(key);job.consumers.push({package:pkg,id});if(packages.get(pkg).phase==='boot')job.phase='boot';
    }
    const sortedJobs=[...jobs.values()].sort((a,b)=>order(a.key,b.key));
    for(const job of sortedJobs)job.consumers.sort((a,b)=>order(a.package,b.package)||order(a.id,b.id));
    const report={version:1,status:'pipelines-planned',buildQualified:false,target:plan.target,sourceFingerprint:bound.report.fingerprint,jobs:sortedJobs};
    return {...report,fingerprint:digest(report)};
}
module.exports={planPipelines};
