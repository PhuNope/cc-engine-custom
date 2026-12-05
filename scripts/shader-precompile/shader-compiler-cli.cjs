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
    const bytes=readFile(file,max);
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
function summary(manifest) {
    return {target:manifest.target,binaryFormat:manifest.binaryFormat,buildQualified:manifest.buildQualified,
        runtimeQualified:manifest.runtimeQualified,toolchainSha256:manifest.toolchainSha256,
        pipelineFingerprint:manifest.pipelineFingerprint,stageCount:manifest.stages.length,
        artifactCount:manifest.artifacts.length,pipelineCount:manifest.pipelines.length,
        binaryBytes:manifest.artifacts.reduce((n,a)=>n+a.bytes,0)};
}
function execute(args) {
    const command=args[0];
    const expected={identify:2,compile:5,verify:3};
    if(!Object.hasOwn(expected,command)||args.length!==expected[command])
        throw new CliError('USAGE','Usage: identify <host-options.json> | compile <request.json> <source-dir> <output-dir> <host-options.json> | verify <output-dir> <manifest-sha256>');
    if(command==='identify') {
        const {createVulkanReflectionAdapter}=require('./vulkan-reflection.cjs');
        const {cacheDirectory,...options}=readCompilerOptions(args[1]);
        // Identification does not create the optional cache directory.
        const adapter=createVulkanReflectionAdapter(options);
        return {toolchainSha256:adapter.sha256,target:'linux-vulkan',binaryFormat:'spirv-vulkan1.1'};
    }
    const {openCompiledBundle}=require('./compiled-artifact-bundle.cjs');
    if(command==='verify') {
        const digest=sha(args[2]),opened=openCompiledBundle(plainDirectory(args[1]),digest);
        return {manifestSha256:digest,...summary(opened.manifest)};
    }
    const input=readJson(args[1]),options=readCompilerOptions(args[4]);
    record(input,['version','request','effectDescriptor','artifactManifest','sourceManifest','pipelineManifest'],[],'compile request');
    if(input.version!==1)throw new CliError('INVALID_REQUEST','Unsupported compile request version');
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
    const command=['identify','compile','verify'].includes(args[0])?args[0]:null;
    try {
        const result=execute(args);
        return {exitCode:0,response:{version:1,ok:true,command,result}};
    } catch(error) {
        const code=error instanceof CliError?error.code:command==='compile'?'COMPILE_FAILED':
            command==='verify'?'VERIFY_FAILED':command==='identify'?'TOOLCHAIN_FAILED':'USAGE';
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
