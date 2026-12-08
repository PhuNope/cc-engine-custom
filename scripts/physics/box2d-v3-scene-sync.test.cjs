'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { stripTypeScriptTypes } = require('node:module');
const source = fs.readFileSync(path.join(__dirname, '../../cocos/physics-2d/box2d-v3/scene-sync.ts'), 'utf8');
const runtime = import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source,{mode:'transform'})).toString('base64'));
const pose = (x,y,angle=0) => ({position:{x,y},angle});
function fixture(){
    const a={},b={}, calls=[];
    const world={supportsSceneControls:true,readBodies: handles=>{calls.push(['read',handles]);return handles.map(()=>pose(5,6,.2));},
        setTransform:(...args)=>calls.push(['write',...args])};
    return {world,a,b,calls};
}
test('scene edits only; solver-authoritative batch readback and detached snapshot',async()=>{
    const {Physics2DSceneSync}=await runtime,{world,a,b,calls}=fixture();
    const sync=new Physics2DSceneSync(world);
    let scene=pose(0,0),written;
    sync.attach(a,{authority:'scene',readPose:()=>scene,writePose:()=>assert.fail('scene authority')});
    sync.attach(b,{authority:'solver',readPose:()=>pose(0,0),writePose:p=>{written=p;}});
    calls.length=0;
    sync.syncSceneToPhysics();assert.deepEqual(calls,[]);
    scene.position.x=32;
    sync.syncSceneToPhysics();sync.syncSceneToPhysics();
    assert.deepEqual(calls,[['write',a,{x:32,y:0},0]]);
    sync.syncPhysicsToScene();assert.deepEqual(calls[1],['read',[b]]);
    assert.deepEqual(written.position,{x:5,y:6});assert.ok(Math.abs(written.angle-.2)<1e-12);assert.ok(Object.isFrozen(written.position));
    sync.detach(b);sync.clear();calls.length=0;sync.syncSceneToPhysics();sync.syncPhysicsToScene();assert.deepEqual(calls,[]);
});
test('scene validation before writes and reentrant synchronization rejected',async()=>{
    const {Physics2DSceneSync}=await runtime,{world,a,b,calls}=fixture();
    assert.throws(()=>new Physics2DSceneSync({...world,supportsSceneControls:false}),/controls/);
    const sync=new Physics2DSceneSync(world);let changed=false;
    sync.attach(a,{authority:'scene',readPose:()=>pose(changed?1:0,0),writePose:()=>{}});
    sync.attach(b,{authority:'scene',readPose:()=>pose(changed?NaN:0,0),writePose:()=>{}});
    changed=true;calls.length=0;assert.throws(()=>sync.syncSceneToPhysics(),/pose/);assert.deepEqual(calls,[]);
    sync.clear();
    sync.attach(a,{authority:'solver',readPose:()=>pose(0,0),writePose:()=>sync.clear()});
    assert.throws(()=>sync.syncPhysicsToScene(),/Reentrant/);
    sync.clear();
});

test('ordered multi-body writeback excludes disabled and scene-authoritative bodies',async()=>{
    const {Physics2DSceneSync}=await runtime;
    const a={},b={},disabled={},ground={},calls=[],writes=[];
    const values=new Map([[a,pose(10,-20,.3)],[b,pose(-40,50,-.6)],[disabled,pose(7,8)],[ground,pose(9,10)]]);
    const sync=new Physics2DSceneSync({supportsSceneControls:true,
        readBodies:handles=>{calls.push(handles.slice());return handles.map(handle=>values.get(handle));},
        setTransform:()=>assert.fail('unexpected write to solver')});
    const attach=(handle,authority)=>sync.attach(handle,{authority,readPose:()=>values.get(handle),
        writePose:value=>writes.push([handle,value])});
    attach(a,'solver');attach(disabled,'solver');attach(ground,'scene');attach(b,'solver');
    sync.setActive(disabled,false);calls.length=0;sync.syncPhysicsToScene();
    assert.deepEqual(calls,[[a,b]]);
    assert.deepEqual(writes.map(([handle,value])=>[handle,value.position]),[[a,{x:10,y:-20}],[b,{x:-40,y:50}]]);
    assert.ok(Math.abs(writes[0][1].angle-.3)<1e-12);
    assert.ok(Math.abs(writes[1][1].angle+.6)<1e-12);
    sync.setActive(disabled,true);sync.detach(a);calls.length=0;writes.length=0;
    sync.syncPhysicsToScene();assert.deepEqual(calls,[[disabled,b]]);
    assert.deepEqual(writes.map(([handle])=>handle),[disabled,b]);
});

test('invalid later batch row or count fails before any scene writeback',async()=>{
    const {Physics2DSceneSync}=await runtime;
    const a={},b={},writes=[];let mode='valid';
    const sync=new Physics2DSceneSync({supportsSceneControls:true,
        readBodies:handles=>mode==='short'?[pose(1,2)]:handles.map(h=>h===b&&mode==='invalid'?pose(NaN,3):pose(1,2)),
        setTransform:()=>{}});
    for(const handle of [a,b])sync.attach(handle,{authority:'solver',readPose:()=>pose(0,0),writePose:p=>writes.push(p)});
    mode='short';assert.throws(()=>sync.syncPhysicsToScene(),/state count/);assert.deepEqual(writes,[]);
    mode='invalid';assert.throws(()=>sync.syncPhysicsToScene(),/pose/);assert.deepEqual(writes,[]);
    mode='valid';sync.syncPhysicsToScene();assert.equal(writes.length,2);
});
