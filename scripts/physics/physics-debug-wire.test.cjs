'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {stripTypeScriptTypes}=require('node:module');
const load=(name)=>import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(
    fs.readFileSync(path.join(__dirname,'../../cocos/physics-2d/framework',name),'utf8'),{mode:'transform'})).toString('base64'));
const wire=load('physics-debug-wire.ts');
const projection=load('physics-debug-lines.ts');
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'../../docs/contracts/physics-debug-2d-v1.json'),'utf8'));
test('wire fixture matches canonical producer and strips unrelated fields',async()=>{
    const {encodePhysics2DDebugPacket:encode}=await wire;
    const frame=structuredClone(fixture.frame);
    frame.lines[0].nativeHandle=99;
    frame.lines[0].from.secret='not serialized';
    frame.unrelated=true;
    assert.deepEqual(JSON.parse(encode(fixture.session,fixture.sequence,frame)),fixture);
});
test('projection can submit a complete packet and empty frame',async()=>{
    const {encodePhysics2DDebugPacket:encode}=await wire;
    const {buildPhysics2DDebugLineFrame:build}=await projection;
    const frame=build({version:1,units:'game-units',primitives:[{kind:'body-origin',bodyType:'static',position:{x:1,y:2}}]},{maxLines:8192});
    assert.equal(JSON.parse(encode(fixture.session,1,frame)).frame.lines.length,2);
    assert.deepEqual(JSON.parse(encode(fixture.session,2,{version:1,units:'game-units',lines:[]})).frame.lines,[]);
});
test('malformed or over-budget packet fails closed',async()=>{
    const {encodePhysics2DDebugPacket:encode,PHYSICS_DEBUG_WIRE_MAX_LINES:max}=await wire;
    for(const id of ['',fixture.session+'\\n',fixture.session.toUpperCase(),null])
        assert.throws(()=>encode(id,1,fixture.frame),/session/);
    for(const seq of [0,-1,1.5,Infinity,2**32])
        assert.throws(()=>encode(fixture.session,seq,fixture.frame),/sequence/);
    for(const frame of [{...fixture.frame,version:2},{...fixture.frame,units:'meters'},
        {...fixture.frame,lines:Array(max+1).fill(fixture.frame.lines[0])}])
        assert.throws(()=>encode(fixture.session,1,frame),/frame/);
    for(const line of [{...fixture.frame.lines[0],role:'unknown'},
        {...fixture.frame.lines[0],from:{x:NaN,y:0}},
        {...fixture.frame.lines[0],to:{x:1e9+1,y:0}}])
        assert.throws(()=>encode(fixture.session,1,{...fixture.frame,lines:[line]}),/line/);
    const full={...fixture.frame,lines:Array(max).fill(fixture.frame.lines[0])};
    assert.equal(JSON.parse(encode(fixture.session,0xffffffff,full)).frame.lines.length,max);
});
