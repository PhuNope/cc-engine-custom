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
