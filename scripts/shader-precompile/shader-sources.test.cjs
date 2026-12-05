'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {bindShaderSources,scanIncludes}=require('./shader-sources.cjs');
function fixture() {
    const bytes=new Map(), artifacts=[], sources=[];
    function put(pkg,id,kind,text,includes=[]) {
        const data=Buffer.from(text),sha256=createHash('sha256').update(data).digest('hex');
        bytes.set(sha256,data);artifacts.push({sha256,bytes:data.length,dependencies:[...new Set(includes.map(i=>i.sha256))]});
        sources.push({sha256,package:pkg,id,kind,includes});return sha256;
    }
    const gamma=put('shared','color/gamma','chunk','vec4 gamma(vec4 c) { return c; }');
    const common=put('shared','common','chunk','#include <color/gamma>\nvec4 helper(vec4 c) { return gamma(c); }',[{name:'color/gamma',sha256:gamma}]);
    const sprite=put('core','sprite/fragment','program','// #include <missing>\n#if TINT\n#include <common>\n#endif\nvoid main() {}',[{name:'common',sha256:common}]);
    const glow=put('dlc','glow/fragment','program','#include <common>\nvoid glow() {}',[{name:'common',sha256:common}]);
    const variant=artifactSha256=>({artifactSha256,program:'fragment',kind:'raster',defines:{TINT:true},requires:['ui']});
    const request={version:1,features:{version:1,target:'web-webgl2',enable:['ui']},toolchainSha256:'b'.repeat(64),boot:['core'],onDemand:['dlc'],packages:[{id:'core',dependencies:['shared'],variants:[variant(sprite)]},{id:'shared',dependencies:[],variants:[]},{id:'dlc',dependencies:['core'],variants:[variant(glow)]}]};
    return {request,manifest:{version:1,artifacts},binding:{version:1,sources},bytes,gamma,common,sprite,glow};
}
const bind=f=>bindShaderSources(f.request,f.manifest,f.binding,id=>f.bytes.get(id));
test('literal includes in conditional branches, whitespace and comments',()=>{
    assert.deepEqual(scanIncludes('/* #include <no> */\n# /* c */ include <b/c> // end\r\n#if 0\n #include <a>\n#endif\n#include <a>'),['a','b/c']);
    for(const source of ['#include "a"','#include MACRO','#include <../a>','#include_next <a>','#include <a> extra','/* missing','/*/','#include \\\n<a>','x\0'])assert.throws(()=>scanIncludes(source));
});
test('bind boot and DLC programs to shared transitive package sources',()=>{
    const f=fixture(),result=bind(f);
    assert.equal(result.report.status,'sources-bound');assert.equal(result.report.buildQualified,false);
    assert.equal(result.report.jobs.length,2);assert.equal(result.report.sources.length,4);
    assert.equal(result.resolveInclude(f.glow,'common').sha256,f.common);
    assert.equal(result.resolveInclude(f.common,'color/gamma').source,result.readSource(f.gamma));
    assert.equal(result.report.jobs.find(j=>j.root===f.glow).phase,'on-demand');
    assert.throws(()=>result.resolveInclude(f.glow,'color/gamma'),/not bound/);
    f.bytes.get(f.common).fill(0);assert.match(result.readSource(f.common),/helper/);
    result.report.sources.find(s=>s.sha256===f.common).includes[0].sha256=f.glow;
    assert.equal(result.resolveInclude(f.common,'color/gamma').sha256,f.gamma);
});
test('reject undeclared bundle dependencies at source edge and program root',()=>{
    const f=fixture();f.request.packages[0].dependencies=[];
    f.request.packages[2].dependencies.push('shared');assert.throws(()=>bind(f),/Undeclared shader package dependency: core -> shared/);
    const g=fixture();g.binding.sources.find(s=>s.sha256===g.sprite).package='dlc';
    assert.throws(()=>bind(g),/Undeclared shader package dependency: core -> dlc/);
});
test('reject incomplete, extra or wrong binding and ambiguous identity',()=>{
    for(const mutate of [f=>f.binding.sources=f.binding.sources.filter(s=>s.sha256!==f.gamma),f=>f.binding.sources.find(s=>s.sha256===f.sprite).includes=[],f=>f.binding.sources.find(s=>s.sha256===f.sprite).includes[0].sha256=f.gamma,f=>f.binding.sources.push({...f.binding.sources[0]}),f=>f.binding.sources.find(s=>s.sha256===f.common).kind='program']) {
        const f=fixture();mutate(f);assert.throws(()=>bind(f),/Missing source|Include must|include names mismatch|include hashes mismatch|Ambiguous source/);
    }
});
test('keys deterministic across declaration order; changed binding identity invalidates dependents',()=>{
    const f=fixture(),first=bind(f).report;f.binding.sources.reverse();f.manifest.artifacts.reverse();f.request.packages.reverse();
    assert.deepEqual(bind(f).report,first);
    f.binding.sources.find(s=>s.sha256===f.common).id='common-v2';
    const changed=bind(f).report;assert.equal(changed.verificationFingerprint,first.verificationFingerprint);
    for(const j of first.jobs)assert.notEqual(j.sourceKey,changed.jobs.find(x=>x.root===j.root).sourceKey);
});
test('invalid UTF-8 is rejected after artifact hash verification',()=>{
    const f=fixture(),data=Buffer.from([0xff]),sha256=createHash('sha256').update(data).digest('hex');
    f.bytes.set(sha256,data);f.manifest.artifacts.push({sha256,bytes:1,dependencies:[]});
    f.binding.sources.push({sha256,package:'core',id:'invalid',kind:'program',includes:[]});
    f.request.packages[0].variants[0].artifactSha256=sha256;
    assert.throws(()=>bind(f),/Invalid UTF-8/);
});
