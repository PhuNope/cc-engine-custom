import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {plan} from './ab1-planner.mjs';
const {cases}=JSON.parse(await readFile(new URL('./fixtures/ab1-golden.json',import.meta.url)));
const plans=[];
for(const c of cases)test('AB1 '+c.name,()=>{
 const before=JSON.stringify(c.request);
 if(!c.accept){assert.throws(()=>plan(c.request));assert.equal(JSON.stringify(c.request),before);return;}
 const p=plan(c.request);assert.equal(p.buildQualified,false);assert.equal(p.status,'archive-layout-advisory');
 assert.equal(p.summary.physicalArchives,c.expectedArchives);assert.equal(p.objects.length,c.expectedObjects);
 assert.equal(JSON.stringify(c.request),before,'planner must not mutate captured request');assert.deepEqual(plan(c.request),p);
 if(['per-bundle','pack-all','custom'].includes(c.name))plans.push(p);
});
test('AB1 three physical modes preserve all logical identity and ownership',()=>{
 assert.equal(plans.length,3);const [a,b,c]=plans;
 assert.equal(a.logicalFingerprint,b.logicalFingerprint);assert.equal(b.logicalFingerprint,c.logicalFingerprint);
 assert.deepEqual(a.catalog.assets,b.catalog.assets);assert.deepEqual(b.catalog.assets,c.catalog.assets);
 assert.equal(a.catalog.bundles.filter(x=>x.id.startsWith('ab-shared-')).length,1);
 assert.equal(a.summary.logicalBundles,5);assert.equal(c.archives.find(x=>x.id==='frontend').bundleIds.join(','),'main,ui');
 assert.equal(a.summary.sourceBytes-a.summary.uniquePlannedSourceBytes,6);
 assert.ok(a.catalog.assets.some(x=>x.address==='ui/Việt Nam'));
 assert.deepEqual(a.objects.map(({archiveId,...o})=>o),b.objects.map(({archiveId,...o})=>o));
});
