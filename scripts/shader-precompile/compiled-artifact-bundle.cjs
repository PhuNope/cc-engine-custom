'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {validateSpirv}=require('./spirv-artifact-cache.cjs');
const hash=data=>createHash('sha256').update(data).digest('hex');
const MAX_MANIFEST=8*1024*1024,MAX_TOTAL=64*1024*1024;
function sha(value) {
    if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))throw Error('Invalid compiled bundle SHA-256');
    return value;
}
function record(value,keys,label) {
    if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||
        keys.some(k=>!Object.hasOwn(value,k)))throw Error('Invalid '+label);
}
function list(value,max,label) {
    if(!Array.isArray(value)||!value.length||value.length>max)throw Error('Invalid '+label);
    return value;
}
function validateManifest(m) {
    record(m,['version','status','target','binaryFormat','buildQualified','runtimeQualified','effect','toolchainSha256',
        'pipelineFingerprint','stages','artifacts','pipelines'],'compiled bundle manifest');
    if(m.version!==1||m.status!=='compiled-stages-exported'||m.target!=='linux-vulkan'||m.binaryFormat!=='spirv-vulkan1.1'||
        m.buildQualified!==false||m.runtimeQualified!==false)throw Error('Unsupported compiled bundle contract');
    sha(m.toolchainSha256);sha(m.pipelineFingerprint);
    record(m.effect,['package','id','sha256'],'compiled effect identity');
    for(const key of ['package','id'])if(typeof m.effect[key]!=='string'||!m.effect[key].length||m.effect[key].length>256)
        throw Error('Invalid compiled effect identity');
    sha(m.effect.sha256);
    const artifacts=new Map(),stages=new Map(),used=new Set(),jobs=new Set(),consumers=new Set();
    let total=0;
    for(const a of list(m.artifacts,2048,'compiled artifacts')) {
        record(a,['sha256','bytes'],'compiled artifact');sha(a.sha256);
        if(artifacts.has(a.sha256)||!Number.isSafeInteger(a.bytes)||a.bytes<20||a.bytes>MAX_MANIFEST||a.bytes%4||
            (total+=a.bytes)>MAX_TOTAL)throw Error('Invalid compiled artifact range or duplicate');
        artifacts.set(a.sha256,a);
    }
    for(const s of list(m.stages,2048,'compiled stages')) {
        record(s,['inputKey','compileIdentity','role','sourceEntryPoint','binaryEntryPoint','sourceKey','artifactSha256','bytes'],'compiled stage');
        sha(s.inputKey);sha(s.compileIdentity);sha(s.sourceKey);sha(s.artifactSha256);
        if(stages.has(s.inputKey)||!['vertex','fragment','compute'].includes(s.role)||
            typeof s.sourceEntryPoint!=='string'||!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(s.sourceEntryPoint)||
            s.binaryEntryPoint!=='main'||artifacts.get(s.artifactSha256)?.bytes!==s.bytes)
            throw Error('Invalid compiled stage reference');
        stages.set(s.inputKey,s);used.add(s.artifactSha256);
    }
    if(used.size!==artifacts.size)throw Error('Unreferenced compiled artifact');
    used.clear();
    for(const p of list(m.pipelines,1024,'compiled pipelines')) {
        record(p,['key','pipelineKey','reflectionKey','phase','descriptor','gfx','stageRefs','consumers'],'compiled pipeline');
        sha(p.key);sha(p.pipelineKey);sha(p.reflectionKey);
        if(jobs.has(p.key)||!['boot','on-demand'].includes(p.phase))throw Error('Duplicate or invalid compiled pipeline');
        jobs.add(p.key);
        const roles=p.descriptor?.kind==='graphics'?['vertex','fragment']:p.descriptor?.kind==='compute'?['compute']:null;
        if(!roles||!p.gfx||!Array.isArray(p.gfx.bindings))throw Error('Invalid compiled pipeline descriptor');
        record(p.descriptor.stages,roles,'compiled pipeline descriptor stages');
        const refs=list(p.stageRefs,2,'pipeline stage references'),seen=new Set();
        if(refs.length!==roles.length)throw Error('Incomplete compiled pipeline stage references');
        for(const ref of refs) {
            record(ref,['role','inputKey','sourceEntryPoint','sourceKey'],'compiled pipeline stage reference');
            const s=stages.get(sha(ref.inputKey)),d=p.descriptor.stages[ref.role];
            if(!roles.includes(ref.role)||seen.has(ref.role)||!s||s.role!==ref.role||s.sourceKey!==ref.sourceKey||
                s.sourceEntryPoint!==ref.sourceEntryPoint||d?.sourceKey!==ref.sourceKey||d?.entryPoint!==ref.sourceEntryPoint)
                throw Error('Compiled pipeline stage identity mismatch');
            seen.add(ref.role);used.add(ref.inputKey);
        }
        if(hash(JSON.stringify({version:1,target:m.target,descriptor:p.descriptor}))!==p.pipelineKey||
            hash(JSON.stringify({version:1,target:m.target,pipelineKey:p.pipelineKey,reflectionKey:p.reflectionKey,gfx:p.gfx}))!==p.key)
            throw Error('Compiled pipeline key mismatch');
        for(const c of list(p.consumers,1024,'compiled pipeline consumers')) {
            record(c,['package','id','technique','pass'],'compiled consumer');
            if(c.package!==m.effect.package||typeof c.id!=='string'||!c.id.length||c.id.length>256||
                !Number.isSafeInteger(c.technique)||c.technique<0||c.technique>255||
                !Number.isSafeInteger(c.pass)||c.pass<0||c.pass>1023||consumers.has(c.id))
                throw Error('Invalid or duplicate compiled consumer');
            consumers.add(c.id);
        }
        if(consumers.size>1024)throw Error('Compiled consumer limit exceeded');
    }
    if(used.size!==stages.size)throw Error('Unreferenced compiled stage');
    return artifacts;
}
function readBounded(file,max,expectedSize) {
    const before=fs.lstatSync(file);
    if(!before.isFile()||before.isSymbolicLink())throw Error('Invalid compiled bundle file');
    const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0));
    try {
        const stat=fs.fstatSync(fd);
        if(!stat.isFile()||stat.size<1||stat.size>max||(expectedSize!==undefined&&stat.size!==expectedSize))
            throw Error('Invalid compiled bundle file size');
        const bytes=Buffer.alloc(stat.size);
        let offset=0;
        while(offset<bytes.length) {
            const n=fs.readSync(fd,bytes,offset,bytes.length-offset,null);
            if(!n)throw Error('Truncated compiled bundle file');
            offset+=n;
        }
        if(fs.readSync(fd,Buffer.alloc(1),0,1,null))throw Error('Compiled bundle file grew during read');
        return bytes;
    } finally {fs.closeSync(fd);}
}
function binaryPath(directory,id){return path.join(directory,sha(id)+'.spv');}
function writeCompiledBundle(directory,manifest,binaries) {
    if(typeof directory!=='string'||!path.isAbsolute(directory))throw Error('Expected absolute compiled output directory');
    const artifacts=validateManifest(manifest),metadata=Buffer.from(JSON.stringify(manifest),'utf8');
    if(metadata.length>MAX_MANIFEST)throw Error('Compiled manifest byte limit exceeded');
    if(!(binaries instanceof Map)||binaries.size!==artifacts.size)throw Error('Incomplete compiled binary set');
    for(const [id,a] of artifacts) {
        const bytes=binaries.get(id);validateSpirv(bytes);
        if(bytes.length!==a.bytes||hash(bytes)!==id)throw Error('Compiled export binary mismatch');
    }
    // Only own a brand-new directory. The manifest is the completion marker;
    // consumers must not read an unfinished directory. No existing overwrite.
    fs.mkdirSync(directory,{mode:0o700});
    try {
        for(const [id] of artifacts)fs.writeFileSync(binaryPath(directory,id),binaries.get(id),{flag:'wx',mode:0o600});
        const pending=path.join(directory,'.manifest.tmp');
        fs.writeFileSync(pending,metadata,{flag:'wx',mode:0o600});
        fs.renameSync(pending,path.join(directory,'shader-artifacts.json'));
        return hash(metadata);
    } catch(error) {
        fs.rmSync(directory,{recursive:true,force:true});
        throw error;
    }
}
function openCompiledBundle(directory,expectedManifestSha256) {
    sha(expectedManifestSha256);
    if(typeof directory!=='string'||!path.isAbsolute(directory))throw Error('Expected absolute compiled output directory');
    const bytes=readBounded(path.join(directory,'shader-artifacts.json'),MAX_MANIFEST);
    if(hash(bytes)!==expectedManifestSha256)throw Error('Compiled manifest SHA-256 mismatch');
    const manifest=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    const artifacts=validateManifest(manifest),snapshots=new Map();
    for(const [id,a] of artifacts) {
        const binary=readBounded(binaryPath(directory,id),MAX_MANIFEST,a.bytes);
        validateSpirv(binary);
        if(hash(binary)!==id)throw Error('Compiled bundle binary SHA-256 mismatch');
        snapshots.set(id,binary);
    }
    return {manifest:structuredClone(manifest),readBinary(id){
        const binary=snapshots.get(sha(id));
        if(!binary)throw Error('Compiled binary not in manifest');
        return Buffer.from(binary);
    }};
}
module.exports={writeCompiledBundle,openCompiledBundle,readBounded};
