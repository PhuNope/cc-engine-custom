'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {bindEffectPasses}=require('./effect-passes.cjs');
const hash=data=>createHash('sha256').update(data).digest('hex');
const pack=(id,dependencies=[])=>({id,dependencies,variants:[]});
const request=()=>({version:1,features:{version:1,target:'web-webgpu',enable:['ui']},
    toolchainSha256:'b'.repeat(64),boot:['core'],onDemand:['dlc'],
    packages:[pack('core'),pack('shared'),pack('dlc',['shared'])]});
const source=Buffer.from('CCEffect %{\n{}\n}%\nCCProgram local-vs %{\nvoid main() {}\n}%\nCCProgram local-fs %{\nvoid main() {}\n}%\n');
const remote=Buffer.from('#include <common/math>\nvoid main() {}\n');
const desc=(extra={})=>({package:'dlc',id:'particles/gpu',sha256:hash(source),externals:[],...extra});
const parser=(metadata,sha256='a'.repeat(64))=>({sha256,parse:()=>metadata});
const graphics={vert:'local-vs:vert',frag:'local-fs'};
const external={name:'builtin/particle-vs',package:'shared',sha256:hash(remote)};
const meta=(...passes)=>({techniques:[{name:'alpha',passes}]});
const read=()=>{throw Error('unexpected read');};
const bind=(metadata,descriptor=desc(),reader=read)=>bindEffectPasses(request(),descriptor,source,parser(metadata),reader);
test('ordered raster and compute stages, explicit versus unspecified entry point',()=>{
    const result=bind(meta(graphics,{compute:'local-vs:kernel'}));
    const passes=result.report.techniques[0].passes;
    assert.equal(result.report.buildQualified,false);
    assert.equal(passes[0].kind,'raster');
    assert.deepEqual(passes[0].stages.map(s=>[s.role,s.entryPoint]),[['vertex','vert'],['fragment',null]]);
    assert.equal(passes[1].kind,'compute');
    assert.equal(result.readProgram('local-vs').sha256,passes[0].stages[0].sha256);
});
test('external GPU particle program read once, verified and snapshot isolated',()=>{
    const bytes=Buffer.from(remote);let reads=0;
    const pass={...graphics,vert:external.name+':gpvs_main'};
    const result=bind(meta(pass,{...pass,propertyIndex:0}),desc({externals:[external]}),binding=>{
        reads++;assert.deepEqual(binding,external);return bytes;
    });
    assert.equal(reads,1);bytes.fill(0);
    assert.deepEqual(result.readProgram(external.name).includes,['common/math']);
    assert.equal(result.readProgram(external.name).source,remote.toString());
    result.report.externals[0].sha256='x';
    result.report.externals[0].includes.push('tampered');
    assert.deepEqual(result.readProgram(external.name).includes,['common/math']);
    assert.equal(result.readProgram(external.name).sha256,hash(remote));
});
test('metadata aliases expanded and canonical mapping keys, pass order preserved',()=>{
    const properties={z:{value:1},a:{value:[1,2]}};
    const first=bind(meta({...graphics,properties},{...graphics,properties}));
    const second=bind(meta({...graphics,properties:{a:{value:[1,2]},z:{value:1}}},
        {...graphics,properties:{a:{value:[1,2]},z:{value:1}}}));
    assert.equal(first.report.fingerprint,second.report.fingerprint);
    assert.notEqual(first.report.techniques[0].passes[0].key,first.report.techniques[0].passes[1].key);
    const changed=bind(meta({...graphics,properties:{z:{value:2},a:{value:[1,2]}}},graphics));
    assert.notEqual(changed.report.fingerprint,first.report.fingerprint);
    const cycle={};cycle.self=cycle;
    assert.throws(()=>bind(meta({...graphics,properties:cycle})),/Cyclic/);
    let expanded={value:1};for(let i=0;i<16;i++)expanded={a:expanded,b:expanded};
    assert.throws(()=>bind(meta({...graphics,properties:expanded})),/expansion limit/);
});
test('reject unknown stage, mixed compute, invalid property index and unresolved program before reads',()=>{
    for(const [pass,error] of [
        [{vert:'local-vs'},/stage combination/],
        [{...graphics,compute:'local-vs'},/stage combination/],
        [{...graphics,propertyIndex:1},/propertyIndex/],
        [{...graphics,frag:'missing'},/Unresolved/],
        [{...graphics,frag:'local-fs:bad:entry'},/entry point/],
    ])assert.throws(()=>bind(meta(pass)),error);
    assert.throws(()=>bind(meta(graphics),desc({externals:[external]})),/Unused external/);
});
test('reject unauthorized, ambiguous and tampered external programs',()=>{
    const pass={...graphics,vert:external.name};
    assert.throws(()=>bind(meta(pass),desc({externals:[{...external,package:'core'}]})),/Undeclared/);
    assert.throws(()=>bind(meta(pass),desc({externals:[external,external]})),/Ambiguous/);
    assert.throws(()=>bind(meta(pass),desc({externals:[external]}),()=>Buffer.from('tampered')),/SHA-256 mismatch/);
    assert.throws(()=>bind(meta(pass),desc({externals:[{...external,name:'local-vs'}]})),/Ambiguous/);
});
test('effect and parser identity, parser errors and non-JSON metadata',()=>{
    assert.throws(()=>bind(meta(graphics),desc({sha256:'0'.repeat(64)})),/Effect SHA-256 mismatch/);
    const a=bind(meta(graphics));
    const b=bindEffectPasses(request(),desc(),source,parser(meta(graphics),'c'.repeat(64)),read);
    assert.notEqual(a.report.fingerprint,b.report.fingerprint);
    assert.throws(()=>bindEffectPasses(request(),desc(),source,{sha256:'a'.repeat(64),parse(){throw Error('bad YAML');}},read),/CCEffect metadata at line 2: bad YAML/);
    assert.throws(()=>bind(meta({...graphics,properties:{bad:Infinity}})),/Non-JSON/);
    assert.throws(()=>bind(meta({...graphics,properties:JSON.parse('{"__proto__":{}}')})),/Unsafe/);
});
