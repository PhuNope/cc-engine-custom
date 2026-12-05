'use strict';
const { createHash } = require('node:crypto');
const { planFeatures } = require('../feature-clipping/feature-plan.cjs');
const catalog = require('../feature-clipping/feature-catalog.json');
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const order = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const sorted = values => [...new Set(values)].sort(order);
const own = (value,key) => Object.hasOwn(value,key);
function record(value, keys, label) {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        ![Object.prototype,null].includes(Object.getPrototypeOf(value)) ||
        Object.keys(value).some(k=>!keys.includes(k))) throw Error('Invalid '+label);
    return value;
}
function token(value,label) {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_.:/-]{1,128}$/.test(value)) throw Error('Invalid '+label);
    return value;
}
function sha(value,label) {
    if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) throw Error('Invalid '+label);
    return value;
}
function ids(value,max,label) {
    if (!Array.isArray(value) || value.length > max) throw Error('Invalid '+label);
    return sorted(value.map(v=>token(v,label)));
}
function variant(value) {
    record(value,['artifactSha256','program','kind','defines','requires'],'shader variant');
    const defines = value.defines;
    if (!defines || typeof defines !== 'object' || Array.isArray(defines) || ![Object.prototype,null].includes(Object.getPrototypeOf(defines)) || Object.keys(defines).length > 64) throw Error('Invalid defines');
    const entries = Object.keys(defines).sort(order).map(key=>{
        const val=defines[key];
        if (!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(key) || !(typeof val==='boolean' || Number.isSafeInteger(val) || (typeof val==='string' && /^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(val)))) throw Error('Invalid shader macro: '+key);
        return [key,val];
    });
    if (!['raster','compute'].includes(value.kind)) throw Error('Invalid shader kind');
    const requires=ids(value.requires,64,'required features');
    if (!requires.length) throw Error('Shader must declare required features');
    for (const id of requires) if (!own(catalog.features,id)) throw Error('Unknown shader feature: '+id);
    return {artifactSha256:sha(value.artifactSha256,'artifact SHA-256'),program:token(value.program,'program'),kind:value.kind,defines:Object.fromEntries(entries),requires};
}
function readPackages(input) {
    if (!Array.isArray(input) || input.length > 512) throw Error('Invalid packages');
    const packages=new Map();let count=0;
    for (const p of input) {
        record(p,['id','dependencies','variants'],'package');
        const id=token(p.id,'package ID');
        if (packages.has(id)) throw Error('Duplicate package: '+id);
        if (!Array.isArray(p.variants) || (count+=p.variants.length)>4096) throw Error('Shader variant declaration limit exceeded');
        packages.set(id,{dependencies:ids(p.dependencies,128,'dependencies'),variants:p.variants.map(variant)});
    }
    // Validate the whole supplied manifest, including packages not selected for this build.
    const done=new Set(), active=new Set();
    function visit(id) {
        if (active.has(id)) throw Error('Package dependency cycle: '+[...active,id].join(' -> '));
        if (done.has(id)) return;
        if (!packages.has(id)) throw Error('Missing package: '+id);
        active.add(id);for(const dep of packages.get(id).dependencies)visit(dep);
        active.delete(id);done.add(id);
    }
    for (const id of sorted(packages.keys())) visit(id);
    return packages;
}
function closure(packages,roots) {
    const result=new Set(), pending=[...roots];
    while(pending.length) {
        const id=pending.pop();if(result.has(id))continue;
        if(!packages.has(id))throw Error('Missing package: '+id);
        result.add(id);pending.push(...packages.get(id).dependencies);
    }
    return result;
}
// Host planning only: hashes are declared inputs, not verified shader bytes or GPU cache keys.
function planShaders(request) {
    record(request,['version','features','toolchainSha256','boot','onDemand','packages'],'shader plan request');
    if(request.version!==1)throw Error('Invalid shader plan version');
    const features=planFeatures(request.features);
    const toolchainSha256=sha(request.toolchainSha256,'toolchain SHA-256');
    const boot=ids(request.boot,512,'boot roots'), onDemand=ids(request.onDemand,512,'on-demand roots');
    const packages=readPackages(request.packages);
    const eager=closure(packages,boot), selected=closure(packages,[...boot,...onDemand]);
    const capabilities=new Set(catalog.targets[features.target]);
    const included=new Set(features.included), jobs=new Map(), packagePlans=[];
    const profileSha256=digest({target:features.target,catalogSha256:features.catalogSha256,included:features.included,toolchainSha256});
    for(const id of sorted(selected)) {
        const p=packages.get(id), keys=[];
        for(const v of p.variants) {
            for(const feature of v.requires)if(!included.has(feature))throw Error('Package '+id+' requires clipped feature: '+feature);
            if(!capabilities.has(v.kind))throw Error('Package '+id+' requires unsupported shader kind: '+v.kind);
            const key=digest({profileSha256,variant:v});keys.push(key);
            if(!jobs.has(key))jobs.set(key,{key,variant:v,phase:'on-demand',packages:new Set()});
            const job=jobs.get(key);job.packages.add(id);if(eager.has(id))job.phase='boot';
        }
        packagePlans.push({id,phase:eager.has(id)?'boot':'on-demand',dependencies:p.dependencies,variants:sorted(keys)});
    }
    const result={version:1,status:'planning-only',buildQualified:false,target:features.target,featureFingerprint:features.fingerprint,profileSha256,toolchainSha256,boot,onDemand,packages:packagePlans,
        jobs:sorted(jobs.keys()).map(key=>({...jobs.get(key),packages:sorted(jobs.get(key).packages)}))};
    return {...result,fingerprint:digest(result)};
}
module.exports={planShaders};
