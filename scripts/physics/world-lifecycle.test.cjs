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

test('world owner executes exactly one external fixed tick and drains mutations FIFO', async () => {
    const { PhysicsWorldOwner } = await runtime;
    const events = [];
    let owner, body;
    owner = new PhysicsWorldOwner({
        createWorld: () => ({ id: 'world' }),
        stepWorld: (world, dt) => {
            events.push(['step', world.id, dt]);
            owner.mutateResource(body, (_, value) => { value.x = 2; events.push('mutate'); });
            owner.destroyResource(body);
            assert.throws(() => owner.close(), /active/);
            assert.throws(() => owner.createResource(() => ({}), () => {}), /not idle/);
        },
        destroyWorld: () => { events.push('world-destroy'); },
    });
    body = owner.createResource(() => ({ x: 1 }), (_, value) => { events.push(['body-destroy', value.x]); });
    owner.stepFixed(0.005);
    assert.throws(() => owner.readResource(body, () => {}), /Stale/);
    owner.close();
    owner.close();
    assert.deepEqual(events, [['step', 'world', 0.005], 'mutate', ['body-destroy', 2], 'world-destroy']);
});

test('world owner rejects foreign handles and releases children before parents and world', async () => {
    const { PhysicsWorldOwner } = await runtime;
    const events = [];
    const port = { createWorld: () => ({}), stepWorld: () => {}, destroyWorld: () => { events.push('world'); } };
    const owner = new PhysicsWorldOwner(port, 3), other = new PhysicsWorldOwner(port);
    const parent = owner.createResource(() => ({}), () => { events.push('parent'); });
    owner.createResource(() => ({}), () => { events.push('child'); });
    const foreign = other.createResource(() => ({}), () => {});
    assert.throws(() => owner.destroyResource(foreign), /foreign/);
    assert.throws(() => owner.readResource({ ...parent }, () => {}), /foreign/);
    owner.close();
    assert.deepEqual(events, ['child', 'parent', 'world']);
    assert.throws(() => owner.stepFixed(0.01), /closed/);
    other.close();
});

test('world owner faults on solver failure, discards queued commands, still cleans up', async () => {
    const { PhysicsWorldOwner } = await runtime;
    const events = [];
    let owner, handle;
    owner = new PhysicsWorldOwner({
        createWorld: () => ({}),
        stepWorld: () => {
            owner.mutateResource(handle, () => { events.push('unexpected'); });
            throw Error('solver failure');
        },
        destroyWorld: () => { events.push('world'); },
    });
    handle = owner.createResource(() => ({}), () => { events.push('resource'); });
    assert.throws(() => owner.stepFixed(0.01), /solver failure/);
    assert.throws(() => owner.stepFixed(0.01), /faulted/);
    owner.close();
    assert.deepEqual(events, ['resource', 'world']);
});

test('world owner attempts remaining teardown after a disposal error', async () => {
    const { PhysicsWorldOwner } = await runtime;
    const events = [];
    const owner = new PhysicsWorldOwner({
        createWorld: () => ({}), stepWorld: () => {},
        destroyWorld: () => { events.push('world'); },
    });
    owner.createResource(() => ({}), () => { events.push('parent'); });
    owner.createResource(() => ({}), () => { events.push('child'); throw Error('dispose failure'); });
    assert.throws(() => owner.close(), /dispose failure/);
    owner.close();
    assert.deepEqual(events, ['child', 'parent', 'world']);
});

test('world owner rejects capacity before allocation and rejects nested resource callback', async () => {
    const { PhysicsWorldOwner } = await runtime;
    const owner = new PhysicsWorldOwner({ createWorld: () => ({}), stepWorld: () => {}, destroyWorld: () => {} }, 1);
    const handle = owner.createResource(() => ({}), () => {});
    assert.throws(() => owner.createResource(() => assert.fail('allocated'), () => {}), /capacity/);
    assert.throws(() => owner.readResource(handle, () => owner.destroyResource(handle)), /unavailable/);
    owner.destroyResource(handle);
    owner.close();
});

test('external step executes one tick without accumulating time', async () => {
    const { PhysicsFixedStep } = await runtime;
    const scheduler = new PhysicsFixedStep(0.01, 3);
    const seen = [];
    scheduler.stepOnce(0.001, dt => { seen.push(dt); });
    scheduler.stepOnce(0.2, dt => { seen.push(dt); });
    assert.deepEqual(seen, [0.001, 0.2]);
    assert.equal(scheduler.advance(0, () => assert.fail()).steps, 0);
});
