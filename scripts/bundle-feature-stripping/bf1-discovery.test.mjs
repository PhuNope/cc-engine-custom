import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {discover,digest,compilerHint} from './bf1-discovery.mjs';import {fixture,runFixture} from './bf1-fixture.mjs';
const require=createRequire(import.meta.url),ts=require(process.env.COCOS_FEATURE_TYPESCRIPT);
const report=(mode,opts)=>{const {snapshot,request}=fixture(mode,opts);return discover(snapshot,request,ts)};
test('BF1 packing modes preserve logical demand, startup and shared source ownership',()=>{
 const reports=['per-bundle','pack-all','custom'].map(m=>report(m));const [a,b,c]=reports;
 for(const r of reports){assert.equal(r.layoutStatus,'checked',JSON.stringify(r.globalUnknown));assert.equal(r.stripAllowed,false);assert.equal(r.lazyEnabled,false);assert.equal(r.buildQualified,false);assert.equal(r.discoveryComplete,true,JSON.stringify([r.globalUnknown,r.globalConflicts,r.bundles.flatMap(x=>x.unknown)]));assert.ok(r.bundles.some(x=>x.generated));assert.ok(!r.bundles.some(x=>x.id==='excluded'));}
 assert.equal(a.pins.logicalFingerprint,b.pins.logicalFingerprint);assert.equal(b.pins.logicalFingerprint,c.pins.logicalFingerprint);
 assert.deepEqual(a.logicalDemand,b.logicalDemand);assert.deepEqual(b.logicalDemand,c.logicalDemand);assert.deepEqual(a.compilerDemand,c.compilerDemand);
 assert.ok(!a.startup.requiredFeatures.includes('audio'));assert.ok(!a.startup.compilerDemand.some(x=>x.id==='tween'));
 const levels=a.bundles.find(x=>x.id==='levels');assert.ok(levels.directFeatures.includes('audio'));assert.ok(levels.compilerDemand.some(x=>x.id==='tween'&&x.observedCount>0));assert.ok(levels.reachableFiles>=5);assert.ok(levels.features.some(x=>x.reasonSamples.some(w=>w.source==='assets/levels/Level.scene')));
 assert.ok(a.compilerDemand.find(x=>x.id==='audio').requestedBy.includes('dlc'));assert.ok(a.outsideSelectedUnion.includes('renderer-3d'));assert.notEqual(a.pins.layoutFingerprint,b.pins.layoutFingerprint);
});
test('BF1 exact subject mapping avoids treating all animation as tween',()=>{assert.deepEqual(compilerHint('animation','cc.Tween','component').units,['tween']);assert.equal(compilerHint('animation',null,'preserve').kind,'conservative-logical')});
test('BF1 dynamic unknown and source-bound review, stale review and disabled feature block stripping',()=>{
 const u=report('per-bundle',{dynamic:true});assert.ok(u.unknownCount>0);assert.equal(u.discoveryComplete,false);assert.ok(u.bundles.find(b=>b.id==='levels').unknown.some(x=>x.source==='assets/levels/Dynamic.ts'));
 const r=report('per-bundle',{dynamic:true,review:true});assert.ok(r.installedRequired.includes('audio'));assert.ok(!r.bundles.find(b=>b.id==='levels').unknown.some(x=>x.source==='assets/levels/Dynamic.ts'));
 const s=report('per-bundle',{dynamic:true,review:true,stale:true});assert.ok(s.unknownCount>0);
 const c=report('per-bundle',{disable:true});assert.ok(c.conflictCount>0);assert.equal(c.stripAllowed,false);
});
test('BF1 rejects stale request even if resealed, wrong preset and invalid settings revision',()=>{
 const {snapshot,request}=fixture();const a=structuredClone(request);a.addressables.inventory.assets[0].sourceSha256='0'.repeat(64);a.addressables.sourceFingerprint=digest(a.addressables.inventory);assert.throws(()=>discover(snapshot,a,ts),/stale\/duplicate/);
 assert.throws(()=>discover(snapshot,{...request,presetId:'bogus'},ts),/preset/);assert.throws(()=>discover(snapshot,{...request,savedRevision:'0'.repeat(64)},ts),/settings changed/);
});
test('BF1 data-only future preserve retains broad compiler candidates, including already-scoped features',()=>{
 const {snapshot,request}=fixture();snapshot.files.push({path:'settings/feature-future-content.json',bytes:Buffer.from(JSON.stringify({version:1,packages:[{id:'later',assets:['assets/dlc/Dlc.scene'],features:['animation']}]}))});
 const r=discover(snapshot,request,ts);assert.ok(r.futurePackages.some(p=>p.id==='later'&&p.dataOnly));assert.ok(r.installedRequired.includes('animation'));
 assert.ok(r.unscopedCompilerDemand.some(x=>x.feature==='animation'&&x.units.length>1));assert.equal(r.stripAllowed,false);
});
test('BF1 actual CLI deterministic and read-only',()=>{const d=mkdtempSync(join(tmpdir(),'bf1-'));try{const r=runFixture(d,'custom');assert.equal(r.layoutStatus,'checked');assert.equal(r.stripAllowed,false);}finally{rmSync(d,{recursive:true,force:true})}});
