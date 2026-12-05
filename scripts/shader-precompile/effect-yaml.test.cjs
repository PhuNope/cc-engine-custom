'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {createHash}=require('node:crypto');
const {parseEffectMetadata,bindYamlEffectPasses}=require('./effect-yaml.cjs');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const request={version:1,features:{version:1,target:'web-webgpu',enable:['ui']},
    toolchainSha256:'a'.repeat(64),boot:[],onDemand:['dlc'],packages:[
        {id:'dlc',dependencies:['shared'],variants:[]},{id:'shared',dependencies:[],variants:[]}]};
const root=join(__dirname,'../../editor/assets');
const read=path=>readFileSync(join(root,path));
function bind(file,externals=[],reader=()=>{throw Error('Unexpected external read');}) {
    const bytes=read('effects/'+file);
    return bindYamlEffectPasses(request,{package:'dlc',id:'fixture',sha256:hash(bytes),externals},bytes,reader);
}
test('real YAML flow/block syntax, alias merges and precedence',()=>{
    const value=parseEffectMetadata('a: &a { x: 1, y: true }\nb: &b { x: 2, z: 3 }\nc: { x: 9, <<: [*a, *b] }\nd: { <<: [*a, *b] }\ne: { "<<": literal }\n');
    assert.deepEqual({...value.c},{x:9,y:true,z:3});
    assert.deepEqual({...value.d},{x:1,y:true,z:3});
    assert.equal(value.e['<<'],'literal');
    value.c.x=0;assert.equal(value.a.x,1);
});
test('reject duplicate keys, custom tags, directives, invalid and multiple documents',()=>{
    for(const text of ['x: 1\nx: 2','x: !custom hi','x: !!str 1','%YAML 1.1\n---\nx: yes','x: [','x: 1\n---\ny: 2','x: .inf','__proto__: bad','? [a,b]\n: x'])
        assert.throws(()=>parseEffectMetadata(text),undefined,text);
});
test('reject unknown, duplicate, cyclic and exponential alias expansion',()=>{
    for(const text of ['x: *missing','x: &a 1\ny: &a 2','x: &a { self: *a }','x: &a { <<: *a }','x: &a 1\ny: { <<: *a }'])
        assert.throws(()=>parseEffectMetadata(text),undefined,text);
    let bomb='a0: &a0 { x: 1 }\n';
    for(let i=1;i<=16;i++)bomb+='a'+i+': &a'+i+' { x: *a'+(i-1)+', y: *a'+(i-1)+' }\n';
    assert.throws(()=>parseEffectMetadata(bomb),/limit exceeded/);
    assert.throws(()=>parseEffectMetadata('x: '+'['.repeat(40)+'0'+']'.repeat(40)),/limit exceeded/);
});
test('real Sprite effect binds graphics stages and property metadata',()=>{
    const result=bind('for2d/builtin-sprite.effect'),pass=result.report.techniques[0].passes[0];
    assert.equal(result.report.buildQualified,false);
    assert.equal(pass.kind,'raster');
    assert.deepEqual(pass.stages.map(s=>[s.name,s.entryPoint]),[['sprite-vs','vert'],['sprite-fs','frag']]);
    assert.equal(pass.metadata.properties.alphaThreshold.value,0.5);
});
test('real Bloom retains 14 ordered passes and shared source hashes',()=>{
    const passes=bind('pipeline/post-process/bloom.effect').report.techniques[0].passes;
    assert.equal(passes.length,14);
    assert.equal(passes[0].metadata.pass,'bloom-prefilter');
    assert.equal(passes.at(-1).metadata.pass,'bloom-combine');
    assert.equal(passes[1].stages[1].sha256,passes[2].stages[1].sha256);
    assert.notEqual(passes[1].key,passes[2].key);
});
test('real Cluster Build compute leaves implicit entry point unresolved',()=>{
    const pass=bind('pipeline/cluster-build.effect').report.techniques[0].passes[0];
    assert.equal(pass.kind,'compute');
    assert.equal(pass.stages[0].name,'cluster-main');
    assert.equal(pass.stages[0].entryPoint,null);
});
test('real GPU Particle resolves external chunk and YAML merged properties across packages',()=>{
    const bytes=read('chunks/builtin/internal/particle-vs-gpu.chunk');
    const binding={name:'builtin/internal/particle-vs-gpu',package:'shared',sha256:hash(bytes)};
    let reads=0;
    const result=bind('particles/builtin-particle-gpu.effect',[binding],item=>{
        reads++;assert.deepEqual(item,binding);return bytes;
    });
    assert.equal(reads,1);assert.equal(result.report.techniques.length,5);
    const [pass,second]=result.report.techniques[0].passes;
    assert.equal(pass.stages[0].origin,'external');
    assert.equal(pass.stages[0].entryPoint,'gpvs_main');
    assert.equal(pass.metadata.properties.mainTexture.value,'grey');
    assert.deepEqual(pass.metadata.properties.tintColor.value,[0.5,0.5,0.5,0.5]);
    assert.equal(second.metadata.propertyIndex,0);
    assert.ok(result.readProgram(binding.name).includes.includes('builtin/internal/particle-common'));
});
