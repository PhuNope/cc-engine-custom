import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';import {inventory} from './bf0-inventory.mjs';
import {discover,checkedBF0} from './bf1-discovery.mjs';import {planSplit} from './bf2-split.mjs';import {policyFixture} from './bf6-test-fixture.mjs';import {validateEngineFeatures} from './bf6-policy.mjs';
const require=createRequire(import.meta.url),ts=require(process.env.COCOS_FEATURE_TYPESCRIPT);
test('BF6 saved policy inheritance, selected mode and physical layout independence',async()=>{
 const root=fileURLToPath(new URL('../../',import.meta.url)),graph=(await inventory(root)).full,plans=[];
 const results=[];for(const mode of ['per-bundle','pack-all','custom']){const f=policyFixture(mode),r=discover(f.snapshot,f.request,ts);assert.equal(r.status,'bundle-discovery-advisory',JSON.stringify(r.globalConflicts));assert.ok(r.bf6.forceBoot.includes('tween'));assert.ok(r.bf6.selected.includes('audio'));assert.ok(!r.bf6.forceBoot.includes('audio'));results.push(r.bf6);const p=planSplit(r,graph,root).modes[2];assert.equal(p.featureOwners.find(x=>x.id==='tween').chunkId,'boot');assert.notEqual(p.featureOwners.find(x=>x.id==='audio').chunkId,'boot');plans.push(p);}
 assert.deepEqual(results[0].selected,results[1].selected);assert.deepEqual(results[0].forceBoot,results[2].forceBoot);assert.ok(plans.every(p=>p.abi.sourceAbiSha256===plans[0].abi.sourceAbiSha256));
 for(const baseline of ['project-clipped','full-engine']){const f=policyFixture('custom',baseline),r=discover(f.snapshot,f.request,ts);assert.equal(r.bf6.status,'policy-checked');assert.deepEqual(r.bf6.selected,r.bf6.forceBoot);const p=planSplit(r,graph,root).modes[2];assert.equal(p.chunks.length,1);assert.equal(p.sizes.deferredSourceBytes,0);}
 const f=policyFixture('custom','bundle-lazy',{conflict:true}),r=discover(f.snapshot,f.request,ts);assert.equal(r.status,'review-required');assert.ok(r.globalConflicts.some(x=>x.code==='bf6-policy-conflict'&&x.detail.includes('audio')));
 assert.throws(()=>validateEngineFeatures({version:1,baseline:'bundle-lazy',overrides:[{feature:'physics-2d',mode:'include'}],bundles:[]},new Set()),/unsupported/);
});
