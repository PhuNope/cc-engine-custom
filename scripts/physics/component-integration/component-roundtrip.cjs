'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createEngineFixture } = require('./engine-fixture.cjs');

const jointNames = ['Distance','Spring','Hinge','Slider','Fixed','Wheel','Mouse','Relative'];
const near = (v,e,t) => assert.ok(Number.isFinite(v)&&Math.abs(v-e)<=t, 'Expected '+v+' near '+e);

function registerComponentIntegrationTests (makeHost) {
    test('real physics system + selector + public components + solver (isolated engine boundaries)', async()=>{
        const e=createEngineFixture(), host=await makeHost(), load=e.load;
        const api=load('physics-2d/framework/physics-selector');
        const {PhysicsSystem2D}=load('physics-2d/framework/physics-system');
        const {createBox2DComponentPlugin}=load('physics-2d/box2d-v3/component-plugin');
        const {RigidBody2D}=load('physics-2d/framework/components/rigid-body-2d');
        const {BoxCollider2D}=load('physics-2d/framework/components/colliders/box-collider-2d');
        const {CircleCollider2D}=load('physics-2d/framework/components/colliders/circle-collider-2d');
        const types=load('physics-2d/framework/physics-types'), ratio=types.PHYSICS_2D_PTM_RATIO;
        const plugin=createBox2DComponentPlugin(host,{capacity:32,solverSubsteps:4});
        api.registerPhysics2DBackend(plugin);
        api.selectPhysics2DBackend(plugin.id);
        api.selector.register('box2d',{PhysicsWorld:class {constructor(){throw Error('Legacy backend used');}}});
        assert.equal(api.selector.id,plugin.id);
        assert.equal(api.selector.physicsWorld,null);
        e.director.emit(e.DirectorEvent.INIT);
        const system=PhysicsSystem2D.instance, world=system.physicsWorld;
        assert.equal(e.systems.get(PhysicsSystem2D.ID).system,system);
        assert.ok(world instanceof plugin.adapters.PhysicsWorld);
        const step=n=>{for(let i=0;i<n;i++)system.postUpdate(1/60+1e-8);};
        const activate=c=>{c.onLoad();c.onEnable();return c;};
        const dispose=c=>{c.onDisable();c.onDestroy();};
        try{
            for(const capability of ['RigidBody2D','BoxCollider2D','CircleCollider2D',...jointNames.map(n=>n+'Joint2D')])
                assert.equal(api.getPhysics2DCapability(capability).state,'adapter-present',capability);
            assert.equal(api.checkPhysics2DCapability('SoftBody2D'),false);
            assert.equal(api.checkPhysics2DCapability('Cloth2D'),false);
            assert.throws(()=>api.createShape(types.ECollider2DType.POLYGON),/PolygonCollider2D/);
            assert.ok(e.warnings.some(w=>w.includes('SoftBody2D')));
            assert.throws(()=>api.selectPhysics2DBackend(plugin.id),/world exists/);
            const floor=new e.SceneNode(0,-ratio), ball=new e.SceneNode(0,4*ratio);
            const ground=floor.attach(RigidBody2D);ground.type=types.ERigidBody2DType.Static;
            const dynamic=ball.attach(RigidBody2D);dynamic.enabledContactListener=true;
            const box=floor.attach(BoxCollider2D);box.size=new e.Size(10*ratio,ratio);
            const circle=ball.attach(CircleCollider2D);circle.radius=ratio/2;
            // Deliberately initialize collider before its rigid body adapter.
            activate(box);activate(circle);activate(ground);activate(dynamic);
            let began=0,drained=0;
            system.on(types.Contact2DType.BEGIN_CONTACT, (a,b)=>{
                if(!([a,b].includes(circle)&&[a,b].includes(box)))return;
                began++;
                assert.equal(system.stepping,true);
                const before=drained;
                system._callAfterStep({},()=>{drained++;});
                assert.equal(drained,before);
            });
            step(180);
            assert.ok(began>=1&&drained===began,'Real collision and deferred callback required');
            assert.equal(system.stepping,false);
            near(ball.worldPosition.y,0,.15*ratio);
            assert.ok(system.testPoint(new e.Vec2(ball.worldPosition.x,ball.worldPosition.y)).includes(circle));
            assert.deepEqual(e.directorEvents.slice(0,4),['before','after','before','after']);
            // Use a fresh stationary pair away from the floor to exercise
            // every public joint factory, setters and component teardown.
            system.gravity=new e.Vec2(0,0);
            const an=new e.SceneNode(20*ratio,0),bn=new e.SceneNode(22*ratio,0);
            const a=an.attach(RigidBody2D);a.type=types.ERigidBody2DType.Static;activate(a);
            const b=bn.attach(RigidBody2D);activate(b);
            const bc=bn.attach(CircleCollider2D);bc.radius=ratio/4;activate(bc);
            for(const name of jointNames.filter(n=>n!=='Mouse')){
                const Type=load('physics-2d/framework/components/joints/'+name.toLowerCase()+'-joint-2d')[name+'Joint2D'];
                const j=bn.attach(Type);j.connectedBody=a;
                if(name==='Distance'){j.autoCalcDistance=false;j.maxLength=2*ratio;}
                if(name==='Spring'){j.autoCalcDistance=false;j.distance=2*ratio;}
                if(name==='Slider'){j.autoCalcAngle=false;j.angle=0;}
                if(name==='Fixed'||name==='Hinge'||name==='Slider'||name==='Wheel')j.connectedAnchor=new e.Vec2(2*ratio,0);
                activate(j);j.start?.();assert.ok(j.impl.impl,name+' missing handle');
                const handle=j.impl.impl;
                if(name==='Spring'){j.frequency=3;near(world.readSpringTuning(handle).frequency,3,.001);}
                if(name==='Wheel'){j.motorSpeed=180;j.enableMotor=true;near(world.readWheelState(handle).motorSpeed,Math.PI,.001);}
                if(name==='Relative'){j.correctionFactor=.6;near(world.readRelativeState(handle).correctionFactor,.6,.001);}
                j.onDisable();assert.equal(j.impl.impl,null,name+' did not release');
                j.onEnable();assert.ok(j.impl.impl);assert.notEqual(j.impl.impl,handle);
                dispose(j);
            }
            // Real mouse-input adapter on the boundary event emitter, with
            // the actual selector's point-query and collider/body resolver.
            const {MouseJoint2D}=load('physics-2d/framework/components/joints/mouse-joint-2d');
            const mouse=bn.attach(MouseJoint2D);activate(mouse);
            const touch=(id,x,y)=>({getID:()=>id,windowId:0,simulate:false,getUILocation:()=>new e.Vec2(x,y)});
            assert.equal(e.input.listenerCount(e.InputEventType.TOUCH_START),1);
            e.input.emit(e.InputEventType.TOUCH_START,touch(1,bn.worldPosition.x,bn.worldPosition.y));
            assert.ok(mouse.impl.impl);assert.equal(mouse.connectedBody,b);
            e.input.emit(e.InputEventType.TOUCH_MOVE,touch(2,99*ratio,0));
            const original=world.readMouseState(mouse.impl.impl).target.x;
            e.input.emit(e.InputEventType.TOUCH_MOVE,touch(1,original+ratio,0));
            near(world.readMouseState(mouse.impl.impl).target.x,original+ratio,.001*ratio);
            step(120);
            e.input.emit(e.InputEventType.TOUCH_CANCEL,touch(1,0,0));assert.equal(mouse.impl.impl,null);
            dispose(mouse);assert.equal(e.input.listenerCount(e.InputEventType.TOUCH_START),0);
            dispose(bc);dispose(b);dispose(a);dispose(circle);dispose(dynamic);dispose(box);dispose(ground);
            // All 32 slots are reusable after public component teardown.
            for(let i=0;i<32;i++)world.createBody('static',{readPose:()=>({position:{x:i*ratio,y:0},angle:0}),writePose(){}});
        }finally{world.close();}
    });

    test('component plugin capability gating is enforced by the real selector in release mode',async()=>{
        const e=createEngineFixture(), host=await makeHost();
        const api=e.load('physics-2d/framework/physics-selector');
        const {createBox2DComponentPlugin}=e.load('physics-2d/box2d-v3/component-plugin');
        const partial=new Proxy({},{get(_target,key){
            if(key==='readRelativeState'||key==='queryShapes')return undefined;
            const value=Reflect.get(host,key,host);return typeof value==='function'?value.bind(host):value;
        }});
        const plugin=createBox2DComponentPlugin(partial,{capacity:4,solverSubsteps:4});
        api.registerPhysics2DBackend(plugin);api.selectPhysics2DBackend(plugin.id);
        assert.equal(api.getPhysics2DCapability('RelativeJoint2D').state,'unsupported');
        assert.equal(api.getPhysics2DCapability('MouseJoint2D').state,'unsupported');
        assert.equal(api.getPhysics2DCapability('WheelJoint2D').state,'adapter-present');
        const types=e.load('physics-2d/framework/physics-types');
        assert.throws(()=>api.createJoint(types.EJoint2DType.RELATIVE),/RelativeJoint2D/);
        assert.throws(()=>api.createJoint(types.EJoint2DType.MOUSE),/MouseJoint2D/);
        assert.equal(api.getPhysics2DOperation('testPoint').state,'unsupported');
    });
}
module.exports={registerComponentIntegrationTests};
