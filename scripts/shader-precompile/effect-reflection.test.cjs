'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {extractEffectSource}=require('./effect-source.cjs');
const {planShaders}=require('./shader-plan.cjs');
const {reflectEffectPasses}=require('./effect-reflection.cjs');
const hash=data=>createHash('sha256').update(data).digest('hex');
const toolchain='a'.repeat(64);
function fixture() {
    const bytes=Buffer.from('CCEffect %{\n  techniques:\n  - passes:\n    - vert: builtin/v:vert\n      frag: local-f:frag\n    - vert: builtin/v:vert\n      frag: local-f:frag\n}%\nCCProgram local-f %{\n#include <common>\nvec4 frag() { return vec4(1.); }\n}%\n');
    const vertex=Buffer.from('#include <common>\nvec4 vert() { return vec4(0.); }\n');
    const chunk=Buffer.from('float shared() { return 1.; }\n');
    const source=extractEffectSource(bytes).programs[0];
    const artifacts=[],sources=[],data=new Map();
    function put(pkg,id,kind,buf,includes=[]) {
        const sha256=hash(buf);data.set(sha256,buf);
        artifacts.push({sha256,bytes:buf.length,dependencies:includes.map(i=>i.sha256)});
        sources.push({sha256,package:pkg,id,kind,includes});return sha256;
    }
    const c=put('shared','common','chunk',chunk);
    const v=put('shared','builtin/v','program',vertex,[{name:'common',sha256:c}]);
    const f=put('dlc','local-f','program',Buffer.from(source.source),[{name:'common',sha256:c}]);
    const variant=(program,artifactSha256)=>({program,artifactSha256,kind:'raster',defines:{TINT:true},requires:['ui']});
    const request={version:1,features:{version:1,target:'web-webgpu',enable:['ui']},toolchainSha256:toolchain,
        boot:[],onDemand:['dlc'],packages:[{id:'shared',dependencies:[],variants:[variant('builtin/v',v)]},
            {id:'dlc',dependencies:['shared'],variants:[variant('local-f',f)]}]};
    const plan=planShaders(request),stages={vertex:plan.jobs.find(j=>j.variant.program==='builtin/v').key,
        fragment:plan.jobs.find(j=>j.variant.program==='local-f').key};
    return {request,bytes,descriptor:{package:'dlc',id:'effect',sha256:hash(bytes),externals:[{name:'builtin/v',package:'shared',sha256:v}]},
        artifacts:{version:1,artifacts},sources:{version:1,sources},data,c,v,f,
        selection:{version:1,passes:[{technique:0,pass:0,stages:{...stages}},{technique:0,pass:1,stages:{...stages}}]}};
}
function response(input) {
    const varying=[{location:0,type:'f32x2'}];
    return {inputKey:input.inputKey,role:input.role,entryPoint:input.entryPoint??'main',
        inputs:input.role==='fragment'?varying:[],outputs:input.role==='vertex'?varying:[],
        resources:[{group:0,binding:1,kind:'uniform-buffer',minBytes:16}],workgroupSize:null};
}
function run(f,reflect=response,adapterSha=toolchain) {
    return reflectEffectPasses(f.request,f.descriptor,f.bytes,f.artifacts,f.sources,id=>f.data.get(id),
        f.selection,{sha256:adapterSha,reflect});
}
test('verified external and local stages share transitive includes and deduplicate reflection work',()=>{
    const f=fixture();let calls=0;
    const report=run(f,(input,ctx)=>{
        calls++;assert.match(ctx.readSource(input.root),/#include <common>/);
        assert.equal(ctx.resolveInclude(input.root,'common').sha256,f.c);
        assert.match(ctx.readSource(f.c),/shared/);
        assert.throws(()=>ctx.readSource(input.role==='vertex'?f.f:f.v),/outside reflection closure/);
        return response(input);
    });
    assert.equal(calls,2);assert.equal(report.uniqueStageCount,2);assert.equal(report.passes.length,2);
    assert.equal(report.compilerQualified,false);assert.equal(report.buildQualified,false);
    assert.deepEqual(report.passes[0].bindings,[{group:0,binding:1,kind:'uniform-buffer',minBytes:16,visibility:['vertex','fragment']}]);
    assert.notEqual(report.passes[0].key,report.passes[1].key);
});
test('reject wrong variant, missing pass, toolchain mismatch and tampered source before reflection',()=>{
    const cases=[
        [f=>f.selection.passes[1].stages.vertex=f.selection.passes[1].stages.fragment,/does not match/],
        [f=>f.selection.passes[1].pass=9,/Unknown selected/],
        [f=>f.data.get(f.c).fill(0),/SHA-256 mismatch/],
        [f=>f.selection.passes.push(f.selection.passes[0]),/Duplicate selected/]
    ];
    for(const [mutate,error] of cases){const f=fixture();mutate(f);assert.throws(()=>run(f,()=>{throw Error('unexpected adapter call');}),error);}
    assert.throws(()=>run(fixture(),response,'b'.repeat(64)),/toolchain identity mismatch/);
});
test('reject mismatched reflected input, stage, entry point and duplicate bindings',()=>{
    for(const [patch,error] of [
        [{inputKey:'0'.repeat(64)},/input or stage mismatch/],
        [{role:'compute'},/input or stage mismatch/],
        [{entryPoint:'wrong'},/entry point mismatch/],
        [{resources:[{group:0,binding:0,kind:'sampler',minBytes:0},{group:0,binding:0,kind:'sampler',minBytes:0}]},/Duplicate/],
        [{workgroupSize:[1,1,1]},/Unexpected graphics/]
    ])assert.throws(()=>run(fixture(),input=>({...response(input),...patch})),error);
});
test('reject incompatible varyings and resources across stages',()=>{
    assert.throws(()=>run(fixture(),input=>({...response(input),...(input.role==='fragment'?{inputs:[{location:0,type:'f32x3'}]}:{})})),/interface mismatch/);
    assert.throws(()=>run(fixture(),input=>({...response(input),...(input.role==='fragment'?{resources:[{group:0,binding:1,kind:'sampler',minBytes:0}]}:{})})),/Incompatible reflected resource/);
});
test('selection order and reflection resource order are canonical; metadata participates in identity',()=>{
    const f=fixture(),first=run(f);
    f.selection.passes.reverse();assert.deepEqual(run(f),first);
    f.bytes=Buffer.from(f.bytes.toString().replace('    - vert:','    - phase: custom\n      vert:'));
    f.descriptor.sha256=hash(f.bytes);
    const changed=run(f);assert.notEqual(changed.passes[0].key,first.passes[0].key);
});
test('compute requires adapter-provided implicit entrypoint and bounded workgroup, rejects WebGL2',()=>{
    const f=fixture(),bytes=Buffer.from('CCEffect %{\n  techniques:\n  - passes:\n    - compute: kernel\n}%\nCCProgram kernel %{\nvoid main() {}\n}%\n');
    const source=Buffer.from(extractEffectSource(bytes).programs[0].source),id=hash(source);
    f.bytes=bytes;f.descriptor={package:'dlc',id:'compute',sha256:hash(bytes),externals:[]};
    f.artifacts.artifacts=[{sha256:id,bytes:source.length,dependencies:[]}];
    f.sources.sources=[{sha256:id,package:'dlc',id:'kernel',kind:'program',includes:[]}];f.data=new Map([[id,source]]);
    f.request.packages=[{id:'dlc',dependencies:[],variants:[{program:'kernel',artifactSha256:id,kind:'compute',defines:{},requires:['ui']}]}];
    f.selection.passes=[{technique:0,pass:0,stages:{compute:planShaders(f.request).jobs[0].key}}];
    const reflect=input=>({...response(input),entryPoint:'main',inputs:[],outputs:[],workgroupSize:[8,8,1]});
    assert.equal(run(f,reflect).passes[0].stages[0].entryPoint,'main');
    assert.throws(()=>run(f,input=>({...reflect(input),workgroupSize:[1024,2,1]})),/Workgroup planning limit/);
    f.request.features.target='web-webgl2';assert.throws(()=>run(f,reflect),/unsupported shader kind/);
});

test('typed resource layouts must agree across stages even when byte counts match',()=>{
    const member={name:'tint',type:'f32x4',offset:0,arrayCount:null,arrayStride:null,matrixStride:null,rowMajor:false};
    const reflect=input=>({...response(input),resources:[{group:0,binding:1,kind:'uniform-buffer',minBytes:16,bufferLayout:[{...member}]}]});
    const pass=run(fixture(),reflect).passes[0];assert.deepEqual(pass.bindings[0].bufferLayout,[member]);
    assert.throws(()=>run(fixture(),input=>{
        const raw=reflect(input);if(input.role==='fragment')raw.resources[0].bufferLayout[0].type='i32x4';return raw;
    }),/Incompatible reflected resource/);
    assert.throws(()=>run(fixture(),input=>{
        const raw=reflect(input);if(input.role==='fragment')delete raw.resources[0].bufferLayout;return raw;
    }),/Incompatible reflected resource/);
    assert.throws(()=>run(fixture(),input=>{
        const raw=reflect(input);raw.resources[0].bufferLayout[0].offset=4;return raw;
    }),/exceeds minimum range/);
});

const {planReflectedPipelines}=require('./reflected-pipeline-plan.cjs');
const typedMember={name:'tint',type:'f32x4',offset:0,arrayCount:null,arrayStride:null,matrixStride:null,rowMajor:false};
function psoFixture() {
    const f=fixture(),stages=f.selection.passes[0].stages;
    const pipeline={package:'dlc',id:'sprite',kind:'graphics',
        stages:{vertex:{planKey:stages.vertex,entryPoint:'vert'},fragment:{planKey:stages.fragment,entryPoint:'frag'}},
        bindings:[{group:0,binding:1,kind:'uniform-buffer',minBytes:16,visibility:['vertex','fragment'],bufferLayout:[{...typedMember}]}],
        vertexBuffers:[{slot:0,stride:12,stepMode:'vertex',attributes:[{location:0,offset:0,format:'float32x2'},
            {location:1,offset:8,format:'unorm8x4'}]}],
        topology:'triangle-list',cullMode:'none',frontFace:'ccw',colorTargets:[{format:'rgba8unorm',writeMask:15,blend:null}],
        depthStencil:null,sampleCount:1};
    return {...f,pipeline,manifest:{version:1,pipelines:[{technique:0,pass:0,pipeline}]}};
}
function typedResponse(input) {
    const raw=response(input);
    if(input.role==='vertex')raw.inputs=[{location:0,type:'f32x2'},{location:1,type:'f32x4'}];
    else raw.outputs=[{location:0,type:'f32x4'}];
    raw.resources[0].bufferLayout=[{...typedMember}];return raw;
}
function psoRun(f,reflect=typedResponse,reader=id=>f.data.get(id)) {
    return planReflectedPipelines(f.request,f.descriptor,f.bytes,f.artifacts,f.sources,reader,f.manifest,
        {sha256:toolchain,reflect});
}
test('strict PSO joins same verified source snapshot and projects GFX symbolic descriptors',()=>{
    const f=psoFixture(),reads=new Map();let calls=0;
    const report=psoRun(f,input=>{calls++;return typedResponse(input);},id=>{
        reads.set(id,(reads.get(id)??0)+1);return f.data.get(id);
    });
    assert.equal(reads.size,3);assert.ok([...reads.values()].every(n=>n===1));assert.equal(calls,2);
    assert.equal(report.runtimeQualified,false);assert.equal(report.buildQualified,false);
    const job=report.jobs[0];
    assert.equal(job.gfx.bindings[0].descriptorType,'UNIFORM_BUFFER');
    assert.deepEqual(job.gfx.bindings[0].stageFlags,['FRAGMENT','VERTEX']);
    assert.deepEqual(job.gfx.attributes[1],{location:1,format:'RGBA8',stream:0,offset:8,stride:12,isNormalized:true,isInstanced:false});
    assert.deepEqual(job.gfx.colorTargets,[{location:0,format:'RGBA8'}]);
    const original=job.key;f.pipeline.sampleCount=4;assert.notEqual(psoRun(f).jobs[0].key,original);
});
test('strict PSO rejects mismatched entry, vertex format, output, resource type and byte layout',()=>{
    const cases=[
        [f=>f.pipeline.stages.vertex.entryPoint='wrong',/stage entry point mismatch/],
        [f=>f.pipeline.vertexBuffers[0].attributes[0].format='uint32x2',/vertex input mismatch/],
        [f=>f.pipeline.vertexBuffers[0].attributes.pop(),/Missing PSO vertex input/],
        [f=>f.pipeline.colorTargets.push({...f.pipeline.colorTargets[0]}),/fragment output mismatch/],
        [f=>f.pipeline.colorTargets[0].format='bgra8unorm-srgb',/Unsupported GFX color target/],
        [f=>f.pipeline.bindings[0].visibility=['vertex'],/resource layout does not match/],
        [f=>f.pipeline.bindings[0].bufferLayout[0].type='i32x4',/resource layout does not match/],
        [f=>f.pipeline.bindings[0].minBytes=32,/resource layout does not match/]
    ];
    for(const [mutate,error] of cases){const f=psoFixture();mutate(f);assert.throws(()=>psoRun(f),error);}
    const f=psoFixture();delete f.pipeline.bindings[0].bufferLayout;
    assert.throws(()=>psoRun(f,input=>{const raw=typedResponse(input);delete raw.resources[0].bufferLayout;return raw;}),/requires typed buffer/);
});
test('strict PSO deduplicates matching states only within same effect pass',()=>{
    const f=psoFixture();
    f.manifest.pipelines.push({technique:0,pass:0,pipeline:{...structuredClone(f.pipeline),id:'copy'}},
        {technique:0,pass:1,pipeline:{...structuredClone(f.pipeline),id:'other-pass'}});
    const first=psoRun(f);assert.equal(first.jobs.length,2);
    assert.equal(first.jobs.find(j=>j.consumers.length===2).consumers[0].id,'copy');
    f.manifest.pipelines.reverse();assert.deepEqual(psoRun(f),first);
    f.manifest.pipelines.find(p=>p.pipeline.id==='copy').pipeline.stages.vertex.planKey='f'.repeat(64);
    assert.throws(()=>psoRun(f),/Conflicting variants/);
});
test('GFX symbolic projection agrees with audited TypeScript enum members',()=>{
    const {readFileSync}=require('node:fs'),{join}=require('node:path');
    const text=readFileSync(join(__dirname,'../../cocos/gfx/base/define.ts'),'utf8');
    const enumBody=name=>new RegExp('enum '+name+'\\s*\\{([\\s\\S]*?)\\}').exec(text)[1];
    const {projectBindings}=require('./gfx-layout-projection.cjs');
    const kinds=['uniform-buffer','storage-buffer','read-only-storage-buffer','combined-texture-2d-float',
        'separate-texture-2d-float','separate-sampler','texture-2d-float','texture-2d-unfilterable-float',
        'texture-2d-depth','sampler','non-filtering-sampler','comparison-sampler','storage-texture-2d-rgba8unorm-write'];
    for(const b of projectBindings(kinds.map((kind,binding)=>({group:0,binding,kind,visibility:['compute'],minBytes:0}))))
        assert.match(enumBody('DescriptorType'),new RegExp('\\b'+b.descriptorType+'\\s*='));
    const job=psoRun(psoFixture()).jobs[0];
    for(const flag of job.gfx.bindings[0].stageFlags)assert.match(enumBody('ShaderStageFlagBit'),new RegExp('\\b'+flag+'\\s*='));
    for(const a of [...job.gfx.attributes,...job.gfx.colorTargets])assert.match(enumBody('Format'),new RegExp('\\b'+a.format+'\\s*,'));
});

const {normalizeBufferLayout}=require('./typed-buffer-layout.cjs');
const structMember=(name,offset,members,arrayCount=null,arrayStride=null)=>({
    name,type:'struct',offset,arrayCount,arrayStride,matrixStride:null,rowMajor:false,members
});
test('nested layouts preserve relative offsets and validate bounded struct elements',()=>{
    const field={...typedMember,name:'position'};
    const inner=structMember('transform',16,[field]);
    const particle=structMember('particles',0,[{...field,name:'color'},inner],2,32);
    const normalized=normalizeBufferLayout([particle],'storage-buffer',64);
    assert.deepEqual(normalized,[particle]);
    normalized[0].members[1].members[0].offset=4;
    assert.equal(particle.members[1].members[0].offset,0);
    const bad=structuredClone(particle);bad.arrayStride=16;
    assert.throws(()=>normalizeBufferLayout([bad],'storage-buffer',64),/range|offset|stride/);
    const overlap=structuredClone(particle);overlap.members[1].offset=12;
    assert.throws(()=>normalizeBufferLayout([overlap],'storage-buffer',64),/Overlapping/);
});
test('nested layout rejects cycle, excessive depth, repeated expansion and nested runtime arrays',()=>{
    const cycle=[];cycle.push(structMember('cycle',0,cycle));
    assert.throws(()=>normalizeBufferLayout(cycle,'storage-buffer',64),/Cyclic/);
    let deep=[{...typedMember}];
    for(let i=0;i<18;i++)deep=[structMember('child',0,deep)];
    assert.throws(()=>normalizeBufferLayout(deep,'storage-buffer',64),/nested/);
    let wide=[{...typedMember}];
    for(let i=0;i<12;i++)wide=[structMember('left',0,wide),structMember('right',16*2**i,wide)];
    assert.throws(()=>normalizeBufferLayout(wide,'storage-buffer',65536),/member limit/);
    const tail=structMember('particles',0,[{...typedMember,arrayCount:0,arrayStride:16}],0,16);
    assert.throws(()=>normalizeBufferLayout([tail],'storage-buffer',16,{offset:0,stride:16}),/Runtime member/);
});
test('strict reflected PSO preserves nested buffer evidence and rejects same-size child mismatch',()=>{
    const f=psoFixture(),layout=[structMember('material',0,[{...typedMember}])];
    f.pipeline.bindings[0].bufferLayout=structuredClone(layout);
    const reflect=input=>{const raw=typedResponse(input);raw.resources[0].bufferLayout=structuredClone(layout);return raw;};
    const report=psoRun(f,reflect);
    assert.deepEqual(report.jobs[0].gfx.bindings[0].bufferLayout,layout);
    f.pipeline.bindings[0].bufferLayout[0].members[0].type='i32x4';
    assert.throws(()=>psoRun(f,reflect),/resource layout does not match/);
    assert.throws(()=>psoRun(f,input=>{
        const raw=reflect(input);if(input.role==='fragment')raw.resources[0].bufferLayout[0].members[0].type='i32x4';return raw;
    }),/Incompatible reflected resource/);
});
