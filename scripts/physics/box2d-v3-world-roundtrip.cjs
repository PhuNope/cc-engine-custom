'use strict';
// Shared conformance fixture executed against real Node-API and WASM hosts.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { stripTypeScriptTypes } = require('node:module');
const source = name => fs.readFileSync(path.join(__dirname, '../../cocos', name), 'utf8');
const url = code => 'data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(code, { mode: 'transform' })).toString('base64');
const lifecycle = url(source('physics-shared/world-lifecycle.ts'));
const hostWorld = url(source('physics-2d/box2d-v3/host-world.ts').replace("'../../physics-shared/world-lifecycle'", JSON.stringify(lifecycle)));
const sync = url(source('physics-2d/box2d-v3/scene-sync.ts'));
const ratio = source('physics-2d/framework/physics-types.ts').match(/export const PHYSICS_2D_PTM_RATIO\s*=\s*(\d+);/);
assert.ok(ratio, 'Engine PTM ratio missing');
const enumSource = source('physics-2d/framework/physics-types.ts').match(/export enum ERigidBody2DType\s*\{[\s\S]*?\n\}/);
assert.ok(enumSource, 'Engine body type enum missing');
const rayEnum = source('physics-2d/framework/physics-types.ts').match(/export enum ERaycast2DType\s*\{[\s\S]*?\n\}/);
assert.ok(rayEnum);
const types = url('export const PHYSICS_2D_PTM_RATIO = ' + ratio[1] + ';\n' + enumSource[0] + '\n' + rayEnum[0]);
const ratioSource = () => ratio[1];
const contactCore = url('export class Vec2 {constructor(x=0,y=0){this.x=x;this.y=y;}}');
const contactUrl = url(source('physics-2d/box2d-v3/contact-events.ts').replace("from '../../core';", 'from '+JSON.stringify(contactCore)+';'));
const geometryUrl = url(source('physics-2d/box2d-v3/collider-geometry.ts'));
const debugUrl = url(source('physics-2d/box2d-v3/debug-snapshot.ts')
    .replace("from './collider-geometry';", 'from ' + JSON.stringify(geometryUrl) + ';'));
const worldUrl = url(source('physics-2d/box2d-v3/physics-world.ts')
    .replace("from './debug-snapshot';", 'from ' + JSON.stringify(debugUrl) + ';')
    .replace("import { Vec2 } from '../../core';", 'import { Vec2 } from '+JSON.stringify(contactCore)+';')
    .replace("from '../framework/physics-types';\nimport type { Physics2DBackendPlugin }", 'from ' + JSON.stringify(types) + ';\nimport type { Physics2DBackendPlugin }')
    .replace("import { Box2DHostWorld } from './host-world';", 'import { Box2DHostWorld } from ' + JSON.stringify(hostWorld) + ';')
    .replace("import { Physics2DSceneSync } from './scene-sync';", 'import { Physics2DSceneSync } from ' + JSON.stringify(sync) + ';')
    .replace("import { Physics2DContactDispatcher } from './contact-events';", 'import { Physics2DContactDispatcher } from ' + JSON.stringify(contactUrl) + ';'));
const runtime = import(worldUrl);
const jointBase = url(source('physics-2d/box2d-v3/joint.ts').replace("from '../framework/physics-types';",'from '+JSON.stringify(types)+';'));
const rigid = import(url(source('physics-2d/box2d-v3/rigid-body.ts')
    .replace("from '../framework/physics-types';", 'from ' + JSON.stringify(types) + ';')
    .replace("import { Box2DUnsupportedError } from './physics-world';", 'import { Box2DUnsupportedError } from ' + JSON.stringify(worldUrl) + ';')));
const near = (v,e,t) => assert.ok(Number.isFinite(v) && Math.abs(v-e)<=t, 'Expected '+v+' near '+e);
function scene(x,y,angle=0) {
    return { pose:{position:{x,y},angle}, writes:0,
        readPose(){return this.pose;}, writePose(p){this.pose=p;this.writes++;} };
}

function registerWorldTests(makeHost) {
    test('runtime debug snapshot is bounded, detached and follows native resource lifecycle', async () => {
        const { Box2DPhysicsWorld } = await runtime;
        const world = new Box2DPhysicsWorld(await makeHost(), {capacity:8,solverSubsteps:4});
        const ratio = Number(ratioSource());
        const byKind = (snapshot, kind) => snapshot.primitives.filter(p => p.kind === kind);
        const nearPoint = (actual, expected) => {
            near(actual.x, expected.x, .001);
            near(actual.y, expected.y, .001);
        };
        try {
            const anchor = world.createBody('static', scene(0, 0));
            const body = world.createBody('dynamic', scene(3*ratio, 0));
            const box = world.createBox(anchor, ratio/2, ratio/4, 1);
            const desc = {kind:'circle', center:{x:ratio/4,y:0}, radius:ratio/2,
                density:1, friction:.3, restitution:0, sensor:true};
            const circle = world.createConfiguredShape(body, desc);
            const joint = world.createDistanceJoint(anchor, body, {
                localAnchorA:{x:0,y:0}, localAnchorB:{x:0,y:0},
                length:3*ratio, collideConnected:false,
            });
            desc.center.x = 9*ratio;
            desc.radius = 9*ratio;
            desc.sensor = false;
            for (const invalid of [0,-1,1.5,65537,Infinity,NaN]) {
                assert.throws(() => world.captureDebugSnapshot(invalid), /Invalid Physics2D debug primitive budget/);
            }
            assert.throws(() => world.captureDebugSnapshot(6), /debug primitive budget exceeded/);
            const initial = world.captureDebugSnapshot(7);
            assert.equal(initial.version, 1);
            assert.equal(initial.units, 'game-units');
            assert.equal(initial.primitives.length, 7);
            assert.ok(Object.isFrozen(initial) && Object.isFrozen(initial.primitives));
            assert.ok(initial.primitives.every(Object.isFrozen));
            const [c] = byKind(initial, 'circle');
            const [p] = byKind(initial, 'polygon');
            const [link] = byKind(initial, 'joint-link');
            nearPoint(c.center, {x:3.25*ratio,y:0});
            near(c.radius, ratio/2, .001);
            assert.equal(c.sensor, true);
            assert.ok(Object.isFrozen(c.center) && Object.isFrozen(p.points));
            assert.equal(p.points.length, 4);
            assert.ok(p.points.every(Object.isFrozen));
            assert.equal(byKind(initial, 'geometry-aabb').length, 2);
            nearPoint(link.from, world.readBody(anchor).position);
            nearPoint(link.to, world.readBody(body).position);
            world.teleport(body, {position:{x:4*ratio,y:ratio},angle:Math.PI/2});
            const pose = world.readBody(body);
            const moved = world.captureDebugSnapshot();
            nearPoint(byKind(moved, 'circle')[0].center, {
                x:pose.position.x+Math.cos(pose.angle)*ratio/4,
                y:pose.position.y+Math.sin(pose.angle)*ratio/4,
            });
            nearPoint(c.center, {x:3.25*ratio,y:0});
            world.setBodyControl(body,{property:'enabled',value:false});
            const disabled = world.captureDebugSnapshot(3);
            assert.equal(disabled.primitives.length, 3);
            assert.equal(byKind(disabled, 'circle').length, 0);
            assert.equal(byKind(disabled, 'joint-link').length, 0);
            world.setBodyControl(body,{property:'enabled',value:true});
            assert.equal(world.captureDebugSnapshot(7).primitives.length, 7);
            world.destroyJoint(joint);
            world.destroyShape(circle);
            world.destroyBody(body);
            world.destroyShape(box);
            world.destroyBody(anchor);
            assert.deepEqual(world.captureDebugSnapshot(1).primitives, []);
            assert.equal(initial.primitives.length, 7);
        } finally { world.close(); }
        assert.throws(() => world.captureDebugSnapshot(), /closed/i);
    });

    test('real solver rotation input accuracy and strict ordered scene snapshot parity', async () => {
        const { Box2DPhysicsWorld } = await runtime;
        const world = new Box2DPhysicsWorld(await makeHost(), {capacity:4,solverSubsteps:4});
        // Box2D b2ComputeCosSin uses a deterministic rational approximation.
        // This bound applies to initial/explicit rotations, not integration
        // accuracy or the precision of copying a native snapshot into a scene.
        const maxInputAngleError=.002;
        const error=(actual,expected)=>Math.abs(Math.atan2(Math.sin(actual-expected),Math.cos(actual-expected)));
        const angleNear=(actual,expected,tolerance)=>assert.ok(Number.isFinite(actual)
            &&error(actual,expected)<=tolerance, 'Rotation '+actual+' expected '+expected+' tolerance '+tolerance);
        try {
            const a=scene(96,160,.3),b=scene(-128,224,-.6);
            const first=world.createBody('dynamic',a),second=world.createBody('dynamic',b);
            world.setVelocity(first,{x:32,y:-64});
            world.setVelocity(second,{x:-96,y:32});
            const initial=[world.readBody(first),world.readBody(second)];
            angleNear(initial[0].angle,.3,maxInputAngleError);
            angleNear(initial[1].angle,-.6,maxInputAngleError);
            near(initial[0].velocity.x,32,.001);near(initial[0].velocity.y,-64,.001);
            near(initial[1].velocity.x,-96,.001);near(initial[1].velocity.y,32,.001);
            world.syncPhysicsToScene();
            for(const [port,state] of [[a,initial[0]],[b,initial[1]]]){
                near(port.pose.position.x,state.position.x,1e-6);
                near(port.pose.position.y,state.position.y,1e-6);
                angleNear(port.pose.angle,state.angle,1e-7);
            }
            let maxObserved=0;
            const angles=[.3,-.6];
            for(let i=0;i<=256;i++)angles.push(-Math.PI+2*Math.PI*i/256);
            for(const angle of angles){
                world.teleport(first,{position:{x:96,y:160},angle});
                const state=world.readBody(first);
                angleNear(state.angle,angle,maxInputAngleError);
                maxObserved=Math.max(maxObserved,error(state.angle,angle));
                world.syncPhysicsToScene();
                angleNear(a.pose.angle,state.angle,1e-7);
                angleNear(b.pose.angle,initial[1].angle,1e-7);
                near(a.pose.position.x,96,1e-6);near(a.pose.position.y,160,1e-6);
                near(b.pose.position.x,-128,1e-6);near(b.pose.position.y,224,1e-6);
            }
            console.log('real solver maximum sampled input rotation error (rad): '+maxObserved);
            world.destroyBody(first);world.destroyBody(second);
        }finally{world.close();}
    });

    test('concrete IPhysicsWorld: engine gravity units, scene transforms and child-first lifecycle', async () => {
        const { Box2DPhysicsWorld, Box2DUnsupportedError } = await runtime;
        const host = await makeHost();
        const world = new Box2DPhysicsWorld(host,{capacity:16,solverSubsteps:4});
        const ground=scene(0,-32), falling=scene(0,128), mover=scene(0,256);
        try {
            world.setGravity({x:0,y:-10});
            world.setAllowSleep(false);
            const floor=world.createBody('static',ground);
            const floorShape=world.createBox(floor,320,32,1);
            const body=world.createBody('dynamic',falling);
            const shape=world.createCircle(body,16,1);
            const kinematic=world.createBody('kinematic',mover);
            world.createCircle(kinematic,16,1);
            world.setVelocity(kinematic,{x:32,y:0});
            for(let i=0;i<180;i++){
                world.syncSceneToPhysics();world.step(1/60,10,10);world.syncPhysicsToScene();
                if(i===29)assert.ok(falling.pose.position.y<120);
            }
            near(falling.pose.position.y,16,4.8);
            near(world.readBody(body).velocity.y,0,4.8);
            near(mover.pose.position.x,96,1);
            assert.equal(ground.writes,0);
            ground.pose={position:{x:64,y:-32},angle:.3};
            world.syncSceneToPhysics();
            near(world.readBody(floor).position.x,64,.01);
            near(world.readBody(floor).angle,.3,.01);
            world.teleport(body,{position:{x:128,y:128},angle:Math.PI/2});
            world.syncPhysicsToScene();
            near(falling.pose.position.x,128,.01);near(falling.pose.angle,Math.PI/2,.01);
            assert.throws(()=>world.destroyBody(body),/owns shapes/);
            assert.throws(()=>world.destroyBody({...body}),/foreign/);
            assert.throws(()=>world.raycast({x:0,y:0},{x:1,y:1},0,1),Box2DUnsupportedError);
            assert.throws(()=>{world.debugDrawFlags=1;},Box2DUnsupportedError);
            world.destroyShape(shape);world.destroyBody(body);
            const writes=falling.writes;
            world.syncPhysicsToScene();assert.equal(falling.writes,writes);
            assert.throws(()=>world.readBody(body),/Stale/);
            world.destroyShape(floorShape);world.destroyBody(floor);
        } finally {world.close();}
        world.close();assert.throws(()=>world.step(1/60),/closed/);
    });

    test('real body properties, activation, native motion locks and stable shape ownership', async () => {
        const { Box2DPhysicsWorld } = await runtime;
        const world = new Box2DPhysicsWorld(await makeHost(), {capacity:8,solverSubsteps:4});
        const port=scene(0,128);
        try {
            assert.equal(world.supportsBodyControls,true);
            const body=world.createBody('dynamic',port);
            const shape=world.createCircle(body,16,2);
            const control=(property,value)=>world.setBodyControl(body,{property,value});
            const properties=()=>world.readBodyProperties(body);
            near(properties().mass,Math.PI*.5,.01);
            assert.ok(properties().inertia>0);
            control('gravityScale',0);
            control('linearDamping',.5);
            control('angularDamping',.25);
            control('allowSleep',false);
            control('bullet',true);
            const p=properties();
            near(p.linearDamping,.5,.001);near(p.angularDamping,.25,.001);
            assert.equal(p.gravityScale,0);assert.equal(p.allowSleep,false);assert.equal(p.bullet,true);
            control('angularVelocity',2);near(properties().angularVelocity,2,.001);
            control('fixedRotation',true);
            assert.equal(properties().fixedRotation,true);near(properties().angularVelocity,0,.001);
            assert.throws(()=>control('angularVelocity',1),/dependency/);
            assert.throws(()=>control('linearDamping',-1),/Invalid/);
            assert.throws(()=>control('enabled',1),/boolean/);
            control('fixedRotation',false);
            control('enabled',false);
            assert.equal(properties().enabled,false);
            const writes=port.writes;
            const before=world.readBody(body);
            for(let i=0;i<30;i++){world.syncSceneToPhysics();world.step(1/60);world.syncPhysicsToScene();}
            assert.equal(port.writes,writes);near(world.readBody(body).position.y,before.position.y,.001);
            assert.throws(()=>control('awake',true),/dependency/);
            control('enabled',true);
            assert.equal(properties().enabled,true);
            control('gravityScale',1);
            control('awake',true);
            for(let i=0;i<30;i++){world.step(1/60);world.syncPhysicsToScene();}
            assert.ok(port.writes>writes && port.pose.position.y<120);
            // Shape identity survives activation transitions.
            assert.throws(()=>world.destroyBody(body),/owns shapes/);
            world.destroyShape(shape);world.destroyBody(body);
            assert.throws(()=>world.readBodyProperties(body),/Stale/);
        }finally{world.close();}
    });

    test('real dynamics: SI force/impulse, angular response and local/world queries', async () => {
        const { Box2DPhysicsWorld } = await runtime;
        const world = new Box2DPhysicsWorld(await makeHost(), {capacity:8,solverSubsteps:4});
        const ratio = Number(ratioSource());
        const vector = (x,y) => ({x,y});
        try {
            assert.equal(world.supportsBodyDynamics,true);
            world.setGravity(vector(0,0));
            const body=world.createBody('dynamic',scene(2*ratio,3*ratio,Math.PI/2));
            world.createCircle(body,ratio/2,2);
            const mass=world.readBodyProperties(body).mass;
            const inertia=world.readBodyProperties(body).inertia;
            const query=(kind,input)=>world.queryBodyVector(body,input===undefined?{kind}:{kind,input});
            const nearVec=(v,x,y,t=.02)=>{near(v.x,x,t);near(v.y,y,t);};
            nearVec(query('localCenter'),0,0);
            nearVec(query('worldCenter'),2*ratio,3*ratio);
            nearVec(query('worldVector',vector(ratio,0)),0,ratio);
            nearVec(query('localVector',vector(0,ratio)),ratio,0);
            nearVec(query('worldPoint',vector(ratio,0)),2*ratio,4*ratio);
            nearVec(query('localPoint',vector(2*ratio,4*ratio)),ratio,0);
            const act=(kind,value,point)=>world.applyBodyAction(body,point===undefined?{kind,value,wake:true}:{kind,value,point,wake:true});
            act('impulseAtCenter',vector(mass,0));
            nearVec(world.readBody(body).velocity,ratio,0);
            act('angularImpulse',inertia*2);
            near(world.readBodyProperties(body).angularVelocity,2,.01);
            nearVec(query('worldPointVelocity',vector(3*ratio,3*ratio)),ratio,2*ratio,.05);
            world.setVelocity(body,vector(0,0));
            world.setBodyControl(body,{property:'angularVelocity',value:0});
            act('impulseAtPoint',vector(0,mass),vector(3*ratio,3*ratio));
            nearVec(world.readBody(body).velocity,0,ratio);
            near(world.readBodyProperties(body).angularVelocity,mass/inertia,.05);
            world.setVelocity(body,vector(0,0));
            world.setBodyControl(body,{property:'angularVelocity',value:0});
            act('forceAtCenter',vector(mass*6,0));
            act('torque',inertia*6);
            world.step(1/60);
            near(world.readBody(body).velocity.x,ratio*.1,.1);
            near(world.readBodyProperties(body).angularVelocity,.1,.01);
            world.setVelocity(body,vector(0,0));
            world.setBodyControl(body,{property:'angularVelocity',value:0});
            const center=query('worldCenter');
            act('forceAtPoint',vector(0,mass*6),vector(center.x+ratio,center.y));
            world.step(1/60);
            near(world.readBody(body).velocity.y,ratio*.1,.1);
            near(world.readBodyProperties(body).angularVelocity,mass/inertia*.1,.05);
            assert.throws(()=>act('torque',NaN),/Invalid/);
            assert.throws(()=>query('worldPoint',vector(Infinity,0)),/Invalid/);
            world.setBodyControl(body,{property:'enabled',value:false});
            assert.throws(()=>act('forceAtCenter',vector(1,0)),/dependency/);
            world.setBodyControl(body,{property:'enabled',value:true});
            const floor=world.createBody('static',scene(0,0));
            assert.throws(()=>world.applyBodyAction(floor,{kind:'torque',value:1,wake:true}),/dependency/);
            assert.throws(()=>world.queryBodyVector({...body},{kind:'worldCenter'}),/foreign/);
            nearVec(query('localCenter'),0,0);
        }finally{world.close();}
    });

    test('concrete IRigidBody2D adapter: deferred lifecycle, SI velocity, type switching and Node pose', async () => {
        const { Box2DPhysicsWorld } = await runtime;
        const { Box2DRigidBody } = await rigid;
        const world = new Box2DPhysicsWorld(await makeHost(), {capacity:12,solverSubsteps:4});
        const tasks=[];
        const drain=()=>{while(tasks.length)tasks.shift()();};
        const node={worldPosition:{x:0,y:128,z:7},worldRotation:{x:0,y:0,z:0,w:1},
            setWorldPosition(x,y,z){this.worldPosition={x,y,z};},
            setWorldRotationFromEuler(x,y,z){this.worldRotation={x:0,y:0,z:Math.sin(z*Math.PI/360),w:Math.cos(z*Math.PI/360)};}};
        const component={node,type:2,allowSleep:true,gravityScale:0,linearDamping:0,angularDamping:0,
            fixedRotation:false,bullet:false,awakeOnLoad:true,_getPhysicsInitialVelocity:()=>({linear:{x:2,y:0},angular:0})};
        const body=new Box2DRigidBody(world,task=>tasks.push(task));
        try{
            body.initialize(component);
            assert.equal(body.impl,null);assert.equal(body.getLinearVelocity({x:0,y:0}).x,2);
            body.onEnable();drain();
            const handle=body.impl;assert.ok(handle);assert.equal(body.isActive(),true);
            near(body.getLinearVelocity({x:0,y:0}).x,2,.001);
            const shape=world.createCircle(handle,16,1);
            body.setLinearVelocity({x:1,y:0});
            body.applyLinearImpulseToCenter({x:body.getMass(),y:0},true);
            near(body.getLinearVelocity({x:0,y:0}).x,2,.001);
            world.step(1/60);world.syncPhysicsToScene();
            assert.ok(node.worldPosition.x>0);assert.equal(node.worldPosition.z,7);
            body.onDisable();drain();assert.equal(body.isActive(),false);
            body.setLinearVelocity({x:3,y:0});
            body.onEnable();drain();assert.equal(body.impl,handle);
            near(body.getLinearVelocity({x:0,y:0}).x,3,.001);
            component.type=0;body.setType(0);
            assert.equal(body.getMass(),0);
            node.worldPosition={x:64,y:128,z:7};world.syncSceneToPhysics();
            near(world.readBody(handle).position.x,64,.001);
            component.type=1;body.setType(1);body.setLinearVelocity({x:1,y:0});
            world.step(1/60);world.syncPhysicsToScene();assert.ok(node.worldPosition.x>64);
            component.type=2;body.setType(2);assert.ok(body.getMass()>0);
            component.type=3;assert.throws(()=>body.setType(1),/Animated/);component.type=2;
            world.destroyShape(shape);body.onDestroy();drain();assert.equal(body.impl,null);
            body.onDestroy();drain();
            const abandoned=new Box2DRigidBody(world,task=>tasks.push(task));
            abandoned.initialize(component);abandoned.onEnable();abandoned.onDestroy();drain();assert.equal(abandoned.impl,null);
        }finally{world.close();}
    });

    test('configured colliders: real offset center of mass, material, collision and scaled geometry', async () => {
        const {Box2DPhysicsWorld}=await runtime;
        const {projectPhysics2DCollider,projectPhysics2DWorldGeometry}=await import(url(source('physics-2d/box2d-v3/collider-geometry.ts')));
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:12,solverSubsteps:4});
        const material={density:2,friction:.65,restitution:.3};
        const ratio=Number(ratioSource());
        const project=(geometry,offset,scale)=>projectPhysics2DCollider({geometry,offset,scale,material});
        try{
            assert.equal(world.supportsConfiguredShapes,true);
            world.setGravity({x:0,y:-10});
            const ground=world.createBody('static',scene(0,-ratio));
            const groundShape=world.createConfiguredShape(ground,project({kind:'box',width:20*ratio,height:2*ratio},{x:0,y:0},{x:1,y:1}));
            const body=world.createBody('dynamic',scene(0,4*ratio));
            const desc=project({kind:'circle',radius:ratio/4},{x:ratio/2,y:0},{x:-2,y:3});
            assert.equal(desc.radius,ratio/2);assert.equal(desc.center.x,ratio);
            const shape=world.createConfiguredShape(body,desc);
            near(world.readBodyProperties(body).mass,Math.PI*.5,.01);
            near(world.queryBodyVector(body,{kind:'localCenter'}).x,ratio,.01);
            const read=world.readShapeMaterial(shape);
            near(read.density,2,.001);near(read.friction,.65,.001);near(read.restitution,.3,.001);
            assert.ok(Object.isFrozen(read));
            world.setBodyControl(body,{property:'fixedRotation',value:true});
            for(let i=0;i<240;i++)world.step(1/60);
            near(world.readBody(body).position.y,ratio/2,ratio*.15);
            const box=project({kind:'box',width:ratio,height:2*ratio},{x:ratio/2,y:-ratio/2},{x:2,y:-1});
            const corners=projectPhysics2DWorldGeometry(box,{position:{x:2*ratio,y:3*ratio},angle:Math.PI/2});
            near(corners.center.x,2.5*ratio,.001);near(corners.center.y,4*ratio,.001);
            near(corners.bounds.width,2*ratio,.001);near(corners.bounds.height,2*ratio,.001);
            assert.equal(corners.points.length,4);
            const second=world.createBody('dynamic',scene(10*ratio,4*ratio));
            const boxShape=world.createConfiguredShape(second,box);
            near(world.readBodyProperties(second).mass,8,.01);
            near(world.queryBodyVector(second,{kind:'localCenter'}).x,ratio,.01);
            near(world.queryBodyVector(second,{kind:'localCenter'}).y,-ratio/2,.01);
            assert.throws(()=>world.createConfiguredShape(body,{...desc,restitution:2}),/Invalid/);
            assert.throws(()=>world.createConfiguredShape(body,{...desc,center:{x:100*ratio,y:0}}),/bounds/);
            assert.throws(()=>world.readShapeMaterial(body),/shape/);
            assert.throws(()=>world.readShapeMaterial({...shape}),/foreign/);
            assert.throws(()=>project({kind:'box',width:0,height:ratio},{x:0,y:0},{x:1,y:1}),/positive/);
            const massBefore=world.readBodyProperties(second).mass;
            const massless=world.createConfiguredShape(second,{...box,density:0});
            near(world.readBodyProperties(second).mass,massBefore,.01);
            world.destroyShape(massless);world.destroyShape(boxShape);world.destroyBody(second);
            world.destroyShape(shape);assert.throws(()=>world.readShapeMaterial(shape),/Stale/);
            world.destroyBody(body);world.destroyShape(groundShape);world.destroyBody(ground);
        }finally{world.close();}
    });

    test('concrete box/circle adapters: deferred association, apply, scale, standalone and body-first destroy', async () => {
        const {Box2DPhysicsWorld}=await runtime;
        const {Box2DRigidBody}=await rigid;
        const geometry=url(source('physics-2d/box2d-v3/collider-geometry.ts'));
        const filtering=url(source('physics-2d/box2d-v3/collision-filter.ts'));
        // Only engine value classes are structural fixtures; real adapter and solver run.
        const core=url('export class Vec2 {constructor(x=0,y=0){this.x=x;this.y=y;}} export class Rect {constructor(x=0,y=0,width=0,height=0){Object.assign(this,{x,y,width,height});}}');
        const {Box2DBoxShape,Box2DCircleShape}=await import(url(source('physics-2d/box2d-v3/collider.ts')
            .replace("from '../../core';",'from '+JSON.stringify(core)+';')
            .replace("import { Box2DUnsupportedError } from './physics-world';",'import { Box2DUnsupportedError } from '+JSON.stringify(worldUrl)+';')
            .replace("from './collider-geometry';",'from '+JSON.stringify(geometry)+';')
            .replace("from './collision-filter';",'from '+JSON.stringify(filtering)+';')));
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:16,solverSubsteps:4});
        const tasks=[], schedule=task=>tasks.push(task), drain=()=>{while(tasks.length)tasks.shift()();};
        const node={worldPosition:{x:0,y:128,z:0},worldRotation:{x:0,y:0,z:0,w:1},worldScale:{x:1,y:1},
            setWorldPosition(x,y,z){this.worldPosition={x,y,z};},setWorldRotationFromEuler(){}};
        const component={node,type:2,group:1,allowSleep:true,gravityScale:0,linearDamping:0,angularDamping:0,
            fixedRotation:false,bullet:false,awakeOnLoad:true,enabledContactListener:false,_getPhysicsInitialVelocity:()=>({linear:{x:0,y:0},angular:0})};
        const body=new Box2DRigidBody(world,schedule);
        let parent;
        const make=()=>({node,group:1,sensor:false,density:2,friction:.2,restitution:0,offset:{x:0,y:0}});
        const boxComp={...make(),size:{width:32,height:32}};
        const circleComp={...make(),radius:16,offset:{x:32,y:0}};
        const masks={1:1,2:0,[-2147483648]:-1};
        const maskForGroup=group=>masks[group];
        const box=new Box2DBoxShape(world,schedule,()=>parent,maskForGroup);
        const circle=new Box2DCircleShape(world,schedule,()=>parent,maskForGroup);
        try {
            box.initialize(boxComp);circle.initialize(circleComp);box.onEnable();circle.onEnable();drain();
            assert.equal(box.impl,null);
            parent=body;body.initialize(component);body.onEnable();drain();world.syncSceneToPhysics();
            assert.ok(box.impl&&circle.impl);near(body.getMass(),2+Math.PI*.5,.02);
            const boxIdentity=box.impl, circleIdentity=circle.impl;
            component.group=-2147483648;world.syncSceneToPhysics();
            assert.deepEqual(world.readShapeFilter(box.impl),{categoryBits:0x80000000,maskBits:0xffffffff});
            assert.equal(box.impl,boxIdentity);
            circleComp.group=2;circle.onGroupChanged();drain();
            assert.deepEqual(world.readShapeFilter(circle.impl),{categoryBits:2,maskBits:0});
            assert.equal(circle.impl,circleIdentity);
            masks[2]=1;world.syncSceneToPhysics();
            assert.deepEqual(world.readShapeFilter(circle.impl),{categoryBits:2,maskBits:1});
            component.group=1;circleComp.group=1;world.syncSceneToPhysics();
            const old=box.impl;boxComp.size.width=64;box.apply();drain();
            assert.notEqual(box.impl,old);near(box.worldAABB.width,64,.01);
            assert.throws(()=>world.readShapeMaterial(old),/Stale/);
            const previous=box.impl;boxComp.size.width=0;box.apply();assert.throws(drain,/positive/);assert.equal(box.impl,previous);
            boxComp.size.width=64;box.apply();drain();
            node.worldScale.x=2;world.syncSceneToPhysics();near(box.worldAABB.width,128,.01);near(circle.worldRadius,32,.01);
            near(circle.worldPosition.x,64,.01);
            circle.onDisable();drain();assert.equal(circle.impl,null);
            circle.onEnable();drain();assert.ok(circle.impl);
            body.onDestroy();drain();assert.equal(box.impl,null);assert.equal(circle.impl,null);assert.equal(body.impl,null);
            parent=null;world.syncSceneToPhysics();assert.ok(box.impl&&circle.impl);
            node.worldPosition.y=200;world.syncSceneToPhysics();near(circle.worldPosition.y,200,.01);
            circleComp.sensor=true;assert.throws(()=>world.syncSceneToPhysics(),/sensor/);circleComp.sensor=false;
            const standalone=box.impl;
            boxComp.group=2;world.syncSceneToPhysics();assert.equal(box.impl,standalone);
            assert.deepEqual(world.readShapeFilter(box.impl),{categoryBits:2,maskBits:1});
            boxComp.group=3;assert.throws(()=>world.syncSceneToPhysics(),/one category/);
            boxComp.group=1;world.syncSceneToPhysics();
            box.onDestroy();circle.onDestroy();drain();assert.equal(box.impl,null);assert.equal(circle.impl,null);
            world.syncSceneToPhysics();
        }finally{world.close();}
    });

    test('native collision filtering: mutual masks, runtime changes, high bit and stable handles', async () => {
        const {Box2DPhysicsWorld}=await runtime;
        const {projectPhysics2DCollisionFilter}=await import(url(source('physics-2d/box2d-v3/collision-filter.ts')));
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:8,solverSubsteps:4});
        const ratio=Number(ratioSource());
        try {
            assert.equal(world.supportsShapeFiltering,true);
            world.setGravity({x:0,y:-10});
            const ground=world.createBody('static',scene(0,-ratio));
            const floor=world.createBox(ground,10*ratio,ratio,1);
            const body=world.createBody('dynamic',scene(0,4*ratio));
            const shape=world.createCircle(body,ratio/2,1);
            const high=0x80000000;
            const mask=group=>({2:-2147483648,[-2147483648]:2})[group];
            assert.deepEqual(projectPhysics2DCollisionFilter(1,-2147483648,mask),{categoryBits:high,maskBits:2});
            assert.throws(()=>projectPhysics2DCollisionFilter(2,undefined,()=>undefined),/bits/);
            world.setShapeFilter(floor,{categoryBits:2,maskBits:0});
            world.setShapeFilter(shape,{categoryBits:high,maskBits:2});
            for(let i=0;i<90;i++)world.step(1/60);
            assert.ok(world.readBody(body).position.y<-ratio,'one-sided mask must not collide');
            world.setShapeFilter(floor,{categoryBits:2,maskBits:high});
            world.teleport(body,{position:{x:0,y:4*ratio},angle:0});world.setVelocity(body,{x:0,y:0});
            for(let i=0;i<180;i++)world.step(1/60);
            near(world.readBody(body).position.y,ratio/2,ratio*.15);
            near(world.readBody(body).velocity.y,0,ratio*.15);
            assert.deepEqual(world.readShapeFilter(floor),{categoryBits:2,maskBits:high});
            assert.deepEqual(world.readShapeFilter(shape),{categoryBits:high,maskBits:2});
            world.setShapeFilter(shape,{categoryBits:high,maskBits:0});
            world.setBodyControl(body,{property:'awake',value:true});
            for(let i=0;i<90;i++)world.step(1/60);
            assert.ok(world.readBody(body).position.y<-ratio,'removing mask must remove contact');
            assert.throws(()=>world.setShapeFilter(shape,{categoryBits:3,maskBits:0}),/category/);
            assert.throws(()=>world.setShapeFilter(shape,{categoryBits:high,maskBits:-1}),/mask/);
            assert.throws(()=>world.readShapeFilter(body),/shape/);
            assert.throws(()=>world.readShapeFilter({...shape}),/foreign/);
            world.destroyShape(shape);
            assert.throws(()=>world.readShapeFilter(shape),/Stale/);
        }finally{world.close();}
    });

    test('native sensor and contact snapshots: real overlap, non-solid response, stale identity and tick replacement', async () => {
        const {Box2DPhysicsWorld}=await runtime;
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:16,solverSubsteps:4});
        const ratio=Number(ratioSource());
        const pair=(e,a,b)=>(e.a===a&&e.b===b)||(e.a===b&&e.b===a);
        const seen=[];
        try {
            assert.equal(world.supportsStepEvents,true);
            assert.throws(()=>world.readStepEvents(),/not enabled/);
            world.enableStepEvents(32);
            assert.deepEqual(world.readStepEvents(),[]);
            world.setGravity({x:0,y:0});
            const trigger=world.createBody('static',scene(0,0));
            const sensor=world.createConfiguredShape(trigger,{kind:'box',halfWidth:ratio,halfHeight:ratio,
                center:{x:0,y:0},density:0,friction:0,restitution:0,sensor:true});
            const visitor=world.createBody('dynamic',scene(-3*ratio,0));
            const circle=world.createCircle(visitor,ratio/4,1);
            world.setVelocity(visitor,{x:2*ratio,y:0});
            for(let i=0;i<180;i++){
                world.step(1/60);
                const rows=world.readStepEvents();
                assert.deepEqual(world.readStepEvents(),rows);
                assert.ok(Object.isFrozen(rows));
                seen.push(...rows);
            }
            near(world.readBody(visitor).position.x,3*ratio,.15*ratio);
            near(world.readBody(visitor).velocity.x,2*ratio,.01*ratio);
            assert.equal(seen.filter(e=>e.kind==='sensorBegin'&&e.a===sensor&&e.b===circle).length,1);
            assert.equal(seen.filter(e=>e.kind==='sensorEnd'&&e.a===sensor&&e.b===circle).length,1);
            assert.ok(!seen.some(e=>e.kind.startsWith('contact')&&pair(e,sensor,circle)));
            world.setGravity({x:0,y:-10});
            const ground=world.createBody('static',scene(8*ratio,-ratio));
            const floor=world.createBox(ground,3*ratio,ratio,1);
            world.teleport(visitor,{position:{x:8*ratio,y:3*ratio},angle:0});
            world.setVelocity(visitor,{x:0,y:0});
            let begin;
            for(let i=0;i<180;i++){
                world.step(1/60);
                begin=world.readStepEvents().find(e=>e.kind==='contactBegin'&&pair(e,floor,circle));
                if(begin)break;
            }
            assert.ok(begin,'real contact begin required');
            assert.ok(Object.isFrozen(begin));
            const manifold=begin.manifold;
            assert.ok(manifold,'native contact begin manifold required');
            assert.equal(manifold.points.length,1);
            assert.equal(manifold.separations.length,1);
            near(manifold.normal.x,0,.01);
            near(manifold.normal.y,begin.a===floor?1:-1,.01);
            near(manifold.points[0].x,8*ratio,.1*ratio);
            near(manifold.points[0].y,0,.3*ratio);
            assert.ok(Number.isFinite(manifold.separations[0]));
            assert.ok(Object.isFrozen(manifold)&&Object.isFrozen(manifold.points)&&Object.isFrozen(manifold.points[0]));
            assert.ok(seen.every(e=>e.manifold===undefined),'sensors have no contact manifold');
            const {Physics2DContactSnapshot}=await import(contactUrl);
            const contact=new Physics2DContactSnapshot({}, {}, begin.kind, manifold);
            assert.equal(contact.hasWorldManifold,true);
            const copy=contact.getWorldManifold();
            assert.deepEqual({x:copy.normal.x,y:copy.normal.y},manifold.normal);
            copy.points[0].x=999;copy.separations[0]=999;copy.normal.y=999;
            near(contact.getWorldManifold().points[0].x,8*ratio,.1*ratio);
            near(contact.getWorldManifold().normal.y,begin.a===floor?1:-1,.01);
            assert.throws(()=>contact.getManifold(),/Unsupported/);
            world.destroyShape(circle);
            assert.ok(!world.readStepEvents().some(e=>e.a===circle||e.b===circle));
            const replacement=world.createCircle(visitor,ratio/4,1);
            assert.notEqual(replacement,circle);
            assert.ok(!world.readStepEvents().some(e=>e.a===replacement||e.b===replacement));
            world.step(1/60);
            assert.ok(!world.readStepEvents().some(e=>e.a===circle||e.b===circle));
        }finally{world.close();}
    });

    test('box-on-box native manifold has two points, detached from later ticks', async () => {
        const {Box2DPhysicsWorld}=await runtime;
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:8,solverSubsteps:4});
        const ratio=Number(ratioSource());
        try {
            world.enableStepEvents(32);
            world.setGravity({x:0,y:-10});
            const ground=world.createBody('static',scene(0,-ratio));
            const floor=world.createBox(ground,5*ratio,ratio,1);
            const body=world.createBody('dynamic',scene(0,2*ratio));
            const box=world.createBox(body,ratio/2,ratio/2,1);
            world.setBodyControl(body,{property:'fixedRotation',value:true});
            let begin;
            for(let i=0;i<180&&!begin;i++){
                world.step(1/60);
                begin=world.readStepEvents().find(e=>e.kind==='contactBegin'&&((e.a===floor&&e.b===box)||(e.a===box&&e.b===floor)));
            }
            assert.ok(begin?.manifold);
            const m=begin.manifold;
            assert.equal(m.points.length,2);
            near(m.normal.y,begin.a===floor?1:-1,.01);
            const xs=m.points.map(p=>p.x).sort((a,b)=>a-b);
            near(xs[0],-ratio/2,.15*ratio);near(xs[1],ratio/2,.15*ratio);
            for(const p of m.points)near(p.y,0,.3*ratio);
            const before=JSON.stringify(m);
            world.teleport(body,{position:{x:0,y:4*ratio},angle:0});
            world.step(1/60);
            assert.ok(world.readStepEvents().every(e=>e.kind!=='contactEnd'||e.manifold===undefined));
            assert.equal(JSON.stringify(m),before);
        }finally{world.close();}
    });

    test('native event capacity overflow rejects entire snapshot', async () => {
        const {Box2DPhysicsWorld}=await runtime;
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:12,solverSubsteps:4});
        const ratio=Number(ratioSource());
        try {
            world.enableStepEvents(1);world.setGravity({x:0,y:0});
            const trigger=world.createBody('static',scene(0,0));
            world.createConfiguredShape(trigger,{kind:'box',halfWidth:2*ratio,halfHeight:2*ratio,
                center:{x:0,y:0},density:0,friction:0,restitution:0,sensor:true});
            for(const x of [-ratio,ratio]){
                const body=world.createBody('dynamic',scene(x,0));
                world.createCircle(body,ratio/4,1);
            }
            world.step(1/60);
            assert.throws(()=>world.readStepEvents(),/readStepEvents/);
        }finally{world.close();}
    });

    test('component event dispatch per tick, listener gating, sensor toggles and callback teardown', async () => {
        const {Box2DPhysicsWorld}=await runtime;
        const {Box2DRigidBody}=await rigid;
        const geometry=url(source('physics-2d/box2d-v3/collider-geometry.ts'));
        const filtering=url(source('physics-2d/box2d-v3/collision-filter.ts'));
        const core=url('export class Vec2 {constructor(x=0,y=0){this.x=x;this.y=y;}} export class Rect {constructor(x=0,y=0,width=0,height=0){Object.assign(this,{x,y,width,height});}}');
        const {Box2DBoxShape,Box2DCircleShape}=await import(url(source('physics-2d/box2d-v3/collider.ts')
            .replace("from '../../core';",'from '+JSON.stringify(core)+';')
            .replace("import { Box2DUnsupportedError } from './physics-world';",'import { Box2DUnsupportedError } from '+JSON.stringify(worldUrl)+';')
            .replace("from './collider-geometry';",'from '+JSON.stringify(geometry)+';')
            .replace("from './collision-filter';",'from '+JSON.stringify(filtering)+';')));
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:16,solverSubsteps:4});
        const tasks=[], schedule=task=>tasks.push(task), drain=()=>{while(tasks.length)tasks.shift()();};
        const ratio=Number(ratioSource());
        const node=x=>({worldPosition:{x,y:0,z:0},worldRotation:{x:0,y:0,z:0,w:1},worldScale:{x:1,y:1},
            setWorldPosition(x,y,z){this.worldPosition={x,y,z};},setWorldRotationFromEuler(){}});
        const records=[], global=[];
        const triggerNode=node(0), visitorNode=node(-3*ratio);
        const rigidComp=(n,type,listen)=>({node:n,type,group:1,allowSleep:true,gravityScale:0,linearDamping:0,angularDamping:0,
            fixedRotation:false,bullet:false,awakeOnLoad:true,enabledContactListener:listen,_getPhysicsInitialVelocity:()=>({linear:{x:0,y:0},angular:0})});
        const aBody=new Box2DRigidBody(world,schedule), bBody=new Box2DRigidBody(world,schedule);
        const aRigid=rigidComp(triggerNode,0,true), bRigid=rigidComp(visitorNode,2,false);
        const make=(n,sensor)=>({node:n,group:1,sensor,density:sensor?0:1,friction:0,restitution:0,offset:{x:0,y:0},
            emit(type,self,other,contact){records.push({type,self,other,contact});}});
        const aComp={...make(triggerNode,true),size:{width:2*ratio,height:2*ratio}};
        const bComp={...make(visitorNode,false),radius:ratio/4};
        const a=new Box2DBoxShape(world,schedule,()=>aBody,()=>1);
        const b=new Box2DCircleShape(world,schedule,()=>bBody,()=>1);
        try {
            world.enableComponentEvents((...args)=>global.push(args),32);
            aBody.initialize(aRigid);bBody.initialize(bRigid);aBody.onEnable();bBody.onEnable();drain();
            a.initialize(aComp);b.initialize(bComp);a.onEnable();b.onEnable();drain();
            world.setGravity({x:0,y:0});bBody.setLinearVelocity({x:2,y:0});
            for(let i=0;i<180;i++)world.step(1/60);
            assert.deepEqual(records.map(e=>e.type),['begin-contact','end-contact']);
            assert.equal(global.length,2);
            assert.ok(records.every(e=>e.self===aComp&&e.other===bComp));
            assert.equal(records[0].contact.kind,'sensorBegin');
            assert.equal(records[0].contact.isTouching(),true);
            assert.equal(records[1].contact.isTouching(),false);
            assert.throws(()=>records[0].contact.getWorldManifold(),/Unsupported/);
            assert.throws(()=>{records[0].contact.disabled=true;},/Unsupported/);
            const original=a.impl;
            aComp.sensor=false;world.syncSceneToPhysics();assert.notEqual(a.impl,original);
            aComp.sensor=true;world.syncSceneToPhysics();
            bRigid.enabledContactListener=true;
            const prior=records.length, priorGlobal=global.length;
            aComp.emit=(type,self,other,contact)=>{
                records.push({type,self,other,contact});
                assert.throws(()=>world.step(1/60),/contact dispatch/);
                assert.throws(()=>world.close(),/active/);
                b.onDestroy(); // lifecycle is queued; logical binding immediately inactive
            };
            world.teleport(bBody.impl,{position:{x:-3*ratio,y:0},angle:0});bBody.setLinearVelocity({x:2,y:0});
            for(let i=0;i<120 && records.length===prior;i++)world.step(1/60);
            assert.equal(records.length,prior+1);
            assert.equal(global.length,priorGlobal,'stale counterpart suppresses later emissions');
            drain();assert.equal(b.impl,null);
            // A received BEGIN, B and global did not. Only surviving A gets
            // lifecycle END, with no fake manifold or duplicate native END.
            world.step(1/60);
            assert.equal(records.length,prior+2);
            assert.equal(records[prior+1].type,'end-contact');
            assert.equal(records[prior+1].contact.endReason,'lifecycle');
            assert.equal(global.length,priorGlobal);
            world.step(1/60);assert.equal(records.length,prior+2);
            a.onDestroy();aBody.onDestroy();bBody.onDestroy();drain();
        }finally{world.close();}
    });

    test('real native pair lifecycle: body disable, rebuild, listener failure and recovery', async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:12,solverSubsteps:4});
        const ratio=Number(ratioSource());
        const events=[], global=[];
        const a={emit(type,self,other,contact){events.push(['a',type,contact.endReason]);}};
        const b={emit(type,self,other,contact){events.push(['b',type,contact.endReason]);}};
        const bind=(shape,collider)=>world.bindColliderEvents(shape,{collider,isActive:()=>true,hasListener:()=>true});
        try{
            world.enableComponentEvents((type,a,b,c)=>global.push([type,c.endReason]),32);
            world.setGravity({x:0,y:0});
            const ground=world.createBody('static',scene(0,0));
            const sensor=world.createConfiguredShape(ground,{kind:'box',halfWidth:ratio,halfHeight:ratio,center:{x:0,y:0},density:0,friction:0,restitution:0,sensor:true});
            const body=world.createBody('dynamic',scene(0,0));
            let shape=world.createCircle(body,ratio/4,1);
            bind(sensor,a);bind(shape,b);
            const original=a.emit;
            a.emit=(...args)=>{original(...args);throw new Error('gameplay failure');};
            assert.throws(()=>world.step(1/60),/contact dispatch failed/);
            assert.deepEqual(events.map(e=>e.slice(0,2)),[['a','begin-contact'],['b','begin-contact']]);
            assert.equal(global.length,1);
            a.emit=original;
            world.step(1/60);assert.equal(events.length,2);
            world.setBodyControl(body,{property:'enabled',value:false});
            world.step(1/60);
            assert.deepEqual(events[2],['a','end-contact','lifecycle']);
            assert.equal(events.length,3);assert.deepEqual(global[1],['end-contact','lifecycle']);
            world.setBodyControl(body,{property:'enabled',value:true});
            world.step(1/60);
            assert.equal(events.length,5);
            world.destroyShape(shape);shape=world.createCircle(body,ratio/4,1);bind(shape,b);
            world.step(1/60);
            assert.deepEqual(events[5],['a','end-contact','lifecycle']);
            assert.deepEqual(events.slice(6).map(e=>e.slice(0,2)),[['a','begin-contact'],['b','begin-contact']]);
            world.step(1/60);assert.equal(events.length,8);
        }finally{world.close();}
    });

    test('native queries: category-only mask, sensors, disabled bodies, component projection', async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const {ERaycast2DType: R}=await import(types);
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:12,solverSubsteps:4});
        const ratio=Number(ratioSource()), v=(x,y)=>({x:x*ratio,y:y*ratio});
        const a={},b={},c={};
        const bind=(shape,collider)=>world.bindColliderEvents(shape,{collider,isActive:()=>true,hasListener:()=>false});
        try{
            assert.equal(world.supportsQueries,true);
            world.enableComponentEvents(()=>{},32);
            const bodyA=world.createBody('static',scene(2*ratio,0));
            const shapeA=world.createCircle(bodyA,ratio/2,1);bind(shapeA,a);
            world.setShapeFilter(shapeA,{categoryBits:2,maskBits:0});
            const bodyB=world.createBody('static',scene(4*ratio,0));
            const shapeB=world.createConfiguredShape(bodyB,{kind:'box',halfWidth:ratio/2,halfHeight:ratio/2,
                center:v(0,0),density:0,friction:0,restitution:0,sensor:true});bind(shapeB,b);
            world.setShapeFilter(shapeB,{categoryBits:0x80000000,maskBits:0});
            const bodyC=world.createBody('dynamic',scene(6*ratio,0));
            const shapeC=world.createCircle(bodyC,ratio/2,1);bind(shapeC,c);
            const ray={kind:'ray',from:v(0,0),to:v(8,0)};
            const hits=world.queryShapes(ray);
            assert.deepEqual(hits.map(h=>h.shape),[shapeA,shapeB,shapeC]);
            near(hits[0].fraction,1.5/8,.001);near(hits[0].point.x,1.5*ratio,.01);
            near(hits[0].normal.x,-1,.001);assert.ok(Object.isFrozen(hits)&&Object.isFrozen(hits[0].point));
            assert.deepEqual(world.queryShapes(ray,-2147483648).map(h=>h.shape),[shapeB]);
            assert.deepEqual(world.queryShapes(ray,0),[]);
            assert.deepEqual(world.queryShapes({...ray,from:v(2,0)}).map(h=>h.shape),[shapeB,shapeC]);
            assert.deepEqual(world.queryShapes({...ray,to:v(0,0)}),[]);
            for(const type of [R.Closest,R.Any])assert.deepEqual(world.raycast(v(0,0),v(8,0),type,0xffffffff).map(h=>h.collider),[a]);
            assert.deepEqual(world.raycast(v(0,0),v(8,0),R.AllClosest,0xffffffff).map(h=>h.collider),[a,b,c]);
            assert.deepEqual(world.raycast(v(0,0),v(8,0),R.All,2).map(h=>h.collider),[a]);
            assert.equal(world.raycast(v(0,0),v(8,0),R.Closest,2)[0].fixtureIndex,0);
            assert.deepEqual(world.testPoint(v(2,0)),[a]);
            assert.deepEqual(world.testPoint(v(2.49,.49)),[]);
            assert.deepEqual(world.testPoint(v(4,0)),[b]);
            assert.deepEqual(world.testAABB({xMin:ratio,yMin:-ratio,xMax:5*ratio,yMax:ratio}),[a,b]);
            world.setBodyControl(bodyC,{property:'enabled',value:false});
            assert.deepEqual(world.queryShapes(ray).map(h=>h.shape),[shapeA,shapeB]);
            world.destroyShape(shapeA);
            assert.deepEqual(world.testPoint(v(2,0)),[]);
            assert.deepEqual(world.queryShapes(ray).map(h=>h.shape),[shapeB]);
            assert.throws(()=>world.queryShapes({kind:'aabb',min:v(1,1),max:v(0,0)}),/bounds/);
            assert.throws(()=>world.queryShapes(ray,0x100000000),/mask/);
            world.setBodyControl(bodyC,{property:'enabled',value:true});
            assert.throws(()=>world.queryShapes(ray,0xffffffff,1),/queryShapes/);
        }finally{world.close();}
    });

    test('query index refresh after transform, step, category, and reused slot', async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:128,solverSubsteps:4});
        const ratio=Number(ratioSource()), v=(x,y)=>({x:x*ratio,y:y*ratio});
        const point=(x,y,mask=0xffffffff)=>world.queryShapes({kind:'point',point:v(x,y)},mask).map(h=>h.shape);
        try{
            world.setGravity({x:0,y:0});
            const body=world.createBody('dynamic',scene(0,0));
            const shape=world.createCircle(body,ratio/2,1);
            world.setShapeFilter(shape,{categoryBits:2,maskBits:0});
            assert.deepEqual(point(0,0),[shape]);assert.deepEqual(point(0,0),[shape]);
            world.teleport(body,{position:v(4,0),angle:0});
            assert.deepEqual(point(0,0),[]);assert.deepEqual(point(4,0),[shape]);
            world.setVelocity(body,v(6,0));
            for(let i=0;i<10;i++)world.step(1/60);
            assert.deepEqual(point(5,0),[shape]);assert.deepEqual(point(4,0),[]);
            world.setShapeFilter(shape,{categoryBits:0x80000000,maskBits:0});
            assert.deepEqual(point(5,0,2),[]);assert.deepEqual(point(5,0,-2147483648),[shape]);
            world.setBodyControl(body,{property:'enabled',value:false});assert.deepEqual(point(5,0),[]);
            world.setBodyControl(body,{property:'enabled',value:true});assert.deepEqual(point(5,0),[shape]);
            world.destroyShape(shape);
            const next=world.createCircle(body,ratio/2,1);
            assert.deepEqual(point(5,0),[next]);assert.notEqual(next,shape);
            world.destroyShape(next);assert.deepEqual(point(5,0),[]);
        }finally{world.close();}
    });

    test('distance joint transport and dual-parent world ownership', async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:8,solverSubsteps:4});
        const ratio=Number(ratioSource());
        const desc={localAnchorA:{x:0,y:-ratio/2},localAnchorB:{x:0,y:ratio/2},length:2*ratio,collideConnected:false};
        try{
            assert.equal(world.supportsDistanceJoints,true);
            const a=world.createBody('static',scene(0,0));
            const b=world.createBody('dynamic',scene(0,-3*ratio));
            const c=world.createBody('static',scene(10*ratio,0));
            const shape=world.createCircle(b,ratio/4,1);
            world.setBodyControl(b,{property:'fixedRotation',value:true});
            assert.throws(()=>world.createDistanceJoint(a,a,desc),/distinct/);
            assert.throws(()=>world.createDistanceJoint(a,c,desc),/dependency/);
            assert.throws(()=>world.createDistanceJoint(a,b,{...desc,length:0}),/length/);
            assert.throws(()=>world.createDistanceJoint(a,b,{...desc,collideConnected:1}),/collideConnected/);
            world.setBodyControl(b,{property:'enabled',value:false});
            assert.throws(()=>world.createDistanceJoint(a,b,desc),/dependency/);
            world.setBodyControl(b,{property:'enabled',value:true});
            const joint=world.createDistanceJoint(a,b,desc);
            assert.throws(()=>world.destroyBody(a),/owns joints/);
            assert.throws(()=>world.destroyBody(b),/owns shapes/);
            assert.throws(()=>world.destroyShape(joint),/shape/);
            assert.throws(()=>world.readDistanceJoint(shape),/joint/);
            world.setGravity({x:0,y:-10});
            for(let i=0;i<180;i++)world.step(1/60);
            const state=world.readDistanceJoint(joint);
            assert.ok(Object.isFrozen(state));
            near(state.restLength,2*ratio,.001*ratio);
            near(state.currentLength,2*ratio,.08*ratio);
            near(world.readBody(b).position.y,-3*ratio,.1*ratio);
            assert.throws(()=>world.setDistanceJointLength(joint,-1),/length/);
            world.setDistanceJointLength(joint,ratio);
            for(let i=0;i<180;i++)world.step(1/60);
            near(world.readDistanceJoint(joint).currentLength,ratio,.08*ratio);
            near(world.readBody(b).position.y,-2*ratio,.1*ratio);
            world.destroyShape(shape);
            assert.throws(()=>world.destroyBody(b),/owns joints/);
            world.destroyJoint(joint);
            assert.throws(()=>world.readDistanceJoint(joint),/Stale/);
            const next=world.createDistanceJoint(a,b,desc);
            assert.notEqual(joint,next);
            assert.throws(()=>world.destroyJoint({...next}),/foreign/);
            world.destroyJoint(next);
            world.destroyBody(a);world.destroyBody(b);world.destroyBody(c);
            // Reverse-registration close must release a live joint before both parents.
            const d=world.createBody('static',scene(0,0));
            const e=world.createBody('dynamic',scene(0,-3*ratio));
            world.createDistanceJoint(d,e,desc);
        }finally{world.close();}
    });

    test('distance joint capabilities optional for custom hosts', async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const host=await makeHost();
        // Preserve prototype methods and receiver for WASM hosts.
        const limited={};
        for(const name of ['abiVersion','createWorld','destroyWorld','step','createBody','createCircle','createBox',
            'destroyBody','destroyShape','setVelocity','readBodies','setGravity','setAllowSleep','setTransform']){
            limited[name]=host[name].bind(host);
        }
        const world=new Box2DPhysicsWorld(limited,{capacity:4,solverSubsteps:4});
        try{
            assert.equal(world.supportsDistanceJoints,false);
            const a=world.createBody('static',scene(0,0));
            const b=world.createBody('dynamic',scene(0,32));
            assert.throws(()=>world.createDistanceJoint(a,b,{localAnchorA:{x:0,y:0},localAnchorB:{x:0,y:0},
                length:32,collideConnected:false}),/does not support distance joints/);
            world.destroyBody(a);world.destroyBody(b);
        }finally{world.close();}
    });

    test('Cocos DistanceJoint2D rope semantics and shared endpoint lifecycle', async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const {Box2DRigidBody}=await rigid;
        const {Box2DDistanceJoint}=await import(url(source('physics-2d/box2d-v3/distance-joint.ts')
            .replaceAll("from './joint';",'from '+JSON.stringify(jointBase)+';')));
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:16,solverSubsteps:4});
        const ratio=Number(ratioSource());
        const tasks=[],schedule=task=>tasks.push(task),drain=()=>{while(tasks.length)tasks.shift()();};
        const node=(x,y)=>({worldPosition:{x,y,z:0},worldRotation:{x:0,y:0,z:0,w:1},
            setWorldPosition(x,y,z){this.worldPosition={x,y,z};},setWorldRotationFromEuler(){}});
        const bodyComp=(n,type)=>({node:n,type,group:1,allowSleep:true,gravityScale:1,linearDamping:0,angularDamping:0,
            fixedRotation:true,bullet:false,awakeOnLoad:true,enabledContactListener:false,
            _getPhysicsInitialVelocity:()=>({linear:{x:0,y:0},angular:0})});
        const a=new Box2DRigidBody(world,schedule),b=new Box2DRigidBody(world,schedule);
        const ac=bodyComp(node(0,0),0),bc=bodyComp(node(0,-ratio),2);
        let endpointB=b;
        const comp={anchor:{x:0,y:0},connectedAnchor:{x:0,y:0},maxLength:3*ratio,collideConnected:false};
        const joint=new Box2DDistanceJoint(world,schedule,()=>[a,endpointB]);
        try {
            assert.equal(world.supportsRopeJoints,true);
            joint.initialize(comp);joint.onEnable();drain();assert.equal(joint.impl,null);
            a.initialize(ac);b.initialize(bc);a.onEnable();b.onEnable();drain();
            const shape=world.createCircle(b.impl,ratio/4,1);
            world.setGravity({x:0,y:0});
            world.syncSceneToPhysics();assert.ok(joint.impl);
            const handle=joint.impl;
            for(let i=0;i<60;i++)world.step(1/60);
            near(world.readDistanceJoint(handle).currentLength,ratio,.02*ratio); // slack: not pushed outward
            world.setGravity({x:0,y:-10});
            world.setBodyControl(b.impl,{property:'awake',value:true});
            for(let i=0;i<180;i++)world.step(1/60);
            near(world.readDistanceJoint(handle).currentLength,3*ratio,.1*ratio);
            joint.setMaxLength(2*ratio);drain();assert.equal(joint.impl,handle);
            for(let i=0;i<180;i++)world.step(1/60);
            near(world.readDistanceJoint(handle).restLength,2*ratio,.001*ratio);
            near(world.readDistanceJoint(handle).currentLength,2*ratio,.1*ratio);
            b.onDisable();drain();assert.equal(joint.impl,null);
            assert.throws(()=>world.readDistanceJoint(handle),/Stale/);
            b.onEnable();drain();world.syncSceneToPhysics();assert.ok(joint.impl);
            const recreated=joint.impl;assert.notEqual(recreated,handle);
            comp.maxLength=4*ratio;joint.apply();drain();
            assert.notEqual(joint.impl,recreated);
            near(world.readDistanceJoint(joint.impl).restLength,4*ratio,.001*ratio);
            joint.onDisable();drain();assert.equal(joint.impl,null);
            joint.onEnable();drain();assert.ok(joint.impl);
            world.destroyShape(shape);
            b.onDestroy();drain();assert.equal(b.impl,null);assert.equal(joint.impl,null);
            world.syncSceneToPhysics();assert.equal(joint.impl,null);
            joint.onDestroy();a.onDestroy();drain();
        }finally{world.close();}
    });

    test('world-origin rope anchor is released with component and owning body', async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const {Box2DRigidBody}=await rigid;
        const {Box2DDistanceJoint}=await import(url(source('physics-2d/box2d-v3/distance-joint.ts')
            .replaceAll("from './joint';",'from '+JSON.stringify(jointBase)+';')));
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:3,solverSubsteps:4});
        const ratio=Number(ratioSource()),tasks=[],schedule=task=>tasks.push(task),drain=()=>{while(tasks.length)tasks.shift()();};
        const node={worldPosition:{x:0,y:-ratio,z:0},worldRotation:{x:0,y:0,z:0,w:1},
            setWorldPosition(){},setWorldRotationFromEuler(){}};
        const body=new Box2DRigidBody(world,schedule);
        const comp={node,type:2,group:1,allowSleep:true,gravityScale:0,linearDamping:0,angularDamping:0,
            fixedRotation:false,bullet:false,awakeOnLoad:true,enabledContactListener:false,
            _getPhysicsInitialVelocity:()=>({linear:{x:0,y:0},angular:0})};
        const joint=new Box2DDistanceJoint(world,schedule,()=>[body,null]);
        try{
            body.initialize(comp);body.onEnable();drain();
            joint.initialize({anchor:{x:0,y:0},connectedAnchor:{x:0,y:0},maxLength:2*ratio,collideConnected:false});
            for(let i=0;i<3;i++){joint.onEnable();drain();assert.ok(joint.impl);joint.onDisable();drain();assert.equal(joint.impl,null);}
            joint.onEnable();drain();body.onDestroy();drain();
            assert.equal(joint.impl,null);assert.equal(body.impl,null);
            joint.onDestroy();drain();
            // All three shared slots available again.
            for(let i=0;i<3;i++)world.createBody('static',scene(i*ratio,0));
        }finally{world.close();}
    });

    test('SpringJoint2D native solver, zero frequency, runtime tuning and shared lifecycle', async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const {Box2DRigidBody}=await rigid;
        const {Box2DSpringJoint}=await import(url(source('physics-2d/box2d-v3/spring-joint.ts')
            .replaceAll("from './joint';",'from '+JSON.stringify(jointBase)+';')));
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:12,solverSubsteps:4});
        const ratio=Number(ratioSource()),tasks=[],schedule=task=>tasks.push(task),drain=()=>{while(tasks.length)tasks.shift()();};
        const node=(x,y)=>({worldPosition:{x,y,z:0},worldRotation:{x:0,y:0,z:0,w:1},
            setWorldPosition(x,y,z){this.worldPosition={x,y,z};},setWorldRotationFromEuler(){}});
        const bodyComp=(n,type)=>({node:n,type,group:1,allowSleep:true,gravityScale:1,linearDamping:0,angularDamping:0,
            fixedRotation:true,bullet:false,awakeOnLoad:true,enabledContactListener:false,
            _getPhysicsInitialVelocity:()=>({linear:{x:0,y:0},angular:0})});
        const a=new Box2DRigidBody(world,schedule),b=new Box2DRigidBody(world,schedule);
        const comp={anchor:{x:0,y:0},connectedAnchor:{x:0,y:0},distance:2*ratio,frequency:1,dampingRatio:0.7,collideConnected:false};
        const joint=new Box2DSpringJoint(world,schedule,()=>[a,b]);
        const ticks=n=>{for(let i=0;i<n;i++)world.step(1/60);};
        try{
            assert.equal(world.supportsSpringJoints,true);
            joint.initialize(comp);joint.onEnable();drain();assert.equal(joint.impl,null);
            a.initialize(bodyComp(node(0,0),0));b.initialize(bodyComp(node(0,-2*ratio),2));a.onEnable();b.onEnable();drain();
            const shape=world.createCircle(b.impl,ratio/4,1);
            world.setGravity({x:0,y:-10});world.syncSceneToPhysics();
            const handle=joint.impl;assert.ok(handle);
            ticks(240);
            // At 1Hz gravity extends a spring by approximately g/(2*pi*f)^2.
            const extended=world.readDistanceJoint(handle).currentLength;
            assert.ok(extended>2.08*ratio && extended<2.5*ratio);
            near(world.readSpringTuning(handle).frequency,1,.001);
            near(world.readSpringTuning(handle).dampingRatio,.7,.001);
            assert.throws(()=>joint.setFrequency(-1),/frequency/);
            assert.throws(()=>joint.setDampingRatio(Infinity),/damping/);
            assert.throws(()=>world.setSpringTuning(handle,{frequency:1,dampingRatio:-1}),/damping/);
            joint.setFrequency(0);joint.setDampingRatio(.9);joint.setDistance(3*ratio);drain();
            assert.equal(joint.impl,handle);ticks(180);
            near(world.readSpringTuning(handle).frequency,0,.001);
            near(world.readSpringTuning(handle).dampingRatio,.9,.001);
            near(world.readDistanceJoint(handle).currentLength,3*ratio,.08*ratio);
            joint.setFrequency(2);drain();ticks(240);
            const soft=world.readDistanceJoint(handle).currentLength;
            assert.ok(soft>3.015*ratio && soft<3.2*ratio);
            const rope=world.createRopeJoint(a.impl,b.impl,{localAnchorA:{x:0,y:0},localAnchorB:{x:0,y:0},length:4*ratio,collideConnected:false});
            assert.throws(()=>world.readSpringTuning(rope),/spring joint/);
            world.destroyJoint(rope);
            b.onDisable();drain();assert.equal(joint.impl,null);
            b.onEnable();drain();world.syncSceneToPhysics();assert.ok(joint.impl);assert.notEqual(joint.impl,handle);
            near(world.readSpringTuning(joint.impl).frequency,2,.001);
            world.destroyShape(shape);b.onDestroy();drain();assert.equal(joint.impl,null);
            joint.onDestroy();a.onDestroy();drain();
        }finally{world.close();}
    });

    test('HingeJoint2D native motor, degree conversion, limit and shared ownership', async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const {Box2DRigidBody}=await rigid;
        const {Box2DHingeJoint}=await import(url(source('physics-2d/box2d-v3/hinge-joint.ts')
            .replaceAll("from './joint';",'from '+JSON.stringify(jointBase)+';')));
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:12,solverSubsteps:4});
        const ratio=Number(ratioSource()),tasks=[],schedule=task=>tasks.push(task),drain=()=>{while(tasks.length)tasks.shift()();};
        const node=(x,y)=>({worldPosition:{x,y,z:0},worldRotation:{x:0,y:0,z:0,w:1},
            setWorldPosition(x,y,z){this.worldPosition={x,y,z};},setWorldRotationFromEuler(){}});
        const bodyComp=(n,type)=>({node:n,type,group:1,allowSleep:true,gravityScale:1,linearDamping:0,angularDamping:0,
            fixedRotation:false,bullet:false,awakeOnLoad:true,enabledContactListener:false,
            _getPhysicsInitialVelocity:()=>({linear:{x:0,y:0},angular:0})});
        const a=new Box2DRigidBody(world,schedule),b=new Box2DRigidBody(world,schedule);
        const comp={anchor:{x:0,y:0},connectedAnchor:{x:0,y:ratio},collideConnected:false,
            enableLimit:false,lowerAngle:-15,upperAngle:35,enableMotor:true,motorSpeed:60,maxMotorTorque:10};
        const joint=new Box2DHingeJoint(world,schedule,()=>[a,b]);
        const ticks=n=>{for(let i=0;i<n;i++)world.step(1/60);};
        try{
            assert.equal(world.supportsRevoluteJoints,true);
            joint.initialize(comp);joint.onEnable();drain();assert.equal(joint.impl,null);
            a.initialize(bodyComp(node(0,0),0));b.initialize(bodyComp(node(0,-ratio),2));a.onEnable();b.onEnable();drain();
            const shape=world.createCircle(b.impl,ratio/4,1);
            world.setGravity({x:0,y:0});world.syncSceneToPhysics();
            const handle=joint.impl;assert.ok(handle);
            ticks(30);
            const initial=world.readRevoluteState(handle);
            assert.ok(Object.isFrozen(initial));near(initial.motorSpeed,Math.PI/3,.001);
            near(initial.currentSpeed,Math.PI/3,.1);assert.ok(initial.currentAngle>.3&&initial.currentAngle<.7);
            assert.throws(()=>world.readDistanceJoint(handle),/distance joint/);
            assert.throws(()=>world.setDistanceJointLength(handle,ratio),/distance joint/);
            assert.throws(()=>world.readSpringTuning(handle),/spring joint/);
            assert.throws(()=>joint.setUpperAngle(180),/angle/);
            assert.throws(()=>joint.setLowerAngle(40),/angle order/);
            assert.throws(()=>world.setRevoluteSettings(handle,{...initial,lowerAngle:1,upperAngle:0}),/angle order/);
            assert.equal(world.readRevoluteState(handle).enableLimit,false);
            joint.enableLimit(true);joint.setUpperAngle(30);drain();assert.equal(joint.impl,handle);
            ticks(180);near(world.readRevoluteState(handle).currentAngle,Math.PI/6,.05);
            joint.setMotorSpeed(-60);joint.setMaxMotorTorque(8);drain();
            ticks(180);
            const reversed=world.readRevoluteState(handle);
            near(reversed.motorSpeed,-Math.PI/3,.001);near(reversed.currentAngle,-Math.PI/12,.05);
            near(reversed.maxMotorTorque,8,.001);assert.ok(Math.abs(reversed.currentMotorTorque)<=8.1);
            joint.enableMotor(false);drain();assert.equal(world.readRevoluteState(handle).enableMotor,false);
            const rope=world.createRopeJoint(a.impl,b.impl,{localAnchorA:{x:0,y:0},localAnchorB:{x:0,y:0},length:4*ratio,collideConnected:false});
            assert.throws(()=>world.readRevoluteState(rope),/revolute joint/);
            assert.throws(()=>world.setRevoluteSettings(rope,initial),/revolute joint/);
            world.destroyJoint(rope);
            b.onDisable();drain();assert.equal(joint.impl,null);
            b.onEnable();drain();world.syncSceneToPhysics();assert.ok(joint.impl);assert.notEqual(joint.impl,handle);
            const resumed=world.readRevoluteState(joint.impl);
            near(resumed.motorSpeed,-Math.PI/3,.001);assert.equal(resumed.enableMotor,false);assert.equal(resumed.enableLimit,true);
            assert.throws(()=>world.readRevoluteState(handle),/Stale/);
            world.destroyShape(shape);b.onDestroy();drain();assert.equal(joint.impl,null);
            joint.onDestroy();a.onDestroy();drain();
        }finally{world.close();}
    });

    test('prismatic transport, game-unit translation and native motor units', async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:8,solverSubsteps:4});
        const ratio=Number(ratioSource());
        const desc={localAnchorA:{x:0,y:0},localAnchorB:{x:ratio/2,y:0},localAxisAngle:Math.PI/2,
            collideConnected:false,enableLimit:false,lowerTranslation:-.75*ratio,upperTranslation:1.5*ratio,
            enableMotor:true,motorSpeed:2,maxMotorForce:20};
        const ticks=n=>{for(let i=0;i<n;i++)world.step(1/60);};
        try{
            assert.equal(world.supportsPrismaticJoints,true);
            const a=world.createBody('static',scene(0,0));
            const b=world.createBody('dynamic',scene(-ratio/2,0));
            const shape=world.createCircle(b,ratio/4,1);
            world.setGravity({x:5,y:0});
            assert.throws(()=>world.createPrismaticJoint(a,a,desc),/distinct/);
            assert.throws(()=>world.createPrismaticJoint(a,b,{...desc,localAxisAngle:NaN}),/axis angle/);
            assert.throws(()=>world.createPrismaticJoint(a,b,{...desc,lowerTranslation:2*ratio}),/translation order/);
            const joint=world.createPrismaticJoint(a,b,desc);
            assert.throws(()=>world.destroyBody(a),/owns joints/);
            assert.throws(()=>world.readDistanceJoint(joint),/distance joint/);
            assert.throws(()=>world.setDistanceJointLength(joint,ratio),/distance joint/);
            assert.throws(()=>world.readRevoluteState(joint),/revolute joint/);
            assert.throws(()=>world.readSpringTuning(joint),/spring joint/);
            ticks(30);
            const initial=world.readPrismaticState(joint);
            assert.ok(Object.isFrozen(initial));
            near(initial.lowerTranslation,-.75*ratio,.001*ratio);
            near(initial.upperTranslation,1.5*ratio,.001*ratio);
            near(initial.motorSpeed,2,.001);near(initial.currentSpeed,2,.1);
            assert.ok(initial.currentTranslation>.7*ratio&&initial.currentTranslation<1.1*ratio);
            near(world.readBody(b).position.x,-ratio/2,.05*ratio);
            near(world.readBody(b).angle,0,.05);
            assert.throws(()=>world.setPrismaticSettings(joint,{...desc,lowerTranslation:2*ratio,motorSpeed:-2}),/translation order/);
            assert.throws(()=>world.setPrismaticSettings(joint,{...desc,maxMotorForce:-1}),/motor force/);
            near(world.readPrismaticState(joint).motorSpeed,2,.001);
            world.setPrismaticSettings(joint,{...desc,enableLimit:true});ticks(180);
            near(world.readPrismaticState(joint).currentTranslation,1.5*ratio,.05*ratio);
            world.setPrismaticSettings(joint,{...desc,enableLimit:true,motorSpeed:-2,maxMotorForce:10});ticks(180);
            const reversed=world.readPrismaticState(joint);
            near(reversed.currentTranslation,-.75*ratio,.05*ratio);
            near(reversed.maxMotorForce,10,.001);assert.ok(Math.abs(reversed.currentMotorForce)<=10.1);
            world.setPrismaticSettings(joint,{...desc,enableMotor:false});
            assert.equal(world.readPrismaticState(joint).enableMotor,false);
            assert.equal(world.readPrismaticState(joint).enableLimit,false);
            world.destroyShape(shape);assert.throws(()=>world.destroyBody(b),/owns joints/);
            world.destroyJoint(joint);
            assert.throws(()=>world.readPrismaticState(joint),/Stale/);
            const next=world.createRopeJoint(a,b,{localAnchorA:{x:0,y:0},localAnchorB:{x:0,y:0},length:2*ratio,collideConnected:false});
            assert.throws(()=>world.readPrismaticState(next),/prismatic joint/);
            assert.throws(()=>world.setPrismaticSettings(next,desc),/prismatic joint/);
            world.destroyJoint(next);world.destroyBody(a);world.destroyBody(b);
            const c=world.createBody('static',scene(0,0)),d=world.createBody('dynamic',scene(0,0));
            world.createPrismaticJoint(c,d,desc); // live joint on close
        }finally{world.close();}
    });

    test('SliderJoint2D adapter preserves units and shared endpoint lifecycle',async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const {Box2DRigidBody}=await rigid;
        const {Box2DSliderJoint}=await import(url(source('physics-2d/box2d-v3/slider-joint.ts')
            .replaceAll("from './joint';",'from '+JSON.stringify(jointBase)+';')
            .replace("from '../framework/physics-types';",'from '+JSON.stringify(types)+';')));
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:12,solverSubsteps:4});
        const ratio=Number(ratioSource()),tasks=[],schedule=task=>tasks.push(task),drain=()=>{while(tasks.length)tasks.shift()();};
        const node=(x,y)=>({worldPosition:{x,y,z:0},worldRotation:{x:0,y:0,z:0,w:1},
            setWorldPosition(x,y,z){this.worldPosition={x,y,z};},setWorldRotationFromEuler(){}});
        const bodyComp=(n,type)=>({node:n,type,group:1,allowSleep:true,gravityScale:1,linearDamping:0,angularDamping:0,
            fixedRotation:false,bullet:false,awakeOnLoad:true,enabledContactListener:false,
            _getPhysicsInitialVelocity:()=>({linear:{x:0,y:0},angular:0})});
        const a=new Box2DRigidBody(world,schedule),b=new Box2DRigidBody(world,schedule);
        const comp={anchor:{x:0,y:0},connectedAnchor:{x:ratio/2,y:0},angle:450,collideConnected:false,
            enableLimit:false,lowerLimit:-.75*ratio,upperLimit:1.5*ratio,enableMotor:true,motorSpeed:2,maxMotorForce:20};
        const joint=new Box2DSliderJoint(world,schedule,()=>[a,b]);
        const ticks=n=>{for(let i=0;i<n;i++)world.step(1/60);};
        try{
            joint.initialize(comp);joint.onEnable();drain();assert.equal(joint.impl,null);
            a.initialize(bodyComp(node(0,0),0));b.initialize(bodyComp(node(-ratio/2,0),2));
            a.onEnable();b.onEnable();drain();
            const shape=world.createCircle(b.impl,ratio/4,1);
            world.setGravity({x:0,y:0});world.syncSceneToPhysics();
            const handle=joint.impl;assert.ok(handle);
            ticks(30);
            const initial=world.readPrismaticState(handle);
            near(initial.motorSpeed,2,.001);near(initial.currentSpeed,2,.1);
            assert.ok(initial.currentTranslation>.7*ratio&&initial.currentTranslation<1.1*ratio);
            near(world.readBody(b.impl).position.x,-ratio/2,.05*ratio);
            assert.throws(()=>joint.setLowerLimit(2*ratio),/translation order/);
            assert.throws(()=>joint.setUpperLimit(Infinity),/translation range/);
            assert.throws(()=>joint.setMotorSpeed(NaN),/motor speed/);
            assert.throws(()=>joint.setMaxMotorForce(-1),/motor force/);
            joint.enableLimit(true);joint.setUpperLimit(1.25*ratio);drain();
            assert.equal(joint.impl,handle);ticks(180);
            near(world.readPrismaticState(handle).currentTranslation,1.25*ratio,.05*ratio);
            joint.setLowerLimit(-ratio);joint.setMotorSpeed(-2);joint.setMaxMotorForce(10);drain();ticks(180);
            const reversed=world.readPrismaticState(handle);
            near(reversed.currentTranslation,-ratio,.05*ratio);near(reversed.maxMotorForce,10,.001);
            joint.enableMotor(false);drain();assert.equal(world.readPrismaticState(handle).enableMotor,false);
            b.onDisable();drain();assert.equal(joint.impl,null);
            b.onEnable();drain();world.syncSceneToPhysics();
            assert.ok(joint.impl);assert.notEqual(joint.impl,handle);
            const resumed=world.readPrismaticState(joint.impl);
            near(resumed.lowerTranslation,-ratio,.001*ratio);near(resumed.motorSpeed,-2,.001);
            assert.equal(resumed.enableLimit,true);assert.equal(resumed.enableMotor,false);
            assert.throws(()=>world.readPrismaticState(handle),/Stale/);
            const previous=joint.impl;
            comp.angle=0;comp.enableMotor=false;comp.enableLimit=false;joint.apply();drain();
            assert.notEqual(joint.impl,previous);
            const applied=world.readPrismaticState(joint.impl);
            near(applied.lowerTranslation,-.75*ratio,.001*ratio);
            near(applied.motorSpeed,2,.001);assert.equal(applied.enableLimit,false);
            joint.enableMotor(true);drain();ticks(30);
            near(world.readBody(b.impl).velocity.x,2*ratio,.1*ratio);
            world.destroyShape(shape);b.onDestroy();drain();assert.equal(joint.impl,null);
            joint.onDestroy();a.onDestroy();drain();
        }finally{world.close();}
    });

    test('prismatic capability is optional and requires all host operations',async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const host=await makeHost();
        // Proxy a fresh facade, not the frozen Node host. Frozen own data
        // properties cannot legally be replaced by a proxy get trap.
        const limited=new Proxy({},{get(_target,key){
            if(key==='readPrismaticState')return undefined;
            const value=Reflect.get(host,key,host);
            return typeof value==='function'?value.bind(host):value;
        }});
        const world=new Box2DPhysicsWorld(limited,{capacity:4,solverSubsteps:4});
        try{
            assert.equal(world.supportsPrismaticJoints,false);
            assert.equal(world.supportsRevoluteJoints,true);
            const a=world.createBody('static',scene(0,0)),b=world.createBody('dynamic',scene(0,0));
            assert.throws(()=>world.createPrismaticJoint(a,b,{localAnchorA:{x:0,y:0},localAnchorB:{x:0,y:0},
                localAxisAngle:0,collideConnected:false,enableLimit:false,lowerTranslation:0,upperTranslation:0,
                enableMotor:false,motorSpeed:0,maxMotorForce:0}),/does not support prismatic joints/);
            world.destroyBody(a);world.destroyBody(b);
        }finally{world.close();}
    });

    test('weld transport preserves independent linear and angular tuning',async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:8,solverSubsteps:4});
        const ratio=Number(ratioSource());
        const desc={localAnchorA:{x:0,y:0},localAnchorB:{x:0,y:0},collideConnected:false,
            linearFrequency:1,linearDampingRatio:.8,angularFrequency:0,angularDampingRatio:.5};
        const rigidTuning={linearFrequency:0,linearDampingRatio:.5,angularFrequency:0,angularDampingRatio:.5};
        const ticks=n=>{for(let i=0;i<n;i++)world.step(1/60);};
        try{
            assert.equal(world.supportsWeldJoints,true);
            const a=world.createBody('static',scene(0,0)),b=world.createBody('dynamic',scene(0,0));
            const shape=world.createCircle(b,ratio/4,1);
            world.setGravity({x:0,y:-10});
            assert.throws(()=>world.createWeldJoint(a,a,desc),/distinct/);
            assert.throws(()=>world.createWeldJoint(a,b,{...desc,angularFrequency:NaN}),/angular frequency/);
            const joint=world.createWeldJoint(a,b,desc);
            assert.throws(()=>world.destroyBody(a),/owns joints/);
            assert.throws(()=>world.readDistanceJoint(joint),/distance joint/);
            assert.throws(()=>world.readSpringTuning(joint),/spring joint/);
            assert.throws(()=>world.readRevoluteState(joint),/revolute joint/);
            assert.throws(()=>world.readPrismaticState(joint),/prismatic joint/);
            ticks(180);
            const y=world.readBody(b).position.y;
            assert.ok(y<-.1*ratio&&y>-.5*ratio);
            const tuning=world.readWeldTuning(joint);
            assert.ok(Object.isFrozen(tuning));
            near(tuning.linearFrequency,1,.001);near(tuning.linearDampingRatio,.8,.001);
            near(tuning.angularFrequency,0,.001);near(tuning.angularDampingRatio,.5,.001);
            assert.throws(()=>world.setWeldTuning(joint,{...rigidTuning,angularDampingRatio:-1}),/angular damping/);
            near(world.readWeldTuning(joint).linearFrequency,1,.001);
            world.setWeldTuning(joint,rigidTuning);ticks(180);
            near(world.readBody(b).position.y,0,.05*ratio);
            world.destroyShape(shape);assert.throws(()=>world.destroyBody(b),/owns joints/);
            world.destroyJoint(joint);assert.throws(()=>world.readWeldTuning(joint),/Stale/);
            const rope=world.createRopeJoint(a,b,{localAnchorA:{x:0,y:0},localAnchorB:{x:0,y:0},length:ratio,collideConnected:false});
            assert.throws(()=>world.readWeldTuning(rope),/weld joint/);
            assert.throws(()=>world.setWeldTuning(rope,rigidTuning),/weld joint/);
            world.destroyJoint(rope);world.destroyBody(a);world.destroyBody(b);
            const c=world.createBody('static',scene(0,0)),d=world.createBody('dynamic',scene(ratio/2,0));
            world.createCircle(d,ratio/4,1);
            const angular=world.createWeldJoint(c,d,{...desc,localAnchorB:{x:-ratio/2,y:0},
                linearFrequency:0,angularFrequency:1,angularDampingRatio:.8});
            ticks(180);
            const pose=world.readBody(d);
            assert.ok(Math.sin(pose.angle)<-.05);
            near(pose.position.x,ratio/2*Math.cos(pose.angle),.05*ratio);
            near(pose.position.y,ratio/2*Math.sin(pose.angle),.05*ratio);
            world.setWeldTuning(angular,rigidTuning);ticks(180);
            near(world.readBody(d).angle,0,.05);
            near(world.readBody(d).position.x,ratio/2,.05*ratio);
            near(world.readBody(d).position.y,0,.05*ratio);
            // Close with a live weld and shape to exercise child-first ownership.
        }finally{world.close();}
    });

    test('FixedJoint2D adapter preserves rigid translation and angular softness',async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const {Box2DRigidBody}=await rigid;
        const {Box2DFixedJoint}=await import(url(source('physics-2d/box2d-v3/fixed-joint.ts')
            .replaceAll("from './joint';",'from '+JSON.stringify(jointBase)+';')));
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:12,solverSubsteps:4});
        const ratio=Number(ratioSource()),tasks=[],schedule=task=>tasks.push(task),drain=()=>{while(tasks.length)tasks.shift()();};
        const node=(x,y)=>({worldPosition:{x,y,z:0},worldRotation:{x:0,y:0,z:0,w:1},
            setWorldPosition(x,y,z){this.worldPosition={x,y,z};},setWorldRotationFromEuler(){}});
        const bodyComp=(n,type)=>({node:n,type,group:1,allowSleep:true,gravityScale:1,linearDamping:0,angularDamping:0,
            fixedRotation:false,bullet:false,awakeOnLoad:true,enabledContactListener:false,
            _getPhysicsInitialVelocity:()=>({linear:{x:0,y:0},angular:0})});
        const a=new Box2DRigidBody(world,schedule),b=new Box2DRigidBody(world,schedule);
        const comp={anchor:{x:0,y:0},connectedAnchor:{x:-ratio/2,y:0},frequency:1,dampingRatio:.8,collideConnected:false};
        const joint=new Box2DFixedJoint(world,schedule,()=>[a,b]);
        const ticks=n=>{for(let i=0;i<n;i++)world.step(1/60);};
        try{
            joint.initialize(comp);joint.onEnable();drain();assert.equal(joint.impl,null);
            a.initialize(bodyComp(node(0,0),0));b.initialize(bodyComp(node(ratio/2,0),2));
            a.onEnable();b.onEnable();drain();
            const shape=world.createCircle(b.impl,ratio/4,1);
            world.setGravity({x:0,y:-10});world.syncSceneToPhysics();
            const handle=joint.impl;assert.ok(handle);ticks(180);
            const tuning=world.readWeldTuning(handle),pose=world.readBody(b.impl);
            near(tuning.linearFrequency,0,.001);near(tuning.linearDampingRatio,0,.001);
            near(tuning.angularFrequency,1,.001);near(tuning.angularDampingRatio,.8,.001);
            assert.ok(Math.sin(pose.angle)<-.05);
            near(pose.position.x,ratio/2*Math.cos(pose.angle),.05*ratio);
            near(pose.position.y,ratio/2*Math.sin(pose.angle),.05*ratio);
            assert.throws(()=>joint.setFrequency(-1),/frequency/);
            assert.throws(()=>joint.setDampingRatio(Infinity),/damping/);
            joint.setFrequency(0);joint.setDampingRatio(.6);drain();
            assert.equal(joint.impl,handle);ticks(180);
            near(world.readBody(b.impl).angle,0,.05);
            near(world.readBody(b.impl).position.x,ratio/2,.05*ratio);
            near(world.readBody(b.impl).position.y,0,.05*ratio);
            near(world.readWeldTuning(handle).angularDampingRatio,.6,.001);
            b.onDisable();drain();assert.equal(joint.impl,null);
            b.onEnable();drain();world.syncSceneToPhysics();assert.ok(joint.impl);
            assert.notEqual(joint.impl,handle);assert.throws(()=>world.readWeldTuning(handle),/Stale/);
            near(world.readWeldTuning(joint.impl).angularFrequency,0,.001);
            near(world.readWeldTuning(joint.impl).angularDampingRatio,.6,.001);
            const previous=joint.impl;
            comp.frequency=2;comp.dampingRatio=.9;joint.apply();drain();
            assert.notEqual(joint.impl,previous);
            near(world.readWeldTuning(joint.impl).linearFrequency,0,.001);
            near(world.readWeldTuning(joint.impl).angularFrequency,2,.001);
            near(world.readWeldTuning(joint.impl).angularDampingRatio,.9,.001);
            world.destroyShape(shape);b.onDestroy();drain();assert.equal(joint.impl,null);
            joint.onDestroy();a.onDestroy();drain();
        }finally{world.close();}
    });

    test('FixedJoint2D world-origin anchor releases all slots',async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const {Box2DRigidBody}=await rigid;
        const {Box2DFixedJoint}=await import(url(source('physics-2d/box2d-v3/fixed-joint.ts')
            .replaceAll("from './joint';",'from '+JSON.stringify(jointBase)+';')));
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:3,solverSubsteps:4});
        const ratio=Number(ratioSource()),tasks=[],schedule=task=>tasks.push(task),drain=()=>{while(tasks.length)tasks.shift()();};
        const node={worldPosition:{x:0,y:0,z:0},worldRotation:{x:0,y:0,z:0,w:1},
            setWorldPosition(){},setWorldRotationFromEuler(){}};
        const body=new Box2DRigidBody(world,schedule);
        const joint=new Box2DFixedJoint(world,schedule,()=>[body,null]);
        try{
            body.initialize({node,type:2,group:1,allowSleep:true,gravityScale:0,linearDamping:0,angularDamping:0,
                fixedRotation:false,bullet:false,awakeOnLoad:true,enabledContactListener:false,
                _getPhysicsInitialVelocity:()=>({linear:{x:0,y:0},angular:0})});
            body.onEnable();drain();
            joint.initialize({anchor:{x:0,y:0},connectedAnchor:{x:0,y:0},frequency:0,dampingRatio:0,collideConnected:false});
            for(let i=0;i<3;i++){joint.onEnable();drain();assert.ok(joint.impl);joint.onDisable();drain();assert.equal(joint.impl,null);}
            joint.onEnable();drain();body.onDestroy();drain();assert.equal(joint.impl,null);assert.equal(body.impl,null);
            joint.onDestroy();drain();
            for(let i=0;i<3;i++)world.createBody('static',scene(i*ratio,0));
        }finally{world.close();}
    });

    test('weld capability is independent and requires all host operations',async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const host=await makeHost();
        const facade=omitted=>new Proxy({},{get(_target,key){
            if(omitted.includes(key))return undefined;
            const value=Reflect.get(host,key,host);
            return typeof value==='function'?value.bind(host):value;
        }});
        const desc={localAnchorA:{x:0,y:0},localAnchorB:{x:0,y:0},collideConnected:false,
            linearFrequency:0,linearDampingRatio:.5,angularFrequency:0,angularDampingRatio:.5};
        const missing=new Box2DPhysicsWorld(facade(['readWeldTuning']),{capacity:4,solverSubsteps:4});
        try{
            assert.equal(missing.supportsWeldJoints,false);
            assert.equal(missing.supportsPrismaticJoints,true);
            const a=missing.createBody('static',scene(0,0)),b=missing.createBody('dynamic',scene(0,0));
            assert.throws(()=>missing.createWeldJoint(a,b,desc),/does not support weld joints/);
        }finally{missing.close();}
        const independent=new Box2DPhysicsWorld(facade(['createDistanceJoint','createRevoluteJoint','createPrismaticJoint']),
            {capacity:4,solverSubsteps:4});
        try{
            assert.equal(independent.supportsDistanceJoints,false);
            assert.equal(independent.supportsRevoluteJoints,false);
            assert.equal(independent.supportsPrismaticJoints,false);
            assert.equal(independent.supportsWeldJoints,true);
            const a=independent.createBody('static',scene(0,0)),b=independent.createBody('dynamic',scene(0,0));
            const joint=independent.createWeldJoint(a,b,desc);
            near(independent.readWeldTuning(joint).angularDampingRatio,.5,.001);
        }finally{independent.close();}
    });

    test('wheel transport preserves suspension, travel and rotational motor units',async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:8,solverSubsteps:4});
        const ratio=Number(ratioSource());
        const desc={localAnchorA:{x:0,y:0},localAnchorB:{x:0,y:0},localAxisAngle:Math.PI/2,collideConnected:false,
            frequency:1,dampingRatio:.8,enableLimit:false,lowerTranslation:-.75*ratio,upperTranslation:.75*ratio,
            enableMotor:true,motorSpeed:2,maxMotorTorque:10};
        const ticks=n=>{for(let i=0;i<n;i++)world.step(1/60);};
        try{
            assert.equal(world.supportsWheelJoints,true);
            const a=world.createBody('static',scene(0,0)),b=world.createBody('dynamic',scene(0,0));
            const shape=world.createCircle(b,ratio/4,1);
            world.setGravity({x:5,y:-10});
            assert.throws(()=>world.createWheelJoint(a,a,desc),/distinct/);
            assert.throws(()=>world.createWheelJoint(a,b,{...desc,localAxisAngle:NaN}),/axis angle/);
            assert.throws(()=>world.createWheelJoint(a,b,{...desc,lowerTranslation:ratio}),/translation order/);
            const joint=world.createWheelJoint(a,b,desc);
            assert.throws(()=>world.destroyBody(a),/owns joints/);
            assert.throws(()=>world.readDistanceJoint(joint),/distance joint/);
            assert.throws(()=>world.readSpringTuning(joint),/spring joint/);
            assert.throws(()=>world.readRevoluteState(joint),/revolute joint/);
            assert.throws(()=>world.readPrismaticState(joint),/prismatic joint/);
            assert.throws(()=>world.readWeldTuning(joint),/weld joint/);
            ticks(180);
            let pose=world.readBody(b);
            near(pose.position.x,0,.05*ratio);
            assert.ok(pose.position.y<-.1*ratio&&pose.position.y>-.5*ratio);
            const initial=world.readWheelState(joint);
            assert.ok(Object.isFrozen(initial));
            assert.equal(initial.springEnabled,true);assert.equal(initial.enableLimit,false);assert.equal(initial.enableMotor,true);
            near(initial.frequency,1,.001);near(initial.dampingRatio,.8,.001);
            near(initial.lowerTranslation,-.75*ratio,.001*ratio);near(initial.upperTranslation,.75*ratio,.001*ratio);
            near(initial.motorSpeed,2,.001);near(initial.currentAngularSpeed,2,.1);
            assert.ok(Math.abs(initial.currentMotorTorque)<=10.1);
            assert.throws(()=>world.setWheelSettings(joint,{...desc,frequency:2,lowerTranslation:ratio}),/translation order/);
            assert.throws(()=>world.setWheelSettings(joint,{...desc,maxMotorTorque:-1}),/motor torque/);
            near(world.readWheelState(joint).frequency,1,.001);
            world.setWheelSettings(joint,{...desc,frequency:2,motorSpeed:-2,maxMotorTorque:5});ticks(180);
            pose=world.readBody(b);near(pose.position.x,0,.05*ratio);
            assert.ok(pose.position.y<-.02*ratio&&pose.position.y>-.12*ratio);
            const reverse=world.readWheelState(joint);
            near(reverse.currentAngularSpeed,-2,.1);near(reverse.maxMotorTorque,5,.001);
            assert.ok(Math.abs(reverse.currentMotorTorque)<=5.1);
            world.setWheelSettings(joint,{...desc,frequency:0,enableLimit:true,enableMotor:false});ticks(180);
            near(world.readBody(b).position.y,-.75*ratio,.05*ratio);
            const free=world.readWheelState(joint);
            assert.equal(free.springEnabled,false);assert.equal(free.enableLimit,true);assert.equal(free.enableMotor,false);
            near(free.currentMotorTorque,0,.001);
            world.setWheelSettings(joint,{...desc,frequency:2,enableMotor:false});ticks(180);
            assert.equal(world.readWheelState(joint).springEnabled,true);
            assert.equal(world.readWheelState(joint).enableLimit,false);
            const recovered=world.readBody(b).position.y;
            assert.ok(recovered<-.02*ratio&&recovered>-.12*ratio);
            world.destroyShape(shape);assert.throws(()=>world.destroyBody(b),/owns joints/);
            world.destroyJoint(joint);assert.throws(()=>world.readWheelState(joint),/Stale/);
            const rope=world.createRopeJoint(a,b,{localAnchorA:{x:0,y:0},localAnchorB:{x:0,y:0},length:ratio,collideConnected:false});
            assert.throws(()=>world.readWheelState(rope),/wheel joint/);
            assert.throws(()=>world.setWheelSettings(rope,desc),/wheel joint/);
            world.destroyJoint(rope);world.destroyBody(a);world.destroyBody(b);
            const c=world.createBody('static',scene(0,0)),d=world.createBody('dynamic',scene(0,0));
            world.createWheelJoint(c,d,desc);
        }finally{world.close();}
    });

    test('WheelJoint2D adapter normalizes degrees and preserves suspension lifecycle',async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const {Box2DRigidBody}=await rigid;
        const {Box2DWheelJoint}=await import(url(source('physics-2d/box2d-v3/wheel-joint.ts')
            .replaceAll("from './joint';",'from '+JSON.stringify(jointBase)+';')));
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:12,solverSubsteps:4});
        const ratio=Number(ratioSource()),tasks=[],schedule=task=>tasks.push(task),drain=()=>{while(tasks.length)tasks.shift()();};
        const node=(x,y)=>({worldPosition:{x,y,z:0},worldRotation:{x:0,y:0,z:0,w:1},
            setWorldPosition(x,y,z){this.worldPosition={x,y,z};},setWorldRotationFromEuler(){}});
        const bodyComp=(n,type)=>({node:n,type,group:1,allowSleep:true,gravityScale:1,linearDamping:0,angularDamping:0,
            fixedRotation:false,bullet:false,awakeOnLoad:true,enabledContactListener:false,
            _getPhysicsInitialVelocity:()=>({linear:{x:0,y:0},angular:0})});
        const a=new Box2DRigidBody(world,schedule),b=new Box2DRigidBody(world,schedule);
        const comp={anchor:{x:0,y:0},connectedAnchor:{x:0,y:0},angle:450,frequency:1,dampingRatio:.8,
            enableMotor:true,motorSpeed:180,maxMotorTorque:10,collideConnected:false};
        const joint=new Box2DWheelJoint(world,schedule,()=>[a,b]);
        const ticks=n=>{for(let i=0;i<n;i++)world.step(1/60);};
        try{
            joint.initialize(comp);joint.onEnable();drain();assert.equal(joint.impl,null);
            a.initialize(bodyComp(node(0,0),0));b.initialize(bodyComp(node(0,0),2));
            a.onEnable();b.onEnable();drain();
            const shape=world.createCircle(b.impl,ratio/4,1);
            world.setGravity({x:5,y:-10});world.syncSceneToPhysics();
            const handle=joint.impl;assert.ok(handle);ticks(180);
            const initial=world.readWheelState(handle);
            near(initial.motorSpeed,Math.PI,.001);near(initial.currentAngularSpeed,Math.PI,.1);
            assert.equal(initial.enableLimit,false);assert.equal(initial.springEnabled,true);
            near(world.readBody(b.impl).position.x,0,.05*ratio);
            const sag=world.readBody(b.impl).position.y;
            assert.ok(sag<-.1*ratio&&sag>-.5*ratio);
            assert.throws(()=>joint.setMotorSpeed(Infinity),/motor speed/);
            assert.throws(()=>joint.setFrequency(-1),/frequency/);
            assert.throws(()=>joint.setDampingRatio(NaN),/damping/);
            assert.throws(()=>joint.setMaxMotorTorque(-1),/motor torque/);
            joint.setFrequency(2);joint.setDampingRatio(.7);joint.setMotorSpeed(-90);joint.setMaxMotorTorque(5);
            drain();assert.equal(joint.impl,handle);ticks(180);
            const reverse=world.readWheelState(handle);
            near(reverse.motorSpeed,-Math.PI/2,.001);near(reverse.currentAngularSpeed,-Math.PI/2,.1);
            near(reverse.frequency,2,.001);near(reverse.dampingRatio,.7,.001);near(reverse.maxMotorTorque,5,.001);
            const recovered=world.readBody(b.impl).position.y;
            assert.ok(recovered<-.02*ratio&&recovered>-.12*ratio);
            joint.enableMotor(false);joint.setFrequency(0);drain();
            assert.equal(world.readWheelState(handle).springEnabled,false);
            assert.equal(world.readWheelState(handle).enableMotor,false);
            joint.setFrequency(2);drain();
            b.onDisable();drain();assert.equal(joint.impl,null);
            b.onEnable();drain();world.syncSceneToPhysics();
            assert.ok(joint.impl);assert.notEqual(joint.impl,handle);
            assert.throws(()=>world.readWheelState(handle),/Stale/);
            const resumed=world.readWheelState(joint.impl);
            near(resumed.frequency,2,.001);near(resumed.motorSpeed,-Math.PI/2,.001);
            assert.equal(resumed.enableMotor,false);
            const previous=joint.impl;comp.angle=0;comp.frequency=3;comp.motorSpeed=90;
            joint.apply();drain();assert.notEqual(joint.impl,previous);
            const applied=world.readWheelState(joint.impl);
            near(applied.frequency,3,.001);near(applied.motorSpeed,Math.PI/2,.001);
            assert.equal(applied.enableMotor,true);assert.equal(applied.enableLimit,false);
            ticks(180);
            near(world.readBody(b.impl).position.y,0,.05*ratio);
            near(world.readWheelState(joint.impl).currentAngularSpeed,Math.PI/2,.1);
            world.destroyShape(shape);b.onDestroy();drain();assert.equal(joint.impl,null);
            joint.onDestroy();a.onDestroy();drain();
        }finally{world.close();}
    });

    test('wheel capability is optional and independent of other joint types',async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const host=await makeHost();
        const facade=omitted=>new Proxy({},{get(_target,key){
            if(omitted.includes(key))return undefined;
            const value=Reflect.get(host,key,host);
            return typeof value==='function'?value.bind(host):value;
        }});
        const desc={localAnchorA:{x:0,y:0},localAnchorB:{x:0,y:0},localAxisAngle:0,collideConnected:false,
            frequency:0,dampingRatio:0,enableLimit:false,lowerTranslation:0,upperTranslation:0,
            enableMotor:false,motorSpeed:0,maxMotorTorque:0};
        const missing=new Box2DPhysicsWorld(facade(['readWheelState']),{capacity:4,solverSubsteps:4});
        try{
            assert.equal(missing.supportsWheelJoints,false);assert.equal(missing.supportsWeldJoints,true);
            const a=missing.createBody('static',scene(0,0)),b=missing.createBody('dynamic',scene(0,0));
            assert.throws(()=>missing.createWheelJoint(a,b,desc),/does not support wheel joints/);
        }finally{missing.close();}
        const independent=new Box2DPhysicsWorld(facade(['createDistanceJoint','createRevoluteJoint','createPrismaticJoint','createWeldJoint']),
            {capacity:4,solverSubsteps:4});
        try{
            assert.equal(independent.supportsDistanceJoints,false);assert.equal(independent.supportsWeldJoints,false);
            assert.equal(independent.supportsPrismaticJoints,false);assert.equal(independent.supportsRevoluteJoints,false);
            assert.equal(independent.supportsWheelJoints,true);
            const a=independent.createBody('static',scene(0,0)),b=independent.createBody('dynamic',scene(0,0));
            const joint=independent.createWheelJoint(a,b,desc);
            assert.equal(independent.readWheelState(joint).springEnabled,false);
        }finally{independent.close();}
    });

    test('mouse transport captures local grab, follows world target and caps SI force',async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:8,solverSubsteps:4});
        const ratio=Number(ratioSource());
        const desc={target:{x:.2*ratio,y:0},frequency:3,dampingRatio:.8,maxForce:20,collideConnected:false};
        const ticks=n=>{for(let i=0;i<n;i++)world.step(1/60);};
        const force=s=>Math.hypot(s.currentForce.x,s.currentForce.y);
        try{
            assert.equal(world.supportsMouseJoints,true);
            const a=world.createBody('static',scene(ratio,-ratio,Math.PI/2)),b=world.createBody('dynamic',scene(0,0));
            const shape=world.createCircle(b,ratio/4,1);
            world.setGravity({x:0,y:0});
            assert.throws(()=>world.createMouseJoint(a,a,desc),/distinct/);
            assert.throws(()=>world.createMouseJoint(b,a,desc),/dependency/);
            assert.throws(()=>world.createMouseJoint(a,b,{...desc,target:{x:NaN,y:0}}),/mouse target/);
            assert.throws(()=>world.createMouseJoint(a,b,{...desc,target:{x:1000*ratio,y:0}}),/local grab/);
            const joint=world.createMouseJoint(a,b,desc);
            assert.throws(()=>world.destroyBody(a),/owns joints/);
            assert.throws(()=>world.readDistanceJoint(joint),/distance joint/);
            assert.throws(()=>world.readSpringTuning(joint),/spring joint/);
            assert.throws(()=>world.readRevoluteState(joint),/revolute joint/);
            assert.throws(()=>world.readPrismaticState(joint),/prismatic joint/);
            assert.throws(()=>world.readWeldTuning(joint),/weld joint/);
            assert.throws(()=>world.readWheelState(joint),/wheel joint/);
            const initial=world.readMouseState(joint);
            assert.ok(Object.isFrozen(initial)&&Object.isFrozen(initial.target)&&Object.isFrozen(initial.localGrabPoint)
                &&Object.isFrozen(initial.currentForce));
            near(initial.target.x,.2*ratio,.001*ratio);near(initial.target.y,0,.001*ratio);
            near(initial.localGrabPoint.x,.2*ratio,.001*ratio);near(initial.localGrabPoint.y,0,.001*ratio);
            const pull={...desc,target:{x:2.2*ratio,y:0},maxForce:.5};
            world.setMouseSettings(joint,pull);
            near(world.readBody(b).position.x,0,.001*ratio);
            ticks(1);
            const loaded=world.readMouseState(joint);
            assert.ok(force(loaded)>.1&&force(loaded)<=.51);
            near(loaded.maxForce,.5,.001);
            assert.throws(()=>world.setMouseSettings(joint,{...pull,target:{x:-2*ratio,y:0},dampingRatio:-1}),/mouse damping/);
            near(world.readMouseState(joint).target.x,2.2*ratio,.001*ratio);
            world.setMouseSettings(joint,{...pull,maxForce:20});ticks(180);
            near(world.readBody(b).position.x,2*ratio,.05*ratio);near(world.readBody(b).position.y,0,.05*ratio);
            world.setMouseSettings(joint,{...desc,target:{x:-1.8*ratio,y:0}});ticks(180);
            near(world.readBody(b).position.x,-2*ratio,.05*ratio);
            near(world.readMouseState(joint).localGrabPoint.x,.2*ratio,.001*ratio);
            const release={...desc,target:{x:4*ratio,y:0},maxForce:1};
            world.setMouseSettings(joint,release);ticks(1);
            world.setMouseSettings(joint,{...release,frequency:0});
            world.setVelocity(b,{x:0,y:0});
            const released=world.readBody(b).position.x;ticks(180);
            near(world.readBody(b).position.x,released,.01*ratio);
            near(force(world.readMouseState(joint)),0,.001);
            world.setMouseSettings(joint,desc);ticks(180);
            near(world.readBody(b).position.x,0,.05*ratio);
            world.setBodyControl(b,{property:'enabled',value:false});
            assert.throws(()=>world.setMouseSettings(joint,desc),/dependency/);
            world.setBodyControl(b,{property:'enabled',value:true});
            world.setMouseSettings(joint,desc);
            world.destroyShape(shape);assert.throws(()=>world.destroyBody(b),/owns joints/);
            world.destroyJoint(joint);assert.throws(()=>world.readMouseState(joint),/Stale/);
            const rope=world.createRopeJoint(a,b,{localAnchorA:{x:0,y:0},localAnchorB:{x:0,y:0},length:ratio,collideConnected:false});
            assert.throws(()=>world.readMouseState(rope),/mouse joint/);
            assert.throws(()=>world.setMouseSettings(rope,desc),/mouse joint/);
            world.destroyJoint(rope);world.destroyBody(a);world.destroyBody(b);
            const c=world.createBody('static',scene(0,0)),d=world.createBody('dynamic',scene(0,0));
            world.createMouseJoint(c,d,desc);
        }finally{world.close();}
    });

    test('mouse capability is optional and independent of other joints',async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const host=await makeHost();
        const facade=omitted=>new Proxy({},{get(_target,key){
            if(omitted.includes(key))return undefined;
            const value=Reflect.get(host,key,host);
            return typeof value==='function'?value.bind(host):value;
        }});
        const desc={target:{x:0,y:0},frequency:3,dampingRatio:.8,maxForce:20,collideConnected:false};
        const missing=new Box2DPhysicsWorld(facade(['readMouseState']),{capacity:4,solverSubsteps:4});
        try{
            assert.equal(missing.supportsMouseJoints,false);assert.equal(missing.supportsWheelJoints,true);
            const a=missing.createBody('static',scene(0,0)),b=missing.createBody('dynamic',scene(0,0));
            assert.throws(()=>missing.createMouseJoint(a,b,desc),/does not support mouse joints/);
        }finally{missing.close();}
        const independent=new Box2DPhysicsWorld(facade(['createDistanceJoint','createRevoluteJoint','createPrismaticJoint',
            'createWeldJoint','createWheelJoint']),{capacity:4,solverSubsteps:4});
        try{
            assert.equal(independent.supportsDistanceJoints,false);assert.equal(independent.supportsWheelJoints,false);
            assert.equal(independent.supportsMouseJoints,true);
            const a=independent.createBody('static',scene(0,0)),b=independent.createBody('dynamic',scene(0,0));
            const joint=independent.createMouseJoint(a,b,desc);
            near(independent.readMouseState(joint).maxForce,20,.001);
        }finally{independent.close();}
    });

    test('MouseJoint2D adapter captures a pointer, picks dynamic body and releases temporary ownership',async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const {Box2DRigidBody}=await rigid;
        const {Box2DMouseJoint}=await import(url(source('physics-2d/box2d-v3/mouse-joint.ts')
            .replace("from '../framework/physics-types';",'from '+JSON.stringify(types)+';')
            .replace("from './joint';",'from '+JSON.stringify(jointBase)+';')));
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:8,solverSubsteps:4});
        const ratio=Number(ratioSource()),tasks=[],schedule=task=>tasks.push(task),drain=()=>{while(tasks.length)tasks.shift()();};
        const node=(x,y)=>({worldPosition:{x,y,z:0},worldRotation:{x:0,y:0,z:0,w:1},
            setWorldPosition(x,y,z){this.worldPosition={x,y,z};},setWorldRotationFromEuler(){}});
        const bodyComp=(n,type)=>({node:n,type,group:1,allowSleep:true,gravityScale:1,linearDamping:0,angularDamping:0,
            fixedRotation:false,bullet:false,awakeOnLoad:true,enabledContactListener:false,
            _getPhysicsInitialVelocity:()=>({linear:{x:0,y:0},angular:0})});
        const ground=new Box2DRigidBody(world,schedule),body=new Box2DRigidBody(world,schedule);
        const a=bodyComp(node(0,0),0),b=bodyComp(node(0,0),2);
        const comp={connectedBody:null,frequency:3,dampingRatio:.8,maxForce:100,collideConnected:false};
        const bindings=new Map(),listeners=new Set();
        const subscribe=fn=>{listeners.add(fn);return()=>listeners.delete(fn);};
        const emit=(kind,id,x=0,y=0)=>{for(const fn of [...listeners])fn({kind,id,point:{x,y}});};
        const pick=point=>world.queryShapes({kind:'point',point}).map(hit=>bindings.get(hit.shape)).filter(Boolean);
        const joint=new Box2DMouseJoint(world,schedule,pick,subscribe);
        const ticks=n=>{for(let i=0;i<n;i++)world.step(1/60);};
        try{
            world.setGravity({x:0,y:0});
            ground.initialize(a);body.initialize(b);ground.onEnable();body.onEnable();drain();
            const sensor=world.createConfiguredShape(ground.impl,{kind:'circle',radius:ratio,center:{x:0,y:0},
                density:0,friction:0,restitution:0,sensor:true});
            const shape=world.createCircle(body.impl,ratio/4,1);
            bindings.set(sensor,ground);bindings.set(shape,body);
            joint.initialize(comp);joint.onEnable();joint.onEnable();drain();
            assert.equal(listeners.size,1);assert.equal(joint.impl,null);
            emit('start','miss',5*ratio);drain();assert.equal(joint.impl,null);
            emit('start','fast',.2*ratio);emit('cancel','fast');drain();assert.equal(joint.impl,null);
            emit('start','one',.2*ratio);emit('move','one',2.2*ratio);emit('move','two',-9*ratio);drain();
            const handle=joint.impl;assert.ok(handle);assert.equal(comp.connectedBody,b);
            const mass=world.readBodyProperties(body.impl).mass;
            const initial=world.readMouseState(handle);
            near(initial.localGrabPoint.x,.2*ratio,.001*ratio);
            near(initial.target.x,2.2*ratio,.001*ratio);near(initial.maxForce,100*mass,.001);
            emit('end','two');emit('start','two',0);drain();assert.equal(joint.impl,handle);
            ticks(180);near(world.readBody(body.impl).position.x,2*ratio,.05*ratio);
            joint.setMaxForce(50);joint.setDampingRatio(.7);joint.setFrequency(4);joint.setTarget({x:.2*ratio,y:0});drain();
            assert.equal(joint.impl,handle);near(world.readMouseState(handle).maxForce,50*mass,.001);
            near(world.readMouseState(handle).dampingRatio,.7,.001);near(world.readMouseState(handle).frequency,4,.001);
            assert.throws(()=>joint.setMaxForce(-1),/max force/);
            assert.throws(()=>joint.setTarget({x:Infinity,y:0}),/target/);
            ticks(180);near(world.readBody(body.impl).position.x,0,.05*ratio);
            emit('cancel','one');drain();assert.equal(joint.impl,null);assert.equal(comp.connectedBody,null);
            assert.throws(()=>world.readMouseState(handle),/Stale/);
            emit('start','next',.2*ratio);drain();assert.ok(joint.impl);
            body.onDisable();drain();assert.equal(joint.impl,null);
            body.onEnable();drain();world.syncSceneToPhysics();
            emit('move','next',4*ratio);drain();assert.equal(joint.impl,null);
            emit('start','new',.2*ratio);drain();assert.ok(joint.impl);
            joint.apply();drain();assert.equal(joint.impl,null);
            emit('start','apply',.2*ratio);drain();assert.ok(joint.impl);
            near(world.readMouseState(joint.impl).maxForce,100*mass,.001);
            joint.onDisable();drain();assert.equal(joint.impl,null);assert.equal(listeners.size,0);
            emit('start','disabled',.2*ratio);drain();assert.equal(joint.impl,null);
            joint.onEnable();emit('start','last',.2*ratio);drain();assert.ok(joint.impl);
            world.destroyShape(shape);body.onDestroy();drain();assert.equal(joint.impl,null);
            joint.onDestroy();drain();assert.equal(listeners.size,0);
            world.destroyShape(sensor);ground.onDestroy();drain();
            // No leaked temporary reference or joint consumes capacity.
            for(let i=0;i<8;i++)world.createBody('static',scene(i*ratio,0));
        }finally{joint.onDestroy();drain();world.close();}
    });

    test('relative transport preserves local pose, correction and SI force/torque',async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:8,solverSubsteps:4});
        const ratio=Number(ratioSource());
        const desc={linearOffset:{x:2*ratio,y:0},angularOffset:.5,maxForce:.5,maxTorque:.02,
            correctionFactor:.3,collideConnected:false};
        const ticks=(n,dt=1/60)=>{for(let i=0;i<n;i++)world.step(dt);};
        const force=s=>Math.hypot(s.currentForce.x,s.currentForce.y);
        try{
            assert.equal(world.supportsRelativeJoints,true);
            const a=world.createBody('static',scene(ratio,-ratio,Math.PI/2));
            const b=world.createBody('dynamic',scene(ratio,-ratio));
            const shape=world.createCircle(b,ratio/4,1);
            world.setGravity({x:0,y:0});
            assert.throws(()=>world.createRelativeJoint(a,a,desc),/distinct/);
            assert.throws(()=>world.createRelativeJoint(a,b,{...desc,correctionFactor:1.1}),/correction factor/);
            assert.throws(()=>world.createRelativeJoint(a,b,{...desc,angularOffset:NaN}),/angular offset/);
            const joint=world.createRelativeJoint(a,b,desc);
            assert.throws(()=>world.destroyBody(a),/owns joints/);
            assert.throws(()=>world.readMouseState(joint),/mouse joint/);
            assert.throws(()=>world.readDistanceJoint(joint),/distance joint/);
            assert.throws(()=>world.readSpringTuning(joint),/spring joint/);
            assert.throws(()=>world.readRevoluteState(joint),/revolute joint/);
            assert.throws(()=>world.readPrismaticState(joint),/prismatic joint/);
            assert.throws(()=>world.readWeldTuning(joint),/weld joint/);
            assert.throws(()=>world.readWheelState(joint),/wheel joint/);
            near(world.readBody(b).position.y,-ratio,.001*ratio);
            ticks(1);
            const loaded=world.readRelativeState(joint);
            assert.ok(Object.isFrozen(loaded)&&Object.isFrozen(loaded.linearOffset)
                &&Object.isFrozen(loaded.currentLinearOffset)&&Object.isFrozen(loaded.currentForce));
            near(loaded.linearOffset.x,2*ratio,.001*ratio);near(loaded.angularOffset,.5,.001);
            near(loaded.maxForce,.5,.001);near(loaded.maxTorque,.02,.001);
            near(loaded.correctionFactor,.3,.001);
            assert.ok(force(loaded)>.1&&force(loaded)<=.51);
            assert.ok(Math.abs(loaded.currentTorque)>.005&&Math.abs(loaded.currentTorque)<=.021);
            const strong={...desc,maxForce:20,maxTorque:2};
            world.setRelativeSettings(joint,strong);ticks(180);
            let state=world.readRelativeState(joint);
            near(state.currentLinearOffset.x,2*ratio,.05*ratio);near(state.currentLinearOffset.y,0,.05*ratio);
            near(state.currentAngularOffset,.5,.05);
            near(world.readBody(b).position.x,ratio,.05*ratio);near(world.readBody(b).position.y,ratio,.05*ratio);
            assert.throws(()=>world.setRelativeSettings(joint,{...strong,linearOffset:{x:-2*ratio,y:0},maxTorque:NaN}),/max torque/);
            near(world.readRelativeState(joint).linearOffset.x,2*ratio,.001*ratio);
            const reverse={...strong,linearOffset:{x:-ratio,y:0},angularOffset:-.7};
            world.setRelativeSettings(joint,{...reverse,correctionFactor:0});ticks(180);
            state=world.readRelativeState(joint);
            near(state.currentLinearOffset.x,2*ratio,.05*ratio);near(state.currentAngularOffset,.5,.05);
            world.setRelativeSettings(joint,reverse);ticks(360,1/120);
            state=world.readRelativeState(joint);
            near(state.currentLinearOffset.x,-ratio,.05*ratio);near(state.currentAngularOffset,-.7,.05);
            const target={...strong,linearOffset:{x:3*ratio,y:0},angularOffset:1};
            world.setRelativeSettings(joint,target);ticks(1);
            world.setRelativeSettings(joint,{...target,maxForce:0,maxTorque:0});
            world.setVelocity(b,{x:0,y:0});world.setBodyControl(b,{property:'angularVelocity',value:0});
            const released=world.readRelativeState(joint);ticks(180);
            state=world.readRelativeState(joint);
            near(force(state),0,.001);near(state.currentTorque,0,.001);
            near(state.currentLinearOffset.x,released.currentLinearOffset.x,.01*ratio);
            near(state.currentLinearOffset.y,released.currentLinearOffset.y,.01*ratio);
            near(state.currentAngularOffset,released.currentAngularOffset,.01);
            world.setRelativeSettings(joint,strong);ticks(180);
            near(world.readRelativeState(joint).currentLinearOffset.x,2*ratio,.05*ratio);
            world.setBodyControl(b,{property:'enabled',value:false});
            assert.throws(()=>world.setRelativeSettings(joint,strong),/dependency/);
            world.setBodyControl(b,{property:'enabled',value:true});
            world.setRelativeSettings(joint,strong);
            world.destroyShape(shape);assert.throws(()=>world.destroyBody(b),/owns joints/);
            world.destroyJoint(joint);assert.throws(()=>world.readRelativeState(joint),/Stale/);
            const rope=world.createRopeJoint(a,b,{localAnchorA:{x:0,y:0},localAnchorB:{x:0,y:0},length:ratio,collideConnected:false});
            assert.throws(()=>world.readRelativeState(rope),/relative joint/);
            assert.throws(()=>world.setRelativeSettings(rope,strong),/relative joint/);
            world.destroyJoint(rope);world.destroyBody(b);world.destroyBody(a);
            const c=world.createBody('static',scene(0,0)),d=world.createBody('dynamic',scene(0,0));
            world.createRelativeJoint(c,d,strong);
        }finally{world.close();}
    });

    test('relative capability is optional and independent of other joints',async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const host=await makeHost();
        const facade=omitted=>new Proxy({},{get(_target,key){
            if(omitted.includes(key))return undefined;
            const value=Reflect.get(host,key,host);
            return typeof value==='function'?value.bind(host):value;
        }});
        const desc={linearOffset:{x:0,y:0},angularOffset:0,maxForce:20,maxTorque:2,correctionFactor:.3,collideConnected:false};
        const missing=new Box2DPhysicsWorld(facade(['readRelativeState']),{capacity:4,solverSubsteps:4});
        try{
            assert.equal(missing.supportsRelativeJoints,false);assert.equal(missing.supportsMouseJoints,true);
            const a=missing.createBody('static',scene(0,0)),b=missing.createBody('dynamic',scene(0,0));
            assert.throws(()=>missing.createRelativeJoint(a,b,desc),/does not support relative joints/);
        }finally{missing.close();}
        const independent=new Box2DPhysicsWorld(facade(['createDistanceJoint','createRevoluteJoint','createPrismaticJoint',
            'createWeldJoint','createWheelJoint','createMouseJoint']),{capacity:4,solverSubsteps:4});
        try{
            assert.equal(independent.supportsDistanceJoints,false);assert.equal(independent.supportsMouseJoints,false);
            assert.equal(independent.supportsRelativeJoints,true);
            const a=independent.createBody('static',scene(0,0)),b=independent.createBody('dynamic',scene(0,0));
            const joint=independent.createRelativeJoint(a,b,desc);
            near(independent.readRelativeState(joint).correctionFactor,.3,.001);
        }finally{independent.close();}
    });

    test('RelativeJoint2D adapter captures local auto offsets and preserves runtime overrides',async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const {Box2DRigidBody}=await rigid;
        const {Box2DRelativeJoint}=await import(url(source('physics-2d/box2d-v3/relative-joint.ts')
            .replaceAll("from './joint';",'from '+JSON.stringify(jointBase)+';')
            .replace("from '../framework/physics-types';",'from '+JSON.stringify(types)+';')));
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:12,solverSubsteps:4});
        const ratio=Number(ratioSource()),tasks=[],schedule=task=>tasks.push(task),drain=()=>{while(tasks.length)tasks.shift()();};
        const node=(x,y,angle)=>({worldPosition:{x,y,z:0},worldRotation:{x:0,y:0,z:Math.sin(angle/2),w:Math.cos(angle/2)},
            setWorldPosition(x,y,z){this.worldPosition={x,y,z};},
            setWorldRotationFromEuler(_x,_y,z){const r=z*Math.PI/360;this.worldRotation={x:0,y:0,z:Math.sin(r),w:Math.cos(r)};}});
        const bodyComp=(n,type)=>({node:n,type,group:1,allowSleep:true,gravityScale:0,linearDamping:0,angularDamping:0,
            fixedRotation:false,bullet:false,awakeOnLoad:true,enabledContactListener:false,
            _getPhysicsInitialVelocity:()=>({linear:{x:0,y:0},angular:0})});
        const a=new Box2DRigidBody(world,schedule),b=new Box2DRigidBody(world,schedule);
        // The auto path must not read the legacy getters (which mutate
        // serialized fields and return a world-space linear delta).
        const comp={autoCalcOffset:true,maxForce:20,maxTorque:2,correctionFactor:.3,collideConnected:false,
            get linearOffset(){if(this.autoCalcOffset)throw Error('legacy auto linear getter used');return this.manualLinear;},
            get angularOffset(){if(this.autoCalcOffset)throw Error('legacy auto angular getter used');return this.manualAngle;},
            manualLinear:{x:ratio,y:0},manualAngle:450};
        const joint=new Box2DRelativeJoint(world,schedule,()=>[a,b]);
        const ticks=n=>{for(let i=0;i<n;i++)world.step(1/60);};
        try{
            world.setGravity({x:0,y:0});
            joint.initialize(comp);joint.onEnable();drain();assert.equal(joint.impl,null);
            a.initialize(bodyComp(node(ratio,-ratio,Math.PI/2),0));
            b.initialize(bodyComp(node(ratio,ratio,Math.PI/2+.5),2));
            a.onEnable();b.onEnable();drain();
            const shape=world.createCircle(b.impl,ratio/4,1);
            world.syncSceneToPhysics();
            const handle=joint.impl;assert.ok(handle);
            let state=world.readRelativeState(handle);
            near(state.linearOffset.x,2*ratio,.001*ratio);near(state.linearOffset.y,0,.001*ratio);
            near(state.angularOffset,.5,.001);ticks(180);
            near(world.readBody(b.impl).position.y,ratio,.05*ratio);
            const target={x:-ratio,y:0};
            joint.setLinearOffset(target);target.x=100*ratio;
            joint.setAngularOffset(-450);joint.setMaxForce(30);joint.setMaxTorque(3);joint.setCorrectionFactor(.4);
            assert.throws(()=>joint.setLinearOffset({x:Infinity,y:0}),/linear offset/);
            assert.throws(()=>joint.setAngularOffset(NaN),/angular offset/);
            assert.throws(()=>joint.setMaxForce(-1),/max force/);
            assert.throws(()=>joint.setMaxTorque(-1),/max torque/);
            assert.throws(()=>joint.setCorrectionFactor(1.1),/correction factor/);
            drain();assert.equal(joint.impl,handle);ticks(180);
            state=world.readRelativeState(handle);
            near(state.linearOffset.x,-ratio,.001*ratio);near(state.currentLinearOffset.x,-ratio,.05*ratio);
            near(state.angularOffset,-Math.PI/2,.001);near(state.currentAngularOffset,-Math.PI/2,.05);
            near(state.maxForce,30,.001);near(state.maxTorque,3,.001);near(state.correctionFactor,.4,.001);
            world.syncPhysicsToScene();b.onDisable();drain();assert.equal(joint.impl,null);
            b.onEnable();drain();world.syncSceneToPhysics();assert.ok(joint.impl);assert.notEqual(joint.impl,handle);
            assert.throws(()=>world.readRelativeState(handle),/Stale/);
            state=world.readRelativeState(joint.impl);
            near(state.linearOffset.x,-ratio,.001*ratio);near(state.angularOffset,-Math.PI/2,.001);
            near(state.maxForce,30,.001);
            const previous=joint.impl;comp.autoCalcOffset=false;joint.apply();drain();
            assert.notEqual(joint.impl,previous);ticks(180);
            state=world.readRelativeState(joint.impl);
            near(state.linearOffset.x,ratio,.001*ratio);near(state.currentLinearOffset.x,ratio,.05*ratio);
            near(state.angularOffset,Math.PI/2,.001);near(state.currentAngularOffset,Math.PI/2,.05);
            near(state.maxForce,20,.001);near(state.maxTorque,2,.001);near(state.correctionFactor,.3,.001);
            // Re-enable auto and capture the current scene pose on apply.
            world.syncPhysicsToScene();comp.autoCalcOffset=true;joint.apply();drain();
            state=world.readRelativeState(joint.impl);
            near(state.linearOffset.x,ratio,.05*ratio);near(state.angularOffset,Math.PI/2,.05);
            world.destroyShape(shape);b.onDestroy();drain();assert.equal(joint.impl,null);
            joint.onDestroy();a.onDestroy();drain();
        }finally{world.close();}
    });

    test('RelativeJoint2D world-origin auto capture and lifecycle release all slots',async()=>{
        const {Box2DPhysicsWorld}=await runtime;
        const {Box2DRigidBody}=await rigid;
        const {Box2DRelativeJoint}=await import(url(source('physics-2d/box2d-v3/relative-joint.ts')
            .replaceAll("from './joint';",'from '+JSON.stringify(jointBase)+';')
            .replace("from '../framework/physics-types';",'from '+JSON.stringify(types)+';')));
        const world=new Box2DPhysicsWorld(await makeHost(),{capacity:3,solverSubsteps:4});
        const ratio=Number(ratioSource()),tasks=[],schedule=task=>tasks.push(task),drain=()=>{while(tasks.length)tasks.shift()();};
        const node={worldPosition:{x:ratio,y:0,z:0},worldRotation:{x:0,y:0,z:Math.SQRT1_2,w:Math.SQRT1_2},
            setWorldPosition(){},setWorldRotationFromEuler(){}};
        const body=new Box2DRigidBody(world,schedule);
        const joint=new Box2DRelativeJoint(world,schedule,()=>[body,null]);
        try{
            body.initialize({node,type:2,group:1,allowSleep:true,gravityScale:0,linearDamping:0,angularDamping:0,
                fixedRotation:false,bullet:false,awakeOnLoad:true,enabledContactListener:false,
                _getPhysicsInitialVelocity:()=>({linear:{x:0,y:0},angular:0})});
            body.onEnable();drain();
            joint.initialize({autoCalcOffset:true,maxForce:20,maxTorque:2,correctionFactor:.3,collideConnected:false});
            for(let i=0;i<3;i++){
                joint.onEnable();drain();assert.ok(joint.impl);
                const state=world.readRelativeState(joint.impl);
                near(state.linearOffset.x,0,.001*ratio);near(state.linearOffset.y,ratio,.001*ratio);
                near(state.angularOffset,-Math.PI/2,.001);
                joint.onDisable();drain();assert.equal(joint.impl,null);
            }
            joint.onEnable();drain();body.onDestroy();drain();assert.equal(joint.impl,null);assert.equal(body.impl,null);
            joint.onDestroy();drain();
            for(let i=0;i<3;i++)world.createBody('static',scene(i*ratio,0));
        }finally{world.close();}
    });

    test('world-only plugin makes missing capabilities explicit and rejects older host before allocation',async()=>{
        const {createBox2DWorldPlugin,Box2DPhysicsWorld}=await runtime;
        const host=await makeHost();
        const options={capacity:8,solverSubsteps:4};
        const plugin=createBox2DWorldPlugin(host,options);
        assert.equal(plugin.id,'cocos.box2d-v3-world');
        assert.deepEqual(Object.keys(plugin.adapters),['PhysicsWorld']);
        assert.equal(plugin.operations.raycast,false);
        let allocated=false;
        const incomplete={createWorld(){allocated=true;}};
        assert.throws(()=>new Box2DPhysicsWorld(incomplete,options),/scene controls/);
        assert.equal(allocated,false);
        const world=new plugin.adapters.PhysicsWorld();
        try{
            assert.throws(()=>world.testPoint({x:0,y:0}),/Unsupported/);
            assert.throws(()=>world.createBody('animated',scene(0,0)),/Unsupported/);
        }finally{world.close();}
    });
}
module.exports={registerWorldTests};
