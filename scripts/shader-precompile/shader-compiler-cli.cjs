#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const MAX_JSON=8*1024*1024,MAX_SOURCE=8*1024*1024,MAX_TOTAL=64*1024*1024;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
class CliError extends Error {
    constructor(code,message){super(message);this.code=code;}
}
function absolute(value,label) {
    if(typeof value!=='string'||!path.isAbsolute(value)||value.includes('\0'))
        throw new CliError('INVALID_PATH','Expected absolute '+label);
    return value;
}
function sha(value) {
    if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))
        throw new CliError('INVALID_HASH','Expected lowercase SHA-256');
    return value;
}
function readFile(file,max,expectedBytes) {
    absolute(file,'file path');
    const before=fs.lstatSync(file);
    if(!before.isFile()||before.isSymbolicLink())throw new CliError('INVALID_FILE','Expected plain file: '+file);
    const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0));
    try {
        const stat=fs.fstatSync(fd);
        if(!stat.isFile()||stat.size<1||stat.size>max||(expectedBytes!==undefined&&stat.size!==expectedBytes))
            throw new CliError('INVALID_FILE_SIZE','Invalid file size: '+file);
        const data=Buffer.alloc(stat.size);
        let offset=0;
        while(offset<data.length) {
            const n=fs.readSync(fd,data,offset,data.length-offset,null);
            if(!n)throw new CliError('INVALID_FILE_SIZE','File truncated during read: '+file);
            offset+=n;
        }
        if(fs.readSync(fd,Buffer.alloc(1),0,1,null))throw new CliError('INVALID_FILE_SIZE','File grew during read: '+file);
        return data;
    } finally {fs.closeSync(fd);}
}
function readJson(file,max=MAX_JSON) {
    return decodeJson(readFile(file,max),file);
}
function decodeJson(bytes,file) {
    try {return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
    catch {throw new CliError('INVALID_JSON','Expected valid UTF-8 JSON: '+file);}
}
function record(value,required,optional,label) {
    if(!value||typeof value!=='object'||Array.isArray(value)||
        required.some(k=>!Object.hasOwn(value,k))||Object.keys(value).some(k=>!required.includes(k)&&!optional.includes(k)))
        throw new CliError('INVALID_REQUEST','Invalid '+label);
}
function readCompilerOptions(file) {
    const options=readJson(file);
    record(options,['version','glslangValidator','spirvCross'],['cocosLayouts','cocosComputeLayouts','cacheDirectory'],'host compiler options');
    if(options.version!==1)throw new CliError('INVALID_REQUEST','Unsupported host compiler options version');
    absolute(options.glslangValidator,'glslangValidator executable');absolute(options.spirvCross,'spirvCross executable');
    if(Object.hasOwn(options,'cacheDirectory'))absolute(options.cacheDirectory,'cache directory');
    const {version,...rest}=options;return rest;
}
function plainDirectory(directory) {
    absolute(directory,'directory');
    const stat=fs.lstatSync(directory);
    if(!stat.isDirectory()||stat.isSymbolicLink())throw new CliError('INVALID_PATH','Expected plain directory: '+directory);
    return fs.realpathSync(directory);
}
function outputPath(directory,sourceRoot) {
    absolute(directory,'output directory');
    const parent=plainDirectory(path.dirname(directory)),name=path.basename(directory);
    if(!name||name==='.'||name==='..')throw new CliError('INVALID_PATH','Invalid output directory name');
    const resolved=path.join(parent,name);
    const relative=path.relative(sourceRoot,resolved);
    if(relative===''||(!relative.startsWith('..'+path.sep)&&relative!=='..'&&!path.isAbsolute(relative)))
        throw new CliError('INVALID_PATH','Output cannot be inside source store');
    try {fs.lstatSync(resolved);throw new CliError('OUTPUT_EXISTS','Output directory already exists');}
    catch(error){if(error.code!=='ENOENT')throw error;}
    return resolved;
}
function sourceStore(directory) {
    const root=plainDirectory(directory),snapshots=new Map();
    let total=0;
    return {root,read(id,expectedBytes) {
        sha(id);
        if(expectedBytes!==undefined&&(!Number.isSafeInteger(expectedBytes)||expectedBytes<1||expectedBytes>MAX_SOURCE))
            throw new CliError('INVALID_FILE_SIZE','Invalid source byte count');
        if(!snapshots.has(id)) {
            const bytes=readFile(path.join(root,id),Math.min(MAX_SOURCE,MAX_TOTAL-total),expectedBytes);
            if(hash(bytes)!==id)throw new CliError('SOURCE_HASH_MISMATCH','Source SHA-256 mismatch: '+id);
            total+=bytes.length;snapshots.set(id,bytes);
        }
        const bytes=snapshots.get(id);
        if(expectedBytes!==undefined&&bytes.length!==expectedBytes)throw new CliError('INVALID_FILE_SIZE','Source size mismatch: '+id);
        return Buffer.from(bytes);
    }};
}
// Catalog contains project data only. Executable configuration stays in
// the separate trusted host file used by identify/prepare/compile.
function discoveryInput(file) {
    const bytes=readFile(file,MAX_JSON),input=decodeJson(bytes,file);
    record(input,['version','request','catalog','chunkCatalog'],[],'discovery input');
    if(input.version!==1)throw new CliError('INVALID_REQUEST','Unsupported discovery input version');
    return {input,catalogSha256:hash(bytes)};
}
function discoverCollection(input,store) {
    const {createShaderSourceCollection}=require('./shader-source-collection.cjs');
    return createShaderSourceCollection(input.request,input.catalog,input.chunkCatalog,store.read);
}
function discoverCommand(args) {
    const {input,catalogSha256}=discoveryInput(args[1]),store=sourceStore(args[2]);
    const outputDirectory=outputPath(args[3],store.root);
    const {discovery}=discoverCollection(input,store);
    const bytes=Buffer.from(JSON.stringify({version:1,catalogSha256,discovery}),'utf8');
    if(bytes.length>MAX_JSON)throw new CliError('INVALID_FILE_SIZE','Discovery report exceeds metadata budget');
    fs.mkdirSync(outputDirectory,{mode:0o700});
    try {
        fs.writeFileSync(path.join(outputDirectory,'discovery.json'),bytes,{flag:'wx',mode:0o600});
        const actual=readFile(path.join(outputDirectory,'discovery.json'),MAX_JSON);
        if(!actual.equals(bytes))throw Error('Discovery report readback mismatch');
    } catch(error) {fs.rmSync(outputDirectory,{recursive:true,force:true});throw error;}
    return {catalogSha256,discoverySha256:hash(bytes),discoveryFingerprint:discovery.fingerprint,
        target:discovery.request.features.target,toolchainSha256:discovery.request.toolchainSha256,
        counts:discovery.counts,buildQualified:false};
}
function readSelection(file) {
    const s=readJson(file);
    record(s,['version','catalogSha256','discoveryFingerprint','groupKey','mode'],['policy','context','stages','flags'],'prepare selection');
    if(s.version!==1)throw new CliError('INVALID_REQUEST','Unsupported prepare selection version');
    sha(s.catalogSha256);sha(s.discoveryFingerprint);sha(s.groupKey);
    const payload={reflected:['policy'],material:['context'],'ui-mask':['context','stages'],
        'dynamic-material':['context','flags'],'dynamic-ui-mask':['context','stages','flags']};
    if(!Object.hasOwn(payload,s.mode))throw new CliError('INVALID_REQUEST','Unsupported prepare mode');
    record(s,['version','catalogSha256','discoveryFingerprint','groupKey','mode',...payload[s.mode]],[],'prepare selection');
    // Explicit reflected policies cannot supply per-consumer draw values.
    if(s.mode==='reflected'&&Object.hasOwn(s.policy??{},'dynamicStates')&&s.policy.dynamicStates!==0)
        throw new CliError('INVALID_REQUEST','Dynamic state preparation requires sidecar publication support');
    return s;
}
function prepareCommand(args) {
    const {input,catalogSha256}=discoveryInput(args[1]),store=sourceStore(args[2]);
    const outputDirectory=outputPath(args[3],store.root),selection=readSelection(args[5]);
    if(catalogSha256!==selection.catalogSha256)
        throw new CliError('STALE_DISCOVERY','Catalog bytes changed; run discover again');
    if(input.request?.features?.target!=='linux-vulkan')
        throw new CliError('UNSUPPORTED_TARGET','Only linux-vulkan is supported by this compiler');
    const collection=discoverCollection(input,store),discovery=collection.discovery;
    if(discovery.fingerprint!==selection.discoveryFingerprint)
        throw new CliError('STALE_DISCOVERY','Discovery fingerprint changed; run discover again');
    const group=discovery.groups.find(g=>g.key===selection.groupKey);
    if(!group)throw new CliError('UNKNOWN_GROUP','Variant group not found in discovery');
    const {createVulkanReflectionAdapter}=require('./vulkan-reflection.cjs');
    const options=readCompilerOptions(args[4]),{cacheDirectory,...identityOptions}=options;
    const actual=createVulkanReflectionAdapter(identityOptions);
    if(sha(input.request.toolchainSha256)!==actual.sha256)
        throw new CliError('TOOLCHAIN_MISMATCH','Compiler identity differs from request; run identify again');
    const batch=collection.prepareBatch(group.key);
    const adapter=cacheDirectory===undefined?actual:createVulkanReflectionAdapter(options);
    if(adapter.sha256!==actual.sha256)
        throw new CliError('TOOLCHAIN_MISMATCH','Compiler identity changed during preparation');
    let request,variants;
    if(selection.mode==='reflected') {
        request=batch.makeReflectedCompileRequest(selection.policy,adapter);
        variants=[{pipelineId:request.pipelineManifest.pipelines[0].pipeline.id,consumers:group.consumers}];
    } else {
        const {mode,context,stages,flags}=selection;
        ({request,variants}=mode==='material'?batch.makeMaterialCompileRequest(context,adapter):
            mode==='ui-mask'?batch.makeUiMaskCompileRequest(context,stages,adapter):
            mode==='dynamic-material'?batch.makeDynamicMaterialCompileRequest(context,flags,adapter):
            batch.makeDynamicUiMaskCompileRequest(context,stages,flags,adapter));
    }
    const {writePreparedShaderSourceBatch}=require('./shader-source-batch-output.cjs');
    const written=writePreparedShaderSourceBatch(batch,request,{
        catalogSha256,discoveryFingerprint:discovery.fingerprint,groupKey:group.key,
        sourceFingerprint:batch.report.sourceFingerprint,mode:selection.mode,variants
    },outputDirectory);
    return {...written,catalogSha256,discoveryFingerprint:discovery.fingerprint,groupKey:group.key,
        sourceFingerprint:batch.report.sourceFingerprint,target:discovery.request.features.target,
        toolchainSha256:actual.sha256,pipelineCount:request.pipelineManifest.pipelines.length,buildQualified:false,runtimeQualified:false};
}
function summary(manifest) {
    return {target:manifest.target,binaryFormat:manifest.binaryFormat,buildQualified:manifest.buildQualified,
        runtimeQualified:manifest.runtimeQualified,toolchainSha256:manifest.toolchainSha256,
        pipelineFingerprint:manifest.pipelineFingerprint,stageCount:manifest.stages.length,
        artifactCount:manifest.artifacts.length,pipelineCount:manifest.pipelines.length,
        binaryBytes:manifest.artifacts.reduce((n,a)=>n+a.bytes,0)};
}
function compilePreparedCommand(args) {
    const {readPreparedMetadata,publishPreparedBundle}=require('./prepared-shader-bundle.cjs');
    const directory=plainDirectory(args[1]),store=sourceStore(path.join(directory,'sources'));
    const outputDirectory=outputPath(args[2],directory);
    const metadata=readPreparedMetadata(directory,sha(args[4]),sha(args[5])),input=metadata.request;
    const options=readCompilerOptions(args[3]),{cacheDirectory,...identityOptions}=options;
    const {createVulkanReflectionAdapter}=require('./vulkan-reflection.cjs');
    if(createVulkanReflectionAdapter(identityOptions).sha256!==input.request.toolchainSha256)
        throw new CliError('TOOLCHAIN_MISMATCH','Compiler identity differs from request; run identify again');
    const effectBytes=store.read(input.effectDescriptor.sha256);
    const {bindShaderSources}=require('./shader-sources.cjs');
    const bound=bindShaderSources(input.request,input.artifactManifest,input.sourceManifest,store.read,
        input.effectDescriptor.externals.map(e=>e.sha256));
    if(bound.report.fingerprint!==metadata.preparation.sourceFingerprint)
        throw new CliError('STALE_PREPARATION','Prepared source fingerprint mismatch');
    const {exportCompiledPipelines}=require('./compiled-pipeline-export.cjs');
    const result=publishPreparedBundle(outputDirectory,metadata,destination=>exportCompiledPipelines({
        ...input,effectBytes,readArtifact:store.read,compilerOptions:options,outputDirectory:destination
    }));
    return {bundleSha256:result.bundleSha256,requestSha256:result.index.requestSha256,
        preparationSha256:result.index.preparationSha256,manifestSha256:result.index.manifestSha256,
        ...summary(result.manifest),metrics:result.metrics};
}
function verifyPreparedCommand(args) {
    const {openPreparedBundle}=require('./prepared-shader-bundle.cjs');
    const bundleSha256=sha(args[2]),opened=openPreparedBundle(plainDirectory(args[1]),bundleSha256);
    return {bundleSha256,requestSha256:opened.index.requestSha256,preparationSha256:opened.index.preparationSha256,
        manifestSha256:opened.index.manifestSha256,...summary(opened.manifest)};
}
function execute(args) {
    const command=args[0];
    const expected={identify:2,discover:4,prepare:6,compile:5,verify:3,'compile-prepared':6,'verify-prepared':3};
    if(!Object.hasOwn(expected,command)||args.length!==expected[command])
        throw new CliError('USAGE','Usage: identify <host-options.json> | discover <catalog.json> <source-dir> <output-dir> | prepare <catalog.json> <source-dir> <output-dir> <host-options.json> <selection.json> | compile <request.json> <source-dir> <output-dir> <host-options.json> | verify <output-dir> <manifest-sha256> | compile-prepared <prepared-dir> <output-dir> <host-options.json> <request-sha256> <preparation-sha256> | verify-prepared <output-dir> <bundle-sha256>');
    if(command==='identify') {
        const {createVulkanReflectionAdapter}=require('./vulkan-reflection.cjs');
        const {cacheDirectory,...options}=readCompilerOptions(args[1]);
        // Identification does not create the optional cache directory.
        const adapter=createVulkanReflectionAdapter(options);
        return {toolchainSha256:adapter.sha256,target:'linux-vulkan',binaryFormat:'spirv-vulkan1.1'};
    }
    if(command==='discover')return discoverCommand(args);
    if(command==='prepare')return prepareCommand(args);
    if(command==='compile-prepared')return compilePreparedCommand(args);
    if(command==='verify-prepared')return verifyPreparedCommand(args);
    const {openCompiledBundle}=require('./compiled-artifact-bundle.cjs');
    if(command==='verify') {
        const digest=sha(args[2]),opened=openCompiledBundle(plainDirectory(args[1]),digest);
        return {manifestSha256:digest,...summary(opened.manifest)};
    }
    const input=readJson(args[1]),options=readCompilerOptions(args[4]);
    record(input,['version','request','effectDescriptor','artifactManifest','sourceManifest','pipelineManifest'],[],'compile request');
    if(input.version!==1)throw new CliError('INVALID_REQUEST','Unsupported compile request version');
    if(input.pipelineManifest?.pipelines?.some(p=>p.pipeline?.dynamicStates!==undefined&&p.pipeline.dynamicStates!==0))
        throw new CliError('INVALID_REQUEST','Dynamic pipelines require compile-prepared with verified provenance');
    const store=sourceStore(args[2]),outputDirectory=outputPath(args[3],store.root);
    const {createVulkanReflectionAdapter}=require('./vulkan-reflection.cjs');
    const {cacheDirectory,...identityOptions}=options;
    const actual=createVulkanReflectionAdapter(identityOptions);
    if(sha(input.request?.toolchainSha256)!==actual.sha256)
        throw new CliError('TOOLCHAIN_MISMATCH','Compiler identity differs from request; run identify again');
    if(input.request?.features?.target!=='linux-vulkan')
        throw new CliError('UNSUPPORTED_TARGET','Only linux-vulkan is supported by this compiler');
    const effectBytes=store.read(input.effectDescriptor?.sha256);
    const {exportCompiledPipelines}=require('./compiled-pipeline-export.cjs');
    const result=exportCompiledPipelines({...input,effectBytes,readArtifact:store.read,compilerOptions:options,outputDirectory});
    // Verify the actual staged files before acknowledging completion.
    const opened=openCompiledBundle(outputDirectory,result.manifestSha256);
    return {manifestSha256:result.manifestSha256,...summary(opened.manifest),metrics:result.metrics};
}
function main(args) {
    const command=['identify','discover','prepare','compile','verify','compile-prepared','verify-prepared'].includes(args[0])?args[0]:null;
    try {
        const result=execute(args);
        return {exitCode:0,response:{version:1,ok:true,command,result}};
    } catch(error) {
        const code=error instanceof CliError?error.code:command==='compile'?'COMPILE_FAILED':
            command==='verify'?'VERIFY_FAILED':command==='identify'?'TOOLCHAIN_FAILED':
            command==='discover'?'DISCOVER_FAILED':command==='prepare'?'PREPARE_FAILED':
            command==='compile-prepared'?'COMPILE_PREPARED_FAILED':command==='verify-prepared'?'VERIFY_PREPARED_FAILED':'USAGE';
        const message=(error instanceof Error?error.message:String(error)).slice(0,32768);
        return {exitCode:code==='USAGE'?2:1,response:{version:1,ok:false,command,diagnostics:[{severity:'error',code,message}]}};
    }
}
if(require.main===module) {
    const {exitCode,response}=main(process.argv.slice(2));
    process.stdout.write(JSON.stringify(response)+'\n');
    process.exitCode=exitCode;
}
module.exports={main};
