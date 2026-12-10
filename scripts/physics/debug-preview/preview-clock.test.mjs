import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PreviewClock,PreviewPlayback} from './preview-clock.mjs';

test('fixed 60 Hz steps retain fractional elapsed time',()=>{
    const clock=new PreviewClock(0);
    const steps=[];
    const step=dt=>steps.push(dt);
    assert.equal(clock.advance(8,step),0);
    assert.equal(clock.advance(17,step),1);
    assert.equal(clock.advance(34,step),1);
    assert.equal(clock.advance(50,step),1);
    assert.deepEqual(steps,[1/60,1/60,1/60]);
    assert.equal(clock.advance(50,step),0);
});

test('stalls discard excess time and cannot produce a backlog',()=>{
    const clock=new PreviewClock(10);
    const steps=[];
    const step=dt=>steps.push(dt);
    assert.equal(clock.advance(10010,step),4);
    assert.equal(clock.advance(10010,step),0);
    assert.equal(clock.advance(10020,step),0);
    assert.equal(clock.advance(10027,step),1);
    assert.equal(steps.length,5);
});

test('invalid clock inputs never step the solver',()=>{
    for(const now of [NaN,Infinity,-1])assert.throws(()=>new PreviewClock(now));
    const clock=new PreviewClock(10);
    for(const now of [9,NaN,Infinity])assert.throws(()=>clock.advance(now,()=>assert.fail('Stepped')));
    assert.equal(clock.advance(27,()=>{}),1);
});


test('pause and resume discard running remainder and paused wall time',()=>{
    const steps=[];
    const playback=new PreviewPlayback(0,dt=>steps.push(dt));
    assert.deepEqual(playback.snapshot(),{state:'running',completedSteps:0});
    assert.equal(playback.tick(20),1);
    assert.deepEqual(playback.apply('pause',25),{state:'paused',completedSteps:1});
    assert.equal(playback.tick(10025),0);
    assert.equal(playback.tick(20025),0);
    assert.deepEqual(playback.apply('resume',30025),{state:'running',completedSteps:1});
    assert.equal(playback.tick(30040),0);
    assert.equal(playback.tick(30042),1);
    assert.deepEqual(steps,[1/60,1/60]);
});

test('single step while paused executes exactly once and stays paused',()=>{
    const steps=[];
    const playback=new PreviewPlayback(0,dt=>steps.push(dt));
    playback.apply('pause',0);
    const first=playback.apply('step',10000);
    assert.deepEqual(first,{state:'paused',completedSteps:1});
    assert.ok(Object.isFrozen(first));
    assert.equal(playback.tick(20000),0);
    assert.deepEqual(playback.apply('step',20000),{state:'paused',completedSteps:2});
    assert.equal(playback.tick(30000),0);
    assert.deepEqual(steps,[1/60,1/60]);
    assert.equal(first.completedSteps,1);
});

test('invalid transitions and timestamps leave playback unchanged',()=>{
    let steps=0;
    const playback=new PreviewPlayback(0,()=>steps++);
    for(const command of ['step','resume','unknown',null])
        assert.throws(()=>playback.apply(command,10),/transition/);
    assert.equal(playback.tick(17),1);
    assert.throws(()=>playback.apply('pause',16),/clock time/);
    assert.deepEqual(playback.snapshot(),{state:'running',completedSteps:1});
    playback.apply('pause',17);
    assert.throws(()=>playback.apply('pause',20),/transition/);
    for(const time of [16,NaN,Infinity]){
        assert.throws(()=>playback.apply('step',time),/clock time/);
        assert.throws(()=>playback.apply('resume',time),/clock time/);
    }
    assert.equal(steps,1);
    assert.deepEqual(playback.snapshot(),{state:'paused',completedSteps:1});
});

test('solver error during single step is terminal and never acknowledged',()=>{
    let calls=0;
    const playback=new PreviewPlayback(0,()=>{calls++;throw Error('solver failed');});
    playback.apply('pause',0);
    assert.throws(()=>playback.apply('step',1000),/solver failed/);
    assert.deepEqual(playback.snapshot(),{state:'failed',completedSteps:0});
    assert.throws(()=>playback.tick(1001),/playback failed/);
    assert.throws(()=>playback.apply('step',1001),/playback failed/);
    assert.throws(()=>playback.apply('resume',1001),/playback failed/);
    assert.equal(calls,1);
});

test('running solver failure prevents further catch-up steps',()=>{
    let calls=0;
    const playback=new PreviewPlayback(0,()=>{if(++calls===2)throw Error('solver failed');});
    assert.throws(()=>playback.tick(10000),/solver failed/);
    assert.deepEqual(playback.snapshot(),{state:'failed',completedSteps:1});
    assert.throws(()=>playback.tick(10001),/playback failed/);
    assert.equal(calls,2);
});
