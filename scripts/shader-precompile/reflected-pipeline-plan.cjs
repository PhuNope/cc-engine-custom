'use strict';
const {createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {planPipelines}=require('./pipeline-plan.cjs');
const {reflectEffectPasses}=require('./effect-reflection.cjs');
const {projectBindings,projectGraphics}=require('./gfx-layout-projection.cjs');
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const order=(a,b)=>a<b?-1:a>b?1:0;
const own=(obj,key)=>Object.hasOwn(obj,key);
function record(value,keys,label) {
    if(!value||typeof value!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(value))||
        Object.keys(value).length!==keys.length||keys.some(k=>!own(value,k)))throw Error('Invalid '+label);
}
function index(value,max) {
    if(!Number.isSafeInteger(value)||value<0||value>max)throw Error('Invalid effect pass index');
    return value;
}
function canonicalBindings(bindings) {
    return bindings.map(b=>({...b,visibility:[...b.visibility].sort()}))
        .sort((a,b)=>a.group-b.group||a.binding-b.binding);
}
function validateBindings(descriptor,pass) {
    const expected=canonicalBindings(pass.bindings),actual=canonicalBindings(descriptor.bindings);
    if(!isDeepStrictEqual(actual,expected))throw Error('PSO resource layout does not match shader reflection');
    // Exact typed evidence is required for buffers in this stricter path.
    if(expected.some(b=>b.kind.endsWith('-buffer')&&!b.bufferLayout))
        throw Error('PSO requires typed buffer reflection');
}
function readSnapshot(reader) {
    const snapshots=new Map();
    let total=0;
    return (id,bytes)=>{
        if(!snapshots.has(id)) {
            const data=reader(id,bytes);
            if(!Buffer.isBuffer(data)||data.length!==bytes)throw Error('Shader artifact size mismatch: '+id);
            total+=data.length;
            if(total>64*1024*1024)throw Error('PSO source snapshot byte limit exceeded');
            snapshots.set(id,Buffer.from(data));
        }
        return Buffer.from(snapshots.get(id));
    };
}
// An explicit stricter planning entry point; no detached/caller-provided
// reflection report can be substituted. Both planners independently verify
// the same source snapshot. The adapter is still trusted, not attested.
function planReflectedPipelines(request,effectDescriptor,effectBytes,artifactManifest,sourceManifest,reader,manifest,adapter) {
    if(typeof reader!=='function'||!Buffer.isBuffer(effectBytes)||effectBytes.length>8*1024*1024)
        throw Error('Invalid reflected pipeline inputs');
    record(manifest,['version','pipelines'],'reflected pipeline manifest');
    if(manifest.version!==1||!Array.isArray(manifest.pipelines)||!manifest.pipelines.length||manifest.pipelines.length>1024)
        throw Error('Invalid reflected pipeline count or version');
    const snapshot=readSnapshot(reader);
    // Capture manifests before calling the trusted external reader or adapter.
    const req=structuredClone(request),effect=structuredClone(effectDescriptor),bytes=Buffer.from(effectBytes);
    const artifacts=structuredClone(artifactManifest),sources=structuredClone(sourceManifest);
    const entries=structuredClone(manifest.pipelines),selections=new Map(),consumers=new Map();
    const pipelines=[];
    for(const item of entries) {
        record(item,['technique','pass','pipeline'],'reflected pipeline');
        const technique=index(item.technique,255),pass=index(item.pass,1023),p=item.pipeline;
        if(!p||p.package!==effect.package||typeof p.id!=='string'||consumers.has(p.id))
            throw Error('Reflected pipeline must have a unique ID in effect owner package');
        const roles=p.kind==='graphics'?['vertex','fragment']:p.kind==='compute'?['compute']:[];
        if(!roles.length)throw Error('Invalid reflected pipeline kind');
        record(p.stages,roles,'reflected pipeline stages');
        const stages=Object.fromEntries(roles.map(role=>{
            record(p.stages[role],['planKey','entryPoint'],'reflected pipeline stage');
            return [role,p.stages[role].planKey];
        }));
        const key=technique+':'+pass,previous=selections.get(key);
        if(previous&&!isDeepStrictEqual(previous.stages,stages))
            throw Error('Conflicting variants for one selected effect pass');
        if(!previous)selections.set(key,{technique,pass,stages});
        consumers.set(p.id,{key,technique,pass});pipelines.push(p);
    }
    // State/layout validation runs before the compiler adapter.
    if(!Array.isArray(effect.externals)||effect.externals.length>256)throw Error('Invalid external program catalog');
    const planned=planPipelines(req,artifacts,sources,snapshot,{version:1,pipelines},effect.externals.map(e=>e.sha256));
    const reflected=reflectEffectPasses(req,effect,bytes,artifacts,sources,snapshot,
        {version:1,passes:[...selections.values()]},adapter);
    if(planned.sourceFingerprint!==reflected.sourceFingerprint||planned.target!==reflected.target)
        throw Error('PSO reflection source identity mismatch');
    const passes=new Map(reflected.passes.map(p=>[p.technique+':'+p.pass,p])),jobs=new Map();
    for(const job of planned.jobs)for(const consumer of job.consumers) {
        const selected=consumers.get(consumer.id),pass=passes.get(selected.key),descriptor=job.descriptor;
        if(!pass||pass.stages.length!==Object.keys(descriptor.stages).length||
            pass.stages.some(stage=>descriptor.stages[stage.role]?.entryPoint!==stage.entryPoint))
            throw Error('PSO stage entry point mismatch');
        validateBindings(descriptor,pass);
        const gfx={bindings:projectBindings(descriptor.bindings),
            ...(descriptor.kind==='graphics'?projectGraphics(descriptor,pass.stages):
                {workgroupSize:[...pass.stages[0].workgroupSize]})};
        // Keep actual source identity, render state and reflection evidence.
        // Different effect passes intentionally do not share this stricter key.
        const key=digest({version:1,target:planned.target,pipelineKey:job.key,reflectionKey:pass.key,gfx});
        if(!jobs.has(key))jobs.set(key,{key,pipelineKey:job.key,reflectionKey:pass.key,phase:job.phase,
            descriptor:structuredClone(descriptor),gfx,stageRefs:pass.stages.map(stage=>({role:stage.role,inputKey:stage.inputKey,
                sourceEntryPoint:stage.entryPoint,sourceKey:descriptor.stages[stage.role].sourceKey})),consumers:[]});
        jobs.get(key).consumers.push({...consumer,technique:selected.technique,pass:selected.pass});
    }
    const sorted=[...jobs.values()].sort((a,b)=>order(a.key,b.key));
    for(const job of sorted)job.consumers.sort((a,b)=>order(a.id,b.id));
    const report={version:1,status:'reflected-pipelines-planned',buildQualified:false,compilerQualified:false,
        runtimeQualified:false,target:planned.target,sourceFingerprint:planned.sourceFingerprint,
        reflectionFingerprint:reflected.fingerprint,jobs:sorted};
    return {...report,fingerprint:digest(report)};
}
module.exports={planReflectedPipelines};
