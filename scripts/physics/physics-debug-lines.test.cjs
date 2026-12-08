'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {stripTypeScriptTypes}=require('node:module');
const source=fs.readFileSync(path.join(__dirname,'../../cocos/physics-2d/framework/physics-debug-lines.ts'),'utf8');
const runtime=import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'transform'})).toString('base64'));
const point=(x,y)=>({x,y});
const snapshot=(...primitives)=>({version:1,units:'game-units',primitives});
const body=(bodyType='dynamic')=>({kind:'body-origin',position:point(10,20),bodyType});
const circle=()=>({kind:'circle',center:point(4,5),radius:2,sensor:true});
const polygon=()=>({kind:'polygon',points:[point(0,0),point(3,0),point(3,2),point(0,2)],sensor:false});
const bounds=()=>({kind:'geometry-aabb',min:point(-1,-2),max:point(3,4)});
const joint=()=>({kind:'joint-link',from:point(0,0),to:point(10,20)});
test('all primitive roles produce closed outlines in world units and detached immutable lines',async()=>{
    const {buildPhysics2DDebugLineFrame:build}=await runtime;
    const s=snapshot(body(),circle(),polygon(),bounds(),joint());
    const f=build(s,{circleSegments:8,maxLines:19,originHalfSize:3});
    assert.equal(f.version,1);assert.equal(f.units,'game-units');assert.equal(f.lines.length,19);
    assert.deepEqual(f.lines[0],{from:point(7,20),to:point(13,20),role:'dynamic-origin'});
    assert.deepEqual(f.lines[1],{from:point(10,17),to:point(10,23),role:'dynamic-origin'});
    const roles=f.lines.map(l=>l.role);
    assert.deepEqual(roles,[...Array(2).fill('dynamic-origin'),...Array(8).fill('sensor-outline'),
        ...Array(4).fill('collider-outline'),...Array(4).fill('geometry-aabb'),'joint-link']);
    for(const [start,end] of [[2,9],[10,13],[14,17]]){
        for(let i=start;i<end;i++)assert.deepEqual(f.lines[i].to,f.lines[i+1].from);
        assert.deepEqual(f.lines[end].to,f.lines[start].from);
    }
    assert.deepEqual(f.lines[2].from,point(6,5));
    assert.deepEqual(f.lines[18],{from:point(0,0),to:point(10,20),role:'joint-link'});
    s.primitives[2].points[0].x=999;s.primitives[1].center.x=999;
    assert.deepEqual(f.lines[10].from,point(0,0));assert.deepEqual(f.lines[2].from,point(6,5));
    assert.ok(Object.isFrozen(f)&&Object.isFrozen(f.lines));
    assert.ok(f.lines.every(l=>Object.isFrozen(l)&&Object.isFrozen(l.from)&&Object.isFrozen(l.to)));
    assert.deepEqual(build(snapshot(body('static'),body('kinematic'))).lines.map(l=>l.role),
        ['static-origin','static-origin','kinematic-origin','kinematic-origin']);
});
test('explicit sink receives one complete replacement including empty; rejects overflow without submission',async()=>{
    const {submitPhysics2DDebugSnapshot:submit}=await runtime;
    const received=[];const sink={replaceFrame:f=>received.push(f)};
    submit(snapshot(body()),sink,{maxLines:2});
    assert.equal(received.length,1);
    assert.throws(()=>submit(snapshot(body(),circle()),sink,{maxLines:2}),/line budget exceeded/);
    assert.equal(received.length,1);
    submit(snapshot(),sink);assert.equal(received.length,2);assert.deepEqual(received[1].lines,[]);
});
test('invalid contracts, nonfinite geometry and expansion bounds fail closed',async()=>{
    const {buildPhysics2DDebugLineFrame:build,submitPhysics2DDebugSnapshot:submit}=await runtime;
    for(const opts of [{maxLines:0},{maxLines:262145},{circleSegments:2},{circleSegments:129},
        {circleSegments:3.5},{originHalfSize:0},{originHalfSize:Infinity}])
        assert.throws(()=>build(snapshot(),opts),/Invalid Physics2D debug/);
    const invalid=[{...snapshot(),version:2},{...snapshot(),units:'meters'},
        snapshot({...body(),bodyType:'animated'}),snapshot({...circle(),radius:0}),
        snapshot({...circle(),sensor:1}),snapshot({...polygon(),points:[point(0,0)]}),
        snapshot({...bounds(),min:point(10,0)}),snapshot({...joint(),to:point(NaN,1)}),
        snapshot({kind:'unknown'})];
    let calls=0;
    for(const s of invalid)assert.throws(()=>submit(s,{replaceFrame:()=>calls++}),/Physics2D debug/);
    assert.equal(calls,0);
    assert.throws(()=>build(snapshot({...polygon(),points:Array(100).fill(point(0,0))}),{maxLines:99}),/budget exceeded/);
    assert.throws(()=>build(snapshot(...Array(65537).fill(joint()))),/Invalid Physics2D debug snapshot/);
});
