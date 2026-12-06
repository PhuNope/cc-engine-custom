'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {stripTypeScriptTypes}=require('node:module');
const source=fs.readFileSync(path.join(__dirname,'../../cocos/physics-shared/world-lifecycle.ts'),'utf8');
const runtime=import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'transform'})).toString('base64'));
test('world handles reject copies, foreign, stale and recycled IDs; close invalidates before disposal',async()=>{
    const {PhysicsHandleTable}=await runtime,a=new PhysicsHandleTable(2),b=new PhysicsHandleTable(2);
    const first=a.create({id:1}),foreign=b.create({id:2});
    assert.throws(()=>a.get(foreign),/Stale or foreign/);
    assert.throws(()=>a.get({...first}),/Stale or foreign/);
    a.destroy(first,v=>{assert.equal(v.id,1);assert.throws(()=>a.get(first));});
    const next=a.create({id:3});
    assert.equal(next.slot,first.slot);assert.equal(next.generation,first.generation+1);
    assert.throws(()=>a.get(first));
    const other=a.create({id:4});
    assert.throws(()=>a.create({}),/capacity/);
    const disposed=[];
    assert.throws(()=>a.close(v=>{disposed.push(v.id);assert.throws(()=>a.get(other));if(v.id===3)throw Error('dispose');}),/dispose/);
    assert.deepEqual(disposed,[3,4]);assert.throws(()=>a.create({}),/closed/);
    a.close(()=>assert.fail('duplicate dispose'));
});
test('failed disposal quarantines slot instead of reusing it',async()=>{
    const {PhysicsHandleTable}=await runtime,t=new PhysicsHandleTable(1),h=t.create({});
    assert.throws(()=>t.destroy(h,()=>{throw Error('native failure');}),/native failure/);
    assert.throws(()=>t.get(h));assert.throws(()=>t.create({}),/capacity/);
});
test('fixed step clamps catch-up, preserves fractional time, pauses and defers mutations',async()=>{
    const {PhysicsFixedStep}=await runtime,s=new PhysicsFixedStep(0.01,3);
    const events=[];
    assert.equal(s.advance(0.005,()=>assert.fail()).steps,0);
    assert.equal(s.advance(0.005,dt=>{events.push(dt);s.mutate(()=>{events.push('after');});}).steps,1);
    assert.deepEqual(events,[0.01,'after']);
    const report=s.advance(1,()=>{});
    assert.equal(report.steps,3);assert.ok(Math.abs(report.droppedSeconds-0.97)<1e-9);
    s.setPaused(true);assert.equal(s.advance(1,()=>assert.fail()).steps,0);
    s.setPaused(false);assert.equal(s.advance(0.01,()=>{}).steps,1);
    s.close();assert.throws(()=>s.advance(0.01,()=>{}),/closed/);
});
test('reentrancy and failure fault scheduler; bounded mutation queue',async()=>{
    const {PhysicsFixedStep}=await runtime,s=new PhysicsFixedStep(0.01,1,1);
    assert.throws(()=>s.advance(0.01,()=>{s.mutate(()=>{});s.mutate(()=>{});}),/queue limit/);
    assert.throws(()=>s.advance(0.01,()=>{}),/faulted/);
    const r=new PhysicsFixedStep();
    assert.throws(()=>r.advance(1,()=>{r.advance(0,()=>{});}),/Reentrant/);
    assert.throws(()=>r.mutate(()=>{}),/faulted/);
});
