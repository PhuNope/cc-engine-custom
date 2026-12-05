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
    assert.deepEqual(pass.bindings,[{group:0,binding:0,kind:'uniform-buffer',minBytes:16,visibility:['vertex','fragment']}]);
    assert.notEqual(run(fixture({factor:'3.0'})).passes[0].key,pass.key);
});
test('actual compute compiler reflects workgroup and fixed storage buffer',()=>{
    const pass=run(fixture({kind:'compute'})).passes[0];
    assert.deepEqual(pass.stages[0].workgroupSize,[8,4,1]);
    assert.deepEqual(pass.bindings,[{group:0,binding:1,kind:'storage-buffer',minBytes:128,visibility:['compute']}]);
});
test('real compiler reports broken source with source-number mapping',()=>{
    assert.throws(()=>run(fixture({f:fragment.replace('p.tint;','does_not_exist;')})),/glslang failed:[\s\S]*Source map/);
});
test('real compiler reflection rejects mismatched varying and unsupported resource category',()=>{
    const mismatch=fragment.replace('in vec2 uv','in vec3 uv').replace('scale(uv)','scale(uv.xy)');
    assert.throws(()=>run(fixture({f:mismatch})),/interface mismatch/);
    const unsupported=fragment.replace('void main()', 'layout(set=0,binding=2) uniform sampler2D tex;\nvoid main()')
        .replace('*p.tint;','*p.tint*texture(tex,uv);');
    assert.throws(()=>run(fixture({f:unsupported})),/Unsupported reflected category: textures/);
});
