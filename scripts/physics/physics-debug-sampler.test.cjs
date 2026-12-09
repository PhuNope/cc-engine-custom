'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {stripTypeScriptTypes}=require('node:module');
const base=path.join(__dirname,'../../cocos/physics-2d/framework');
const source=name=>fs.readFileSync(path.join(base,name),'utf8');
const url=code=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code,{mode:'transform'})).toString('base64');
const lines=url(source('physics-debug-lines.ts'));
const wire=url(source('physics-debug-wire.ts'));
const runtime=import(url(source('physics-debug-sampler.ts')
    .replace("from './physics-debug-lines';",'from '+JSON.stringify(lines)+';')
    .replace("from './physics-debug-wire';",'from '+JSON.stringify(wire)+';')));
const body={kind:'body-origin',bodyType:'dynamic',position:{x:2,y:3}};
const snapshot=(primitives=[body])=>({version:1,units:'game-units',primitives});
function harness(Sampler,options){
    const budgets=[],frames=[];
    const sampler=new Sampler({captureDebugSnapshot:max=>{budgets.push(max);return snapshot();}},
        {send:async frame=>{frames.push(frame);}},options);
    return {sampler,budgets,frames};
}
test('rate gate precedes capture, no catch-up and exact interval boundary',async()=>{
    const {Physics2DDebugSampler:Sampler}=await runtime;
    const {sampler,budgets,frames}=harness(Sampler,{samplesPerSecond:10,maxPrimitives:3,maxLines:2});
    assert.equal(await sampler.tick(0),'sent');
    for(const t of [0,16,32,99.9])assert.equal(await sampler.tick(t),'throttled');
    assert.equal(await sampler.tick(100),'sent');
    assert.equal(await sampler.tick(10000),'sent');
    assert.equal(await sampler.tick(10001),'throttled');
    assert.deepEqual(budgets,[3,3,3]);
    assert.equal(frames.length,3);
    assert.ok(frames.every(f=>f.lines.length===2&&Object.isFrozen(f)&&Object.isFrozen(f.lines)));
});
test('one in-flight send; busy ticks neither capture nor enqueue',async()=>{
    const {Physics2DDebugSampler:Sampler}=await runtime;
    let captures=0,sends=0,complete;
    const sampler=new Sampler({captureDebugSnapshot:()=>{captures++;return snapshot();}},
        {send:()=>{sends++;return new Promise(resolve=>{complete=resolve;});}});
    const first=sampler.tick(0);
    assert.equal(await sampler.tick(100),'busy');
    assert.equal(await sampler.tick(500),'busy');
    assert.equal(captures,1);assert.equal(sends,1);
    complete();assert.equal(await first,'sent');
    assert.equal(sends,1);
    const next=sampler.tick(501);
    assert.equal(captures,2);assert.equal(sends,2);
    complete();assert.equal(await next,'sent');
});
test('failed capture, projection and send consume interval without poisoning sampler',async()=>{
    const {Physics2DDebugSampler:Sampler}=await runtime;
    let mode='capture',captures=0,sends=0;
    const sampler=new Sampler({captureDebugSnapshot:()=>{
        captures++;
        if(mode==='capture')throw Error('capture failure');
        if(mode==='projection')return snapshot([body,body]);
        return snapshot();
    }},{send:async()=>{sends++;if(mode==='send')throw Error('send failure');}},{maxLines:2});
    await assert.rejects(sampler.tick(0),/capture failure/);
    assert.equal(await sampler.tick(99),'throttled');
    mode='projection';await assert.rejects(sampler.tick(100),/line budget exceeded/);
    assert.equal(sends,0);
    mode='send';await assert.rejects(sampler.tick(200),/send failure/);
    assert.equal(await sampler.tick(201),'throttled');
    mode='ok';assert.equal(await sampler.tick(300),'sent');
    assert.equal(captures,4);assert.equal(sends,2);
});
test('stop prevents new capture, in-flight send finishes, empty frame is sent',async()=>{
    const {Physics2DDebugSampler:Sampler}=await runtime;
    let finish,captures=0;
    const sampler=new Sampler({captureDebugSnapshot:()=>{captures++;return snapshot([]);}},
        {send:frame=>{assert.deepEqual(frame.lines,[]);return new Promise(resolve=>{finish=resolve;});}});
    const first=sampler.tick(0);
    sampler.stop();sampler.stop();
    assert.equal(await sampler.tick(100),'stopped');
    finish();assert.equal(await first,'sent');
    assert.equal(await sampler.tick(200),'stopped');assert.equal(captures,1);
});
test('invalid rate, budgets and nonmonotonic time reject before capture',async()=>{
    const {Physics2DDebugSampler:Sampler}=await runtime;
    for(const options of [{samplesPerSecond:0},{samplesPerSecond:31},{samplesPerSecond:1.5},
        {maxPrimitives:8193},{maxLines:8193},{maxLines:0},{maxPrimitives:Infinity}])
        assert.throws(()=>harness(Sampler,options),/sampling/);
    const {sampler,budgets}=harness(Sampler);
    for(const time of [-1,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])
        await assert.rejects(sampler.tick(time),/monotonic/);
    assert.equal(budgets.length,0);
    assert.equal(await sampler.tick(100),'sent');
    await assert.rejects(sampler.tick(99),/monotonic/);
    assert.equal(budgets.length,1);
});
