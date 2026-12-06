'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
// Trusted local directory; output must not exist. Manifest/request written
// last; the caller owns outer build publication and crash recovery.
function writeShaderSourceBatch(batch,pipelineState,directory) {
    if(typeof directory!=='string'||!path.isAbsolute(directory))throw Error('Expected absolute source batch output directory');
    return writeRequest(batch,batch.makeCompileRequest(pipelineState),directory);
}
function writeReflectedShaderSourceBatch(batch,rendererPolicy,adapter,directory) {
    return writeRequest(batch,batch.makeReflectedCompileRequest(rendererPolicy,adapter),directory);
}
function writeMaterialShaderSourceBatch(batch,context,adapter,directory) {
    const {request,variants}=batch.makeMaterialCompileRequest(context,adapter);
    return {...writeRequest(batch,request,directory),variants};
}
// Explicit dynamic source batch output retains draw values alongside
// the exact request digest. Never ship the placeholder request alone.
function writeDynamicMaterialShaderSourceBatch(batch,context,flags,adapter,directory) {
    const {request,variants}=batch.makeDynamicMaterialCompileRequest(context,flags,adapter);
    return writeRequest(batch,request,directory,variants);
}
function writeDynamicUiMaskShaderSourceBatch(batch,context,stages,flags,adapter,directory) {
    const {request,variants}=batch.makeDynamicUiMaskCompileRequest(context,stages,flags,adapter);
    return writeRequest(batch,request,directory,variants);
}
// Internal preparation boundary. Static provenance is distinct from
// dynamic draw-state metadata and is bound to exact emitted request bytes.
function writePreparedShaderSourceBatch(batch,request,provenance,directory) {
    return writeRequest(batch,request,directory,null,provenance);
}
function writeRequest(batch,request,directory,dynamicVariants=null,provenance=null) {
    if(typeof directory!=='string'||!path.isAbsolute(directory))throw Error('Expected absolute source batch output directory');
    const ids=[...new Set([request.effectDescriptor.sha256,
        ...request.artifactManifest.artifacts.map(a=>a.sha256)])].sort();
    const snapshots=new Map();let total=0;
    for(const id of ids) {
        if(!/^[a-f0-9]{64}$/.test(id))throw Error('Invalid source output SHA-256');
        const bytes=batch.readSource(id);
        if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>8*1024*1024||hash(bytes)!==id||
            (total+=bytes.length)>64*1024*1024)throw Error('Invalid prepared source output');
        snapshots.set(id,Buffer.from(bytes));
    }
    const metadata=Buffer.from(JSON.stringify(request),'utf8');
    if(metadata.length>8*1024*1024)throw Error('Source request too large');
    const requestSha256=hash(metadata);
    const sidecar=dynamicVariants===null?null:Buffer.from(JSON.stringify({
        version:1,requestSha256,variants:dynamicVariants
    }),'utf8');
    if(sidecar&&sidecar.length>8*1024*1024)throw Error('Dynamic draw state metadata budget exceeded');
    const provenanceBytes=provenance===null?null:Buffer.from(JSON.stringify({...provenance,version:1,requestSha256}),'utf8');
    if(provenanceBytes&&provenanceBytes.length>8*1024*1024)throw Error('Preparation provenance metadata budget exceeded');
    fs.mkdirSync(directory,{mode:0o700});
    try {
        const sources=path.join(directory,'sources');fs.mkdirSync(sources,{mode:0o700});
        for(const [id,bytes] of snapshots)fs.writeFileSync(path.join(sources,id),bytes,{flag:'wx',mode:0o600});
        if(provenanceBytes)fs.writeFileSync(path.join(directory,'preparation.json'),provenanceBytes,{flag:'wx',mode:0o600});
        if(sidecar)fs.writeFileSync(path.join(directory,'dynamic-draw-states.json'),sidecar,{flag:'wx',mode:0o600});
        const pending=path.join(directory,'.request.tmp');fs.writeFileSync(pending,metadata,{flag:'wx',mode:0o600});
        fs.renameSync(pending,path.join(directory,'request.json'));
        return {requestSha256,sourceCount:ids.length,sourceBytes:total,...(sidecar?{drawStateSha256:hash(sidecar)}:{}),
            ...(provenanceBytes?{preparationSha256:hash(provenanceBytes)}:{})};
    } catch(error) {
        fs.rmSync(directory,{recursive:true,force:true});throw error;
    }
}
module.exports={writeShaderSourceBatch,writeReflectedShaderSourceBatch,writeMaterialShaderSourceBatch,
    writeDynamicMaterialShaderSourceBatch,writeDynamicUiMaskShaderSourceBatch,writePreparedShaderSourceBatch};
