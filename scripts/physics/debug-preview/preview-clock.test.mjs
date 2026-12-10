import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PreviewClock} from './preview-clock.mjs';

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
