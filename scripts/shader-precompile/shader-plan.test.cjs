'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {planShaders}=require('./shader-plan.cjs');
const shader=(extra={})=>({artifactSha256:'a'.repeat(64),program:'ui/sprite',kind:'raster',defines:{TINT:true,MODE:1},requires:['ui'],...extra});
const pack=(id,dependencies=[],variants=[])=>({id,dependencies,variants});
const request=(extra={})=>({version:1,features:{version:1,target:'web-webgl2',enable:['ui']},toolchainSha256:'b'.repeat(64),boot:['core'],onDemand:['dlc'],packages:[pack('core',['shared'],[shader()]),pack('shared',[],[shader()]),pack('dlc',['shared'],[shader(),shader({program:'ui/glow'})])],...extra});
test('bundle closure shares variants and promotes shared jobs to boot',()=>{
    const result=planShaders(request());
    assert.equal(result.buildQualified,false);assert.equal(result.jobs.length,2);
    const sprite=result.jobs.find(j=>j.variant.program==='ui/sprite');
    assert.equal(sprite.phase,'boot');assert.deepEqual(sprite.packages,['core','dlc','shared']);
    assert.equal(result.jobs.find(j=>j.variant.program==='ui/glow').phase,'on-demand');
    assert.equal(result.packages.find(p=>p.id==='shared').phase,'boot');
    assert.equal(result.packages.find(p=>p.id==='dlc').phase,'on-demand');
});
test('remote dependencies are included but unrelated packages are not',()=>{
    const r=request({boot:[],packages:[pack('dlc',['remote'],[shader()]),pack('remote',[],[shader({program:'ui/distant'})]),pack('unused',[],[shader({program:'unused'})])]});
    const plan=planShaders(r);assert.deepEqual(plan.packages.map(p=>p.id),['dlc','remote']);assert.equal(plan.jobs.length,2);assert.ok(plan.jobs.every(j=>j.phase==='on-demand'));
});
test('reject missing, duplicate and cyclic package manifests',()=>{
    assert.throws(()=>planShaders(request({packages:[pack('core',['absent'])]})),/Missing package: absent/);
    assert.throws(()=>planShaders(request({packages:[pack('core'),pack('core')]})),/Duplicate package/);
    assert.throws(()=>planShaders(request({packages:[pack('core',['dlc']),pack('dlc',['core'])]})),/cycle/);
});
test('reject clipped features and unsupported compute before activation',()=>{
    assert.throws(()=>planShaders(request({packages:[pack('core',[],[shader({requires:['light-2d']})]),pack('dlc')]})),/clipped feature: light-2d/);
    assert.throws(()=>planShaders(request({packages:[pack('core',[],[shader({kind:'compute'})]),pack('dlc')]})),/unsupported shader kind: compute/);
    assert.throws(()=>planShaders(request({packages:[pack('core',[],[shader({requires:['missing']})]),pack('dlc')]})),/Unknown shader feature/);
});
test('deterministic manifest order, macro types and cache invalidation',()=>{
    const first=request(), second=request();second.packages.reverse();second.packages.find(p=>p.id==='dlc').variants.reverse();second.packages.find(p=>p.id==='core').variants[0].defines={MODE:1,TINT:true};
    assert.deepEqual(planShaders(first),planShaders(second));
    const key=planShaders(first).jobs.find(j=>j.variant.program==='ui/sprite').key;
    const updated=request({packages:[pack('core',[],[shader({artifactSha256:'c'.repeat(64)})]),pack('dlc')]});
    assert.notEqual(planShaders(updated).jobs[0].key,key);
    assert.notEqual(planShaders(request({toolchainSha256:'d'.repeat(64)})).jobs.find(j=>j.variant.program==='ui/sprite').key,key);
    assert.notEqual(planShaders(request({features:{version:1,target:'web-webgpu',enable:['ui']}})).jobs.find(j=>j.variant.program==='ui/sprite').key,key);
    assert.throws(()=>planShaders(request({packages:[pack('core',[],[shader({defines:{MODE:'1;bad'}})]),pack('dlc')]})),/Invalid shader macro/);
});
