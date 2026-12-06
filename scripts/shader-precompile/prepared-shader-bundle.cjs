'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {openCompiledBundle,readBounded}=require('./compiled-artifact-bundle.cjs');
const {projectDynamicDrawCommands}=require('./dynamic-raster-state.cjs');
const MAX=8*1024*1024;
const hash=b=>createHash('sha256').update(b).digest('hex');
const own=(v,k)=>Object.hasOwn(v,k);
function record(v,keys,label) {
    if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==keys.length||
        keys.some(k=>!own(v,k)))throw Error('Invalid '+label);
}
function sha(v) {
    if(typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v))throw Error('Invalid prepared bundle SHA-256');
    return v;
}
function token(v) {
    if(typeof v!=='string'||!v.length||v.length>256)throw Error('Invalid preparation consumer identity');
    return v;
}
function list(v,max,label) {
    if(!Array.isArray(v)||!v.length||v.length>max)throw Error('Invalid '+label);
    return v;
}
function plainDirectory(dir) {
    if(!path.isAbsolute(dir))throw Error('Expected absolute prepared bundle directory');
    const stat=fs.lstatSync(dir);
    if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Expected plain prepared bundle directory');
}
function exactFiles(dir,names) {
    const actual=fs.readdirSync(dir).sort(),expected=[...names].sort();
    if(!isDeepStrictEqual(actual,expected))throw Error('Unexpected prepared bundle directory entries');
}
function readJsonBytes(bytes,expected,label) {
    if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MAX||hash(bytes)!==sha(expected))
        throw Error(label+' SHA-256 mismatch');
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
// Validate the entire mapping before invoking any compiler. A trusted
// caller pins both exact digests returned by prepare. These checks do
// not reconstruct discovery from the original asset catalog.
function validatePreparedMetadata(requestBytes,preparationBytes,requestSha256,preparationSha256) {
    const request=readJsonBytes(requestBytes,requestSha256,'Prepared request');
    const preparation=readJsonBytes(preparationBytes,preparationSha256,'Preparation provenance');
    record(request,['version','request','effectDescriptor','artifactManifest','sourceManifest','pipelineManifest'],'prepared request');
    record(preparation,['version','requestSha256','catalogSha256','discoveryFingerprint','groupKey',
        'sourceFingerprint','mode','variants'],'preparation provenance');
    if(request.version!==1||preparation.version!==1||preparation.requestSha256!==requestSha256||
        request.request?.features?.target!=='linux-vulkan')throw Error('Preparation request identity mismatch');
    for(const k of ['catalogSha256','discoveryFingerprint','groupKey','sourceFingerprint'])sha(preparation[k]);
    sha(request.request.toolchainSha256);sha(request.effectDescriptor?.sha256);
    const dynamic=['dynamic-material','dynamic-ui-mask'].includes(preparation.mode);
    const mask=['ui-mask','dynamic-ui-mask'].includes(preparation.mode);
    if(!dynamic&&!mask&&!['reflected','material'].includes(preparation.mode))throw Error('Invalid preparation mode');
    record(request.pipelineManifest,['version','pipelines'],'prepared pipeline manifest');
    if(request.pipelineManifest.version!==1)throw Error('Invalid prepared pipeline version');
    const entries=new Map();
    let technique,pass;
    for(const entry of list(request.pipelineManifest.pipelines,1024,'prepared pipeline count')) {
        record(entry,['technique','pass','pipeline'],'prepared pipeline');
        const p=entry.pipeline;
        if(!p||p.package!==request.effectDescriptor.package||!['graphics','compute'].includes(p.kind)||
            entries.has(token(p.id))||!Number.isSafeInteger(entry.technique)||entry.technique<0||entry.technique>255||
            !Number.isSafeInteger(entry.pass)||entry.pass<0||entry.pass>1023)
            throw Error('Invalid prepared pipeline identity');
        if(technique!==undefined&&(technique!==entry.technique||pass!==entry.pass))
            throw Error('Prepared batch must select one effect pass');
        technique=entry.technique;pass=entry.pass;
        if((!dynamic&&p.dynamicStates!==undefined&&p.dynamicStates!==0)||
            (dynamic&&p.kind!=='graphics')||((mask||preparation.mode==='material')&&p.kind!=='graphics'))
            throw Error('Preparation mode and pipeline state mismatch');
        entries.set(p.id,entry);
    }
    const seen=new Set(),uses=new Set();
    for(const v of list(preparation.variants,1024,'preparation variants')) {
        record(v,['pipelineId','consumers'],'preparation variant');
        const entry=entries.get(v.pipelineId);
        if(!entry||seen.has(v.pipelineId))throw Error('Unknown or duplicate preparation pipeline');
        seen.add(v.pipelineId);
        for(const c of list(v.consumers,16384,'preparation consumers')) {
            record(c,['kind','package','id',...(mask?['mask']:[]),...(dynamic?['drawState']:[])],'preparation consumer');
            if(!['material','retained'].includes(c.kind))throw Error('Invalid preparation consumer kind');
            token(c.package);token(c.id);
            if(mask) {
                record(c.mask,['stage','depth'],'preparation mask');
                const {stage,depth}=c.mask;
                if(!['disabled','clear','clear-inverted','enter','enter-inverted','enabled'].includes(stage)||
                    !Number.isInteger(depth)||(stage==='disabled'?depth!==0:depth<1||depth>8))
                    throw Error('Invalid preparation mask stage');
            }
            const key=JSON.stringify([c.kind,c.package,c.id,c.mask?.stage??null,c.mask?.depth??null]);
            if(uses.has(key)||uses.size>=16384)throw Error('Duplicate or excessive preparation consumer use');
            uses.add(key);
            if(dynamic)projectDynamicDrawCommands(entry.pipeline,c.drawState,'linux-vulkan');
        }
    }
    if(seen.size!==entries.size)throw Error('Missing preparation pipeline provenance');
    return {request,preparation,entries};
}
function checkCompiledMapping(metadata,manifest) {
    const {request,preparation,entries}=metadata;
    if(manifest.target!==request.request.features.target||
        manifest.toolchainSha256!==request.request.toolchainSha256||
        manifest.effect.package!==request.effectDescriptor.package||manifest.effect.id!==request.effectDescriptor.id||
        manifest.effect.sha256!==request.effectDescriptor.sha256)throw Error('Prepared and compiled identity mismatch');
    const mapped=new Map();
    for(const p of manifest.pipelines)for(const c of p.consumers) {
        const entry=entries.get(c.id);
        if(!entry||mapped.has(c.id)||c.package!==entry.pipeline.package||c.technique!==entry.technique||
            c.pass!==entry.pass||p.descriptor.kind!==entry.pipeline.kind||
            (p.descriptor.dynamicStates??0)!==(entry.pipeline.dynamicStates??0))
            throw Error('Compiled preparation pipeline mapping mismatch');
        mapped.set(c.id,p);
    }
    if(mapped.size!==entries.size)throw Error('Incomplete compiled preparation mapping');
    for(const v of preparation.variants)for(const c of v.consumers)if(own(c,'drawState')) {
        const expected=projectDynamicDrawCommands(entries.get(v.pipelineId).pipeline,c.drawState,manifest.target);
        const actual=projectDynamicDrawCommands(mapped.get(v.pipelineId).descriptor,c.drawState,manifest.target);
        if(!isDeepStrictEqual(expected,actual))throw Error('Compiled draw state mismatch');
    }
}
function readPreparedMetadata(directory,requestSha256,preparationSha256) {
    plainDirectory(directory);
    const requestBytes=readBounded(path.join(directory,'request.json'),MAX);
    const preparationBytes=readBounded(path.join(directory,'preparation.json'),MAX);
    return {...validatePreparedMetadata(requestBytes,preparationBytes,requestSha256,preparationSha256),
        requestBytes,preparationBytes,requestSha256,preparationSha256};
}
// The compiled v1 bundle remains unmodified in a subdirectory.
// The outer index is written last and binds both metadata files and
// the compiled manifest. Only the brand-new directory is ever removed.
function publishPreparedBundle(directory,metadata,compile) {
    if(!path.isAbsolute(directory)||typeof compile!=='function')throw Error('Invalid prepared publication arguments');
    const {requestBytes,preparationBytes,requestSha256,preparationSha256}=metadata;
    const checked=validatePreparedMetadata(requestBytes,preparationBytes,requestSha256,preparationSha256);
    fs.mkdirSync(directory,{mode:0o700});
    try {
        const compiled=compile(path.join(directory,'compiled'));
        const manifestSha256=sha(compiled.manifestSha256);
        const opened=openCompiledBundle(path.join(directory,'compiled'),manifestSha256);
        checkCompiledMapping(checked,opened.manifest);
        const index={version:1,status:'prepared-shaders-published',target:opened.manifest.target,
            buildQualified:false,runtimeQualified:false,requestSha256,preparationSha256,manifestSha256};
        fs.writeFileSync(path.join(directory,'request.json'),requestBytes,{flag:'wx',mode:0o600});
        fs.writeFileSync(path.join(directory,'preparation.json'),preparationBytes,{flag:'wx',mode:0o600});
        const bytes=Buffer.from(JSON.stringify(index),'utf8'),bundleSha256=hash(bytes);
        fs.writeFileSync(path.join(directory,'.bundle.tmp'),bytes,{flag:'wx',mode:0o600});
        fs.renameSync(path.join(directory,'.bundle.tmp'),path.join(directory,'prepared-bundle.json'));
        openPreparedBundle(directory,bundleSha256);
        return {bundleSha256,index,manifest:opened.manifest,metrics:compiled.metrics};
    } catch(error) {fs.rmSync(directory,{recursive:true,force:true});throw error;}
}
function openPreparedBundle(directory,expectedSha256) {
    plainDirectory(directory);exactFiles(directory,['request.json','preparation.json','prepared-bundle.json','compiled']);
    const index=readJsonBytes(readBounded(path.join(directory,'prepared-bundle.json'),MAX),expectedSha256,'Prepared bundle index');
    record(index,['version','status','target','buildQualified','runtimeQualified','requestSha256','preparationSha256','manifestSha256'],'prepared bundle index');
    if(index.version!==1||index.status!=='prepared-shaders-published'||index.target!=='linux-vulkan'||
        index.buildQualified!==false||index.runtimeQualified!==false)throw Error('Unsupported prepared bundle contract');
    const metadata=readPreparedMetadata(directory,index.requestSha256,index.preparationSha256);
    const compiledDir=path.join(directory,'compiled');plainDirectory(compiledDir);
    const opened=openCompiledBundle(compiledDir,index.manifestSha256);
    exactFiles(compiledDir,['shader-artifacts.json',...opened.manifest.artifacts.map(a=>a.sha256+'.spv')]);
    checkCompiledMapping(metadata,opened.manifest);
    return {index:structuredClone(index),manifest:opened.manifest,preparation:structuredClone(metadata.preparation),readBinary:opened.readBinary};
}
module.exports={validatePreparedMetadata,readPreparedMetadata,publishPreparedBundle,openPreparedBundle};
