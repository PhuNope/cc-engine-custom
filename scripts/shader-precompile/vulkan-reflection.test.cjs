'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {extractEffectSource}=require('./effect-source.cjs');
const {planShaders}=require('./shader-plan.cjs');
const {reflectEffectPasses}=require('./effect-reflection.cjs');
const {createVulkanReflectionAdapter}=require('./vulkan-reflection.cjs');
const hash=data=>createHash('sha256').update(data).digest('hex');
const adapter=createVulkanReflectionAdapter({
    glslangValidator:process.env.GLSLANG_VALIDATOR||'/usr/bin/glslangValidator',
    spirvCross:process.env.SPIRV_CROSS||'/usr/bin/spirv-cross'
});
const vertex='#version 450\n#include <shared/math>\nlayout(location=0) in vec2 position;\nlayout(location=0) out vec2 uv;\nlayout(set=0,binding=0,std140) uniform Params { vec4 tint; } p;\nvoid main() { uv=position; gl_Position=vec4(scale(position),0,1)+p.tint; }\n';
const fragment='#version 450\n#include <shared/math>\nlayout(location=0) in vec2 uv;\nlayout(location=0) out vec4 color;\nlayout(set=0,binding=0,std140) uniform Params { vec4 tint; } p;\nvoid main() { color=vec4(scale(uv),0,1)*p.tint; }\n';
const compute='#version 450\nlayout(local_size_x=8,local_size_y=4,local_size_z=1) in;\nlayout(set=0,binding=1,std430) buffer Result { uint value[32]; } data;\nvoid main() { data.value[gl_LocalInvocationIndex]=gl_LocalInvocationIndex; }\n';
function fixture({v=vertex,f=fragment,c=compute,kind='raster',factor='2.0'}={}) {
    const passes=kind==='raster'?'    - vert: builtin/v:main\n      frag: local-f:main\n':'    - compute: kernel\n';
    const source=kind==='raster'?'CCProgram local-f %{\n'+f+'}%\n':'CCProgram kernel %{\n'+c+'}%\n';
    const bytes=Buffer.from('CCEffect %{\n  techniques:\n  - passes:\n'+passes+'}%\n'+source);
    const artifacts=[],sources=[],data=new Map();
    function put(pkg,id,type,text,includes=[]) {
        const buffer=Buffer.from(text),sha256=hash(buffer);data.set(sha256,buffer);
        artifacts.push({sha256,bytes:buffer.length,dependencies:includes.map(i=>i.sha256)});
        sources.push({sha256,package:pkg,id,kind:type,includes});return sha256;
    }
    const local=extractEffectSource(bytes).programs[0],externals=[],variants=[],shared=[];
    const variant=(program,artifactSha256)=>({program,artifactSha256,kind,defines:{USE_SCALE:true},requires:['ui']});
    if(kind==='raster') {
        const chunk=put('shared','shared/math','chunk','#if USE_SCALE\nvec2 scale(vec2 v) { return v * '+factor+'; }\n#else\nvec2 scale(vec2 v) { return v; }\n#endif\n');
        const include=[{name:'shared/math',sha256:chunk}];
        const vid=put('shared','builtin/v','program',v,include);
        externals.push({name:'builtin/v',package:'shared',sha256:vid});
        shared.push(variant('builtin/v',vid));
        variants.push(variant(local.id,put('dlc',local.id,'program',local.source,include)));
    } else variants.push(variant(local.id,put('dlc',local.id,'program',local.source)));
    const request={version:1,features:{version:1,target:'linux-vulkan',enable:['ui']},toolchainSha256:adapter.sha256,
        boot:[],onDemand:['dlc'],packages:[{id:'shared',dependencies:[],variants:shared},
            {id:'dlc',dependencies:['shared'],variants}]};
    const plan=planShaders(request),byName=name=>plan.jobs.find(j=>j.variant.program===name).key;
    const stages=kind==='raster'?{vertex:byName('builtin/v'),fragment:byName('local-f')}:{compute:byName('kernel')};
    return {request,descriptor:{package:'dlc',id:'effect',sha256:hash(bytes),externals},bytes,
        artifacts:{version:1,artifacts},sources:{version:1,sources},data,
        selection:{version:1,passes:[{technique:0,pass:0,stages}]}};
}
function run(f) {
    return reflectEffectPasses(f.request,f.descriptor,f.bytes,f.artifacts,f.sources,id=>f.data.get(id),f.selection,adapter);
}
test('actual Vulkan GLSL compiler and SPIRV-Cross reflect graphics pass with cross-bundle includes',()=>{
    const report=run(fixture()),pass=report.passes[0];
    assert.equal(report.compilerQualified,false);assert.equal(report.buildQualified,false);
    assert.equal(pass.stages[0].entryPoint,'main');
    assert.deepEqual(pass.stages[0].inputs,[{location:0,type:'f32x2'}]);
    assert.deepEqual(pass.stages[1].outputs,[{location:0,type:'f32x4'}]);
    assert.deepEqual(pass.bindings.map(({bufferLayout,...rest})=>rest),[{group:0,binding:0,kind:'uniform-buffer',minBytes:16,visibility:['vertex','fragment']}]);
    assert.deepEqual(pass.bindings[0].bufferLayout,[{name:'tint',type:'f32x4',offset:0,arrayCount:null,arrayStride:null,matrixStride:null,rowMajor:false}]);
    assert.notEqual(run(fixture({factor:'3.0'})).passes[0].key,pass.key);
});
test('actual compute compiler reflects workgroup and fixed storage buffer',()=>{
    const pass=run(fixture({kind:'compute'})).passes[0];
    assert.deepEqual(pass.stages[0].workgroupSize,[8,4,1]);
    assert.deepEqual(pass.bindings.map(({bufferLayout,...rest})=>rest),[{group:0,binding:1,kind:'storage-buffer',minBytes:128,visibility:['compute']}]);
    assert.equal(pass.bindings[0].bufferLayout[0].arrayStride,4);
    assert.equal(pass.bindings[0].bufferLayout[0].arrayCount,32);
});
test('real compiler reports broken source with source-number mapping',()=>{
    assert.throws(()=>run(fixture({f:fragment.replace('p.tint;','does_not_exist;')})),/glslang failed:[\s\S]*Source map/);
});
test('real compiler reflection rejects mismatched varying and unsupported resource category',()=>{
    const mismatch=fragment.replace('in vec2 uv','in vec3 uv').replace('scale(uv)','scale(uv.xy)');
    assert.throws(()=>run(fixture({f:mismatch})),/interface mismatch/);
    const unsupported=fragment.replace('void main()', 'layout(set=0,binding=2) uniform samplerCube tex;\nvoid main()')
        .replace('*p.tint;','*p.tint*texture(tex,vec3(uv,1));');
    assert.throws(()=>run(fixture({f:unsupported})),/Unsupported combined texture\/sampler type/);
});

test('actual combined sampler2D reflection keeps a single descriptor binding',()=>{
    const f=fragment.replace('void main()', 'layout(set=0,binding=2) uniform sampler2D tex;\nvoid main()')
        .replace('*p.tint;','*p.tint*texture(tex,uv);');
    const pass=run(fixture({f})).passes[0];
    assert.deepEqual(pass.bindings.find(x=>x.binding===2),
        {group:0,binding:2,kind:'combined-texture-2d-float',minBytes:0,visibility:['fragment']});
});

const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const assets=join(__dirname,'../../editor/assets');
function spriteFixture({omitLocation=false}={}) {
    const bytes=readFileSync(join(assets,'effects/for2d/builtin-sprite.effect'));
    const effect=extractEffectSource(bytes),artifacts=[],sources=[],data=new Map(),chunks=new Map();
    function put(pkg,id,kind,text,includes) {
        const buf=Buffer.from(text),sha256=hash(buf);
        if(data.has(sha256))throw Error('Duplicate fixture source');
        data.set(sha256,buf);
        artifacts.push({sha256,bytes:buf.length,dependencies:[...new Set(includes.map(i=>i.sha256))]});
        sources.push({sha256,package:pkg,id,kind,includes});return sha256;
    }
    const {scanIncludes}=require('./shader-sources.cjs');
    function chunk(name) {
        if(chunks.has(name))return chunks.get(name);
        const text=readFileSync(join(assets,'chunks',name+'.chunk'),'utf8');
        const includes=scanIncludes(text).map(name=>({name,sha256:chunk(name)}));
        const id=put('shared',name,'chunk',text,includes);chunks.set(name,id);return id;
    }
    const variants=effect.programs.map(program=>({
        program:program.id,artifactSha256:put('dlc',program.id,'program',program.source,
            program.includes.map(name=>({name,sha256:chunk(name)}))),
        kind:'raster',requires:['ui'],defines:{USE_LOCAL:false,SAMPLE_FROM_RT:false,USE_PIXEL_ALIGNMENT:false,
            USE_TEXTURE:true,IS_GRAY:false,USE_ALPHA_TEST:false,CC_USE_EMBEDDED_ALPHA:false}
    }));
    const loc=(direction,name,location)=>({direction,name,location});
    const locations=[loc('in','a_position',0),loc('in','a_texCoord',1),loc('in','a_color',2),loc('out','color',0),loc('out','uv0',1)];
    if(omitLocation)locations.pop();
    const spriteAdapter=createVulkanReflectionAdapter({
        glslangValidator:process.env.GLSLANG_VALIDATOR||'/usr/bin/glslangValidator',
        spirvCross:process.env.SPIRV_CROSS||'/usr/bin/spirv-cross',
        cocosLayouts:[{root:variants[0].artifactSha256,role:'vertex',locations},
            {root:variants[1].artifactSha256,role:'fragment',locations:[loc('in','color',0),loc('in','uv0',1)]}]
    });
    const request={version:1,features:{version:1,target:'linux-vulkan',enable:['ui']},toolchainSha256:spriteAdapter.sha256,
        boot:[],onDemand:['dlc'],packages:[{id:'shared',dependencies:[],variants:[]},
            {id:'dlc',dependencies:['shared'],variants}]};
    const plan=planShaders(request),key=name=>plan.jobs.find(j=>j.variant.program===name).key;
    return {spriteAdapter,run:()=>reflectEffectPasses(request,{package:'dlc',id:'builtin-sprite',sha256:hash(bytes),externals:[]},
        bytes,{version:1,artifacts},{version:1,sources},id=>data.get(id),
        {version:1,passes:[{technique:0,pass:0,stages:{vertex:key('sprite-vs'),fragment:key('sprite-fs')}}]},spriteAdapter)};
}
test('actual repository Sprite Effect compiles named entries and textured variant with real shared chunks',()=>{
    const pass=spriteFixture().run().passes[0];
    assert.deepEqual(pass.stages.map(s=>s.entryPoint),['vert','frag']);
    assert.deepEqual(pass.stages[0].inputs,[{location:0,type:'f32x3'},{location:1,type:'f32x2'},{location:2,type:'f32x4'}]);
    assert.deepEqual(pass.stages[1].inputs,[{location:0,type:'f32x4'},{location:1,type:'f32x2'}]);
    assert.deepEqual(pass.stages[1].outputs,[{location:0,type:'f32x4'}]);
    assert.ok(pass.bindings.some(b=>b.group===0&&b.binding===1&&b.kind==='uniform-buffer'));
    assert.deepEqual(pass.bindings.find(b=>b.group===2&&b.binding===12),
        {group:2,binding:12,kind:'combined-texture-2d-float',minBytes:0,visibility:['fragment']});
});
test('missing named-stage location is rejected and layout changes adapter identity',()=>{
    const good=spriteFixture(),bad=spriteFixture({omitLocation:true});
    assert.notEqual(good.spriteAdapter.sha256,bad.spriteAdapter.sha256);
    assert.throws(()=>bad.run(),/Missing or unsupported explicit Cocos location/);
});

function clusterFixture({missing=false,wrongStorage=false,binding=1}={}) {
    const bytes=readFileSync(join(assets,'effects/pipeline/cluster-build.effect'));
    const program=extractEffectSource(bytes).programs[0],artifacts=[],sources=[],data=new Map();
    function put(pkg,id,kind,text,includes=[]) {
        const buf=Buffer.from(text),sha256=hash(buf);data.set(sha256,buf);
        artifacts.push({sha256,bytes:buf.length,dependencies:includes.map(i=>i.sha256)});
        sources.push({sha256,package:pkg,id,kind,includes});return sha256;
    }
    const includes=program.includes.map(name=>({name,sha256:put('shared',name,'chunk',
        readFileSync(join(assets,'chunks',name+'.chunk'),'utf8'))}));
    const root=put('dlc',program.id,'program',program.source,includes);
    const bindings=[{name:'CCConst',rate:'pass',storage:'uniform',group:0,binding:0},
        {name:'b_clustersBuffer',rate:'pass',storage:wrongStorage?'uniform':'buffer',group:0,binding}];
    if(missing)bindings.pop();
    const clusterAdapter=createVulkanReflectionAdapter({
        glslangValidator:process.env.GLSLANG_VALIDATOR||'/usr/bin/glslangValidator',
        spirvCross:process.env.SPIRV_CROSS||'/usr/bin/spirv-cross',
        cocosComputeLayouts:[{root,bindings}]
    });
    const request={version:1,features:{version:1,target:'linux-vulkan',enable:['ui']},
        toolchainSha256:clusterAdapter.sha256,boot:[],onDemand:['dlc'],
        packages:[{id:'shared',dependencies:[],variants:[]},{id:'dlc',dependencies:['shared'],
            variants:[{program:program.id,artifactSha256:root,kind:'compute',defines:{},requires:['ui']}]}]};
    return {clusterAdapter,run:()=>reflectEffectPasses(request,{package:'dlc',id:'cluster-build',sha256:hash(bytes),externals:[]},
        bytes,{version:1,artifacts},{version:1,sources},id=>data.get(id),
        {version:1,passes:[{technique:0,pass:0,stages:{compute:planShaders(request).jobs[0].key}}]},clusterAdapter)};
}
test('actual Cluster Build Effect compiles rate declarations and reflects runtime storage tail',()=>{
    const pass=clusterFixture().run().passes[0];
    assert.equal(pass.stages[0].entryPoint,'main');
    assert.deepEqual(pass.stages[0].workgroupSize,[16,8,1]);
    assert.deepEqual(pass.bindings.map(({bufferLayout,...rest})=>rest),[
        {group:0,binding:0,kind:'uniform-buffer',minBytes:176,visibility:['compute']},
        {group:0,binding:1,kind:'storage-buffer',minBytes:16,runtimeArray:{offset:0,stride:16},visibility:['compute']}
    ]);
    assert.deepEqual(pass.bindings[0].bufferLayout.filter(m=>m.matrixStride!==null).map(m=>[m.name,m.type,m.offset,m.matrixStride]),[['cc_matView','f32m4x4',48,16],['cc_matProjInv','f32m4x4',112,16]]);
    assert.equal(pass.bindings[1].bufferLayout[0].arrayCount,0);
});
test('rate layout is explicit and participates in toolchain identity',()=>{
    const good=clusterFixture(),changed=clusterFixture({binding:3});
    assert.notEqual(good.clusterAdapter.sha256,changed.clusterAdapter.sha256);
    assert.equal(changed.run().passes[0].bindings[1].binding,3);
    assert.throws(()=>clusterFixture({missing:true}).run(),/Missing or duplicate Cocos rate binding/);
    assert.throws(()=>clusterFixture({wrongStorage:true}).run(),/Cocos rate declaration mismatch/);
});
test('actual runtime storage array with fixed prefix reflects offset and stride',()=>{
    const c=compute.replace('uint value[32];','vec4 header; uint value[];');
    const pass=run(fixture({kind:'compute',c})).passes[0];
    const {bufferLayout,...binding}=pass.bindings[0];
    assert.deepEqual(binding,{group:0,binding:1,kind:'storage-buffer',minBytes:20,
        runtimeArray:{offset:16,stride:4},visibility:['compute']});
});

test('actual separate texture and sampler reflect distinct Vulkan descriptors',()=>{
    const f=fragment.replace('void main()', 'layout(set=0,binding=2) uniform texture2D tex;\nlayout(set=0,binding=3) uniform sampler samp;\nvoid main()')
        .replace('*p.tint;','*p.tint*texture(sampler2D(tex,samp),uv);');
    const pass=run(fixture({f})).passes[0];
    assert.deepEqual(pass.bindings.filter(b=>b.binding>=2),[
        {group:0,binding:2,kind:'separate-texture-2d-float',minBytes:0,visibility:['fragment']},
        {group:0,binding:3,kind:'separate-sampler',minBytes:0,visibility:['fragment']}
    ]);
});
test('actual compiler rejects same-size incompatible uniform member types across stages',()=>{
    const f=fragment.replace('vec4 tint;','ivec4 tint;').replace('*p.tint;','*vec4(p.tint);');
    assert.throws(()=>run(fixture({f})),/Incompatible reflected resource across stages/);
});
test('actual compiler preserves matrix order and array stride',()=>{
    const c=compute.replace('uint value[32];','layout(row_major) mat3x2 transform; vec4 value[2];')
        .replace('data.value[gl_LocalInvocationIndex]=gl_LocalInvocationIndex;','data.value[0]=vec4(data.transform[0],0,1);');
    const layout=run(fixture({kind:'compute',c})).passes[0].bindings[0].bufferLayout;
    assert.equal(layout[0].type,'f32m3x2');assert.equal(layout[0].rowMajor,true);
    assert.equal(layout[0].matrixStride,16);assert.equal(layout[1].arrayCount,2);assert.equal(layout[1].arrayStride,16);
});

test('real compiler reflection drives strict graphics PSO validation',()=>{
    const {planReflectedPipelines}=require('./reflected-pipeline-plan.cjs');
    const f=fixture(),stages=f.selection.passes[0].stages;
    const p={package:'dlc',id:'graphics',kind:'graphics',
        stages:{vertex:{planKey:stages.vertex,entryPoint:'main'},fragment:{planKey:stages.fragment,entryPoint:'main'}},
        bindings:[{group:0,binding:0,kind:'uniform-buffer',minBytes:16,visibility:['vertex','fragment'],
            bufferLayout:[{name:'tint',type:'f32x4',offset:0,arrayCount:null,arrayStride:null,matrixStride:null,rowMajor:false}]}],
        vertexBuffers:[{slot:0,stride:8,stepMode:'vertex',attributes:[{location:0,offset:0,format:'float32x2'}]}],
        topology:'triangle-list',cullMode:'none',frontFace:'ccw',colorTargets:[{format:'rgba8unorm',writeMask:15,blend:null}],
        depthStencil:null,sampleCount:1};
    const plan=()=>planReflectedPipelines(f.request,f.descriptor,f.bytes,f.artifacts,f.sources,id=>f.data.get(id),
        {version:1,pipelines:[{technique:0,pass:0,pipeline:p}]},adapter);
    const result=plan();assert.equal(result.runtimeQualified,false);
    assert.equal(result.jobs[0].gfx.attributes[0].format,'RG32F');
    assert.equal(result.jobs[0].gfx.bindings[0].descriptorType,'UNIFORM_BUFFER');
    p.bindings[0].bufferLayout[0].type='i32x4';
    assert.throws(plan,/resource layout does not match/);
});
test('real compute compiler drives strict compute PSO and workgroup projection',()=>{
    const {planReflectedPipelines}=require('./reflected-pipeline-plan.cjs');
    const f=fixture({kind:'compute'}),stages=f.selection.passes[0].stages;
    const p={package:'dlc',id:'compute',kind:'compute',stages:{compute:{planKey:stages.compute,entryPoint:'main'}},
        bindings:[{group:0,binding:1,kind:'storage-buffer',minBytes:128,visibility:['compute'],
            bufferLayout:[{name:'value',type:'u32',offset:0,arrayCount:32,arrayStride:4,matrixStride:null,rowMajor:false}]}]};
    const result=planReflectedPipelines(f.request,f.descriptor,f.bytes,f.artifacts,f.sources,id=>f.data.get(id),
        {version:1,pipelines:[{technique:0,pass:0,pipeline:p}]},adapter);
    assert.deepEqual(result.jobs[0].gfx.workgroupSize,[8,4,1]);
    assert.equal(result.jobs[0].gfx.bindings[0].descriptorType,'STORAGE_BUFFER');
});

test('actual compiler reflects nested uniform struct arrays across graphics stages',()=>{
    const lower=s=>s.replace('layout(set=0,binding=0,std140) uniform Params { vec4 tint; } p;',
        'struct Material { vec4 tint; }; struct Item { Material material; vec4 extra; }; layout(set=0,binding=0,std140) uniform Params { Item items[2]; } p;')
        .replaceAll('p.tint','p.items[1].material.tint');
    const binding=run(fixture({v:lower(vertex),f:lower(fragment)})).passes[0].bindings[0];
    assert.equal(binding.minBytes,64);
    const item=binding.bufferLayout[0];
    assert.equal(item.type,'struct');assert.equal(item.arrayCount,2);assert.equal(item.arrayStride,32);
    assert.equal(item.members[0].name,'material');assert.equal(item.members[0].members[0].name,'tint');
    assert.equal(item.members[1].offset,16);
});
test('actual compute compiler reflects runtime-sized particle struct and validates strict PSO',()=>{
    const {planReflectedPipelines}=require('./reflected-pipeline-plan.cjs');
    const c=compute.replace('layout(set=0,binding=1,std430) buffer Result { uint value[32]; } data;',
        'struct Motion { vec4 position; vec4 velocity; }; struct Particle { Motion motion; vec4 color; }; layout(set=0,binding=1,std430) buffer Result { vec4 header; Particle particles[]; } data;')
        .replace('data.value[gl_LocalInvocationIndex]=gl_LocalInvocationIndex;',
            'data.particles[gl_LocalInvocationIndex].motion.position += data.particles[gl_LocalInvocationIndex].motion.velocity;');
    const f=fixture({kind:'compute',c}),binding=run(f).passes[0].bindings[0];
    assert.equal(binding.minBytes,64);assert.deepEqual(binding.runtimeArray,{offset:16,stride:48});
    const particle=binding.bufferLayout[1];
    assert.equal(particle.type,'struct');assert.equal(particle.arrayCount,0);assert.equal(particle.arrayStride,48);
    assert.equal(particle.members[0].members[1].offset,16);assert.equal(particle.members[1].offset,32);
    const p={package:'dlc',id:'particle',kind:'compute',stages:{compute:{planKey:f.selection.passes[0].stages.compute,entryPoint:'main'}},
        bindings:[structuredClone(binding)]};
    const plan=()=>planReflectedPipelines(f.request,f.descriptor,f.bytes,f.artifacts,f.sources,id=>f.data.get(id),
        {version:1,pipelines:[{technique:0,pass:0,pipeline:p}]},adapter);
    assert.deepEqual(plan().jobs[0].gfx.bindings[0].bufferLayout,binding.bufferLayout);
    p.bindings[0].bufferLayout[1].members[0].members[1].type='i32x4';
    assert.throws(plan,/resource layout does not match/);
});

test('real compiler reflected compute PSO reaches the TypeScript GFX layout bridge',async()=>{
    const {planReflectedPipelines}=require('./reflected-pipeline-plan.cjs');
    const {loadRuntime,fakeDevice}=require('./gfx-runtime-test-support.cjs');
    const f=fixture({kind:'compute'}),binding=run(f).passes[0].bindings[0];
    const p={package:'dlc',id:'compute-runtime-layout',kind:'compute',
        stages:{compute:{planKey:f.selection.passes[0].stages.compute,entryPoint:'main'}},bindings:[binding]};
    const report=planReflectedPipelines(f.request,f.descriptor,f.bytes,f.artifacts,f.sources,id=>f.data.get(id),
        {version:1,pipelines:[{technique:0,pass:0,pipeline:p}]},adapter);
    const {gfx,runtime}=await loadRuntime(),device=fakeDevice(gfx);
    const lease=runtime.createReflectedPipelineLayout(device.device,{target:report.target,kind:p.kind,setCount:1,gfx:report.jobs[0].gfx});
    assert.equal(device.infos[0].bindings[0].descriptorType,gfx.DescriptorType.STORAGE_BUFFER);
    assert.equal(report.runtimeQualified,false);lease.destroy();
});

test('real compiler persists and reuses stage SPIR-V, invalidates changed shared include and rejects corruption',t=>{
    const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
    const {createSpirvArtifactCache}=require('./spirv-artifact-cache.cjs');
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-real-cache-'));
    t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
    const options={glslangValidator:process.env.GLSLANG_VALIDATOR||'/usr/bin/glslangValidator',
        spirvCross:process.env.SPIRV_CROSS||'/usr/bin/spirv-cross',cacheDirectory:directory};
    const cached=createVulkanReflectionAdapter(options);
    assert.equal(cached.sha256,adapter.sha256);
    const compile=(f,a)=>reflectEffectPasses(f.request,f.descriptor,f.bytes,f.artifacts,f.sources,id=>f.data.get(id),f.selection,a);
    const f=fixture(),first=compile(f,cached),cache=createSpirvArtifactCache(directory);
    const keys=first.passes[0].stages.map(s=>s.inputKey);
    assert.equal(keys.length,2);assert.equal(fs.readdirSync(directory).length,2);
    for(const key of keys) {
        const artifact=cache.read(key);
        assert.equal(artifact.bytes.readUInt32LE(0),0x07230203);
        assert.equal(artifact.record.artifactSha256,hash(artifact.bytes));
    }
    // New adapter instance simulates the next host build. Identical record
    // identity and reflection, with no new publication.
    const stamps=keys.map(key=>fs.statSync(path.join(directory,key+'.spv-cache')).mtimeMs);
    assert.deepEqual(compile(f,createVulkanReflectionAdapter(options)),first);
    assert.deepEqual(keys.map(key=>fs.statSync(path.join(directory,key+'.spv-cache')).mtimeMs),stamps);
    const changed=compile(fixture({factor:'3.0'}),cached);
    assert.ok(changed.passes[0].stages.every(s=>!keys.includes(s.inputKey)));
    assert.equal(fs.readdirSync(directory).length,4);
    const file=path.join(directory,keys[0]+'.spv-cache'),bad=fs.readFileSync(file);bad[bad.length-1]^=1;fs.writeFileSync(file,bad);
    assert.throws(()=>compile(f,cached),/Compiled artifact SHA-256 mismatch/);
});

test('real compiler exports immutable manifest and raw SPIR-V with exact stage and PSO mapping',t=>{
    const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
    const {exportCompiledPipelines}=require('./compiled-pipeline-export.cjs');
    const {openCompiledBundle}=require('./compiled-artifact-bundle.cjs');
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-export-'));
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    const options={glslangValidator:process.env.GLSLANG_VALIDATOR||'/usr/bin/glslangValidator',
        spirvCross:process.env.SPIRV_CROSS||'/usr/bin/spirv-cross',cacheDirectory:path.join(root,'cache')};
    const f=fixture(),stages=f.selection.passes[0].stages;
    const p={package:'dlc',id:'graphics-export',kind:'graphics',
        stages:{vertex:{planKey:stages.vertex,entryPoint:'main'},fragment:{planKey:stages.fragment,entryPoint:'main'}},
        bindings:[{group:0,binding:0,kind:'uniform-buffer',minBytes:16,visibility:['vertex','fragment'],
            bufferLayout:[{name:'tint',type:'f32x4',offset:0,arrayCount:null,arrayStride:null,matrixStride:null,rowMajor:false}]}],
        vertexBuffers:[{slot:0,stride:8,stepMode:'vertex',attributes:[{location:0,offset:0,format:'float32x2'}]}],
        topology:'triangle-list',cullMode:'none',frontFace:'ccw',colorTargets:[{format:'rgba8unorm',writeMask:15,blend:null}],
        depthStencil:null,sampleCount:1};
    const build=name=>exportCompiledPipelines({request:f.request,effectDescriptor:f.descriptor,effectBytes:f.bytes,
        artifactManifest:f.artifacts,sourceManifest:f.sources,readArtifact:id=>f.data.get(id),compilerOptions:options,
        pipelineManifest:{version:1,pipelines:[{technique:0,pass:0,pipeline:p}]},outputDirectory:path.join(root,name)});
    const first=build('first'),second=build('second');
    assert.equal(first.metrics.cacheMisses,2);assert.equal(first.metrics.cacheHits,0);
    assert.equal(second.metrics.cacheHits,2);assert.equal(second.metrics.cacheMisses,0);
    assert.equal(first.manifestSha256,second.manifestSha256);
    assert.equal(first.manifest.stages.length,2);assert.equal(first.manifest.pipelines.length,1);
    assert.equal(first.manifest.effect.package,'dlc');
    const dir=path.join(root,'first'),opened=openCompiledBundle(dir,first.manifestSha256);
    assert.deepEqual(opened.manifest,first.manifest);
    for(const ref of opened.manifest.pipelines[0].stageRefs) {
        const stage=opened.manifest.stages.find(s=>s.inputKey===ref.inputKey);
        assert.equal(stage.role,ref.role);assert.equal(stage.binaryEntryPoint,'main');
        const bytes=opened.readBinary(stage.artifactSha256);
        assert.equal(hash(bytes),stage.artifactSha256);bytes.fill(0);
        assert.equal(hash(opened.readBinary(stage.artifactSha256)),stage.artifactSha256);
    }
    assert.throws(()=>build('first'),/EEXIST/);
    p.bindings[0].bufferLayout[0].type='i32x4';
    assert.throws(()=>build('invalid'),/resource layout does not match/);
    assert.equal(fs.existsSync(path.join(root,'invalid')),false);
    const id=first.manifest.artifacts[0].sha256,file=path.join(dir,id+'.spv');
    const bytes=fs.readFileSync(file);bytes[bytes.length-1]^=1;fs.writeFileSync(file,bytes);
    assert.throws(()=>openCompiledBundle(dir,first.manifestSha256),/binary SHA-256 mismatch/);
    assert.throws(()=>openCompiledBundle(dir,'0'.repeat(64)),/manifest SHA-256 mismatch/);
});

test('real Shader Compiler CLI identifies, compiles, verifies and returns stable process diagnostics',t=>{
    const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-cli-integration-'));
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    const cli=path.join(__dirname,'shader-compiler-cli.cjs');
    function run(args,status=0) {
        const result=spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:60000,maxBuffer:256*1024});
        assert.ifError(result.error);assert.equal(result.status,status,result.stdout+result.stderr);
        assert.equal(result.stderr,'');const response=JSON.parse(result.stdout);
        assert.equal(response.version,1);assert.equal(response.ok,status===0);return response;
    }
    const options=path.join(root,'host.json'),cacheDirectory=path.join(root,'cache');
    fs.writeFileSync(options,JSON.stringify({version:1,glslangValidator:process.env.GLSLANG_VALIDATOR||'/usr/bin/glslangValidator',
        spirvCross:process.env.SPIRV_CROSS||'/usr/bin/spirv-cross',cacheDirectory}));
    const identity=run(['identify',options]).result;
    assert.equal(identity.toolchainSha256,adapter.sha256);assert.equal(fs.existsSync(cacheDirectory),false);
    const f=fixture({kind:'compute'}),p={package:'dlc',id:'cli-compute',kind:'compute',
        stages:{compute:{planKey:f.selection.passes[0].stages.compute,entryPoint:'main'}},
        bindings:[{group:0,binding:1,kind:'storage-buffer',minBytes:128,visibility:['compute'],
            bufferLayout:[{name:'value',type:'u32',offset:0,arrayCount:32,arrayStride:4,matrixStride:null,rowMajor:false}]}]};
    const source=path.join(root,'sources');fs.mkdirSync(source);
    for(const [id,bytes] of f.data)fs.writeFileSync(path.join(source,id),bytes);
    fs.writeFileSync(path.join(source,f.descriptor.sha256),f.bytes);
    const request=path.join(root,'request.json'),input={version:1,request:f.request,effectDescriptor:f.descriptor,
        artifactManifest:f.artifacts,sourceManifest:f.sources,pipelineManifest:{version:1,pipelines:[{technique:0,pass:0,pipeline:p}]}};
    const save=()=>fs.writeFileSync(request,JSON.stringify(input));save();
    const build=(name,status=0)=>run(['compile',request,source,path.join(root,name),options],status);
    const first=build('first').result,second=build('second').result;
    assert.equal(first.metrics.cacheMisses,1);assert.equal(second.metrics.cacheHits,1);
    assert.equal(first.manifestSha256,second.manifestSha256);
    assert.equal(first.pipelineCount,1);assert.equal(first.buildQualified,false);
    const verified=run(['verify',path.join(root,'first'),first.manifestSha256]).result;
    assert.equal(verified.manifestSha256,first.manifestSha256);assert.equal(verified.binaryBytes,first.binaryBytes);
    assert.equal(build('first',1).diagnostics[0].code,'OUTPUT_EXISTS');
    input.request.toolchainSha256='0'.repeat(64);save();
    assert.equal(build('wrong-toolchain',1).diagnostics[0].code,'TOOLCHAIN_MISMATCH');
    input.request.toolchainSha256=identity.toolchainSha256;save();
    const shader=[...f.data.keys()][0],bad=Buffer.from(f.data.get(shader));bad[0]^=1;fs.writeFileSync(path.join(source,shader),bad);
    assert.equal(build('bad-source',1).diagnostics[0].code,'SOURCE_HASH_MISMATCH');
    assert.equal(fs.existsSync(path.join(root,'bad-source')),false);
});

test('discovered source batch reaches real Vulkan compiler and raw artifact export',t=>{
    const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
    const {createShaderSourceCollection}=require('./shader-source-collection.cjs');
    const {writeShaderSourceBatch}=require('./shader-source-batch-output.cjs');
    const {exportCompiledPipelines}=require('./compiled-pipeline-export.cjs');
    const {openCompiledBundle}=require('./compiled-artifact-bundle.cjs');
    const f=fixture({kind:'compute'}),uuid='60f7195c-ec2a-45eb-ba94-8955f60e81d0';
    f.data.set(f.descriptor.sha256,f.bytes);
    const request={...f.request,packages:f.request.packages.map(p=>({...p,variants:[]}))};
    const catalog={version:1,effects:[{uuid,descriptor:f.descriptor,requires:['ui'],defaults:{}}],
        materials:[],retained:[{package:'dlc',id:'runtime',effectUuid:uuid,technique:0,defines:[{USE_SCALE:true}]}]};
    const collection=createShaderSourceCollection(request,catalog,{version:1,chunks:[]},id=>f.data.get(id));
    const batch=collection.prepareBatch(collection.discovery.groups[0].key);
    const policy={id:'auto-compute',bindings:[{group:0,binding:1,kind:'storage-buffer',minBytes:128,visibility:['compute'],
        bufferLayout:[{name:'value',type:'u32',offset:0,arrayCount:32,arrayStride:4,matrixStride:null,rowMajor:false}]}]};
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-discovered-export-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const inputs=path.join(dir,'inputs'),out=path.join(dir,'compiled');
    writeShaderSourceBatch(batch,policy,inputs);
    const generated=JSON.parse(fs.readFileSync(path.join(inputs,'request.json'),'utf8'));
    const result=exportCompiledPipelines({...generated,effectBytes:fs.readFileSync(path.join(inputs,'sources',generated.effectDescriptor.sha256)),
        readArtifact:id=>fs.readFileSync(path.join(inputs,'sources',id)),outputDirectory:out,
        compilerOptions:{glslangValidator:process.env.GLSLANG_VALIDATOR||'/usr/bin/glslangValidator',
            spirvCross:process.env.SPIRV_CROSS||'/usr/bin/spirv-cross'}});
    assert.equal(result.manifest.stages.length,1);
    assert.equal(result.manifest.pipelines[0].consumers[0].id,'auto-compute');
    assert.equal(openCompiledBundle(out,result.manifestSha256).manifest.runtimeQualified,false);
});

test('real compiler derives resource binding policy and exports batch containing inactive external metadata',t=>{
    const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
    const {createShaderSourceCollection}=require('./shader-source-collection.cjs');
    const {writeReflectedShaderSourceBatch}=require('./shader-source-batch-output.cjs');
    const {exportCompiledPipelines}=require('./compiled-pipeline-export.cjs');
    const f=fixture({kind:'compute'}),uuid='60f7195c-ec2a-45eb-ba94-8955f60e81d0';
    // Intentionally not compilable GLSL. It is used only for Effect metadata.
    const inactive=Buffer.from('not a shader entry point\n'),inactiveHash=hash(inactive);
    f.bytes=Buffer.from(f.bytes.toString().replace('    - compute: kernel\n','    - compute: kernel\n    - compute: inactive\n      switch: ENABLE_INACTIVE\n'));
    f.descriptor.sha256=hash(f.bytes);f.descriptor.externals=[{name:'inactive',package:'shared',sha256:inactiveHash}];
    f.data.set(inactiveHash,inactive);f.data.set(f.descriptor.sha256,f.bytes);
    const base={...f.request,packages:f.request.packages.map(p=>({...p,variants:[]}))};
    const catalog={version:1,effects:[{uuid,descriptor:f.descriptor,requires:['ui'],defaults:{}}],
        materials:[],retained:[{package:'dlc',id:'runtime',effectUuid:uuid,technique:0,defines:[{USE_SCALE:true}]}]};
    const c=createShaderSourceCollection(base,catalog,{version:1,chunks:[]},id=>f.data.get(id));
    const batch=c.prepareBatch(c.discovery.groups[0].key),dir=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-auto-policy-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const inputs=path.join(dir,'input'),out=path.join(dir,'output');
    const metrics=writeReflectedShaderSourceBatch(batch,{id:'auto-compute'},adapter,inputs);
    const generated=JSON.parse(fs.readFileSync(path.join(inputs,'request.json'),'utf8'));
    const b=generated.pipelineManifest.pipelines[0].pipeline.bindings[0];
    assert.equal(b.kind,'storage-buffer');assert.equal(b.minBytes,128);assert.equal(b.bufferLayout[0].arrayStride,4);
    assert.equal(metrics.sourceCount,3);assert.ok(fs.existsSync(path.join(inputs,'sources',inactiveHash)));
    const result=exportCompiledPipelines({...generated,effectBytes:fs.readFileSync(path.join(inputs,'sources',generated.effectDescriptor.sha256)),
        readArtifact:id=>fs.readFileSync(path.join(inputs,'sources',id)),outputDirectory:out,
        compilerOptions:{glslangValidator:process.env.GLSLANG_VALIDATOR||'/usr/bin/glslangValidator',
            spirvCross:process.env.SPIRV_CROSS||'/usr/bin/spirv-cross'}});
    assert.equal(result.manifest.stages.length,1);
    assert.equal(result.metrics.cacheMisses,1);
    assert.deepEqual(result.manifest.pipelines[0].gfx.workgroupSize,[8,4,1]);
});
test('actual graphics reflection generates bindings and rejects incompatible vertex policy',()=>{
    const {createShaderSourceCollection}=require('./shader-source-collection.cjs');
    const f=fixture(),uuid='60f7195c-ec2a-45eb-ba94-8955f60e81d0';
    f.data.set(f.descriptor.sha256,f.bytes);
    const base={...f.request,packages:f.request.packages.map(p=>({...p,variants:[]}))};
    const c=createShaderSourceCollection(base,{version:1,effects:[{uuid,descriptor:f.descriptor,requires:['ui'],defaults:{}}],
        materials:[],retained:[{package:'dlc',id:'runtime',effectUuid:uuid,technique:0,defines:[{USE_SCALE:true}]}]},
        {version:1,chunks:f.sources.sources.filter(s=>s.kind==='chunk').map(({package:pkg,id,sha256})=>({package:pkg,id,sha256}))},id=>f.data.get(id));
    const batch=c.prepareBatch(c.discovery.groups[0].key);
    const policy={id:'auto-graphics',vertexBuffers:[{slot:0,stride:8,stepMode:'vertex',attributes:[{location:0,offset:0,format:'float32x2'}]}],
        topology:'triangle-list',cullMode:'none',frontFace:'ccw',colorTargets:[{format:'rgba8unorm',writeMask:15,blend:null}],depthStencil:null,sampleCount:1};
    const result=batch.makeReflectedCompileRequest(policy,adapter);
    const b=result.pipelineManifest.pipelines[0].pipeline.bindings[0];
    assert.equal(b.kind,'uniform-buffer');assert.equal(b.bufferLayout[0].name,'tint');
    assert.deepEqual([...b.visibility].sort(),['fragment','vertex']);
    policy.vertexBuffers[0].attributes[0].format='uint32x2';
    assert.throws(()=>batch.makeReflectedCompileRequest(policy,adapter),/vertex input mismatch/);
});

test('material state variants share actual compiler stages and export distinct PSOs',t=>{
    const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
    const {createShaderSourceCollection}=require('./shader-source-collection.cjs');
    const {exportCompiledPipelines}=require('./compiled-pipeline-export.cjs');
    const f=fixture(),uuid='60f7195c-ec2a-45eb-ba94-8955f60e81d0';
    f.bytes=Buffer.from(f.bytes.toString().replace('      frag: local-f:main\n','      frag: local-f:main\n      depthStencilState: { depthTest: false, depthWrite: false }\n'));
    f.descriptor.sha256=hash(f.bytes);f.data.set(f.descriptor.sha256,f.bytes);
    function material(blend) {
        const bytes=Buffer.from(JSON.stringify({__type__:'cc.Material',_effectAsset:{__uuid__:uuid},_techIdx:0,
            _defines:[{USE_SCALE:true}],_states:[{blendState:{targets:[{blend,blendSrc:2,blendDst:4}]}}]}));
        const sha256=hash(bytes);f.data.set(sha256,bytes);return sha256;
    }
    const base={...f.request,packages:f.request.packages.map(p=>({...p,variants:[]}))};
    const c=createShaderSourceCollection(base,{version:1,effects:[{uuid,descriptor:f.descriptor,requires:['ui'],defaults:{}}],
        materials:[{package:'dlc',id:'opaque',sha256:material(false)},{package:'dlc',id:'transparent',sha256:material(true)}],retained:[]},
        {version:1,chunks:f.sources.sources.filter(s=>s.kind==='chunk').map(({package:pkg,id,sha256})=>({package:pkg,id,sha256}))},id=>f.data.get(id));
    assert.equal(c.discovery.groups.length,1);
    const batch=c.prepareBatch(c.discovery.groups[0].key);
    const {request,variants}=batch.makeMaterialCompileRequest({vertexBuffers:[{slot:0,stride:8,stepMode:'vertex',
        attributes:[{location:0,offset:0,format:'float32x2'}]}],colorFormats:['rgba8unorm'],depthFormat:null,sampleCount:1},adapter);
    assert.equal(variants.length,2);
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-material-pso-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const result=exportCompiledPipelines({...request,effectBytes:batch.readSource(request.effectDescriptor.sha256),
        readArtifact:batch.readSource,outputDirectory:path.join(dir,'output'),
        compilerOptions:{glslangValidator:process.env.GLSLANG_VALIDATOR||'/usr/bin/glslangValidator',
            spirvCross:process.env.SPIRV_CROSS||'/usr/bin/spirv-cross'}});
    assert.equal(result.manifest.stages.length,2);assert.equal(result.manifest.pipelines.length,2);
    assert.notEqual(result.manifest.pipelines[0].key,result.manifest.pipelines[1].key);
    assert.deepEqual(result.manifest.pipelines[0].stageRefs,result.manifest.pipelines[1].stageRefs);
});

test('UI mask stage selection shares real Vulkan shader stages and deduplicates equivalent static PSOs',t=>{
    const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
    const {createShaderSourceCollection}=require('./shader-source-collection.cjs');
    const {exportCompiledPipelines}=require('./compiled-pipeline-export.cjs');
    const {openCompiledBundle}=require('./compiled-artifact-bundle.cjs');
    const f=fixture(),uuid='60f7195c-ec2a-45eb-ba94-8955f60e81d0';
    f.bytes=Buffer.from(f.bytes.toString().replace('      frag: local-f:main\n','      frag: local-f:main\n      depthStencilState: { depthTest: false, depthWrite: false }\n'));
    f.descriptor.sha256=hash(f.bytes);f.data.set(f.descriptor.sha256,f.bytes);
    const base={...f.request,packages:f.request.packages.map(p=>({...p,variants:[]}))};
    const c=createShaderSourceCollection(base,{version:1,effects:[{uuid,descriptor:f.descriptor,requires:['ui'],defaults:{}}],
        materials:[],retained:[{package:'dlc',id:'ui-mask',effectUuid:uuid,technique:0,defines:[{USE_SCALE:true}]}]},
        {version:1,chunks:f.sources.sources.filter(s=>s.kind==='chunk').map(({package:pkg,id,sha256})=>({package:pkg,id,sha256}))},id=>f.data.get(id));
    const batch=c.prepareBatch(c.discovery.groups[0].key),ctx={vertexBuffers:[{slot:0,stride:8,stepMode:'vertex',
        attributes:[{location:0,offset:0,format:'float32x2'}]}],colorFormats:['rgba8unorm'],depthFormat:'depth24plus-stencil8',sampleCount:1};
    const stages=[{stage:'clear',depth:1},{stage:'enter-inverted',depth:1},{stage:'enter',depth:1},
        {stage:'enabled',depth:1},{stage:'enabled',depth:2},{stage:'disabled',depth:0}];
    const {request,variants}=batch.makeUiMaskCompileRequest(ctx,stages,adapter);
    assert.equal(variants.length,5);assert.equal(variants.reduce((n,v)=>n+v.consumers.length,0),6);
    assert.deepEqual(batch.makeUiMaskCompileRequest(ctx,[...stages].reverse(),adapter),{request,variants});
    assert.throws(()=>batch.makeUiMaskCompileRequest(ctx,[stages[0],stages[0]],adapter),/Duplicate UI mask stage/);
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-ui-stencil-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const out=path.join(dir,'out'),result=exportCompiledPipelines({...request,effectBytes:batch.readSource(request.effectDescriptor.sha256),
        readArtifact:batch.readSource,outputDirectory:out,compilerOptions:{
            glslangValidator:process.env.GLSLANG_VALIDATOR||'/usr/bin/glslangValidator',spirvCross:process.env.SPIRV_CROSS||'/usr/bin/spirv-cross'}});
    assert.equal(result.manifest.stages.length,2);assert.equal(result.manifest.pipelines.length,5);
    assert.ok(result.manifest.pipelines.every(p=>JSON.stringify(p.stageRefs)===JSON.stringify(result.manifest.pipelines[0].stageRefs)));
    const opened=openCompiledBundle(out,result.manifestSha256);
    assert.ok(opened.manifest.pipelines.some(p=>p.descriptor.depthStencil.stencil?.front.reference===3));
    assert.equal(opened.manifest.runtimeQualified,false);
});

test('real Vulkan MRT reflection and material policies export ordered G-buffer PSOs sharing shader stages',t=>{
    const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
    const {createShaderSourceCollection}=require('./shader-source-collection.cjs');
    const {exportCompiledPipelines}=require('./compiled-pipeline-export.cjs');
    const {openCompiledBundle}=require('./compiled-artifact-bundle.cjs');
    // Match the three vec4 output locations of the repository deferred
    // shading entry; use a bounded standalone shader, not the full renderer.
    const mrt=fragment.replace('layout(location=0) out vec4 color;',
        'layout(location=0) out vec4 color;\nlayout(location=1) out vec4 emissive;\nlayout(location=2) out vec4 normal;')
        .replace('color=vec4(scale(uv),0,1)*p.tint;', 'color=vec4(scale(uv),0,1)*p.tint; emissive=vec4(0,0,0,1); normal=vec4(0,0,1,1);');
    const f=fixture({f:mrt}),uuid='60f7195c-ec2a-45eb-ba94-8955f60e81d0';
    f.bytes=Buffer.from(f.bytes.toString().replace('      frag: local-f:main\n',
        '      frag: local-f:main\n      blendState:\n        isIndepend: true\n        targets:\n        - { blend: false }\n        - { blend: false }\n        - { blend: false }\n'));
    f.descriptor.sha256=hash(f.bytes);f.data.set(f.descriptor.sha256,f.bytes);
    function material(mask) {
        const bytes=Buffer.from(JSON.stringify({__type__:'cc.Material',_effectAsset:{__uuid__:uuid},_techIdx:0,
            _defines:[{USE_SCALE:true}],_states:[{blendState:{targets:[{}, {blendColorMask:mask}]}}]}));
        const sha256=hash(bytes);f.data.set(sha256,bytes);return sha256;
    }
    const base={...f.request,packages:f.request.packages.map(p=>({...p,variants:[]}))};
    const c=createShaderSourceCollection(base,{version:1,effects:[{uuid,descriptor:f.descriptor,requires:['ui'],defaults:{}}],
        materials:[{package:'dlc',id:'full',sha256:material(15)},{package:'dlc',id:'masked',sha256:material(7)}],retained:[]},
        {version:1,chunks:f.sources.sources.filter(s=>s.kind==='chunk').map(({package:pkg,id,sha256})=>({package:pkg,id,sha256}))},id=>f.data.get(id));
    assert.equal(c.discovery.groups.length,1);
    const batch=c.prepareBatch(c.discovery.groups[0].key),ctx={vertexBuffers:[{slot:0,stride:8,stepMode:'vertex',
        attributes:[{location:0,offset:0,format:'float32x2'}]}],colorFormats:Array(3).fill('rgba16float'),depthFormat:'depth24plus-stencil8',sampleCount:1};
    const {request,variants}=batch.makeMaterialCompileRequest(ctx,adapter);
    assert.equal(variants.length,2);
    const policies=request.pipelineManifest.pipelines.map(e=>e.pipeline);
    assert.deepEqual(policies.map(p=>p.colorTargets[1].writeMask).sort((a,b)=>a-b),[7,15]);
    // Explicit policy validation must also reject missing and extra
    // attachments even when every declared attachment is otherwise valid.
    const {id,vertexBuffers,topology,cullMode,frontFace,colorTargets,depthStencil,sampleCount}=policies[0];
    const policy={id,vertexBuffers,topology,cullMode,frontFace,colorTargets,depthStencil,sampleCount};
    assert.throws(()=>batch.makeReflectedCompileRequest({...policy,colorTargets:colorTargets.slice(0,2)},adapter),/Missing PSO color target/);
    assert.throws(()=>batch.makeReflectedCompileRequest({...policy,colorTargets:[...colorTargets,colorTargets[0]]},adapter),/PSO fragment output mismatch/);
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-mrt-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const out=path.join(dir,'out'),result=exportCompiledPipelines({...request,effectBytes:batch.readSource(request.effectDescriptor.sha256),
        readArtifact:batch.readSource,outputDirectory:out,compilerOptions:{
            glslangValidator:process.env.GLSLANG_VALIDATOR||'/usr/bin/glslangValidator',spirvCross:process.env.SPIRV_CROSS||'/usr/bin/spirv-cross'}});
    assert.equal(result.manifest.stages.length,2);assert.equal(result.manifest.pipelines.length,2);
    assert.notEqual(result.manifest.pipelines[0].key,result.manifest.pipelines[1].key);
    assert.deepEqual(result.manifest.pipelines[0].stageRefs,result.manifest.pipelines[1].stageRefs);
    for(const job of result.manifest.pipelines)
        assert.deepEqual(job.gfx.colorTargets,[{location:0,format:'RGBA16F'},{location:1,format:'RGBA16F'},{location:2,format:'RGBA16F'}]);
    assert.deepEqual(openCompiledBundle(out,result.manifestSha256).manifest,result.manifest);
});

test('advanced material raster variants export separate PSO keys sharing actual compiled stages',t=>{
    const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
    const {createShaderSourceCollection}=require('./shader-source-collection.cjs');
    const {exportCompiledPipelines}=require('./compiled-pipeline-export.cjs');
    const {openCompiledBundle}=require('./compiled-artifact-bundle.cjs');
    const f=fixture(),uuid='60f7195c-ec2a-45eb-ba94-8955f60e81d0';
    f.bytes=Buffer.from(f.bytes.toString().replace('      frag: local-f:main\n',
        '      frag: local-f:main\n      blendState: { isA2C: true }\n      rasterizerState: { depthBiasEnabled: true, depthBias: 2, depthBiasSlop: 1.25, depthBiasClamp: 0.5 }\n'));
    f.descriptor.sha256=hash(f.bytes);f.data.set(f.descriptor.sha256,f.bytes);
    function material(states) {
        const bytes=Buffer.from(JSON.stringify({__type__:'cc.Material',_effectAsset:{__uuid__:uuid},_techIdx:0,
            _defines:[{USE_SCALE:true}],_states:[states]}));
        const sha256=hash(bytes);f.data.set(sha256,bytes);return sha256;
    }
    const base={...f.request,packages:f.request.packages.map(p=>({...p,variants:[]}))};
    const c=createShaderSourceCollection(base,{version:1,effects:[{uuid,descriptor:f.descriptor,requires:['ui'],defaults:{}}],
        materials:[{package:'dlc',id:'default',sha256:material({})},
            {package:'dlc',id:'offset',sha256:material({rasterizerState:{depthBias:-1}})},
            {package:'dlc',id:'off',sha256:material({blendState:{isA2C:false},rasterizerState:{depthBiasEnabled:false}})}],retained:[]},
        {version:1,chunks:f.sources.sources.filter(s=>s.kind==='chunk').map(({package:pkg,id,sha256})=>({package:pkg,id,sha256}))},id=>f.data.get(id));
    const batch=c.prepareBatch(c.discovery.groups[0].key),ctx={vertexBuffers:[{slot:0,stride:8,stepMode:'vertex',
        attributes:[{location:0,offset:0,format:'float32x2'}]}],colorFormats:['rgba8unorm'],depthFormat:'depth24plus',sampleCount:4};
    const {request,variants}=batch.makeMaterialCompileRequest(ctx,adapter);
    assert.equal(variants.length,3);
    assert.throws(()=>batch.makeMaterialCompileRequest({...ctx,sampleCount:1},adapter),/requires MSAA 4x/);
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-advanced-raster-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const out=path.join(dir,'out'),result=exportCompiledPipelines({...request,effectBytes:batch.readSource(request.effectDescriptor.sha256),
        readArtifact:batch.readSource,outputDirectory:out,compilerOptions:{
            glslangValidator:process.env.GLSLANG_VALIDATOR||'/usr/bin/glslangValidator',spirvCross:process.env.SPIRV_CROSS||'/usr/bin/spirv-cross'}});
    assert.equal(result.manifest.stages.length,2);assert.equal(result.manifest.pipelines.length,3);
    assert.equal(new Set(result.manifest.pipelines.map(p=>p.key)).size,3);
    assert.ok(result.manifest.pipelines.every(p=>JSON.stringify(p.stageRefs)===JSON.stringify(result.manifest.pipelines[0].stageRefs)));
    const descriptors=result.manifest.pipelines.map(p=>p.descriptor);
    assert.deepEqual(descriptors.filter(p=>p.alphaToCoverage).map(p=>p.depthBias.constantFactor).sort((a,b)=>a-b),[-1,2]);
    assert.ok(descriptors.some(p=>!Object.hasOwn(p,'alphaToCoverage')&&!Object.hasOwn(p,'depthBias')));
    assert.deepEqual(openCompiledBundle(out,result.manifestSha256).manifest,result.manifest);
});

test('dynamic UI mask PSOs share compiler stages and retain per-depth draw states in source sidecar',t=>{
    const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
    const {createShaderSourceCollection}=require('./shader-source-collection.cjs');
    const {writeDynamicUiMaskShaderSourceBatch}=require('./shader-source-batch-output.cjs');
    const {projectDynamicDrawCommands}=require('./dynamic-raster-state.cjs');
    const {exportCompiledPipelines}=require('./compiled-pipeline-export.cjs');
    const {openCompiledBundle}=require('./compiled-artifact-bundle.cjs');
    const f=fixture(),uuid='60f7195c-ec2a-45eb-ba94-8955f60e81d0';
    f.bytes=Buffer.from(f.bytes.toString().replace('      frag: local-f:main\n','      frag: local-f:main\n      depthStencilState: { depthTest: false, depthWrite: false }\n'));
    f.descriptor.sha256=hash(f.bytes);f.data.set(f.descriptor.sha256,f.bytes);
    const base={...f.request,packages:f.request.packages.map(p=>({...p,variants:[]}))};
    const c=createShaderSourceCollection(base,{version:1,effects:[{uuid,descriptor:f.descriptor,requires:['ui'],defaults:{}}],
        materials:[],retained:[{package:'dlc',id:'ui-mask',effectUuid:uuid,technique:0,defines:[{USE_SCALE:true}]}]},
        {version:1,chunks:f.sources.sources.filter(s=>s.kind==='chunk').map(({package:pkg,id,sha256})=>({package:pkg,id,sha256}))},id=>f.data.get(id));
    const batch=c.prepareBatch(c.discovery.groups[0].key),ctx={vertexBuffers:[{slot:0,stride:8,stepMode:'vertex',
        attributes:[{location:0,offset:0,format:'float32x2'}]}],colorFormats:['rgba8unorm'],depthFormat:'depth24plus-stencil8',sampleCount:1};
    const stages=[{stage:'disabled',depth:0},...Array.from({length:8},(_,i)=>({stage:'enabled',depth:i+1}))];
    assert.equal(batch.makeUiMaskCompileRequest(ctx,stages,adapter).variants.length,9);
    const result=batch.makeDynamicUiMaskCompileRequest(ctx,stages,48,adapter);
    assert.equal(result.variants.length,2);
    const active=result.variants.find(v=>v.consumers.length===8);
    assert.ok(active);assert.equal(active.consumers.find(c=>c.mask.depth===8).drawState.stencil.front.reference,255);
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-dynamic-mask-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const input=path.join(dir,'input'),out=path.join(dir,'out');
    const written=writeDynamicUiMaskShaderSourceBatch(batch,ctx,stages,48,adapter,input);
    const requestBytes=fs.readFileSync(path.join(input,'request.json')),sideBytes=fs.readFileSync(path.join(input,'dynamic-draw-states.json'));
    const request=JSON.parse(requestBytes),side=JSON.parse(sideBytes);
    assert.equal(written.requestSha256,hash(requestBytes));assert.equal(written.drawStateSha256,hash(sideBytes));
    assert.equal(side.requestSha256,written.requestSha256);assert.deepEqual(side.variants,result.variants);
    const compiled=exportCompiledPipelines({...request,effectBytes:batch.readSource(request.effectDescriptor.sha256),
        readArtifact:batch.readSource,outputDirectory:out,compilerOptions:{
            glslangValidator:process.env.GLSLANG_VALIDATOR||'/usr/bin/glslangValidator',spirvCross:process.env.SPIRV_CROSS||'/usr/bin/spirv-cross'}});
    const manifest=openCompiledBundle(out,compiled.manifestSha256).manifest;
    assert.equal(manifest.stages.length,2);assert.equal(manifest.pipelines.length,2);
    const p=manifest.pipelines.find(p=>p.consumers.some(c=>c.id===active.pipelineId));
    assert.equal(p.descriptor.dynamicStates,48);
    assert.deepEqual(projectDynamicDrawCommands(p.descriptor,active.consumers.find(c=>c.mask.depth===8).drawState),[
        {method:'setStencilWriteMask',args:[1,128]},{method:'setStencilCompareMask',args:[1,255,255]},
        {method:'setStencilWriteMask',args:[2,128]},{method:'setStencilCompareMask',args:[2,255,255]}]);
    assert.equal(manifest.runtimeQualified,false);
});

test('CLI discover and prepare produce request-bound provenance, then compile and verify actual SPIR-V',t=>{
    const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-prepare-cli-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const cli=path.join(__dirname,'shader-compiler-cli.cjs');
    function run(args,status=0) {
        const result=spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:60000,maxBuffer:256*1024});
        assert.ifError(result.error);assert.equal(result.status,status,result.stdout+result.stderr);
        assert.equal(result.stderr,'');const response=JSON.parse(result.stdout);
        assert.equal(response.version,1);assert.equal(response.ok,status===0);return status===0?response.result:response.diagnostics[0];
    }
    const host=path.join(dir,'host.json'),source=path.join(dir,'sources'),catalogFile=path.join(dir,'catalog.json'),
        selectionFile=path.join(dir,'selection.json'),discoveryDir=path.join(dir,'discovery'),prepared=path.join(dir,'prepared'),out=path.join(dir,'compiled');
    fs.writeFileSync(host,JSON.stringify({version:1,glslangValidator:process.env.GLSLANG_VALIDATOR||'/usr/bin/glslangValidator',
        spirvCross:process.env.SPIRV_CROSS||'/usr/bin/spirv-cross',cacheDirectory:path.join(dir,'cache')}));
    const identity=run(['identify',host]);
    const f=fixture({kind:'compute'}),uuid='60f7195c-ec2a-45eb-ba94-8955f60e81d0';
    fs.mkdirSync(source);fs.writeFileSync(path.join(source,f.descriptor.sha256),f.bytes);
    const input={version:1,request:{...f.request,toolchainSha256:identity.toolchainSha256,packages:f.request.packages.map(p=>({...p,variants:[]}))},
        catalog:{version:1,effects:[{uuid,descriptor:f.descriptor,requires:['ui'],defaults:{}}],materials:[],
            retained:[{package:'dlc',id:'runtime',effectUuid:uuid,technique:0,defines:[{USE_SCALE:true}]}]},chunkCatalog:{version:1,chunks:[]}};
    fs.writeFileSync(catalogFile,JSON.stringify(input));
    const d=run(['discover',catalogFile,source,discoveryDir]),group=JSON.parse(fs.readFileSync(path.join(discoveryDir,'discovery.json'),'utf8')).discovery.groups[0];
    const s={version:1,catalogSha256:d.catalogSha256,discoveryFingerprint:d.discoveryFingerprint,groupKey:group.key,
        mode:'reflected',policy:{id:'auto-compute'}};
    fs.writeFileSync(selectionFile,JSON.stringify(s));
    const p=run(['prepare',catalogFile,source,prepared,host,selectionFile]);
    assert.equal(p.pipelineCount,1);assert.equal(p.sourceCount,2);assert.equal(p.buildQualified,false);
    const requestPath=path.join(prepared,'request.json'),requestBytes=fs.readFileSync(requestPath),
        provenanceBytes=fs.readFileSync(path.join(prepared,'preparation.json')),provenance=JSON.parse(provenanceBytes);
    assert.equal(p.requestSha256,hash(requestBytes));assert.equal(p.preparationSha256,hash(provenanceBytes));
    assert.equal(provenance.requestSha256,p.requestSha256);assert.equal(provenance.groupKey,group.key);
    assert.deepEqual(provenance.variants,[{pipelineId:'auto-compute',consumers:group.consumers}]);
    assert.equal(JSON.parse(requestBytes).pipelineManifest.pipelines[0].pipeline.bindings[0].minBytes,128);
    const b=run(['compile',requestPath,path.join(prepared,'sources'),out,host]);
    assert.equal(b.pipelineCount,1);assert.equal(b.metrics.cacheHits,1);assert.equal(b.runtimeQualified,false);
    assert.equal(run(['verify',out,b.manifestSha256]).manifestSha256,b.manifestSha256);
    // Preparation did not mutate the original source store or catalog.
    assert.deepEqual(fs.readdirSync(source),[f.descriptor.sha256]);
    assert.equal(run(['prepare',catalogFile,source,prepared,host,selectionFile],1).code,'OUTPUT_EXISTS');
});

test('dynamic CLI preparation publishes verified provenance and shader binaries together',t=>{
    const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-prepared-dynamic-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const cli=path.join(__dirname,'shader-compiler-cli.cjs');
    function run(args,status=0) {
        const result=spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:60000,maxBuffer:256*1024});
        assert.ifError(result.error);assert.equal(result.status,status,result.stdout+result.stderr);
        assert.equal(result.stderr,'');const response=JSON.parse(result.stdout);
        assert.equal(response.ok,status===0);return status===0?response.result:response.diagnostics[0];
    }
    const host=path.join(dir,'host.json'),source=path.join(dir,'raw'),catalogFile=path.join(dir,'catalog.json'),
        selectionFile=path.join(dir,'selection.json'),discoveryDir=path.join(dir,'discovery'),prepared=path.join(dir,'prepared');
    fs.writeFileSync(host,JSON.stringify({version:1,glslangValidator:process.env.GLSLANG_VALIDATOR||'/usr/bin/glslangValidator',
        spirvCross:process.env.SPIRV_CROSS||'/usr/bin/spirv-cross',cacheDirectory:path.join(dir,'cache')}));
    const identity=run(['identify',host]),f=fixture(),uuid='60f7195c-ec2a-45eb-ba94-8955f60e81d0';
    f.bytes=Buffer.from(f.bytes.toString().replace('      frag: local-f:main\n','      frag: local-f:main\n      depthStencilState: { depthTest: false, depthWrite: false }\n'));
    f.descriptor.sha256=hash(f.bytes);
    fs.mkdirSync(source);for(const [id,bytes] of f.data)fs.writeFileSync(path.join(source,id),bytes);
    fs.writeFileSync(path.join(source,f.descriptor.sha256),f.bytes);
    const input={version:1,request:{...f.request,toolchainSha256:identity.toolchainSha256,packages:f.request.packages.map(p=>({...p,variants:[]}))},
        catalog:{version:1,effects:[{uuid,descriptor:f.descriptor,requires:['ui'],defaults:{}}],materials:[],
            retained:[{package:'dlc',id:'ui-mask',effectUuid:uuid,technique:0,defines:[{USE_SCALE:true}]}]},
        chunkCatalog:{version:1,chunks:f.sources.sources.filter(s=>s.kind==='chunk').map(({package:pkg,id,sha256})=>({package:pkg,id,sha256}))}};
    fs.writeFileSync(catalogFile,JSON.stringify(input));
    const d=run(['discover',catalogFile,source,discoveryDir]),group=JSON.parse(fs.readFileSync(path.join(discoveryDir,'discovery.json'),'utf8')).discovery.groups[0];
    const context={vertexBuffers:[{slot:0,stride:8,stepMode:'vertex',attributes:[{location:0,offset:0,format:'float32x2'}]}],
        colorFormats:['rgba8unorm'],depthFormat:'depth24plus-stencil8',sampleCount:1};
    fs.writeFileSync(selectionFile,JSON.stringify({version:1,catalogSha256:d.catalogSha256,discoveryFingerprint:d.discoveryFingerprint,
        groupKey:group.key,mode:'dynamic-ui-mask',context,flags:48,stages:[{stage:'disabled',depth:0},{stage:'enabled',depth:1},{stage:'enabled',depth:8}]}));
    const p=run(['prepare',catalogFile,source,prepared,host,selectionFile]);assert.equal(p.pipelineCount,2);
    const out=path.join(dir,'out'),args=['compile-prepared',prepared,out,host,p.requestSha256,p.preparationSha256];
    const compiled=run(args);assert.equal(compiled.pipelineCount,2);assert.equal(compiled.stageCount,2);
    assert.equal(compiled.metrics.cacheHits,2);assert.equal(compiled.runtimeQualified,false);
    const verified=run(['verify-prepared',out,compiled.bundleSha256]);assert.equal(verified.preparationSha256,p.preparationSha256);
    const side=JSON.parse(fs.readFileSync(path.join(out,'preparation.json'),'utf8'));
    const active=side.variants.find(v=>v.consumers.length===2);
    assert.equal(active.consumers.find(c=>c.mask.depth===8).drawState.stencil.front.reference,255);
    assert.equal(run(args,1).code,'OUTPUT_EXISTS');
    const bad=path.join(dir,'bad');fs.appendFileSync(path.join(prepared,'preparation.json'),'\n');
    assert.equal(run(['compile-prepared',prepared,bad,host,p.requestSha256,p.preparationSha256],1).code,'COMPILE_PREPARED_FAILED');
    assert.equal(fs.existsSync(bad),false);
    fs.appendFileSync(path.join(out,'preparation.json'),'\n');
    assert.equal(run(['verify-prepared',out,compiled.bundleSha256],1).code,'VERIFY_PREPARED_FAILED');
});

test('native Vulkan compute imports actual host-compiled SPIR-V and verifies dispatch readback',
    {skip:!process.env.COCOS_VULKAN_COMPUTE_PROBE,timeout:60000},()=>{
    const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
    const {spawnSync}=require('node:child_process');
    const probe=process.env.COCOS_VULKAN_COMPUTE_PROBE;
    assert.ok(path.isAbsolute(probe)&&fs.statSync(probe).isFile());
    const binaries=[];
    const observed=createVulkanReflectionAdapter({
        glslangValidator:process.env.GLSLANG_VALIDATOR||'/usr/bin/glslangValidator',
        spirvCross:process.env.SPIRV_CROSS||'/usr/bin/spirv-cross',
        onCompiledStage:(stage,bytes)=>{assert.equal(stage.role,'compute');assert.equal(stage.binaryEntryPoint,'main');
            assert.equal(hash(bytes),stage.artifactSha256);binaries.push(bytes);}
    });
    const f=fixture({kind:'compute'});
    f.request.toolchainSha256=observed.sha256;
    const pass=reflectEffectPasses(f.request,f.descriptor,f.bytes,f.artifacts,f.sources,id=>f.data.get(id),f.selection,observed).passes[0];
    assert.deepEqual(pass.stages[0].workgroupSize,[8,4,1]);
    assert.equal(pass.bindings[0].binding,1);
    assert.equal(pass.bindings[0].minBytes,128);
    assert.equal(binaries.length,1);
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-vulkan-probe-'));
    try{
        const file=path.join(dir,'fixture.spv');
        fs.writeFileSync(file,binaries[0]);
        const run=spawnSync(probe,[file],{encoding:'utf8',timeout:20000,maxBuffer:1024*1024});
        assert.equal(run.status,0,String(run.error||'')+' '+run.stderr);
        assert.deepEqual(JSON.parse(run.stdout),{status:'vulkan-compute-readback-verified',values:32});
        const bad=Buffer.from(binaries[0]);bad.writeUInt32LE(0,0);fs.writeFileSync(file,bad);
        const rejected=spawnSync(probe,[file],{encoding:'utf8',timeout:20000,maxBuffer:1024*1024});
        assert.equal(rejected.status,1,rejected.stderr);
        assert.match(rejected.stderr,/Invalid Vulkan 1.1 SPIR-V header/);
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('native graphics imports reflected vertex and fragment SPIR-V, checks opaque and alpha pixels',
    {skip:!process.env.COCOS_VULKAN_GRAPHICS_PROBE,timeout:60000},async()=>{
    const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
    const {spawnSync}=require('node:child_process');
    const {stripTypeScriptTypes}=require('node:module');
    const source=fs.readFileSync(path.join(__dirname,'../../cocos/gfx/base/vulkan-binary-pipeline-factory.ts'),'utf8');
    const {projectVulkanGraphics}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'transform'})).toString('base64'));
    const probe=process.env.COCOS_VULKAN_GRAPHICS_PROBE;
    assert.ok(path.isAbsolute(probe)&&fs.statSync(probe).isFile());
    const binaries=new Map();
    const observed=createVulkanReflectionAdapter({
        glslangValidator:process.env.GLSLANG_VALIDATOR||'/usr/bin/glslangValidator',
        spirvCross:process.env.SPIRV_CROSS||'/usr/bin/spirv-cross',
        onCompiledStage:(stage,bytes)=>{assert.equal(hash(bytes),stage.artifactSha256);
            binaries.set(stage.role,{role:stage.role,entryPoint:stage.binaryEntryPoint,artifactSha256:stage.artifactSha256,bytes});}
    });
    const f=fixture({factor:'1.0',
        v:'#version 450\n#include <shared/math>\nlayout(location=0) in vec2 position;\nvoid main(){gl_Position=vec4(scale(position),0,1);}\n',
        f:'#version 450\n#include <shared/math>\nlayout(location=0) out vec4 color;\nvoid main(){color=vec4(scale(vec2(0,1)),0,0.5);}\n'});
    f.request.toolchainSha256=observed.sha256;
    const {planReflectedPipelines}=require('./reflected-pipeline-plan.cjs');
    const refs=f.selection.passes[0].stages;
    const base={package:'dlc',id:'graphics',kind:'graphics',stages:{vertex:{planKey:refs.vertex,entryPoint:'main'},fragment:{planKey:refs.fragment,entryPoint:'main'}},
        bindings:[],vertexBuffers:[{slot:0,stride:8,stepMode:'vertex',attributes:[{location:0,offset:0,format:'float32x2'}]}],
        topology:'triangle-list',cullMode:'none',frontFace:'ccw',colorTargets:[{format:'rgba8unorm',writeMask:15,blend:null}],depthStencil:null,sampleCount:1};
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-vulkan-graphics-'));
    try{
        for(const mode of ['opaque','alpha','textured']){
            const current=mode==='textured'?fixture({factor:'1.0',
                v:'#version 450\n#include <shared/math>\nlayout(location=0) in vec2 position;\nvoid main(){gl_Position=vec4(scale(position),0,1);}\n',
                f:'#version 450\n#include <shared/math>\nlayout(location=0) out vec4 color;\nlayout(set=0,binding=0,std140) uniform Params { vec4 tint; } p;\nlayout(set=0,binding=1) uniform sampler2D tex;\nvoid main(){color=texture(tex,scale(vec2(0.5)))*p.tint;}\n'}):f;
            current.request.toolchainSha256=observed.sha256;
            const descriptor=structuredClone(base);
            const selection=current.selection.passes[0].stages;
            descriptor.stages={vertex:{planKey:selection.vertex,entryPoint:'main'},fragment:{planKey:selection.fragment,entryPoint:'main'}};
            if(mode==='textured'){
                const pass=reflectEffectPasses(current.request,current.descriptor,current.bytes,current.artifacts,current.sources,id=>current.data.get(id),current.selection,observed).passes[0];
                descriptor.bindings=pass.bindings;
                assert.equal(descriptor.bindings.length,2);
            }
            if(mode==='alpha')descriptor.colorTargets[0].blend={color:{src:'src-alpha',dst:'one-minus-src-alpha',op:'add'},alpha:{src:'one',dst:'one-minus-src-alpha',op:'add'}};
            const report=planReflectedPipelines(current.request,current.descriptor,current.bytes,current.artifacts,current.sources,id=>current.data.get(id),
                {version:1,pipelines:[{technique:0,pass:0,pipeline:descriptor}]},observed);
            const p=report.jobs[0];
            const request=projectVulkanGraphics({target:'linux-vulkan',descriptor:p.descriptor,gfx:p.gfx,stages:[...binaries.values()]});
            assert.equal(request.alphaBlend,mode==='alpha');assert.equal(request.stride,8);
            assert.equal(request.bindings.length,mode==='textured'?2:0);
            const files=['vertex','fragment'].map(role=>{
                const words=role==='vertex'?request.vertexWords:request.fragmentWords;
                const bytes=Buffer.alloc(words.length*4);
                for(let i=0;i<words.length;i++)bytes.writeUInt32LE(words[i],i*4);
                assert.equal(hash(bytes),binaries.get(role).artifactSha256);
                const file=path.join(dir,role+'.spv');fs.writeFileSync(file,bytes);return file;
            });
            const run=spawnSync(probe,[...files,mode],{encoding:'utf8',timeout:20000,maxBuffer:1024*1024});
            assert.equal(run.status,0,String(run.error||'')+' '+run.stderr);
            assert.deepEqual(JSON.parse(run.stdout),{status:'vulkan-graphics-readback-verified',pixels:16,blend:mode});
        }
        const invalid=path.join(dir,'fragment.spv'),bytes=fs.readFileSync(invalid);
        bytes.writeUInt32LE(0,0);fs.writeFileSync(invalid,bytes);
        const bad=spawnSync(probe,[path.join(dir,'vertex.spv'),invalid,'opaque'],{encoding:'utf8',timeout:20000});
        assert.equal(bad.status,1,bad.stderr);assert.match(bad.stderr,/Invalid Vulkan 1.1 SPIR-V header/);
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
