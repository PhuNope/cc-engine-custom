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
