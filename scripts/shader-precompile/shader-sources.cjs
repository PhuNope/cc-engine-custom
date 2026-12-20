'use strict';
const { createHash } = require('node:crypto');
const { planShaders } = require('./shader-plan.cjs');
const { verifyShaderArtifacts } = require('./shader-artifacts.cjs');
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const compare = (a,b) => a < b ? -1 : a > b ? 1 : 0;
function record(value,keys,label) {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        ![Object.prototype,null].includes(Object.getPrototypeOf(value)) ||
        Object.keys(value).length !== keys.length || keys.some(k=>!Object.hasOwn(value,k))) throw Error('Invalid '+label);
}
function sha(value) {
    if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) throw Error('Invalid source SHA-256');
    return value;
}
function name(value) {
    if (typeof value !== 'string' || value.length > 128 || !/^[A-Za-z0-9_-][A-Za-z0-9_.-]*(\/[A-Za-z0-9_-][A-Za-z0-9_.-]*)*$/.test(value)) throw Error('Invalid shader source/include name');
    return value;
}
function owner(value) {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_.:/-]{1,128}$/.test(value)) throw Error('Invalid source package');
    return value;
}
function readBindings(manifest) {
    record(manifest,['version','sources'],'source manifest');
    if (manifest.version !== 1 || !Array.isArray(manifest.sources) || manifest.sources.length > 4096) throw Error('Invalid source manifest version or count');
    const byHash=new Map(), logical=new Set();let edges=0;
    for(const source of manifest.sources) {
        record(source,['sha256','package','id','kind','includes'],'source binding');
        const hash=sha(source.sha256), pkg=owner(source.package), id=name(source.id);
        if (!['program','chunk'].includes(source.kind)) throw Error('Invalid source kind');
        if (byHash.has(hash)) throw Error('Ambiguous source binding for '+hash);
        const logicalId=JSON.stringify([pkg,id]);
        if(logical.has(logicalId))throw Error('Duplicate logical source: '+pkg+'/'+id);
        logical.add(logicalId);
        if(!Array.isArray(source.includes)||(edges+=source.includes.length)>16384)throw Error('Invalid source include count');
        const includes=new Map();
        for(const item of source.includes) {
            record(item,['name','sha256'],'include binding');
            const key=name(item.name);
            if(includes.has(key))throw Error('Duplicate include binding: '+key);
            includes.set(key,sha(item.sha256));
        }
        byHash.set(hash,{sha256:hash,package:pkg,id,kind:source.kind,includes:[...includes].sort((a,b)=>compare(a[0],b[0])).map(([name,sha256])=>({name,sha256}))});
    }
    return byHash;
}

// Restricted extracted GLSL/CCProgram source, not an Effect container parser.
// Mask comments while preserving line boundaries. Quoted tokens are preserved
// so unsupported include forms cannot disappear inside comment handling.
function scanIncludes(source,{allowRelative=false,spliceContinuations=false}={}) {
    if(spliceContinuations)source=source.replace(/\\(?:\r\n|\r|\n)/g,'');
    if(source.includes('\0')||/\\(?:\r\n|\r|\n)/.test(source))throw Error('Unsupported NUL or line continuation in shader source');
    const masked=source.replace(/\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*|"(?:\\[^\r\n]|[^"\\\r\n])*"|'(?:\\[^\r\n]|[^'\\\r\n])*'/g, token=>{
        if(token.startsWith('/*')&&(token.length<4||!token.endsWith('*/')))throw Error('Unterminated shader comment');
        return token.startsWith('/')?token.replace(/[^\r\n]/g,' '):token;
    });
    const names=new Set();
    for(const line of masked.split(/\r\n|\n|\r/)) {
        if(!/^\s*#\s*include\b|^\s*#\s*include_/.test(line))continue;
        const match=/^\s*#\s*include\s*<([^<>]+)>\s*$/.exec(line);
        if(!match)throw Error('Unsupported shader include directive: '+line.trim().slice(0,128));
        const include=match[1];
        names.add(allowRelative&&include.startsWith('./')?'./'+name(include.slice(2)):name(include));
    }
    return [...names].sort();
}
function packageAccess(plan) {
    const packages=new Map(plan.packages.map(p=>[p.id,p.dependencies])), cache=new Map();
    return (from,to)=>{
        if(!cache.has(from)) {
            const pending=[from],seen=new Set();
            while(pending.length) {
                const id=pending.pop();if(seen.has(id))continue;
                if(!packages.has(id))throw Error('Source owner is not a selected package: '+id);
                seen.add(id);pending.push(...packages.get(id));
            }
            cache.set(from,seen);
        }
        if(!cache.get(from).has(to))throw Error('Undeclared shader package dependency: '+from+' -> '+to);
    };
}

// No filesystem/name lookup during compile: a parent hash and literal name
// resolve only to the verified, package-scoped source snapshot.
function bindShaderSources(request,artifactManifest,sourceManifest,reader,metadataRoots=[]) {
    const plan=planShaders(request), bindings=readBindings(sourceManifest);
    const verified=verifyShaderArtifacts(request,artifactManifest,reader,metadataRoots);
    if(verified.report.planFingerprint!==plan.fingerprint)throw Error('Shader plan changed during verification');
    const access=packageAccess(plan), texts=new Map(), selected=new Map(), lookup=new Map();
    const decoder=new TextDecoder('utf-8',{fatal:true});
    for(const artifact of verified.report.artifacts) {
        const binding=bindings.get(artifact.sha256);
        if(!binding)throw Error('Missing source binding: '+artifact.sha256);
        access(binding.package,binding.package);
        let source;
        try { source=decoder.decode(verified.readVerifiedArtifact(artifact.sha256)); }
        catch { throw Error('Invalid UTF-8 shader source: '+binding.id); }
        const actual=scanIncludes(source), declared=binding.includes.map(x=>x.name);
        if(JSON.stringify(actual)!==JSON.stringify(declared))throw Error('Shader include names mismatch: '+binding.package+'/'+binding.id);
        const hashes=[...new Set(binding.includes.map(x=>x.sha256))].sort();
        if(JSON.stringify(hashes)!==JSON.stringify(artifact.dependencies))throw Error('Shader include hashes mismatch: '+binding.package+'/'+binding.id);
        for(const inc of binding.includes) {
            const target=bindings.get(inc.sha256);
            if(!target||target.kind!=='chunk')throw Error('Include must resolve to a chunk: '+inc.name);
            access(binding.package,target.package);
        }
        selected.set(artifact.sha256,binding);texts.set(artifact.sha256,source);
        lookup.set(artifact.sha256,new Map(binding.includes.map(x=>[x.name,x.sha256])));
    }
    const planned=new Map(plan.jobs.map(j=>[j.key,j]));
    const jobs=verified.report.jobs.map(job=>{
        const root=planned.get(job.planKey).variant.artifactSha256, binding=selected.get(root);
        if(binding.kind!=='program')throw Error('Shader job root must be a program: '+binding.id);
        for(const pkg of job.packages)access(pkg,binding.package);
        const bindingsSha256=digest(job.artifacts.map(id=>selected.get(id)));
        return {...job,root,bindingsSha256,sourceKey:digest({compileKey:job.compileKey,bindingsSha256})};
    });
    const report={version:1,status:'sources-bound',buildQualified:false,target:plan.target,
        verificationFingerprint:verified.report.fingerprint,sources:[...selected.values()],jobs};
    function readSource(id) {
        const source=texts.get(sha(id));
        if(source===undefined)throw Error('Source not bound: '+id);
        return source;
    }
    return {report:{...report,fingerprint:digest(report)},readSource,resolveInclude(parentHash,includeName){
        const id=lookup.get(sha(parentHash))?.get(name(includeName));
        if(!id)throw Error('Include not bound: '+includeName);
        return {sha256:id,source:readSource(id)};
    }};
}
module.exports={bindShaderSources,scanIncludes};
