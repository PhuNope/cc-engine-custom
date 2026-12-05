'use strict';
const {createHash}=require('node:crypto');
const {planShaders}=require('./shader-plan.cjs');
const {bindYamlEffectPasses}=require('./effect-yaml.cjs');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const digest=value=>hash(JSON.stringify(value));
const order=(a,b)=>a<b?-1:a>b?1:0;
const own=(o,k)=>Object.hasOwn(o,k);
const MAX_BYTES=8*1024*1024,MAX_TOTAL=64*1024*1024;
function record(v,keys,label) {
    if(!v||typeof v!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(v))||
        Object.keys(v).length!==keys.length||keys.some(k=>!own(v,k)))throw Error('Invalid '+label);
}
function array(v,max,label) {
    if(!Array.isArray(v)||v.length>max)throw Error('Invalid '+label);
    return v;
}
function token(v,label) {
    if(typeof v!=='string'||!/^[A-Za-z0-9_.:/-]{1,128}$/.test(v))throw Error('Invalid '+label);
    return v;
}
function sha(v) {
    if(typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v))throw Error('Invalid discovery SHA-256');
    return v;
}
function uuid(v) {
    // Explicit, exact UUID mapping. Do not guess compressed UUID encodings.
    if(typeof v!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v))throw Error('Expected canonical effect UUID');
    return v;
}
function macros(v) {
    if(!v||typeof v!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(v))||
        Object.keys(v).length>64)throw Error('Invalid material macros');
    return Object.fromEntries(Object.keys(v).sort(order).map(k=>{
        const x=v[k];
        if(!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(k)||['__proto__','prototype','constructor'].includes(k)||
            !(typeof x==='boolean'||Number.isSafeInteger(x)||typeof x==='string'&&/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(x)))
            throw Error('Invalid material macro: '+k);
        return [k,x];
    }));
}
function passDefines(v) {
    return array(v,1024,'per-pass material defines').map(macros);
}
function accessFor(packages,root) {
    const result=new Set(),pending=[root];
    while(pending.length) {
        const id=pending.pop();
        if(result.has(id))continue;
        if(!packages.has(id))throw Error('Unknown discovery package: '+id);
        result.add(id);pending.push(...packages.get(id).dependencies);
    }
    return result;
}
function readMaterial(bytes) {
    let material;
    try {material=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
    catch {throw Error('Invalid material JSON');}
    if(!material||material.__type__!=='cc.Material'||!material._effectAsset||
        (own(material._effectAsset,'__expectedType__')&&material._effectAsset.__expectedType__!=='cc.EffectAsset'))
        throw Error('Expected serialized cc.Material with effect reference');
    return {effectUuid:uuid(material._effectAsset.__uuid__),technique:material._techIdx,
        defines:passDefines(material._defines)};
}
function discoverShaderVariants(baseRequest,catalog,reader) {
    if(typeof reader!=='function')throw Error('Expected discovery artifact reader');
    record(catalog,['version','effects','materials','retained'],'variant discovery catalog');
    if(catalog.version!==1)throw Error('Invalid discovery version');
    const base=structuredClone(baseRequest),input=structuredClone(catalog);
    const initial=planShaders(base);
    if(base.packages.some(p=>p.variants.length))throw Error('Discovery requires an empty variant plan');
    const allPackages=new Map(base.packages.map(p=>[p.id,p])),selected=new Set(initial.packages.map(p=>p.id));
    const packageAccess=new Map(),effects=new Map(),consumers=[],consumerIds=new Set();
    for(const p of initial.packages)packageAccess.set(p.id,accessFor(allPackages,p.id));
    let total=0;
    const snapshots=new Map();
    function read(id) {
        sha(id);
        if(!snapshots.has(id)) {
            const bytes=reader(id);
            if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MAX_BYTES||(total+=bytes.length)>MAX_TOTAL)
                throw Error('Discovery artifact byte limit exceeded');
            const copy=Buffer.from(bytes);
            if(hash(copy)!==id)throw Error('Discovery artifact SHA-256 mismatch: '+id);
            snapshots.set(id,copy);
        }
        return Buffer.from(snapshots.get(id));
    }
    for(const e of array(input.effects,512,'effect catalog')) {
        record(e,['uuid','descriptor','requires','defaults'],'discovery effect');
        const id=uuid(e.uuid),d=e.descriptor;
        record(d,['package','id','sha256','externals'],'effect descriptor');
        if(effects.has(id)||!allPackages.has(d.package))throw Error('Duplicate effect UUID or unknown owner package');
        token(d.id,'effect ID');sha(d.sha256);
        const requires=[...new Set(array(e.requires,64,'effect feature requirements').map(x=>token(x,'feature')))].sort(order);
        if(!requires.length)throw Error('Effect must declare required features');
        effects.set(id,{uuid:id,descriptor:d,requires,defaults:macros(e.defaults)});
    }
    function addConsumer(kind,item,usage) {
        const pkg=token(item.package,'consumer package'),id=token(item.id,'consumer ID'),key=JSON.stringify([kind,pkg,id]);
        if(!allPackages.has(pkg)||consumerIds.has(key))throw Error('Duplicate shader consumer or unknown package');
        consumerIds.add(key);
        if(!selected.has(pkg))return;
        const effect=effects.get(usage.effectUuid);
        if(!effect||!packageAccess.get(pkg).has(effect.descriptor.package))
            throw Error('Unresolved or undeclared material effect dependency: '+id);
        if(!Number.isSafeInteger(usage.technique)||usage.technique<0||usage.technique>255)
            throw Error('Invalid material technique: '+id);
        consumers.push({kind,package:pkg,id,effectUuid:usage.effectUuid,technique:usage.technique,defines:usage.defines});
    }
    for(const m of array(input.materials,4096,'material catalog')) {
        record(m,['package','id','sha256'],'material descriptor');
        token(m.package,'material package');token(m.id,'material ID');sha(m.sha256);
        // Unselected material entries are validated structurally but not read.
        addConsumer('material',m,selected.has(m.package)?readMaterial(read(m.sha256)):null);
    }
    for(const e of array(input.retained,4096,'retained variants')) {
        record(e,['package','id','effectUuid','technique','defines'],'retained variant');
        addConsumer('retained',e,{effectUuid:uuid(e.effectUuid),technique:e.technique,defines:passDefines(e.defines)});
    }
    consumers.sort((a,b)=>order(JSON.stringify([a.kind,a.package,a.id]),JSON.stringify([b.kind,b.package,b.id])));
    if(!consumers.length)throw Error('No selected shader consumers');
    const bound=new Map(),perOwner=new Map(),usages=[],skipped=[];
    let passVisits=0,stageVisits=0,variantCount=0;
    for(const consumer of consumers) {
        const e=effects.get(consumer.effectUuid),owner=e.descriptor.package;
        if(!bound.has(e.uuid))bound.set(e.uuid,bindYamlEffectPasses(base,e.descriptor,read(e.descriptor.sha256),item=>read(item.sha256)).report);
        const technique=bound.get(e.uuid).techniques[consumer.technique];
        if(!technique||consumer.defines.length>technique.passes.length)throw Error('Unknown technique or excess per-pass defines: '+consumer.id);
        // Mirror Material._createPasses in authored order: earlier passes may
        // update their macro record before a later propertyIndex reads it.
        const state=consumer.defines.map(d=>({...d}));
        for(const pass of technique.passes) {
            if(++passVisits>8192)throw Error('Discovery pass visit limit exceeded');
            const meta=pass.metadata,defines=state[pass.index]??(state[pass.index]={});
            if(own(meta,'propertyIndex'))Object.assign(defines,state[meta.propertyIndex]);
            if(own(meta,'embeddedMacros'))Object.assign(defines,macros(meta.embeddedMacros));
            const authored=macros(defines);
            const context={kind:consumer.kind,package:consumer.package,id:consumer.id,effectUuid:e.uuid,
                technique:consumer.technique,pass:pass.index};
            if(own(meta,'switch')) {
                const name=meta.switch;
                if(typeof name!=='string'||!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(name)||
                    ['__proto__','prototype','constructor'].includes(name))throw Error('Invalid effect pass switch');
                if(!own(authored,name)||!authored[name]) {skipped.push({...context,reason:'pass-switch-disabled',macro:name});continue;}
            }
            // Explicit compiler defaults fill missing keys, never override
            // authored or embedded macros and never activate a material switch.
            const effective=macros({...e.defaults,...authored});
            if(!perOwner.has(owner))perOwner.set(owner,new Map());
            const variants=perOwner.get(owner),refs=[];
            for(const stage of pass.stages) {
                if(++stageVisits>16384)throw Error('Discovery stage visit limit exceeded');
                const variant={artifactSha256:stage.sha256,program:stage.name,kind:pass.kind,defines:effective,requires:e.requires};
                const key=digest(variant);
                if(!variants.has(key)) {
                    if(++variantCount>4096)throw Error('Discovery unique variant limit exceeded');
                    variants.set(key,variant);
                }
                refs.push({role:stage.role,entryPoint:stage.entryPoint,variantKey:key});
            }
            usages.push({...context,owner,defines:effective,refs});
        }
    }
    if(!usages.length)throw Error('No active shader passes discovered');
    // Use effect owner declarations so existing effect/PSO reflection closure
    // can access them. This can conservatively promote DLC variants to boot
    // when the owner is boot-loaded; delivery phases are a later planner.
    base.packages=base.packages.map(p=>({id:p.id,dependencies:[...new Set(p.dependencies)].sort(order),
        variants:[...(perOwner.get(p.id)??new Map()).entries()].sort((a,b)=>order(a[0],b[0])).map(x=>x[1])}))
        .sort((a,b)=>order(a.id,b.id));
    base.boot=[...new Set(base.boot)].sort(order);base.onDemand=[...new Set(base.onDemand)].sort(order);
    const plan=planShaders(base);
    const byVariant=new Map(plan.jobs.map(j=>[digest(j.variant),j.key]));
    const groups=new Map();
    for(const usage of usages) {
        const {refs,kind,package:pkg,id,...pass}=usage;
        const stages=Object.fromEntries(refs.map(ref=>[ref.role,{planKey:byVariant.get(ref.variantKey),entryPoint:ref.entryPoint}]));
        if(Object.values(stages).some(s=>!s.planKey))throw Error('Discovered stage missing from shader plan');
        const key=digest({...pass,stages});
        if(!groups.has(key))groups.set(key,{key,...pass,stages,consumers:[]});
        groups.get(key).consumers.push({kind,package:pkg,id});
    }
    const result={version:1,status:'variants-discovered',buildQualified:false,request:base,planFingerprint:plan.fingerprint,
        groups:[...groups.values()].sort((a,b)=>order(a.key,b.key)),skipped,
        counts:{consumers:consumers.length,activePassUses:usages.length,uniquePassVariants:groups.size,
            uniqueShaderVariants:plan.jobs.length,disabledPassUses:skipped.length}};
    return {...result,fingerprint:digest(result)};
}
module.exports={discoverShaderVariants};
