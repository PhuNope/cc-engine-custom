'use strict';
const {createHash}=require('node:crypto');
const {extractEffectSource}=require('./effect-source.cjs');
const {scanIncludes}=require('./shader-sources.cjs');
const {planShaders}=require('./shader-plan.cjs');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const digest=value=>hash(JSON.stringify(value));
const MAX_BYTES=8*1024*1024, MAX_EXTERNAL_BYTES=32*1024*1024;
const MAX_NODES=32768, MAX_DEPTH=32, MAX_PASSES=1024;
const own=(obj,key)=>Object.hasOwn(obj,key);
function mapping(value,label) {
    if(!value||typeof value!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(value)))
        throw Error('Invalid '+label);
    return value;
}
function sha(value) {
    if(typeof value!=='string'||! /^[a-f0-9]{64}$/.test(value))throw Error('Invalid effect/program SHA-256');
    return value;
}
function programName(value) {
    if(typeof value!=='string'||value.length>128||
        !/^[A-Za-z_][A-Za-z0-9_-]*(\/[A-Za-z_][A-Za-z0-9_.-]*)*$/.test(value))
        throw Error('Invalid program reference');
    return value;
}
// Expand ordinary YAML aliases into independent JSON values. The parser port
// must itself bound parsing and alias expansion before returning a graph.
function canonicalMetadata(root) {
    let nodes=0,chars=0;
    const active=new Set();
    function visit(value,depth) {
        if(++nodes>MAX_NODES||depth>MAX_DEPTH)throw Error('Effect metadata expansion limit exceeded');
        if(value===null||typeof value==='boolean')return value;
        if(typeof value==='string') {
            if((chars+=value.length)>MAX_BYTES)throw Error('Effect metadata text limit exceeded');
            return value;
        }
        if(typeof value==='number'&&Number.isFinite(value))return value;
        if(!value||typeof value!=='object')throw Error('Non-JSON effect metadata');
        if(active.has(value))throw Error('Cyclic effect metadata alias');
        active.add(value);
        let result;
        if(Array.isArray(value)) {
            if(value.length>MAX_NODES)throw Error('Effect metadata array limit exceeded');
            result=[];
            for(let i=0;i<value.length;i++)result.push(visit(value[i],depth+1));
        } else {
            mapping(value,'effect metadata mapping');
            result=Object.create(null);
            for(const key of Object.keys(value).sort()) {
                if(['__proto__','prototype','constructor'].includes(key))throw Error('Unsafe effect metadata key: '+key);
                if((chars+=key.length)>MAX_BYTES)throw Error('Effect metadata text limit exceeded');
                result[key]=visit(value[key],depth+1);
            }
        }
        active.delete(value);
        return result;
    }
    return mapping(visit(root,0),'effect metadata root');
}
function parseReference(value) {
    if(typeof value!=='string')throw Error('Invalid shader stage reference');
    const parts=value.split(':');
    if(parts.length>2||parts.length===2&&!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(parts[1]))
        throw Error('Invalid shader entry point: '+value);
    return {name:programName(parts[0]),entryPoint:parts[1]??null};
}
function dependencyClosure(plan,owner) {
    const packages=new Map(plan.packages.map(p=>[p.id,p.dependencies]));
    if(!packages.has(owner))throw Error('Effect owner is not a selected package: '+owner);
    const pending=[owner],seen=new Set();
    while(pending.length) {
        const id=pending.pop();
        if(seen.has(id))continue;
        seen.add(id);pending.push(...packages.get(id));
    }
    return seen;
}
// Host-side semantic adapter. parseMetadata is a trusted synchronous parser
// port, not a bundled YAML implementation; its declared identity is included
// in the report. External program catalog is scoped to this effect.
function bindEffectPasses(request,descriptor,bytes,parser,readExternal) {
    const plan=planShaders(request);
    mapping(descriptor,'effect descriptor');mapping(parser,'metadata parser port');
    const parserSha256=sha(parser.sha256),owner=descriptor.package,id=programName(descriptor.id);
    const access=dependencyClosure(plan,owner);
    if(typeof parser.parse!=='function'||typeof readExternal!=='function')throw Error('Invalid effect adapter port');
    const effect=extractEffectSource(bytes);
    if(effect.effectSha256!==sha(descriptor.sha256))throw Error('Effect SHA-256 mismatch: '+id);
    const locals=new Map(effect.programs.map(p=>[p.id,p]));
    const externals=new Map(),snapshots=new Map(),used=new Set();
    if(!Array.isArray(descriptor.externals)||descriptor.externals.length>256)throw Error('Invalid external program catalog');
    for(const item of descriptor.externals) {
        mapping(item,'external program');
        const name=programName(item.name),pkg=item.package,expected=sha(item.sha256);
        if(externals.has(name)||locals.has(name))throw Error('Ambiguous external program: '+name);
        if(!access.has(pkg))throw Error('Undeclared effect program dependency: '+owner+' -> '+pkg);
        externals.set(name,{name,package:pkg,sha256:expected});
    }
    let parsed;
    try {parsed=parser.parse(effect.metadata.source);}
    catch(error){throw Error('CCEffect metadata at line '+effect.metadata.startLine+': '+error.message);}
    const metadata=canonicalMetadata(parsed);
    if(!Array.isArray(metadata.techniques)||!metadata.techniques.length||metadata.techniques.length>256)
        throw Error('Invalid effect techniques');
    let passCount=0;
    function stage(value,role) {
        const ref=parseReference(value),local=locals.get(ref.name);
        if(local)return {role,...ref,origin:'local',package:owner,sha256:local.sha256};
        const external=externals.get(ref.name);
        if(!external)throw Error('Unresolved effect program: '+ref.name);
        used.add(ref.name);
        return {role,...ref,origin:'external',package:external.package,sha256:external.sha256};
    }
    const techniques=metadata.techniques.map((value,index)=>{
        const technique=mapping(value,'effect technique');
        if(own(technique,'name')&&(typeof technique.name!=='string'||!technique.name.length))
            throw Error('Invalid technique name');
        if(!Array.isArray(technique.passes)||!technique.passes.length||(passCount+=technique.passes.length)>MAX_PASSES)
            throw Error('Invalid effect passes');
        const passes=technique.passes.map((value,passIndex)=>{
            const pass=mapping(value,'effect pass');
            const compute=own(pass,'compute'),vert=own(pass,'vert'),frag=own(pass,'frag');
            if(compute?(vert||frag):(!vert||!frag))throw Error('Invalid graphics/compute stage combination');
            if(own(pass,'propertyIndex')&&(!Number.isSafeInteger(pass.propertyIndex)||pass.propertyIndex<0||
                pass.propertyIndex>=technique.passes.length))throw Error('Invalid effect propertyIndex');
            if(own(pass,'properties'))mapping(pass.properties,'pass properties');
            const stages=compute?[stage(pass.compute,'compute')]:[stage(pass.vert,'vertex'),stage(pass.frag,'fragment')];
            const record={index:passIndex,kind:compute?'compute':'raster',stages,metadata:pass};
            return {...record,key:digest({effectSha256:effect.effectSha256,parserSha256,techniqueIndex:index,pass:record})};
        });
        return {index,name:technique.name??null,passes};
    });
    if(used.size!==externals.size)throw Error('Unused external program binding');
    // Resolve only after all metadata, stages and package edges validate.
    let total=0;
    for(const name of [...used].sort()) {
        const binding=externals.get(name);
        const data=readExternal({...binding});
        if(!Buffer.isBuffer(data)||!data.length||data.length>MAX_BYTES||(total+=data.length)>MAX_EXTERNAL_BYTES)
            throw Error('External program byte limit exceeded: '+name);
        const snapshot=Buffer.from(data);
        if(hash(snapshot)!==binding.sha256)throw Error('External program SHA-256 mismatch: '+name);
        let source;
        try {source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(snapshot);}
        catch {throw Error('Invalid UTF-8 external program: '+name);}
        snapshots.set(name,{...binding,source,includes:scanIncludes(source)});
    }
    const report={version:1,status:'effect-passes-bound',buildQualified:false,package:owner,id,
        effectSha256:effect.effectSha256,parserSha256,planFingerprint:plan.fingerprint,
        metadataSha256:digest(metadata),techniques,externals:[...snapshots.values()].map(({source,includes,...item})=>({...item,includes:[...includes]}))};
    return {report:{...report,fingerprint:digest(report)},readProgram(name) {
        const local=locals.get(programName(name));
        if(local)return {source:local.source,sha256:local.sha256,includes:[...local.includes]};
        const external=snapshots.get(name);
        if(!external)throw Error('Program not bound: '+name);
        return {source:external.source,sha256:external.sha256,includes:[...external.includes]};
    }};
}
module.exports={bindEffectPasses};
