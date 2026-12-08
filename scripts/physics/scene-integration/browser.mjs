// Real compiled Engine APIs, real scene graph, real NodeActivator and
// ComponentScheduler. Intentionally no renderer/game.init/Director.tick:
// initialize the physics system explicitly and drive its fixed step.
import createModule from '/solver/cocos-box2d-wasm-host.mjs';
const checks=[];
const engineErrors=[];
const originalConsoleError=console.error;
// The real ComponentScheduler reports some lifecycle exceptions through
// the Engine logger and continues. Retain the first errors for CI, instead
// of reporting only a later world-fault exception.
console.error=(...args)=>{
    if(engineErrors.length<16)engineErrors.push(args.map(value=>String(value?.stack||value)).join(' ').slice(0,4096));
    originalConsoleError.apply(console,args);
};
function requireNoEngineErrors(stage){
    if(engineErrors.length)throw Error(stage+': '+engineErrors[0]);
}
function check(value,label){if(!value)throw Error(label);checks.push(label);}
function near(a,b,t){return Number.isFinite(a)&&Math.abs(a-b)<=t;}
let cc, scene, system, world;
async function run(){
    const config=await(await fetch('/config.json')).json();
    cc=await import(config.entry);
    // Bind the actual debug error channel to the observed browser console.
    // No scheduler, component, solver or Engine source is substituted.
    cc._resetDebugSetting(cc.DebugMode.ERROR);
    check(typeof cc.Node==='function'&&typeof cc.Scene==='function'&&typeof cc.PhysicsSystem2D==='function','Compiled public Engine exports');
    check(typeof cc.createBox2DComponentPlugin==='function'&&typeof cc.Box2DWasmHost==='function','Compiled backend exports');
    const module=await createModule();
    const host=new cc.Box2DWasmHost(module);
    const plugin=cc.createBox2DComponentPlugin(host,{capacity:48,solverSubsteps:4});
    cc.registerPhysics2DBackend(plugin);cc.selectPhysics2DBackend(plugin.id);
    check(cc.selector.physicsWorld===null,'Explicit backend selected before world initialization');
    cc.PhysicsSystem2D.constructAndRegister();
    system=cc.PhysicsSystem2D.instance;world=system.physicsWorld;
    check(cc.director.getSystem(cc.PhysicsSystem2D.ID)===system,'Real Director system registration');
    check(world instanceof cc.Box2DPhysicsWorld,'Selected concrete PhysicsWorld');
    const ratio=cc.PHYSICS_2D_PTM_RATIO;
    // Probe the compiled bridge independently of Component activation.
    // Each handle must be read and released before entering the Scene test.
    for(const type of ['static','dynamic']){
        const probe=world.createBody(type,{
            readPose:()=>({position:{x:ratio,y:2*ratio},angle:0}),
            writePose(){},
        });
        const state=world.readBody(probe);
        check(near(state.position.x,ratio,.001*ratio)&&near(state.position.y,2*ratio,.001*ratio),
            'Compiled bridge '+type+' body pose roundtrip');
        world.destroyBody(probe);
    }
    // Verify nonzero rows, distinct poses/angles and velocities through the
    // actual bundled batch read path. No solver step is needed for this check.
    const expected=[
        {position:{x:3*ratio,y:5*ratio},angle:.3,velocity:{x:ratio,y:-2*ratio}},
        {position:{x:-4*ratio,y:7*ratio},angle:-.6,velocity:{x:-3*ratio,y:ratio}},
    ];
    const written=[];
    const probes=expected.map((value,index)=>world.createBody('dynamic',{
        readPose:()=>value,
        writePose:pose=>{written[index]=pose;},
    }));
    probes.forEach((handle,index)=>world.setVelocity(handle,expected[index].velocity));
    // Pinned Box2D b2MakeRot uses an approximate deterministic sin/cos.
    // Only input-to-native rotation has this error budget. Scene writeback
    // must reproduce the actual solver snapshot, not approximate it again.
    const nativeAngleTolerance=.002;
    const angleNear=(a,b,t)=>Number.isFinite(a)&&Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)))<=t;
    const matchesPose=(actual,target,positionTolerance,angleTolerance)=>actual
        &&near(actual.position.x,target.position.x,positionTolerance)
        &&near(actual.position.y,target.position.y,positionTolerance)
        &&angleNear(actual.angle,target.angle,angleTolerance);
    const readback=probes.map(handle=>world.readBody(handle));
    for(let index=0;index<probes.length;index++){
        const state=readback[index],target=expected[index];
        check(matchesPose(state,target,.001*ratio,nativeAngleTolerance)&&near(state.velocity.x,target.velocity.x,.001*ratio)
            &&near(state.velocity.y,target.velocity.y,.001*ratio),
            'Compiled bridge individual row '+index+' expected='+JSON.stringify(target)+' actual='+JSON.stringify(state));
    }
    world.syncPhysicsToScene();
    for(let index=0;index<probes.length;index++){
        check(matchesPose(written[index],readback[index],1e-6,1e-7),
            'Compiled bridge batch row '+index+' expected='+JSON.stringify(readback[index])
            +' actual='+JSON.stringify(written[index])+' allWrites='+JSON.stringify(written));
    }
    written.length=0;
    world.setBodyControl(probes[0],{property:'enabled',value:false});
    world.syncPhysicsToScene();
    check(written[0]===undefined&&matchesPose(written[1],readback[1],1e-6,1e-7),'Compiled bridge excludes disabled body from batch');
    probes.forEach(handle=>world.destroyBody(handle));
    requireNoEngineErrors('Compiled bridge preflight');
    const step=n=>{for(let i=0;i<n;i++)system.postUpdate(1/60+1e-8);};
    scene=new cc.Scene('Physics qualification');
    const floor=new cc.Node('Floor'),ball=new cc.Node('Ball');
    floor.parent=scene;ball.parent=scene;
    floor.setPosition(0,-ratio,0);ball.setPosition(0,4*ratio,0);
    const ground=floor.addComponent(cc.RigidBody2D);ground.type=cc.ERigidBody2DType.Static;
    const box=floor.addComponent(cc.BoxCollider2D);box.size=new cc.Size(10*ratio,ratio);
    const body=ball.addComponent(cc.RigidBody2D);body.enabledContactListener=true;
    const circle=ball.addComponent(cc.CircleCollider2D);circle.radius=ratio/2;
    check(!scene.activeInHierarchy&&!body.impl,'Inactive Scene defers Component lifecycle');
    let begin=0, drained=0;
    system.on(cc.Contact2DType.BEGIN_CONTACT,(a,b)=>{
        if(!([a,b].includes(box)&&[a,b].includes(circle)))return;
        if(!system.stepping)throw Error('Contact outside physics step');
        begin++;
        system._callAfterStep({},()=>{drained++;});
    });
    // Use the actual activator (rather than Scene._activate, which also
    // activates render globals requiring an initialized graphics device).
    scene._load();
    cc.director._nodeActivator.activateNode(scene,true);
    requireNoEngineErrors('Scene activation');
    cc.director._compScheduler.startPhase();
    requireNoEngineErrors('Component start');
    check(scene.activeInHierarchy&&body.enabledInHierarchy&&!!body.impl.impl,'Real Scene activation creates body');
    check(!!box.impl.impl&&!!circle.impl.impl,'Real Collider Component activation');
    step(180);
    check(near(ball.worldPosition.y,0,.15*ratio),'Real solver gravity and Node transform writeback');
    check(begin>0&&drained===begin&&!system.stepping,'Contact and deferred after-step lifecycle');
    check(system.testPoint(new cc.Vec2(ball.worldPosition.x,ball.worldPosition.y)).includes(circle),'Point query returns actual Collider');
    const old=body.impl.impl;
    ball.active=false;
    check(!body.enabledInHierarchy&&circle.impl.impl===null,'Node inactive releases collider');
    ball.active=true;
    step(1);
    check(body.enabledInHierarchy&&!!body.impl.impl&&!!circle.impl.impl,'Node reactivation restores resource');
    // Public enabled property uses the actual ComponentScheduler.
    circle.enabled=false;check(circle.impl.impl===null,'Component disable releases shape');
    circle.enabled=true;step(1);check(!!circle.impl.impl,'Component re-enable restores shape');
    system.gravity=new cc.Vec2(0,0);
    const parent=new cc.Node('Joint parent');parent.setPosition(20*ratio,0,0);parent.parent=scene;
    const anchor=parent.addComponent(cc.RigidBody2D);anchor.type=cc.ERigidBody2DType.Static;
    const moving=new cc.Node('Joint body');moving.active=false;moving.parent=scene;moving.setPosition(22*ratio,0,0);
    const movingBody=moving.addComponent(cc.RigidBody2D);
    const shape=moving.addComponent(cc.CircleCollider2D);shape.radius=ratio/4;
    const relative=moving.addComponent(cc.RelativeJoint2D);relative.connectedBody=anchor;relative.autoCalcOffset=true;
    relative.maxForce=100;relative.maxTorque=10;
    moving.active=true;cc.director._compScheduler.startPhase();step(1);
    check(!!relative.impl.impl,'Actual RelativeJoint2D connected body resolves');
    let state=world.readRelativeState(relative.impl.impl);
    check(near(state.linearOffset.x,-2*ratio,.01*ratio),'Auto offset uses body-local origin');
    relative.autoCalcOffset=false;relative.linearOffset=new cc.Vec2(-ratio,0);relative.angularOffset=0;relative.apply();
    step(180);state=world.readRelativeState(relative.impl.impl);
    check(near(state.currentLinearOffset.x,-ratio,.05*ratio),'Public RelativeJoint2D update converges');
    // Actual engine clone/serialization path, internal references remap
    // without copying runtime native handles from the active components.
    const group=new cc.Node('Clone template');group.active=false;
    const ca=new cc.Node('A'),cb=new cc.Node('B');ca.parent=group;cb.parent=group;
    ca.setPosition(30*ratio,0,0);cb.setPosition(32*ratio,0,0);
    const a=ca.addComponent(cc.RigidBody2D);a.type=cc.ERigidBody2DType.Static;
    const b=cb.addComponent(cc.RigidBody2D);
    const spring=cb.addComponent(cc.SpringJoint2D);spring.connectedBody=a;spring.autoCalcDistance=false;spring.distance=2*ratio;
    const clone=cc.instantiate(group),cloneA=clone.children[0].getComponent(cc.RigidBody2D),
        cloneB=clone.children[1].getComponent(cc.RigidBody2D),cloneSpring=clone.children[1].getComponent(cc.SpringJoint2D);
    check(clone!==group&&cloneA!==a&&cloneB!==b&&cloneSpring.connectedBody===cloneA,'Actual Node clone remaps physics component reference');
    check(!cloneA.impl&&!cloneB.impl&&!cloneSpring.impl,'Clone has no solver resources before activation');
    clone.parent=scene;clone.active=true;step(1);
    check(!!cloneSpring.impl.impl&&!!cloneB.impl.impl,'Cloned components activate through scene graph');
    const handle=relative.impl.impl;
    moving.destroy();cc.CCObject._deferredDestroy();
    check(relative.impl.impl===null,'Deferred Node destruction releases joint');
    let stale=false;try{world.readRelativeState(handle);}catch{stale=true;}
    check(stale,'Destroyed joint handle is stale');
    clone.destroy();group.destroy();cc.CCObject._deferredDestroy();
    // Destroy actual scene (including active body/shape components) before
    // closing backend. Every slot must become available again.
    scene.destroy();cc.CCObject._deferredDestroy();scene=null;
    for(let i=0;i<48;i++)world.createBody('static',{readPose:()=>({position:{x:i*ratio,y:0},angle:0}),writePose(){}});
    check(true,'Scene teardown releases all 48 resource slots');
    world.close();world=null;
}
let result;
try{await run();requireNoEngineErrors('Scene qualification');result={status:'pass',checks};}
catch(error){result={status:'fail',checks,error:String(error?.stack||error)};}
finally{
    try{if(scene){scene.destroy();cc.CCObject._deferredDestroy();}if(world)world.close();}
    catch(error){result={status:'fail',checks,error:(result.error||'')+'\nCleanup: '+String(error?.stack||error)};}
}
if(engineErrors.length){
    result={...result,status:'fail',error:result.error||'Engine logged lifecycle errors',engineErrors};
}
console.error=originalConsoleError;
document.body.textContent=JSON.stringify(result,null,2);
await fetch('/result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(result)});
