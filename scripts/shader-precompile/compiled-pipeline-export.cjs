'use strict';
const {createHash}=require('node:crypto');
const {createVulkanReflectionAdapter}=require('./vulkan-reflection.cjs');
const {planReflectedPipelines}=require('./reflected-pipeline-plan.cjs');
const {writeCompiledBundle}=require('./compiled-artifact-bundle.cjs');
const hash=data=>createHash('sha256').update(data).digest('hex');
const order=(a,b)=>a<b?-1:a>b?1:0;
// Concrete compiler is constructed inside the operation. Stage evidence is
// captured from the same invocation used by strict PSO validation, not from
// detached cache records or a caller-supplied reflection report.
function exportCompiledPipelines({request,effectDescriptor,effectBytes,artifactManifest,sourceManifest,readArtifact,
    pipelineManifest,compilerOptions,outputDirectory}) {
    const stages=new Map(),binaries=new Map();
    let hits=0,misses=0,stageProcessingMs=0,totalBytes=0;
    const adapter=createVulkanReflectionAdapter({...compilerOptions,onCompiledStage(event,bytes){
        const {cacheHit,elapsedMs,...stage}=event;
        if(stages.has(stage.inputKey)||hash(bytes)!==stage.artifactSha256||bytes.length!==stage.bytes)
            throw Error('Duplicate or inconsistent compiled stage evidence');
        if(!binaries.has(stage.artifactSha256)) {
            totalBytes+=bytes.length;
            if(totalBytes>64*1024*1024)throw Error('Compiled export byte budget exceeded');
            binaries.set(stage.artifactSha256,Buffer.from(bytes));
        }
        stages.set(stage.inputKey,stage);
        if(cacheHit)hits++;else misses++;
        stageProcessingMs+=elapsedMs;
    }});
    const effect=structuredClone(effectDescriptor);
    const report=planReflectedPipelines(request,effect,effectBytes,artifactManifest,sourceManifest,readArtifact,pipelineManifest,adapter);
    const manifest={version:1,status:'compiled-stages-exported',target:report.target,binaryFormat:'spirv-vulkan1.1',
        buildQualified:false,runtimeQualified:false,effect:{package:effect.package,id:effect.id,sha256:effect.sha256},
        toolchainSha256:adapter.sha256,pipelineFingerprint:report.fingerprint,
        stages:[...stages.values()].sort((a,b)=>order(a.inputKey,b.inputKey)),
        artifacts:[...binaries].map(([sha256,bytes])=>({sha256,bytes:bytes.length})).sort((a,b)=>order(a.sha256,b.sha256)),
        pipelines:report.jobs};
    const manifestSha256=writeCompiledBundle(outputDirectory,manifest,binaries);
    return {manifest,manifestSha256,metrics:{cacheHits:hits,cacheMisses:misses,uniqueStages:stages.size,
        uniqueBinaries:binaries.size,binaryBytes:totalBytes,stageProcessingMs}};
}
module.exports={exportCompiledPipelines};
