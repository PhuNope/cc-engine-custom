'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {stripTypeScriptTypes}=require('node:module');
const url=code=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code,{mode:'transform'})).toString('base64');
const source=p=>fs.readFileSync(path.join(__dirname,'../../cocos/physics-2d',p),'utf8');
const core=url('export class Vec2 {constructor(x=0,y=0){this.x=x;this.y=y;}}');
const dispatcher=import(url(source('box2d-v3/contact-events.ts').replace("from '../../core';",'from '+JSON.stringify(core)+';')));
const scheduler=import(url(source('framework/step-scheduler.ts')));

test('pair ledger deduplicates, handles reverse END, and never delivers unmatched END',async()=>{
    const {Physics2DContactDispatcher}=await dispatcher;
    const log=[];
    const d=new Physics2DContactDispatcher((type,a,b,c)=>log.push(['global',type,c.endReason]));
    const a={},b={};
    const binding=id=>({collider:{emit(type,self,other,c){log.push([id,type,c.endReason]);}},isActive:()=>true,hasListener:()=>true});
    d.bind(a,binding('a'));d.bind(b,binding('b'));
    const begin={a,b,kind:'contactBegin'}, end={a:b,b:a,kind:'contactEnd'};
    d.dispatch([end]);assert.equal(log.length,0);
    d.dispatch([begin,begin]);assert.equal(log.length,3);assert.equal(d.activePairCount,1);
    d.dispatch([end,end]);assert.equal(log.length,6);assert.equal(d.activePairCount,0);
    assert.deepEqual(log.slice(3),[['a','end-contact','native'],['b','end-contact','native'],['global','end-contact','native']]);
});

test('retired shape gets no callback; survivor ends once before new shape begins',async()=>{
    const {Physics2DContactDispatcher}=await dispatcher;
    const log=[];const d=new Physics2DContactDispatcher((type,a,b,c)=>log.push(['global',type,c.endReason]));
    const a={},b={},next={};
    const binding=id=>({collider:{emit(type,self,other,c){log.push([id,type,c.endReason]);}},isActive:()=>true,hasListener:()=>true});
    d.bind(a,binding('a'));d.bind(b,binding('b'));
    d.dispatch([{a,b,kind:'sensorBegin'}]);d.unbind(b);d.bind(next,binding('next'));
    d.dispatch([{a,b:next,kind:'sensorBegin'},{a,b,kind:'sensorEnd'}]);
    assert.deepEqual(log.slice(3),[['a','end-contact','lifecycle'],['global','end-contact','lifecycle'],['a','begin-contact',undefined],['next','begin-contact',undefined],['global','begin-contact',undefined]]);
    assert.equal(d.activePairCount,1);d.clear();assert.equal(d.activePairCount,0);
});

test('listener exceptions do not skip other recipients or replay begin; active pair cap fails explicitly',async()=>{
    const {Physics2DContactDispatcher,Physics2DContactDispatchError}=await dispatcher;
    const log=[];const d=new Physics2DContactDispatcher(()=>log.push('global'),1);
    const a={},b={},c={};
    d.bind(a,{collider:{emit(){log.push('a');throw Error('listener');}},isActive:()=>true,hasListener:()=>true});
    for(const [h,id] of [[b,'b'],[c,'c']])d.bind(h,{collider:{emit(){log.push(id);}},isActive:()=>true,hasListener:()=>true});
    const begin={a,b,kind:'contactBegin'};
    assert.throws(()=>d.dispatch([begin]),e=>e instanceof Physics2DContactDispatchError&&e.errors.length===1);
    assert.deepEqual(log,['a','b','global']);d.dispatch([begin]);assert.equal(log.length,3);
    assert.throws(()=>d.dispatch([{a,b:c,kind:'contactBegin'}]),/capacity exceeded/);
    assert.throws(()=>d.dispatch([]),/unavailable/);d.clear();
});

test('step scope drains all original tasks and syncs after error; newly queued tasks survive',async()=>{
    const {runPhysics2DStepScope,drainPhysics2DTasks,Physics2DStepFailure}=await scheduler;
    const log=[],queue=[];
    const first=Error('solver or post-step listener'),second=Error('task');
    queue.push(()=>{log.push('one');queue.push(()=>log.push('later'));throw second;},()=>log.push('two'));
    assert.throws(()=>runPhysics2DStepScope(()=>{log.push('step');throw first;},
        ()=>drainPhysics2DTasks(queue,f=>f()),()=>log.push('sync')),
    e=>e instanceof Physics2DStepFailure&&e.errors[0]===first&&e.errors[1]===second);
    assert.deepEqual(log,['step','one','two','sync']);assert.equal(queue.length,1);
    runPhysics2DStepScope(()=>log.push('next step'),()=>drainPhysics2DTasks(queue,f=>f()));
    assert.deepEqual(log,['step','one','two','sync','next step','later']);assert.equal(queue.length,0);
});
