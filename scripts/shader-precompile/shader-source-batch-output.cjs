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
function writeRequest(batch,request,directory) {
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
    fs.mkdirSync(directory,{mode:0o700});
    try {
        const sources=path.join(directory,'sources');fs.mkdirSync(sources,{mode:0o700});
        for(const [id,bytes] of snapshots)fs.writeFileSync(path.join(sources,id),bytes,{flag:'wx',mode:0o600});
        const pending=path.join(directory,'.request.tmp');fs.writeFileSync(pending,metadata,{flag:'wx',mode:0o600});
        fs.renameSync(pending,path.join(directory,'request.json'));
        return {requestSha256:hash(metadata),sourceCount:ids.length,sourceBytes:total};
    } catch(error) {
        fs.rmSync(directory,{recursive:true,force:true});throw error;
    }
}
module.exports={writeShaderSourceBatch,writeReflectedShaderSourceBatch,writeMaterialShaderSourceBatch};
