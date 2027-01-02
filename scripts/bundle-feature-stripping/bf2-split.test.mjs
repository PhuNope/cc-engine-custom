import test from 'node:test';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';import {createRequire} from 'node:module';
import {inventory} from './bf0-inventory.mjs';import {discover,digest} from './bf1-discovery.mjs';import {fixture} from './bf1-fixture.mjs';
import {planSplit,partitionSources,validatePlan} from './bf2-split.mjs';
const require=createRequire(import.meta.url),ts=require(process.env.COCOS_FEATURE_TYPESCRIPT),root=fileURLToPath(new URL('../../',import.meta.url));
const source=await inventory(root);
const report=(mode,opts)=>{const {snapshot,request}=fixture(mode,opts);return discover(snapshot,request,ts)};
test('BF2 coalesces feature-entry and group cycles, source ownership once, shared dependency order',()=>{
 const f=(path,targets)=>({path,sha256:'a'.repeat(64),bytes:10,edges:targets.map(target=>({kind:'static',target}))});
 const graph=new Map([f('boot',[]),f('a',['x','boot']),f('b',['x']),f('x',['y']),f('y',['x']),f('extra',['boot'])].map(x=>[x.path,x]));
 const p=partitionSources(graph,new Set(['boot']),new Map([['a',['a','extra']],['b',['b']]]));
 assert.equal(new Set(p.chunks.flatMap(c=>c.sources)).size,6);assert.equal(p.chunks.flatMap(c=>c.sources).length,6);
 const x=p.chunks.find(c=>c.sources.includes('x'));assert.ok(x.sources.includes('y'));assert.ok(x.requestedBy.includes('a')&&x.requestedBy.includes('b'));assert.equal(p.owners.get('a'),p.sourceOwners.get('extra'));
 for(const c of p.chunks)for(const d of c.dependencies)assert.ok(p.order.indexOf(d)<p.order.indexOf(c.id));
});
test('BF2 quotient SCC after multi-entry coalescing is merged rather than leaving a cycle',()=>{
 const f=(path,targets)=>({path,sha256:'a'.repeat(64),bytes:10,edges:targets.map(target=>({kind:'static',target}))});
 const graph=new Map([f('boot',[]),f('a',['mid']),f('b',['mid']),f('c',['z']),f('mid',['z']),f('z',[])].map(x=>[x.path,x]));
 const p=partitionSources(graph,new Set(['boot']),new Map([['a',['a','z']],['b',['b']],['c',['c']]]));
 assert.equal(p.coalescedCycles,1);assert.equal(p.sourceOwners.get('a'),p.sourceOwners.get('mid'));assert.equal(p.sourceOwners.get('mid'),p.sourceOwners.get('z'));assert.ok(p.chunks.every(c=>c.dependencies.every(d=>p.order.indexOf(d)<p.order.indexOf(c.id))));
});
test('BF2 actual graph, three modes, startup/source totals/one owner, exact ABI and manifest',()=>{
 const r=planSplit(report('custom'),source.full,root);assert.equal(r.status,'split-source-advisory');assert.equal(r.buildQualified,false);assert.equal(r.lazyEnabled,false);assert.equal(r.modes.length,3);validatePlan(r);
 const [full,clipped,lazy]=r.modes;assert.equal(full.mode,'full-engine');assert.equal(clipped.mode,'project-clipped');assert.equal(lazy.mode,'bundle-lazy');assert.equal(full.sizes.startupSourceBytes,full.sizes.totalSourceBytes);assert.equal(clipped.sizes.startupSourceBytes,clipped.sizes.totalSourceBytes);
 assert.ok(lazy.sizes.startupSourceBytes<lazy.sizes.totalSourceBytes);assert.ok(lazy.sizes.totalSourceBytes<=clipped.sizes.totalSourceBytes);assert.ok(lazy.chunks.length>1);assert.equal(lazy.sizes.compiledStartupBytes,null);assert.equal(lazy.sizes.compiledTotalBytes,null);
 assert.equal(new Set(lazy.chunks.flatMap(x=>x.sources.map(f=>f.path))).size,lazy.chunks.flatMap(x=>x.sources).length);assert.ok(lazy.featureOwners.some(x=>x.id==='audio'&&x.chunkId!=='boot'));assert.ok(lazy.bundles.find(b=>b.id==='dlc').chunks.includes(lazy.featureOwners.find(f=>f.id==='audio').chunkId));
 assert.ok(lazy.chunks.every(c=>c.executableSha256===null&&c.path.endsWith('.mjs')));assert.equal(lazy.abi.registryArtifactSha256,null);
});
test('BF2 logical packing modes produce stable ABI/chunk paths; stale and resealed layouts blocked',()=>{
 const a=planSplit(report('per-bundle'),source.full,root),b=planSplit(report('pack-all'),source.full,root),c=planSplit(report('custom'),source.full,root);
 for(let i=0;i<3;i++){assert.equal(a.modes[i].abi.sourceAbiSha256,b.modes[i].abi.sourceAbiSha256);assert.equal(b.modes[i].abi.sourceAbiSha256,c.modes[i].abi.sourceAbiSha256);assert.deepEqual(a.modes[i].chunks.map(c=>c.path),c.modes[i].chunks.map(c=>c.path));}
 const bad=structuredClone(a);bad.modes[2].chunks[0].executableSha256='a'.repeat(64);delete bad.fingerprint;bad.fingerprint=digest(bad);assert.throws(()=>validatePlan(bad));
 const forged=structuredClone(a);const m=forged.modes[2];m.abi.ownership[0].chunkId='chunk-'+'f'.repeat(20);delete m.manifestSha256;m.manifestSha256=digest(m);delete forged.fingerprint;forged.fingerprint=digest(forged);assert.throws(()=>validatePlan(forged));
 const f=structuredClone(source.full);f.files[0].sha256='b'.repeat(64);assert.throws(()=>planSplit(report('per-bundle'),f,root),/graph/);
});
test('BF2 unknown and conflicts never admit lazy or fall back',()=>{for(const opts of [{dynamic:true},{disable:true}]){const r=planSplit(report('custom',opts),source.full,root);assert.equal(r.status,'review-required');assert.equal(r.modes[2].status,'blocked');assert.equal(r.modes[2].chunks.length,0);assert.equal(r.lazyEnabled,false);validatePlan(r);}});
test('BF2 actual CLI produces source plan without project writes',async()=>{
 const {mkdtempSync,rmSync}=await import('node:fs');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {runSplitFixture}=await import('./bf2-fixture.mjs');
 const tmp=mkdtempSync(join(tmpdir(),'bf2-'));try{const r=runSplitFixture(tmp,'custom');assert.equal(r.status,'split-source-advisory');assert.equal(r.modes[2].buildQualified,false);validatePlan(r);}finally{rmSync(tmp,{recursive:true,force:true});}
});
