'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const {createShaderSourceCollection}=require('./shader-source-collection.cjs');
const {writeShaderSourceBatch}=require('./shader-source-batch-output.cjs');
const {bindShaderSources,scanIncludes}=require('./shader-sources.cjs');
const {extractEffectSource}=require('./effect-source.cjs');
const hash=b=>createHash('sha256').update(b).digest('hex');
const uuid='60f7195c-ec2a-45eb-ba94-8955f60e81d0';
const root=path.join(__dirname,'../../editor/assets');
function fixture() {
    const data=new Map(),reads=new Map();
    const put=b=>{const bytes=Buffer.from(b),id=hash(bytes);data.set(id,bytes);return id;};
    const effect=put('CCEffect %{\n  techniques:\n  - passes:\n    - compute: kernel\n}%\nCCProgram kernel %{\n#version 450\n#include <shared/a>\nvoid main() {}\n}%\n');
    const request={version:1,features:{version:1,target:'linux-vulkan',enable:['ui']},toolchainSha256:'a'.repeat(64),boot:[],onDemand:['dlc'],
        packages:[{id:'dlc',dependencies:['shared'],variants:[]},{id:'shared',dependencies:['base'],variants:[]},{id:'base',dependencies:[],variants:[]},
            {id:'unused',dependencies:[],variants:[]}]};
    const catalog={version:1,effects:[{uuid,descriptor:{package:'dlc',id:'fx',sha256:effect,externals:[]},requires:['ui'],defaults:{}}],
        materials:[],retained:[{package:'dlc',id:'runtime',effectUuid:uuid,technique:0,defines:[{MODE:1}]},
            {package:'dlc',id:'other',effectUuid:uuid,technique:0,defines:[{MODE:2}]}]};
    const chunks={version:1,chunks:[{package:'shared',id:'shared/a',sha256:put('#include <common/b>\n')},
        {package:'base',id:'common/b',sha256:put('float v = 1.0;\n')},{package:'unused',id:'shared/a',sha256:'f'.repeat(64)}]};
    const collect=()=>createShaderSourceCollection(request,catalog,chunks,id=>{reads.set(id,(reads.get(id)??0)+1);return data.get(id);});
    return {request,catalog,chunks,data,reads,put,collect};
}
test('collect transitive chunks, generate isolated variant requests and reuse verified snapshots',t=>{
    const f=fixture(),c=f.collect(),groups=c.discovery.groups;
    assert.equal(groups.length,2);
    const a=c.prepareBatch(groups[0].key),b=c.prepareBatch(groups[1].key);
    assert.equal(a.report.artifactManifest.artifacts.length,3);
    assert.equal(a.report.sourceIds.length,4);
    assert.equal(a.report.request.packages.flatMap(p=>p.variants).length,1);
    assert.notEqual(a.report.selection.passes[0].stages.compute,b.report.selection.passes[0].stages.compute);
    assert.deepEqual(a.report.sourceManifest,b.report.sourceManifest);
    assert.equal(f.reads.size,3);assert.ok([...f.reads.values()].every(n=>n===1));
    const src=a.report.sourceManifest.sources.find(s=>s.id==='kernel');
    const bound=bindShaderSources(a.report.request,a.report.artifactManifest,a.report.sourceManifest,a.readSource);
    const shared=bound.resolveInclude(src.sha256,'shared/a');
    assert.match(bound.resolveInclude(shared.sha256,'common/b').source,/1.0/);
    const policy={id:'compute',bindings:[]},request=a.makeCompileRequest(policy);
    assert.equal(request.pipelineManifest.pipelines[0].pipeline.stages.compute.entryPoint,'main');
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-source-batch-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const out=path.join(dir,'output'),result=writeShaderSourceBatch(a,policy,out);
    const bytes=fs.readFileSync(path.join(out,'request.json'));
    assert.equal(hash(bytes),result.requestSha256);assert.deepEqual(JSON.parse(bytes),request);
    assert.deepEqual(fs.readdirSync(path.join(out,'sources')).sort(),a.report.sourceIds);
    assert.throws(()=>writeShaderSourceBatch(a,policy,out),/EEXIST/);
    assert.throws(()=>a.readSource('f'.repeat(64)),/outside prepared/);
    a.report.request.packages.length=0;
    assert.deepEqual(a.makeCompileRequest(policy),request);
    const binary=a.readSource(src.sha256);binary.fill(0);
    assert.equal(hash(a.readSource(src.sha256)),src.sha256);
});
test('reject missing, ambiguous, inaccessible, cyclic and corrupted includes',()=>{
    const check=(mutate,pattern)=>{
        const f=fixture();mutate(f);const c=f.collect();
        assert.throws(()=>c.prepareBatch(c.discovery.groups[0].key),pattern);
    };
    check(f=>f.chunks.chunks.splice(1,1),/Unresolved shader chunk/);
    check(f=>f.chunks.chunks.push({package:'base',id:'shared/a',sha256:f.put('float x;\n')}),/Ambiguous shader chunk/);
    check(f=>f.request.packages.find(p=>p.id==='shared').dependencies=[],/Unresolved shader chunk/);
    check(f=>f.chunks.chunks[1].sha256=f.put('#include <common/b>\n'),/include cycle/);
    check(f=>f.data.get(f.chunks.chunks[1].sha256)[0]^=1,/SHA-256 mismatch/);
});
test('actual Sprite programs and transitive repository chunks collected without manual manifests',()=>{
    const f=fixture(),bytes=fs.readFileSync(path.join(root,'effects/for2d/builtin-sprite.effect'));
    f.catalog.effects[0].descriptor.sha256=f.put(bytes);
    f.catalog.effects[0].defaults={USE_LOCAL:false,SAMPLE_FROM_RT:false,USE_PIXEL_ALIGNMENT:false,USE_ALPHA_TEST:false};
    f.catalog.retained=[];f.catalog.materials=[{package:'dlc',id:'sprite',sha256:f.put(fs.readFileSync(path.join(root,'default_materials/ui-sprite-material.mtl')))}];
    f.chunks.chunks=[];const seen=new Set();
    function catalogChunk(name) {
        if(seen.has(name))return;seen.add(name);
        const text=fs.readFileSync(path.join(root,'chunks',name+'.chunk'),'utf8');
        f.chunks.chunks.push({package:'shared',id:name,sha256:f.put(text)});
        for(const include of scanIncludes(text))catalogChunk(include);
    }
    for(const program of extractEffectSource(bytes).programs)for(const name of program.includes)catalogChunk(name);
    const c=f.collect(),batch=c.prepareBatch(c.discovery.groups[0].key);
    assert.equal(batch.report.sourceManifest.sources.filter(s=>s.kind==='chunk').length,seen.size);
    assert.equal(batch.report.sourceManifest.sources.filter(s=>s.kind==='program').length,2);
    assert.equal(batch.report.selection.passes.length,1);
});
test('external program is read from its owner and resolves its own chunk namespace',()=>{
    const f=fixture();
    const external=f.put('#version 450\n#include <common/b>\nvoid main() {}\n');
    f.catalog.effects[0].descriptor={package:'dlc',id:'fx',
        sha256:f.put('CCEffect %{\n  techniques:\n  - passes:\n    - compute: shared/kernel\n}%\n'),
        externals:[{name:'shared/kernel',package:'shared',sha256:external}]};
    const c=f.collect(),batch=c.prepareBatch(c.discovery.groups[0].key);
    assert.equal(batch.report.sourceManifest.sources.find(s=>s.sha256===external).package,'shared');
    assert.equal(batch.report.artifactManifest.artifacts.length,2);
});

test('inactive external program is metadata-only, verified with closure but inaccessible to active compiler stage',()=>{
    const f=fixture(),descriptor=f.catalog.effects[0].descriptor;
    const inactive=f.put('#include <common/b>\nvoid unused() {}\n');
    const bytes=f.data.get(descriptor.sha256).toString().replace('    - compute: kernel\n','    - compute: kernel\n    - compute: shared/inactive\n      switch: INACTIVE\n');
    descriptor.sha256=f.put(bytes);descriptor.externals=[{name:'shared/inactive',package:'shared',sha256:inactive}];
    const c=f.collect(),batch=c.prepareBatch(c.discovery.groups[0].key);
    assert.equal(c.discovery.counts.disabledPassUses,2);
    assert.equal(batch.report.request.packages.flatMap(p=>p.variants).length,1);
    assert.ok(batch.report.sourceIds.includes(inactive));
    const {reflectEffectPasses}=require('./effect-reflection.cjs');
    const r=batch.report;
    let calls=0;
    const adapter={sha256:f.request.toolchainSha256,reflect(input,ctx){
        calls++;assert.throws(()=>ctx.readSource(inactive),/outside reflection closure/);
        return {inputKey:input.inputKey,role:input.role,entryPoint:'main',inputs:[],outputs:[],resources:[],workgroupSize:[1,1,1]};
    }};
    const reflect=reader=>reflectEffectPasses(r.request,r.effectDescriptor,batch.readSource(descriptor.sha256),
        r.artifactManifest,r.sourceManifest,reader,r.selection,adapter);
    assert.equal(reflect(batch.readSource).sourceFingerprint,r.sourceFingerprint);
    assert.equal(calls,1);
    assert.throws(()=>reflect(id=>id===inactive?Buffer.alloc(batch.readSource(id).length):batch.readSource(id)),/SHA-256 mismatch/);
    assert.equal(calls,1);
    const request=batch.makeReflectedCompileRequest({id:'auto'},adapter);
    assert.deepEqual(request.pipelineManifest.pipelines[0].pipeline.bindings,[]);
    assert.equal(calls,2);
});
test('reflection-driven request derives typed resource layout, rejects untyped or caller-overridden bindings',()=>{
    const f=fixture(),c=f.collect(),batch=c.prepareBatch(c.discovery.groups[0].key);
    const member={name:'value',type:'u32',offset:0,arrayCount:4,arrayStride:4,matrixStride:null,rowMajor:false};
    const adapter={sha256:f.request.toolchainSha256,reflect(input){
        return {inputKey:input.inputKey,role:input.role,entryPoint:'main',inputs:[],outputs:[],
            resources:[{group:0,binding:1,kind:'storage-buffer',minBytes:16,bufferLayout:[member]}],workgroupSize:[4,1,1]};
    }};
    const result=batch.makeReflectedCompileRequest({id:'auto'},adapter);
    assert.deepEqual(result.pipelineManifest.pipelines[0].pipeline.bindings,[{group:0,binding:1,kind:'storage-buffer',
        minBytes:16,bufferLayout:[member],visibility:['compute']}]);
    result.pipelineManifest.pipelines[0].pipeline.bindings[0].bufferLayout[0].type='i32';
    assert.equal(batch.makeReflectedCompileRequest({id:'auto'},adapter).pipelineManifest.pipelines[0].pipeline.bindings[0].bufferLayout[0].type,'u32');
    assert.throws(()=>batch.makeReflectedCompileRequest({id:'auto',bindings:[]},adapter),/Invalid reflection-driven renderer policy/);
    assert.throws(()=>batch.makeReflectedCompileRequest({id:'auto'},{...adapter,reflect(input){
        const result=adapter.reflect(input);delete result.resources[0].bufferLayout;return result;
    }}),/requires typed buffer/);
    assert.throws(()=>batch.makeReflectedCompileRequest({id:'auto'},{...adapter,sha256:'b'.repeat(64)}),/toolchain identity mismatch/);
});

test('actual Sprite Material state variants deduplicate independently of macro variants',t=>{
    const f=fixture(),bytes=fs.readFileSync(path.join(root,'effects/for2d/builtin-sprite.effect'));
    f.catalog.effects[0].descriptor.sha256=f.put(bytes);
    f.catalog.effects[0].defaults={USE_LOCAL:false,SAMPLE_FROM_RT:false,USE_PIXEL_ALIGNMENT:false,USE_ALPHA_TEST:false};
    const material=JSON.parse(fs.readFileSync(path.join(root,'default_materials/ui-sprite-material.mtl'),'utf8'));
    const a=f.put(JSON.stringify(material));
    material._states[0].blendState.targets[0].blend=false;
    const b=f.put(JSON.stringify(material));
    f.catalog.retained=[];f.catalog.materials=[{package:'dlc',id:'sprite',sha256:a},{package:'dlc',id:'copy',sha256:a},
        {package:'dlc',id:'opaque',sha256:b}];
    f.chunks.chunks=[];const seen=new Set();
    function chunk(name) {
        if(seen.has(name))return;seen.add(name);
        const text=fs.readFileSync(path.join(root,'chunks',name+'.chunk'),'utf8');
        f.chunks.chunks.push({package:'shared',id:name,sha256:f.put(text)});
        for(const n of scanIncludes(text))chunk(n);
    }
    for(const program of extractEffectSource(bytes).programs)for(const name of program.includes)chunk(name);
    const c=f.collect(),batch=c.prepareBatch(c.discovery.groups[0].key);
    assert.equal(c.discovery.groups.length,1);
    const context={vertexBuffers:[],colorFormats:['rgba8unorm'],depthFormat:null,sampleCount:1};
    let calls=0;
    const adapter={sha256:f.request.toolchainSha256,reflect(input){
        calls++;return {inputKey:input.inputKey,role:input.role,entryPoint:input.entryPoint,inputs:[],
            outputs:input.role==='fragment'?[{location:0,type:'f32x4'}]:[],resources:[],workgroupSize:null};
    }};
    const result=batch.makeMaterialCompileRequest(context,adapter);
    assert.equal(calls,2);assert.equal(result.variants.length,2);
    assert.deepEqual(result.variants.map(v=>v.consumers.length).sort(),[1,2]);
    const p=result.request.pipelineManifest.pipelines.map(e=>e.pipeline);
    assert.equal(p.length,2);assert.ok(p.every(x=>x.cullMode==='none'&&x.depthStencil===null));
    assert.equal(p.filter(x=>x.colorTargets[0].blend!==null).length,1);
    const {writeMaterialShaderSourceBatch}=require('./shader-source-batch-output.cjs');
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-material-batch-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const out=path.join(dir,'out'),exported=writeMaterialShaderSourceBatch(batch,context,adapter,out);
    assert.deepEqual(exported.variants,result.variants);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out,'request.json'),'utf8')),result.request);
});
