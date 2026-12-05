'use strict';
const {createHash}=require('node:crypto');
const {normalizeBufferLayout,sameBufferLayout}=require('./typed-buffer-layout.cjs');
const {normalizeRuntimeArray,sameRuntimeArray}=require('./runtime-storage-layout.cjs');
const {planShaders}=require('./shader-plan.cjs');
const {bindShaderSources}=require('./shader-sources.cjs');
const {bindYamlEffectPasses}=require('./effect-yaml.cjs');
const catalog=require('../feature-clipping/feature-catalog.json');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const digest=value=>hash(JSON.stringify(value));
const own=(obj,key)=>Object.hasOwn(obj,key);
const order=(a,b)=>a<b?-1:a>b?1:0;
function record(value,keys,label) {
    if(!value||typeof value!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(value))||
        Object.keys(value).length!==keys.length||keys.some(key=>!own(value,key)))throw Error('Invalid '+label);
}
function integer(value,min,max,label) {
    if(!Number.isSafeInteger(value)||value<min||value>max)throw Error('Invalid '+label);
    return value;
}
function list(value,max,label) {
    if(!Array.isArray(value)||value.length>max)throw Error('Invalid '+label);
    return value;
}
function sha(value) {
    if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))throw Error('Invalid reflection SHA-256');
    return value;
}
function identifier(value) {
    if(typeof value!=='string'||!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(value))throw Error('Invalid reflected entry point');
    return value;
}
const types=['f32','f32x2','f32x3','f32x4','i32','i32x2','i32x3','i32x4','u32','u32x2','u32x3','u32x4'];
const kinds=['uniform-buffer','read-only-storage-buffer','storage-buffer','sampler','non-filtering-sampler','comparison-sampler','texture-2d-float','texture-2d-unfilterable-float','texture-2d-depth','combined-texture-2d-float','separate-texture-2d-float','separate-sampler','storage-texture-2d-rgba8unorm-write'];
function locations(value) {
    const seen=new Set();
    return list(value,32,'stage locations').map(item=>{
        record(item,['location','type'],'stage location');
        const location=integer(item.location,0,31,'stage location');
        if(seen.has(location)||!types.includes(item.type))throw Error('Duplicate or unsupported stage location');
        seen.add(location);return {location,type:item.type};
    }).sort((a,b)=>a.location-b.location);
}
function resources(value,target) {
    const seen=new Set();
    return list(value,64,'reflected resources').map(item=>{
        record(item,['group','binding','kind','minBytes',...(own(item??{},'runtimeArray')?['runtimeArray']:[]),...(own(item??{},'bufferLayout')?['bufferLayout']:[])],'reflected resource');
        const group=integer(item.group,0,3,'resource group'),binding=integer(item.binding,0,31,'resource binding');
        const key=group+':'+binding,kind=item.kind;
        if(seen.has(key)||!kinds.includes(kind))throw Error('Duplicate or unsupported resource binding');
        if(['separate-texture-2d-float','separate-sampler'].includes(kind)&&!target.endsWith('-vulkan'))throw Error('Separate Vulkan resource is unsupported for '+target);
        if(target==='web-webgpu'&&kind==='combined-texture-2d-float')throw Error('Combined texture/sampler is unsupported for '+target);
        if(['web-webgl2','android-gles3'].includes(target)&&kind.includes('storage'))
            throw Error('Unsupported reflected storage resource for '+target);
        seen.add(key);
        const minBytes=integer(item.minBytes,kind.endsWith('-buffer')?1:0,
            kind.endsWith('-buffer')?16777216:0,'resource minimum bytes');
        const runtimeArray=own(item,'runtimeArray')?normalizeRuntimeArray(item.runtimeArray,kind,minBytes):undefined;
        return {group,binding,kind,minBytes,...(runtimeArray?{runtimeArray}:{}),...(own(item,'bufferLayout')?
            {bufferLayout:normalizeBufferLayout(item.bufferLayout,kind,minBytes,runtimeArray)}:{})};
    }).sort((a,b)=>a.group-b.group||a.binding-b.binding);
}
function normalizeReflection(raw,stage,target) {
    record(raw,['inputKey','role','entryPoint','inputs','outputs','resources','workgroupSize'],'reflection result');
    if(raw.inputKey!==stage.inputKey||raw.role!==stage.role)throw Error('Reflection input or stage mismatch');
    const entryPoint=identifier(raw.entryPoint);
    if(stage.entryPoint!==null&&entryPoint!==stage.entryPoint)throw Error('Reflected entry point mismatch');
    const inputs=locations(raw.inputs),outputs=locations(raw.outputs);
    let workgroupSize=null;
    if(stage.role==='compute') {
        if(inputs.length||outputs.length||!Array.isArray(raw.workgroupSize)||raw.workgroupSize.length!==3)
            throw Error('Invalid compute reflection interface');
        workgroupSize=raw.workgroupSize.map(n=>integer(n,1,1024,'workgroup dimension'));
        if(workgroupSize.reduce((a,b)=>a*b,1)>1024)throw Error('Workgroup planning limit exceeded');
    } else if(raw.workgroupSize!==null)throw Error('Unexpected graphics workgroup');
    return {inputKey:stage.inputKey,role:stage.role,entryPoint,inputs,outputs,
        resources:resources(raw.resources,target),workgroupSize};
}
function reachable(plan,owner) {
    const packages=new Map(plan.packages.map(p=>[p.id,p.dependencies])),pending=[owner],seen=new Set();
    while(pending.length) {
        const id=pending.pop();
        if(seen.has(id))continue;
        if(!packages.has(id))throw Error('Unknown reflection package: '+id);
        seen.add(id);pending.push(...packages.get(id));
    }
    return seen;
}
function mergeInterface(stages) {
    const vertex=stages.find(s=>s.role==='vertex'),fragment=stages.find(s=>s.role==='fragment');
    if(vertex&&fragment) {
        const outputs=new Map(vertex.outputs.map(s=>[s.location,s.type]));
        for(const input of fragment.inputs)if(outputs.get(input.location)!==input.type)
            throw Error('Vertex/fragment interface mismatch at location '+input.location);
    }
    const bindings=new Map();
    for(const stage of stages)for(const item of stage.resources) {
        const key=item.group+':'+item.binding,previous=bindings.get(key);
        if(previous) {
            if(previous.kind!==item.kind||previous.minBytes!==item.minBytes||!sameRuntimeArray(previous.runtimeArray,item.runtimeArray)||!sameBufferLayout(previous.bufferLayout,item.bufferLayout))
                throw Error('Incompatible reflected resource across stages: '+key);
            previous.visibility.push(stage.role);
        } else bindings.set(key,{...item,visibility:[stage.role]});
    }
    return [...bindings.values()].sort((a,b)=>a.group-b.group||a.binding-b.binding);
}

// Reflection adapter is a trusted synchronous compiler port. No claim that
// its output came from a real compiler is made by this orchestrator.
function reflectEffectPasses(request,effectDescriptor,effectBytes,artifactManifest,sourceManifest,readArtifact,selection,adapter) {
    record(adapter,['sha256','reflect'],'reflection adapter');
    const adapterSha256=sha(adapter.sha256),reflect=adapter.reflect;
    if(typeof reflect!=='function')throw Error('Expected reflection adapter');
    const plan=planShaders(request);
    if(adapterSha256!==plan.toolchainSha256)throw Error('Reflection adapter/toolchain identity mismatch');
    if(typeof readArtifact!=='function')throw Error('Expected artifact reader');
    // Both binders consume the same captured bytes, not independently read
    // mutable paths. Artifact verifier owns the hash/size/dependency checks.
    if(!Array.isArray(effectDescriptor?.externals)||effectDescriptor.externals.length>256)
        throw Error('Invalid external program catalog');
    const metadataRoots=effectDescriptor.externals.map(item=>sha(item.sha256));
    const bound=bindShaderSources(request,artifactManifest,sourceManifest,readArtifact,metadataRoots);
    const sources=new Map(bound.report.sources.map(item=>[item.sha256,item]));
    const effect=bindYamlEffectPasses(request,effectDescriptor,effectBytes,item=>{
        const source=sources.get(item.sha256);
        if(!source||source.package!==item.package||source.id!==item.name||source.kind!=='program')
            throw Error('External effect program is not a verified source: '+item.name);
        return Buffer.from(bound.readSource(item.sha256),'utf8');
    });
    if(effect.report.planFingerprint!==plan.fingerprint||planShaders(request).fingerprint!==plan.fingerprint)
        throw Error('Shader plan changed during reflection preparation');
    const variants=new Map(plan.jobs.map(j=>[j.key,j])),jobs=new Map(bound.report.jobs.map(j=>[j.planKey,j]));
    const access=reachable(plan,effect.report.package),seen=new Set(),prepared=[];
    record(selection,['version','passes'],'reflection selection');
    if(selection.version!==1)throw Error('Invalid reflection selection version');
    let stageCount=0;
    for(const selected of list(selection.passes,1024,'selected passes')) {
        record(selected,['technique','pass','stages'],'selected effect pass');
        const technique=effect.report.techniques[integer(selected.technique,0,255,'technique index')];
        const pass=technique?.passes[integer(selected.pass,0,1023,'pass index')];
        if(!pass)throw Error('Unknown selected effect pass');
        const pair=selected.technique+':'+selected.pass;
        if(seen.has(pair))throw Error('Duplicate selected effect pass');seen.add(pair);
        if(!catalog.targets[plan.target].includes(pass.kind))throw Error('Unsupported effect pass kind for '+plan.target);
        record(selected.stages,pass.stages.map(s=>s.role),'stage variant selection');
        const stages=pass.stages.map(stage=>{
            if(++stageCount>2048)throw Error('Reflection stage count limit exceeded');
            const planKey=sha(selected.stages[stage.role]),variant=variants.get(planKey),job=jobs.get(planKey);
            const source=sources.get(stage.sha256);
            if(!variant||!job||variant.variant.kind!==pass.kind||variant.variant.program!==stage.name||
                job.root!==stage.sha256||!variant.packages.some(p=>access.has(p))||
                !source||source.kind!=='program'||source.package!==stage.package)
                throw Error('Effect stage does not match verified variant: '+stage.name);
            const raw=effect.readProgram(stage.name).source;
            if(raw!==bound.readSource(job.root)||hash(Buffer.from(raw,'utf8'))!==job.root)
                throw Error('Effect stage bytes mismatch: '+stage.name);
            const input={version:1,target:plan.target,adapterSha256,role:stage.role,entryPoint:stage.entryPoint,
                program:stage.name,sourceKey:job.sourceKey,root:job.root,defines:variant.variant.defines};
            const inputKey=digest(input),allowed=new Set(job.artifacts);
            return {input:{...input,inputKey},allowed};
        });
        prepared.push({technique:selected.technique,pass:selected.pass,passKey:pass.key,stages});
    }
    if(!prepared.length)throw Error('No effect passes selected');
    prepared.sort((a,b)=>a.technique-b.technique||a.pass-b.pass);
    const reflected=new Map(),passes=[];
    for(const pass of prepared) {
        const stages=pass.stages.map(({input,allowed})=>{
            if(!reflected.has(input.inputKey)) {
                const context=Object.freeze({
                    readSource(id) {
                        if(!allowed.has(sha(id)))throw Error('Source outside reflection closure');
                        return bound.readSource(id);
                    },
                    resolveInclude(parent,name) {
                        if(!allowed.has(sha(parent)))throw Error('Include parent outside reflection closure');
                        const result=bound.resolveInclude(parent,name);
                        if(!allowed.has(result.sha256))throw Error('Include outside reflection closure');
                        return result;
                    }
                });
                const raw=reflect(structuredClone(input),context);
                reflected.set(input.inputKey,normalizeReflection(raw,input,plan.target));
            }
            return structuredClone(reflected.get(input.inputKey));
        });
        const result={technique:pass.technique,pass:pass.pass,passKey:pass.passKey,stages,bindings:mergeInterface(stages)};
        passes.push({...result,key:digest(result)});
    }
    const report={version:1,status:'reflection-contract-validated',buildQualified:false,compilerQualified:false,
        adapterSha256,target:plan.target,effectFingerprint:effect.report.fingerprint,
        sourceFingerprint:bound.report.fingerprint,passes,uniqueStageCount:reflected.size};
    return {...report,fingerprint:digest(report)};
}
module.exports={reflectEffectPasses};
