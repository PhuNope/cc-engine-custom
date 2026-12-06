'use strict';
const {createHash}=require('node:crypto');
const {discoverShaderVariants}=require('./shader-variant-discovery.cjs');
const {bindYamlEffectPasses}=require('./effect-yaml.cjs');
const {planShaders}=require('./shader-plan.cjs');
const {bindShaderSources,scanIncludes}=require('./shader-sources.cjs');
const {planPipelines}=require('./pipeline-plan.cjs');
const {reflectEffectPasses}=require('./effect-reflection.cjs');
const {projectBindings,projectGraphics}=require('./gfx-layout-projection.cjs');
const {resolveRenderPolicy,applyUiMaskStencil}=require('./material-render-policy.cjs');
const {advancedRasterKeys}=require('./advanced-raster-state.cjs');
const {Dynamic,splitDynamicRasterState,projectDynamicDrawCommands}=require('./dynamic-raster-state.cjs');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const digest=value=>hash(JSON.stringify(value));
const order=(a,b)=>a<b?-1:a>b?1:0;
const MAX_BYTES=8*1024*1024,MAX_TOTAL=64*1024*1024;
function sha(v) {
    if(typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v))throw Error('Invalid collection SHA-256');
    return v;
}
function record(v,keys,label) {
    if(!v||typeof v!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(v))||
        Object.keys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))throw Error('Invalid '+label);
}
function chunkName(v) {
    if(typeof v!=='string'||v.length>128||!/^[A-Za-z0-9_-][A-Za-z0-9_.-]*(\/[A-Za-z0-9_-][A-Za-z0-9_.-]*)*$/.test(v))
        throw Error('Invalid shader chunk name');
    return v;
}
function snapshotStore(reader) {
    let total=0;
    const data=new Map();
    function put(id,bytes) {
        sha(id);
        if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MAX_BYTES)throw Error('Invalid collection source bytes');
        if(hash(bytes)!==id)throw Error('Collection source SHA-256 mismatch: '+id);
        if(!data.has(id)) {
            total+=bytes.length;
            if(total>MAX_TOTAL||data.size>=8192)throw Error('Collection source snapshot budget exceeded');
            data.set(id,Buffer.from(bytes));
        }
        return Buffer.from(data.get(id));
    }
    return {put,read(id) {
        sha(id);
        return data.has(id)?Buffer.from(data.get(id)):put(id,reader(id));
    }};
}
// All project bytes come from a trusted bounded reader, never path lookup.
// A collection captures the catalog once and lazily resolves individual
// variant groups, retaining verified byte snapshots across batches.
function createShaderSourceCollection(baseRequest,catalog,chunkCatalog,reader) {
    if(typeof reader!=='function')throw Error('Expected collection reader');
    const base=structuredClone(baseRequest),input=structuredClone(catalog),chunks=structuredClone(chunkCatalog);
    record(chunks,['version','chunks'],'shader chunk catalog');
    if(chunks.version!==1||!Array.isArray(chunks.chunks)||chunks.chunks.length>4096)
        throw Error('Invalid shader chunk catalog version or count');
    const store=snapshotStore(reader),discovery=discoverShaderVariants(base,input,store.read);
    const plan=planShaders(discovery.request),packages=new Map(plan.packages.map(p=>[p.id,p.dependencies]));
    const allPackages=new Set(base.packages.map(p=>p.id)),byName=new Map(),logical=new Set();
    for(const c of chunks.chunks) {
        record(c,['package','id','sha256'],'chunk catalog item');
        const id=chunkName(c.id),key=JSON.stringify([c.package,id]);sha(c.sha256);
        if(!allPackages.has(c.package)||logical.has(key))throw Error('Duplicate chunk or unknown owner: '+id);
        logical.add(key);
        if(!byName.has(id))byName.set(id,[]);
        byName.get(id).push(c);
    }
    const access=new Map();
    function reachable(owner) {
        if(!access.has(owner)) {
            const seen=new Set(),pending=[owner];
            while(pending.length) {
                const p=pending.pop();if(seen.has(p))continue;
                if(!packages.has(p))throw Error('Source owner is not selected: '+p);
                seen.add(p);pending.push(...packages.get(p));
            }
            access.set(owner,seen);
        }
        return access.get(owner);
    }
    function resolveChunk(owner,name) {
        const candidates=(byName.get(name)??[]).filter(c=>reachable(owner).has(c.package));
        if(candidates.length!==1)throw Error((candidates.length?'Ambiguous':'Unresolved')+' shader chunk: '+owner+' -> '+name);
        return candidates[0];
    }
    const groups=new Map(discovery.groups.map(g=>[g.key,g])),jobs=new Map(plan.jobs.map(j=>[j.key,j]));
    const effects=new Map(input.effects.map(e=>[e.uuid,e.descriptor])),boundEffects=new Map();
    const materials=new Map(input.materials.map(m=>[JSON.stringify([m.package,m.id]),m.sha256]));
    function prepareBatch(groupKey) {
        const group=groups.get(sha(groupKey));
        if(!group)throw Error('Unknown discovered variant group');
        const descriptor=effects.get(group.effectUuid),effectBytes=store.read(descriptor.sha256);
        if(!boundEffects.has(group.effectUuid))
            boundEffects.set(group.effectUuid,bindYamlEffectPasses(base,descriptor,effectBytes,e=>store.read(e.sha256)));
        const effect=boundEffects.get(group.effectUuid),pass=effect.report.techniques[group.technique].passes[group.pass];
        const selectedJobs=[...new Set(Object.values(group.stages).map(s=>s.planKey))].map(k=>jobs.get(k));
        const request={...structuredClone(discovery.request),packages:discovery.request.packages.map(p=>({
            id:p.id,dependencies:[...p.dependencies],variants:selectedJobs.filter(j=>j.packages.includes(p.id)).map(j=>structuredClone(j.variant))
        }))};
        const subset=planShaders(request);
        if(subset.jobs.length!==selectedJobs.length||subset.jobs.some(j=>!selectedJobs.some(s=>s.key===j.key)))
            throw Error('Discovered variant identity changed in batch');
        const sources=new Map(),logicalBindings=new Map(),artifacts=new Map(),active=new Set();
        let edges=0,bytesTotal=0;
        function visit(binding,bytes,depth) {
            const id=binding.sha256,key=JSON.stringify([binding.package,binding.id]);
            if(depth>32)throw Error('Shader include depth limit exceeded');
            if(active.has(key))throw Error('Shader include cycle: '+binding.id);
            if(logicalBindings.has(key)&&logicalBindings.get(key)!==id)throw Error('Conflicting logical shader source: '+binding.id);
            if(sources.has(id)) {
                const old=sources.get(id);
                if(old.package!==binding.package||old.id!==binding.id||old.kind!==binding.kind)
                    throw Error('Ambiguous source binding for '+id);
                return;
            }
            if(sources.size+active.size>=4096)throw Error('Shader source count limit exceeded');
            const snapshot=store.put(id,bytes);
            if((bytesTotal+=snapshot.length)>MAX_TOTAL)throw Error('Shader batch byte budget exceeded');
            let source;
            try {source=new TextDecoder('utf-8',{fatal:true}).decode(snapshot);}
            catch {throw Error('Invalid UTF-8 shader source: '+binding.id);}
            const names=scanIncludes(source);
            if((edges+=names.length)>16384)throw Error('Shader include edge limit exceeded');
            logicalBindings.set(key,id);active.add(key);
            const includes=names.map(name=>{
                const target=resolveChunk(binding.package,name);
                visit({...target,kind:'chunk'},store.read(target.sha256),depth+1);
                return {name,sha256:target.sha256};
            });
            active.delete(key);
            sources.set(id,{...binding,includes});
            artifacts.set(id,{sha256:id,bytes:snapshot.length,dependencies:[...new Set(includes.map(i=>i.sha256))].sort(order)});
        }
        for(const stage of pass.stages) {
            const job=jobs.get(group.stages[stage.role].planKey),program=effect.readProgram(stage.name);
            if(job.variant.artifactSha256!==stage.sha256||program.sha256!==stage.sha256)
                throw Error('Discovered source root mismatch');
            visit({sha256:stage.sha256,package:stage.package,id:stage.name,kind:'program'},Buffer.from(program.source,'utf8'),0);
        }
        // All external programs are needed to authenticate Effect metadata.
        // Resolve their source closures, but do not add shader variants or
        // extend any selected stage's compiler read permissions.
        const metadataRoots=[...new Set(descriptor.externals.map(e=>e.sha256))].sort(order);
        for(const external of descriptor.externals) {
            const program=effect.readProgram(external.name);
            visit({sha256:external.sha256,package:external.package,id:external.name,kind:'program'},
                Buffer.from(program.source,'utf8'),0);
        }
        const artifactManifest={version:1,artifacts:[...artifacts.values()].sort((a,b)=>order(a.sha256,b.sha256))};
        const sourceManifest={version:1,sources:[...sources.values()].sort((a,b)=>order(a.sha256,b.sha256))};
        const allowed=new Set([descriptor.sha256,...sources.keys()]);
        function readSource(id) {
            if(!allowed.has(sha(id)))throw Error('Source outside prepared shader batch');
            return store.read(id);
        }
        const verified=bindShaderSources(request,artifactManifest,sourceManifest,readSource,metadataRoots);
        const selection={version:1,passes:[{technique:group.technique,pass:group.pass,
            stages:Object.fromEntries(Object.entries(group.stages).map(([role,s])=>[role,s.planKey]))}]};
        const identity={version:1,status:'shader-sources-collected',buildQualified:false,groupKey,request,
            effectDescriptor:structuredClone(descriptor),artifactManifest,sourceManifest,selection,
            sourceFingerprint:verified.report.fingerprint,sourceIds:[...allowed].sort(order)};
        if(Buffer.byteLength(JSON.stringify(identity))>MAX_BYTES)throw Error('Prepared batch metadata budget exceeded');
        // Return a detached report; closures use only private captured values.
        const report={...identity,fingerprint:digest(identity)};
        function makeCompileRequest(pipelineState) {
            const kind=pass.kind==='compute'?'compute':'graphics';
            record(pipelineState,['id','bindings',...(kind==='graphics'?
                ['vertexBuffers','topology','cullMode','frontFace','colorTargets','depthStencil','sampleCount',...advancedRasterKeys(pipelineState)]:[])],'renderer pipeline policy');
            const pipeline={...structuredClone(pipelineState),package:descriptor.package,kind,
                stages:Object.fromEntries(Object.entries(group.stages).map(([role,s])=>[role,{planKey:s.planKey,entryPoint:s.entryPoint??'main'}]))};
            // This checks the explicit policy using existing planner, not
            // reflection or an inferred render state from Material._states.
            planPipelines(request,artifactManifest,sourceManifest,readSource,{version:1,pipelines:[pipeline]},metadataRoots);
            const result={version:1,request,effectDescriptor:descriptor,artifactManifest,sourceManifest,
                pipelineManifest:{version:1,pipelines:[{technique:group.technique,pass:group.pass,pipeline}]}};
            if(Buffer.byteLength(JSON.stringify(result))>MAX_BYTES)throw Error('Compile request metadata budget exceeded');
            return structuredClone(result);
        }
        function makeReflectedCompileRequest(rendererPolicy,adapter) {
            const kind=pass.kind==='compute'?'compute':'graphics';
            record(rendererPolicy,['id',...(kind==='graphics'?
                ['vertexBuffers','topology','cullMode','frontFace','colorTargets','depthStencil','sampleCount',...advancedRasterKeys(rendererPolicy)]:[])],
                'reflection-driven renderer policy');
            return reflectPolicies([structuredClone(rendererPolicy)],adapter);
        }
        function reflectPolicies(policies,adapter) {
            // Reject invalid render state before calling the compiler.
            if(!policies.length||policies.length>1024)throw Error('Invalid renderer policy count');
            for(const policy of policies)makeCompileRequest({...policy,bindings:[]});
            const kind=pass.kind==='compute'?'compute':'graphics';
            const reflected=reflectEffectPasses(request,descriptor,effectBytes,artifactManifest,sourceManifest,
                readSource,selection,adapter);
            if(reflected.sourceFingerprint!==identity.sourceFingerprint||reflected.passes.length!==1)
                throw Error('Reflected batch source identity mismatch');
            const evidence=reflected.passes[0];
            if(evidence.bindings.some(b=>b.kind.endsWith('-buffer')&&!b.bufferLayout))
                throw Error('PSO requires typed buffer reflection');
            projectBindings(evidence.bindings);
            const entries=[];
            let result;
            for(const policy of policies) {
                const generated=makeCompileRequest({...policy,bindings:evidence.bindings});
                const entry=generated.pipelineManifest.pipelines[0],pipeline=entry.pipeline;
                if(evidence.stages.some(s=>pipeline.stages[s.role]?.entryPoint!==s.entryPoint))
                    throw Error('Reflected batch entry point mismatch');
                if(kind==='graphics')projectGraphics(pipeline,evidence.stages);
                entries.push(entry);result??=generated;
            }
            result.pipelineManifest.pipelines=entries;
            if(Buffer.byteLength(JSON.stringify(result))>MAX_BYTES)throw Error('Compile request metadata budget exceeded');
            // The exported request is still an input, not qualification
            // evidence. Strict compilation verifies it again on consumption.
            return result;
        }
        function makeMaterialCompileRequest(context,adapter) {
            return makeMaterialPolicies(context,adapter,null,null);
        }
        function makeDynamicMaterialCompileRequest(context,flags,adapter) {
            return makeMaterialPolicies(context,adapter,null,flags);
        }
        function makeUiMaskCompileRequest(context,stages,adapter) {
            return makeMaskPolicies(context,stages,adapter,null);
        }
        function makeDynamicUiMaskCompileRequest(context,stages,flags,adapter) {
            return makeMaskPolicies(context,stages,adapter,flags);
        }
        function makeMaskPolicies(context,stages,adapter,dynamicFlags) {
            if(!Array.isArray(stages)||!stages.length||stages.length>41)throw Error('Invalid UI mask stage selection');
            const selected=structuredClone(stages),keys=new Set();
            for(const stage of selected) {
                record(stage,['stage','depth'],'UI mask stage');
                const key=JSON.stringify([stage.stage,stage.depth]);
                if(keys.has(key))throw Error('Duplicate UI mask stage');keys.add(key);
            }
            selected.sort((a,b)=>order(a.stage,b.stage)||a.depth-b.depth);
            return makeMaterialPolicies(context,adapter,selected,dynamicFlags);
        }
        function makeMaterialPolicies(context,adapter,maskStages,dynamicFlags) {
            if(pass.kind!=='raster')throw Error('Material render policy requires graphics pass');
            const variants=new Map();
            let uses=0;
            if(dynamicFlags!==null&&(!Number.isSafeInteger(dynamicFlags)||dynamicFlags<=0||dynamicFlags>50||(dynamicFlags&~50)!==0))
                throw Error('Unsupported dynamic state flags');
            for(const consumer of group.consumers) {
                let overrides={};
                if(consumer.kind==='material') {
                    const id=materials.get(JSON.stringify([consumer.package,consumer.id]));
                    const material=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(store.read(id)));
                    if(material._states!==undefined) {
                        const states=material._states;
                        if(!Array.isArray(states)||states.length>effect.report.techniques[group.technique].passes.length)
                            throw Error('Invalid per-pass Material state overrides');
                        if(group.pass<states.length)overrides=states[group.pass];
                    }
                }
                // Retained variants use Effect state. Explicit runtime
                // state overrides need their own future retention contract.
                const policy=resolveRenderPolicy(pass.metadata,overrides,context);
                for(const mask of maskStages??[null]) {
                    if(++uses>16384)throw Error('Material PSO consumer use limit exceeded');
                    const fixed=mask?applyUiMaskStencil(policy,mask.stage,mask.depth):policy;
                    // Disabled mask draws have no stencil state. Only those
                    // draws may drop requested stencil flags, not other cases.
                    const flags=mask?.stage==='disabled'&&dynamicFlags!==null?
                        dynamicFlags&~(Dynamic.STENCIL_COMPARE_MASK|Dynamic.STENCIL_WRITE_MASK):dynamicFlags;
                    const split=flags===null?{policy:fixed}:splitDynamicRasterState(fixed,flags,request.features.target);
                    const resolved=split.policy;
                    if(flags!==null)projectDynamicDrawCommands(resolved,split.drawState,request.features.target);
                    const id='state-'+digest(resolved);
                    if(!variants.has(id)) {
                        if(variants.size>=1024)throw Error('Material PSO variant limit exceeded');
                        variants.set(id,{policy:{id,...resolved},consumers:[]});
                    }
                    // Retain stage/depth provenance even if two mask stages
                    // have identical fixed state and share a pipeline.
                    variants.get(id).consumers.push({...structuredClone(consumer),...(mask?{mask}:{}),
                        ...(flags!==null?{drawState:split.drawState}:{})});
                }
            }
            const sorted=[...variants.values()].sort((a,b)=>order(a.policy.id,b.policy.id));
            const result=reflectPolicies(sorted.map(v=>v.policy),adapter);
            return {request:result,variants:sorted.map(v=>({pipelineId:v.policy.id,consumers:v.consumers}))};
        }
        return Object.freeze({report:structuredClone(report),readSource,makeCompileRequest,makeReflectedCompileRequest,makeMaterialCompileRequest,makeUiMaskCompileRequest,makeDynamicMaterialCompileRequest,makeDynamicUiMaskCompileRequest});
    }
    return Object.freeze({discovery:structuredClone(discovery),prepareBatch});
}
module.exports={createShaderSourceCollection};
