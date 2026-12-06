'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {stripTypeScriptTypes}=require('node:module');
const root=path.join(__dirname,'../..');
const uri=source=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'transform'})).toString('base64');
const registry=uri(fs.readFileSync(path.join(root,'cocos/physics-shared/backend-plugin.ts'),'utf8'));
let nonce=0;
// Run actual selector factories with minimal engine enum/log stand-ins. No
// solver or scene graph mock is used to claim physical simulation conformance.
async function selector(dimension){
    const file=dimension==='3d'?'cocos/physics/framework/physics-selector.ts':'cocos/physics-2d/framework/physics-selector.ts';
    const source=fs.readFileSync(path.join(root,file),'utf8').replace(/^import\s[\s\S]*?;\n/gm,'');
    const mock=`
import {PhysicsBackendRegistry} from ${JSON.stringify(registry)};
const EDITOR=false, TEST=false, DEBUG=false, EDITOR_NOT_IN_PREVIEW=false;
export const warnings=[];
const warn=s=>warnings.push(s),log=()=>{},errorID=()=>{};
const cclegacy={_global:{}};
export const EColliderType={BOX:0,SPHERE:1,CAPSULE:2,CYLINDER:3,CONE:4,MESH:5,TERRAIN:6,SIMPLEX:7,PLANE:8};
export const ECollider2DType={BOX:0,CIRCLE:1,POLYGON:2};
export const EJoint2DType={SPRING:0,DISTANCE:1,FIXED:2,MOUSE:3,RELATIVE:4,SLIDER:5,WHEEL:6,HINGE:7};
export const EConstraintType={POINT_TO_POINT:0,HINGE:1,FIXED:2,CONFIGURABLE:3};
export const ECharacterControllerType={BOX:0,CAPSULE:1};
`;
    return import(uri(mock+source+'\n// isolated '+(++nonce)));
}
class World {constructor(){this.name='world';}setGravity(){}setAllowSleep(){}}
class Body {constructor(){this.name='body';}}
class Box {constructor(){this.name='box';}}
class Sphere {constructor(){this.name='sphere';}}
const plugin=(id='studio.external',adapters={PhysicsWorld:World,RigidBody:Body,BoxShape:Box})=>({apiVersion:1,id,version:'1.0.0',adapters});

test('3D explicit plugin selection uses existing component factory slots without legacy overwrite',async()=>{
    const p=await selector('3d'),input=plugin('studio.external',{PhysicsWorld:World,RigidBody:Body,BoxShape:Box,SphereShape:Sphere});
    p.registerPhysics3DBackend(input);
    assert.equal(p.selector.id,'');
    input.adapters.SphereShape=Box;
    p.selectPhysics3DBackend('studio.external');
    p.selector.register('bullet',{PhysicsWorld:class Legacy{}});
    assert.equal(p.selector.id,'studio.external');
    assert.equal(p.listPhysics3DBackends().length,1);
    assert.ok(p.createPhysicsWorld() instanceof World);
    assert.ok(p.createRigidBody() instanceof Body);
    assert.ok(p.createShape(p.EColliderType.BOX) instanceof Box);
    assert.ok(p.createShape(p.EColliderType.SPHERE) instanceof Sphere);
    assert.equal(p.getPhysics3DCapability('SphereCollider').state,'adapter-present');
    assert.throws(()=>p.createShape(p.EColliderType.CAPSULE),e=>e.name==='PhysicsCapabilityError'&&e.diagnostic.capability==='CapsuleCollider');
    assert.equal(p.checkPhysics3DCapability('Cloth'),false);
    assert.equal(p.getPhysics3DCapability('SoftBody3D').state,'not-integrated');
    assert.ok(p.warnings.some(w=>w.includes('Cloth')));
    assert.throws(()=>p.selectPhysics3DBackend('studio.external'),/closed/);
    assert.throws(()=>p.selector.switchTo('bullet'),/Cannot switch/);
    assert.throws(()=>p.selector.register('studio.external',{}),/Cannot replace/);
});
test('2D plugin missing collider or joint is rejected in release, not a null solver',async()=>{
    const p=await selector('2d');
    p.registerPhysics2DBackend(plugin());
    p.selectPhysics2DBackend('studio.external');
    p.selector.register('box2d',{PhysicsWorld:class Legacy{}});
    assert.ok(p.createPhysicsWorld() instanceof World);
    assert.ok(p.createShape(p.ECollider2DType.BOX) instanceof Box);
    assert.ok(p.createRigidBody() instanceof Body);
    assert.throws(()=>p.createShape(p.ECollider2DType.CIRCLE),e=>e.diagnostic.code==='PHYSICS_CAPABILITY_UNSUPPORTED');
    assert.throws(()=>p.createJoint(p.EJoint2DType.HINGE),/HingeJoint2D/);
    assert.equal(p.checkPhysics2DCapability('SoftBody2D'),false);
    assert.equal(p.getPhysics2DCapability('Cloth2D').code,'PHYSICS_CAPABILITY_NOT_INTEGRATED');
    assert.ok(p.warnings.length>=3);
    assert.throws(()=>p.registerPhysics2DBackend(plugin('studio.other')),/closed/);
});
test('plugin validation rejects reserved IDs, duplicate, unsupported slots and implicit switches',async()=>{
    const p=await selector('3d');
    for(const input of [
        plugin('bullet'),plugin('constructor'),{...plugin(),apiVersion:2},
        plugin('studio.invalid',{BoxShape:Box}),plugin('studio.invalid',{PhysicsWorld:()=>({})}),
        plugin('studio.invalid',{PhysicsWorld:World,Cloth:Box}),
    ])assert.throws(()=>p.registerPhysics3DBackend(input));
    p.registerPhysics3DBackend(plugin());
    assert.throws(()=>p.registerPhysics3DBackend(plugin()),/already registered/);
    assert.throws(()=>p.selector.switchTo('studio.external'),/explicitly/);
    assert.throws(()=>p.selectPhysics3DBackend('studio.unknown'),/not registered/);
    p.selector.register('bullet',{PhysicsWorld:World});
    assert.ok(p.createPhysicsWorld() instanceof World);
    assert.throws(()=>p.selectPhysics3DBackend('studio.external'),/closed/);
});
test('legacy 3D registration and missing-shape placeholder behavior preserved',async()=>{
    const p=await selector('3d');
    p.selector.register('bullet',{PhysicsWorld:World,BoxShape:Box});
    assert.ok(p.createPhysicsWorld() instanceof World);
    assert.ok(p.createShape(p.EColliderType.BOX) instanceof Box);
    assert.equal(p.createShape(p.EColliderType.SPHERE).impl,null);
    assert.ok(p.warnings.some(w=>w.includes('SphereCollider')));
});
