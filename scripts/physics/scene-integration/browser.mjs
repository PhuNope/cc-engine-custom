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
function checkStale(read,kind,label){
    let error;
    try{read();}catch(cause){error=cause;}
    check(error instanceof Error&&error.message==='Stale or foreign Box2D '+kind,
        label+(error?' (actual: '+String(error)+')':' (handle still readable)'));
}
function captureResource(component,label){
    const adapter=component.impl,handle=adapter?.impl;
    check(!!adapter&&!!handle,label+' owns a live adapter and handle');
    return {component,adapter,handle,label};
}
function checkDestroyed(resource){
    check(!cc.isValid(resource.component)&&resource.component.impl===null,
        resource.label+' Component destroyed and reference cleared');
    check(resource.adapter.impl===null,resource.label+' adapter released native handle');
}
let cc, scene, system, world;
async function readAsset(name,Type){
    const response=await fetch('/fixtures/'+name);
    check(response.ok,'Read fixture '+name);
    const details=new cc.Details();
    const asset=cc.deserialize(await response.text(),details,{
        reportMissingClass:id=>{throw Error('Unknown serialized class '+id);},
    });
    check(asset instanceof Type&&asset.validate(),'Deserialize actual '+name+' asset');
    check(details.uuidList.length===0,'Fixture '+name+' has no unresolved external dependencies');
    requireNoEngineErrors('Deserialize '+name);
    return asset;
}
function inspectPair(root,label){
    const anchorNode=root.getChildByName('Anchor'),mover=root.getChildByName('Mover');
    const anchor=anchorNode?.getComponent(cc.RigidBody2D),body=mover?.getComponent(cc.RigidBody2D);
    const collider=mover?.getComponent(cc.CircleCollider2D),joint=mover?.getComponent(cc.SpringJoint2D);
    check(anchor&&body&&collider&&joint&&joint.connectedBody===anchor&&body.node===mover
        &&anchor.node===anchorNode&&joint.node===mover&&collider.node===mover,label+' restores component and node references');
    check(anchor.type===cc.ERigidBody2DType.Static&&body.type===cc.ERigidBody2DType.Dynamic
        &&body.gravityScale===0&&near(body.linearDamping,.25,1e-7)&&body.enabledContactListener
        &&near(body.linearVelocity.x,.5,1e-7)&&near(body.linearVelocity.y,-.25,1e-7)
        &&collider.radius===8&&collider.density===2&&near(collider.friction,.4,1e-7)
        &&near(collider.restitution,.1,1e-7)&&collider.offset.x===2
        &&!joint.autoCalcDistance&&joint.distance===64&&joint.frequency===4&&near(joint.dampingRatio,.6,1e-7)
        &&mover.position.x===64,label+' restores serialized physics settings');
    check(!root.activeInHierarchy&&[anchor,body,collider,joint].every(c=>c.impl===null),
        label+' has no solver resources before activation');
    return {root,anchor,body,collider,joint};
}
function inspectLivePair(pair,label,ratio){
    const resources=[captureResource(pair.anchor,label+' anchor'),captureResource(pair.body,label+' body'),
        captureResource(pair.collider,label+' collider'),captureResource(pair.joint,label+' spring')];
    const properties=world.readBodyProperties(resources[1].handle);
    const state=world.readBody(resources[1].handle);
    const material=world.readShapeMaterial(resources[2].handle);
    const tuning=world.readSpringTuning(resources[3].handle);
    check(properties.gravityScale===0&&near(properties.linearDamping,.25,1e-6)
        &&near(state.velocity.x,.5*ratio,.001)&&near(state.velocity.y,-.25*ratio,.001)
        &&near(material.density,2,1e-6)&&near(material.friction,.4,1e-6)&&near(material.restitution,.1,1e-6)
        &&near(tuning.frequency,4,1e-6)&&near(tuning.dampingRatio,.6,1e-6)
        &&near(world.readDistanceJoint(resources[3].handle).restLength,64,.001),
        label+' projects serialized values into actual native solver');
    return resources;
}
function verifyPairDestroyed(resources){
    for(const resource of resources)checkDestroyed(resource);
    checkStale(()=>world.readBody(resources[0].handle),'body',resources[0].label+' stale');
    checkStale(()=>world.readBody(resources[1].handle),'body',resources[1].label+' stale');
    checkStale(()=>world.readShapeFilter(resources[2].handle),'shape',resources[2].label+' stale');
    checkStale(()=>world.readSpringTuning(resources[3].handle),'joint',resources[3].label+' stale');
}
async function qualifyAssets(ratio,step){
    const sceneAsset=await readAsset('physics.scene',cc.SceneAsset);
    scene=sceneAsset.scene;
    const fromScene=inspectPair(scene,'SceneAsset');
    const prefab=await readAsset('physics.prefab',cc.Prefab);
    prefab.onLoaded();
    const template=inspectPair(prefab.data,'Prefab template');
    const instances=[];
    for(const policy of [cc.Prefab.OptimizationPolicy.SINGLE_INSTANCE,cc.Prefab.OptimizationPolicy.MULTI_INSTANCE]){
        prefab.optimizationPolicy=policy;
        const root=cc.instantiate(prefab);
        const pair=inspectPair(root,'Prefab policy '+policy);
        check(root!==template.root&&pair.anchor!==template.anchor&&pair.body!==template.body
            &&pair.joint!==template.joint&&pair.collider!==template.collider,'Prefab policy '+policy+' isolates references from template');
        root.setPosition((instances.length+1)*20*ratio,0,0);
        root.parent=scene;
        root.active=true;
        instances.push(pair);
    }
    check(instances[0].anchor!==instances[1].anchor&&instances[0].joint!==instances[1].joint
        &&instances[0].joint.connectedBody===instances[0].anchor&&instances[1].joint.connectedBody===instances[1].anchor,
        'Prefab instances have independent connectedBody references');
    scene._load();
    cc.director._nodeActivator.activateNode(scene,true);
    cc.director._compScheduler.startPhase();
    requireNoEngineErrors('Serialized assets activation');
    const sceneResources=inspectLivePair(fromScene,'SceneAsset',ratio);
    const first=inspectLivePair(instances[0],'Single-instance Prefab',ratio);
    const second=inspectLivePair(instances[1],'Multi-instance Prefab',ratio);
    check(new Set([...sceneResources,...first,...second].map(r=>r.handle)).size===12,'Serialized assets own distinct native handles');
    instances[0].joint.frequency=7;
    check(near(world.readSpringTuning(first[3].handle).frequency,7,1e-6)
        &&near(world.readSpringTuning(second[3].handle).frequency,4,1e-6)
        &&template.joint.frequency===4,'Prefab runtime tuning does not mutate other instance or template');
    const before=instances[0].body.node.worldPosition.x;
    step(2);
    const after=instances[0].body.node.worldPosition.x;
    check(Number.isFinite(after)&&Math.abs(after-before)>1e-5,'Serialized Prefab solver step moves Node');
    instances[0].root.destroy();cc.CCObject._deferredDestroy();
    verifyPairDestroyed(first);
    check(!!world.readBody(second[1].handle)&&near(world.readSpringTuning(second[3].handle).frequency,4,1e-6),
        'Destroy one Prefab instance preserves other instance');
    scene.destroy();cc.CCObject._deferredDestroy();scene=null;
    verifyPairDestroyed(sceneResources);verifyPairDestroyed(second);
    check(!template.body.impl&&!template.collider.impl&&!template.joint.impl,'Prefab asset template never owns native resources');
    prefab.data.destroy();prefab.destroy();sceneAsset.destroy();cc.CCObject._deferredDestroy();
    requireNoEngineErrors('Serialized assets teardown');
    check(true,'Serialized assets and both prefab policies qualified');
}
async function qualifyEditorScene(ratio,step){
    const asset=await readAsset('editor-physics.scene',cc.SceneAsset);
    scene=asset.scene;
    check(scene.name==='PhysicsPlayerExport','Actual Rust-exported scene identity');
    const pair=inspectPair(scene,'Rust SceneAsset');
    const box=pair.anchor.node.getComponent(cc.BoxCollider2D);
    check(box&&box.impl===null&&box.size.width===12&&box.size.height===24
        &&near(box.density,1.5,1e-7)&&near(box.friction,.3,1e-7)&&near(box.restitution,.2,1e-7),
        'Rust SceneAsset restores BoxCollider2D size and material before activation');
    scene._load();
    cc.director._nodeActivator.activateNode(scene,true);
    cc.director._compScheduler.startPhase();
    requireNoEngineErrors('Rust scene activation');
    const resources=inspectLivePair(pair,'Rust SceneAsset',ratio);
    const boxResource=captureResource(box,'Rust static box');
    const material=world.readShapeMaterial(boxResource.handle);
    check(near(material.density,1.5,1e-6)&&near(material.friction,.3,1e-6)&&near(material.restitution,.2,1e-6),
        'Rust BoxCollider2D material reaches native solver');
    check(new Set([...resources,boxResource].map(resource=>resource.handle)).size===5,
        'Rust scene owns five distinct native handles');
    check(system.testPoint(new cc.Vec2(5,10)).includes(box)
        &&!system.testPoint(new cc.Vec2(7,10)).includes(box)
        &&!system.testPoint(new cc.Vec2(5,13)).includes(box),
        'Rust BoxCollider2D serialized width and height reach native query geometry');
    check(system.testPoint(new cc.Vec2(66,0)).includes(pair.collider)
        &&!system.testPoint(new cc.Vec2(75,0)).includes(pair.collider),
        'Rust CircleCollider2D serialized radius and offset reach native query geometry');
    const before=pair.body.node.worldPosition.x;
    step(2);
    const after=pair.body.node.worldPosition.x;
    check(Number.isFinite(after)&&Math.abs(after-before)>1e-5,'Actual Rust scene solver step moves Node');
    scene.destroy();cc.CCObject._deferredDestroy();scene=null;
    verifyPairDestroyed(resources);
    checkDestroyed(boxResource);
    checkStale(()=>world.readShapeFilter(boxResource.handle),'shape','Rust static box handle rejected after destruction');
    asset.destroy();cc.CCObject._deferredDestroy();
    requireNoEngineErrors('Rust scene teardown');
    check(true,'Actual Rust-exported Physics SceneAsset qualified');
}
// Read native parameters, not merely the Component getter backing fields.
const jointProbes=[
    ['Distance','readDistanceJoint',{restLength:64}],
    ['Spring','readSpringTuning',{frequency:4,dampingRatio:.6}],
    ['Fixed','readWeldTuning',{linearFrequency:0,angularFrequency:3,angularDampingRatio:.4}],
    ['Hinge','readRevoluteState',{enableLimit:true,lowerAngle:-Math.PI/6,upperAngle:Math.PI/4,
        enableMotor:true,motorSpeed:Math.PI/2,maxMotorTorque:7}],
    ['Slider','readPrismaticState',{enableLimit:true,lowerTranslation:-32,upperTranslation:64,
        enableMotor:true,motorSpeed:1.5,maxMotorForce:12}],
    ['Wheel','readWheelState',{enableMotor:true,motorSpeed:Math.PI/3,maxMotorTorque:9,frequency:6,dampingRatio:.5}],
    ['Relative','readRelativeState',{linearOffset:{x:-64,y:-576},angularOffset:Math.PI/12,maxForce:40,maxTorque:8,correctionFactor:.5}],
];
function assertNativeFields(actual,expected,label){
    for(const [key,value] of Object.entries(expected)){
        if(value!==null&&typeof value==='object')assertNativeFields(actual[key],value,label+'.'+key);
        else check(typeof value==='number'?near(actual[key],value,.001):actual[key]===value,
            label+'.'+key+' native value (expected '+value+', actual '+actual[key]+')');
    }
}
function inspectJointPrefab(root,label){
    const anchor=root.getChildByName('Anchor')?.getComponent(cc.RigidBody2D);
    check(anchor&&anchor.type===cc.ERigidBody2DType.Static&&anchor.impl===null,label+' static anchor');
    const entries=jointProbes.map(([name,read,expected],index)=>{
        const node=root.getChildByName(name),body=node?.getComponent(cc.RigidBody2D);
        const shape=node?.getComponent(cc.CircleCollider2D),joint=node?.getComponent(cc[name+'Joint2D']);
        check(body&&shape&&joint&&body.type===cc.ERigidBody2DType.Dynamic
            &&body.gravityScale===0&&shape.radius===8&&joint.connectedBody===anchor
            &&node.position.x===64&&node.position.y===index*96
            &&joint.connectedAnchor.x===(index<2?0:64)&&joint.connectedAnchor.y===index*96
            &&[body,shape,joint].every(c=>c.impl===null),label+' '+name+' serialized identity and anchors');
        return {name,body,shape,joint,read,expected};
    });
    const mouseNode=root.getChildByName('Mouse'),mouse=mouseNode?.getComponent(cc.MouseJoint2D);
    check(mouse&&mouse.impl===null&&mouse.connectedBody===null&&!mouseNode.getComponent(cc.RigidBody2D)
        &&mouse.frequency===7&&near(mouse.dampingRatio,.45,1e-7)&&mouse.maxForce===20,label+' Mouse serialized tuning and no local body');
    return {root,anchor,entries,mouse,label};
}
function captureJointPrefab(pair){
    const bodies=[captureResource(pair.anchor,pair.label+' anchor')];
    const shapes=[],joints=[];
    for(const entry of pair.entries){
        bodies.push(captureResource(entry.body,pair.label+' '+entry.name+' body'));
        shapes.push(captureResource(entry.shape,pair.label+' '+entry.name+' shape'));
        const joint=captureResource(entry.joint,pair.label+' '+entry.name+' joint');
        assertNativeFields(world[entry.read](joint.handle),entry.expected,joint.label);
        joints.push({...joint,read:entry.read});
    }
    const mouseAdapter=pair.mouse.impl;
    check(mouseAdapter&&mouseAdapter.impl===null,pair.label+' Mouse waits for pointer capture');
    const handles=[...bodies,...shapes,...joints].map(resource=>resource.handle);
    check(new Set(handles).size===22,pair.label+' owns 22 distinct persistent handles');
    return {bodies,shapes,joints,handles,mouse:{component:pair.mouse,adapter:mouseAdapter,label:pair.label+' Mouse'}};
}
function verifyJointPrefabDestroyed(resources){
    for(const resource of [...resources.bodies,...resources.shapes,...resources.joints,resources.mouse])checkDestroyed(resource);
    for(const resource of resources.bodies)checkStale(()=>world.readBody(resource.handle),'body',resource.label+' stale');
    for(const resource of resources.shapes)checkStale(()=>world.readShapeFilter(resource.handle),'shape',resource.label+' stale');
    for(const resource of resources.joints)checkStale(()=>world[resource.read](resource.handle),'joint',resource.label+' stale');
}
async function qualifyEditorJoints(step){
    const prefab=await readAsset('editor-joints.prefab',cc.Prefab);
    prefab.onLoaded();
    const template=inspectJointPrefab(prefab.data,'Rust joint template');
    scene=new cc.Scene('Rust all-Joint Prefab qualification');
    const pairs=[];
    for(const [i,policy] of [cc.Prefab.OptimizationPolicy.SINGLE_INSTANCE,cc.Prefab.OptimizationPolicy.MULTI_INSTANCE].entries()){
        prefab.optimizationPolicy=policy;
        const pair=inspectJointPrefab(cc.instantiate(prefab),'Rust joint instance '+i);
        check(pair.anchor!==template.anchor&&pair.mouse!==template.mouse
            &&pair.entries.every((entry,j)=>entry.body!==template.entries[j].body&&entry.joint!==template.entries[j].joint
                &&entry.shape!==template.entries[j].shape),pair.label+' independent of template');
        pair.root.setPosition(i*1024,0,0);
        pair.root.parent=scene;
        pair.root.active=true;
        pairs.push(pair);
    }
    check(pairs[0].anchor!==pairs[1].anchor&&pairs[0].entries.every((entry,i)=>
        entry.joint!==pairs[1].entries[i].joint&&entry.joint.connectedBody===pairs[0].anchor
        &&pairs[1].entries[i].joint.connectedBody===pairs[1].anchor),'Rust Prefab policies isolate joint endpoints');
    scene._load();cc.director._nodeActivator.activateNode(scene,true);cc.director._compScheduler.startPhase();
    requireNoEngineErrors('Rust joint prefab activation');
    const [first,second]=pairs.map(captureJointPrefab);
    check(new Set([...first.handles,...second.handles]).size===44,'Both Rust Prefabs own 44 independent persistent handles');
    const springA=pairs[0].entries[1].joint;
    springA.frequency=9;
    check(near(world.readSpringTuning(first.joints[1].handle).frequency,9,1e-6)
        &&near(world.readSpringTuning(second.joints[1].handle).frequency,4,1e-6)
        &&template.entries[1].joint.frequency===4,'Rust Prefab spring tuning isolated across instances and template');
    // Use synthetic UI-plane input at the existing Input event target,
    // not a substitute mouse adapter or a direct host joint constructor.
    // Disable the other global mouse listener while testing one capture.
    pairs[1].mouse.enabled=false;
    const mouse=pairs[0].mouse,body=pairs[0].entries[0].body;
    const point=new cc.Vec2(body.node.worldPosition.x,body.node.worldPosition.y);
    const emit=(type,p)=>cc.input._eventTarget.emit(type,{windowId:0,simulate:false,getID:()=>91,getUILocation:()=>p});
    emit(cc.Input.EventType.TOUCH_START,point);
    const mouseHandle=mouse.impl.impl;
    check(mouseHandle&&mouse.connectedBody===body,'Rust MouseJoint captures actual dynamic body');
    const mass=world.readBodyProperties(first.bodies[1].handle).mass;
    assertNativeFields(world.readMouseState(mouseHandle),{frequency:7,dampingRatio:.45,maxForce:20*mass,
        target:{x:point.x,y:point.y}},'Rust Mouse native settings');
    const target=new cc.Vec2(point.x+16,point.y+8);
    emit(cc.Input.EventType.TOUCH_MOVE,target);
    assertNativeFields(world.readMouseState(mouseHandle),{target:{x:target.x,y:target.y}},'Rust Mouse moved target');
    step(2);
    emit(cc.Input.EventType.TOUCH_END,target);
    check(mouse.impl.impl===null&&mouse.connectedBody===null,'Rust Mouse releases capture and restores serialized reference');
    checkStale(()=>world.readMouseState(mouseHandle),'joint','Rust Mouse transient handle stale');
    pairs[1].mouse.enabled=true;
    requireNoEngineErrors('Rust joint prefab step');
    pairs[0].root.destroy();cc.CCObject._deferredDestroy();
    verifyJointPrefabDestroyed(first);
    for(const resource of second.joints)check(!!world[resource.read](resource.handle),resource.label+' remains live after other instance destruction');
    scene.destroy();cc.CCObject._deferredDestroy();scene=null;
    verifyJointPrefabDestroyed(second);
    check(template.anchor.impl===null&&template.mouse.impl===null&&template.entries.every(entry=>
        entry.body.impl===null&&entry.shape.impl===null&&entry.joint.impl===null),'Rust all-Joint template never owns native handles');
    prefab.data.destroy();prefab.destroy();cc.CCObject._deferredDestroy();
    requireNoEngineErrors('Rust joint prefab teardown');
    check(true,'Actual Rust-exported all-Joint Prefab qualified');
}
async function qualifyEditorCollisionMatrix(step){
    const prefab=await readAsset('editor-collision.prefab',cc.Prefab);
    prefab.onLoaded();
    const root=cc.instantiate(prefab);
    scene=new cc.Scene('Rust collision matrix qualification');
    const pairs=['Allowed','Blocked'].map(name=>{
        const anchor=root.getChildByName(name+'Anchor'),mover=root.getChildByName(name+'Mover');
        const a=anchor?.getComponent(cc.RigidBody2D),b=mover?.getComponent(cc.RigidBody2D);
        const ac=anchor?.getComponent(cc.CircleCollider2D),bc=mover?.getComponent(cc.CircleCollider2D);
        check(a&&b&&ac&&bc&&a.type===cc.ERigidBody2DType.Static&&b.type===cc.ERigidBody2DType.Dynamic
            &&a.group===2&&(b.group>>>0)===2147483648&&ac.group===1&&bc.group===(name==='Allowed'?1:4)
            &&ac.radius===8&&bc.radius===8&&mover.position.x-anchor.position.x===12
            &&[a,b,ac,bc].every(c=>c.impl===null),name+' restores serialized groups and overlapping geometry');
        return {name,a,b,ac,bc,begin:0};
    });
    const listener=(a,b)=>{
        for(const pair of pairs){
            if((a===pair.ac&&b===pair.bc)||(a===pair.bc&&b===pair.ac))pair.begin++;
        }
    };
    system.on(cc.Contact2DType.BEGIN_CONTACT,listener);
    let resources;
    try{
        root.parent=scene;root.active=true;
        scene._load();cc.director._nodeActivator.activateNode(scene,true);
        cc.director._compScheduler.startPhase();
        requireNoEngineErrors('Rust collision prefab activation');
        resources=pairs.map(pair=>{
            const bodies=[captureResource(pair.a,pair.name+' static body'),captureResource(pair.b,pair.name+' dynamic body')];
            const shapes=[captureResource(pair.ac,pair.name+' anchor collider'),captureResource(pair.bc,pair.name+' mover collider')];
            assertNativeFields(world.readShapeFilter(shapes[0].handle),{categoryBits:2,maskBits:2147483648},pair.name+' inherited anchor group');
            assertNativeFields(world.readShapeFilter(shapes[1].handle),pair.name==='Allowed'?
                {categoryBits:2147483648,maskBits:2}:{categoryBits:4,maskBits:0},pair.name+' mover effective group');
            // Both geometric pairs really overlap prior to stepping;
            // the blocked case is not merely a distant non-contact.
            const x=pair.a.node.worldPosition.x+6;
            const hits=system.testPoint(new cc.Vec2(x,pair.a.node.worldPosition.y));
            // Query filters can omit a zero-mask shape. Native geometry is
            // still authored/activated; use the public worldRadius and poses
            // to prove geometric overlap independently of query filtering.
            check(pair.ac.worldRadius>6&&pair.bc.worldRadius>6
                &&Math.abs(pair.a.node.worldPosition.x-pair.b.node.worldPosition.x)<pair.ac.worldRadius+pair.bc.worldRadius,
                pair.name+' actual world geometry overlaps before step');
            if(pair.name==='Allowed')check(hits.includes(pair.ac)&&hits.includes(pair.bc),'Allowed pair is queryable');
            return {bodies,shapes};
        });
        step(12);
        check(pairs[0].begin>0&&pairs[1].begin===0,'Native collision matrix emits only allowed pair contact');
        requireNoEngineErrors('Rust collision matrix step');
    }finally{system.off(cc.Contact2DType.BEGIN_CONTACT,listener);}
    scene.destroy();cc.CCObject._deferredDestroy();scene=null;
    for(const {bodies,shapes} of resources){
        for(const resource of [...bodies,...shapes])checkDestroyed(resource);
        for(const resource of bodies)checkStale(()=>world.readBody(resource.handle),'body',resource.label+' stale');
        for(const resource of shapes)checkStale(()=>world.readShapeFilter(resource.handle),'shape',resource.label+' stale');
    }
    prefab.data.destroy();prefab.destroy();cc.CCObject._deferredDestroy();
    requireNoEngineErrors('Rust collision matrix teardown');
    check(true,'Actual Rust-exported collision matrix qualified');
}
async function qualifyDebugSnapshot(){
    check(cc.getPhysics2DOperation('debugSnapshot').state==='declared-supported','Debug snapshot backend capability');
    const staticBody=world.createBody('static',{readPose:()=>({position:{x:0,y:0},angle:0}),writePose:()=>{}});
    const dynamicBody=world.createBody('dynamic',{readPose:()=>({position:{x:64,y:32},angle:.4}),writePose:()=>{}});
    const desc={kind:'circle',radius:8,center:{x:3,y:4},density:1,friction:.2,restitution:0,sensor:true};
    const circle=world.createConfiguredShape(dynamicBody,desc);
    desc.radius=80;desc.center.x=300;desc.sensor=false; // caller mutation must not leak
    const box=world.createBox(staticBody,12,16,1);
    const joint=world.createDistanceJoint(staticBody,dynamicBody,{localAnchorA:{x:0,y:0},
        localAnchorB:{x:0,y:0},length:64,collideConnected:false});
    const capture=()=>system.captureDebugSnapshot(7);
    const before=capture();
    const frames=[];
    const sink={replaceFrame:frame=>frames.push(frame)};
    cc.submitPhysics2DDebugSnapshot(before,sink,{maxLines:33,circleSegments:16});
    check(frames.length===1&&frames[0].lines.length===33
        &&frames[0].lines.filter(line=>line.role==='sensor-outline').length===16
        &&frames[0].lines.filter(line=>line.role==='geometry-aabb').length===8
        &&frames[0].lines.filter(line=>line.role==='joint-link').length===1,
        'Actual WASM snapshot projects to bounded render lines');
    let lineOverflow=false;
    try{cc.submitPhysics2DDebugSnapshot(before,sink,{maxLines:32,circleSegments:16});}
    catch(error){lineOverflow=String(error).includes('line budget exceeded');}
    check(lineOverflow&&frames.length===1,'Render line overflow does not submit partial frame');
    // Exercise the real WASM capture behind the sampling gate; the sender
    // encodes actual wire packets, not a substituted capture implementation.
    let sampleCaptures=0;
    const sampled=[];
    // Test-only fixed credentials for the isolated runner. Never use
    // published player assets or this fixture to provision real sessions.
    const browserPeer=new cc.Physics2DBrowserDebugPeer({
        pageOrigin:location.origin,session:'0123456789abcdef0123456789abcdef',tokenHex:'ab'.repeat(32),
    },(url,init)=>fetch(url,init));
    const sampler=new cc.Physics2DDebugSampler({
        captureDebugSnapshot:max=>{sampleCaptures++;return system.captureDebugSnapshot(max);},
    },{
        send:async frame=>{
            const sequence=await browserPeer.send(frame);
            sampled.push(JSON.parse(cc.encodePhysics2DDebugPacket(
                '0123456789abcdef0123456789abcdef',sequence,frame)));
        },
    },{samplesPerSecond:10,maxPrimitives:7,maxLines:33});
    check(await sampler.tick(0)==='sent'&&sampleCaptures===1&&sampled[0].frame.lines.length===33,
        'Runtime sampler sends actual WASM wire frame');
    check(await sampler.tick(16)==='throttled'&&sampleCaptures===1,
        'Runtime sampler throttles before capture');
    const byKind=(snapshot,kind)=>snapshot.primitives.filter(p=>p.kind===kind);
    const pointNear=(a,b)=>near(a.x,b.x,1e-6)&&near(a.y,b.y,1e-6);
    const state=world.readBody(dynamicBody);
    const expectedCenter={x:state.position.x+Math.cos(state.angle)*3-Math.sin(state.angle)*4,
        y:state.position.y+Math.sin(state.angle)*3+Math.cos(state.angle)*4};
    const c=byKind(before,'circle')[0],p=byKind(before,'polygon')[0],bounds=byKind(before,'geometry-aabb');
    check(before.version===1&&before.units==='game-units'&&before.primitives.length===7
        &&byKind(before,'body-origin').length===2&&byKind(before,'joint-link').length===1,
        'Runtime debug snapshot bounded primitive contract');
    check(c.radius===8&&c.sensor&&pointNear(c.center,expectedCenter),'Debug circle uses native pose and admitted detached geometry');
    check(p.points.length===4&&pointNear(p.points[0],{x:-12,y:-16})&&pointNear(p.points[2],{x:12,y:16}),
        'Debug polygon restores static box corners');
    check(pointNear(bounds[0].min,{x:expectedCenter.x-8,y:expectedCenter.y-8})
        &&pointNear(bounds[0].max,{x:expectedCenter.x+8,y:expectedCenter.y+8})
        &&pointNear(bounds[1].min,{x:-12,y:-16})&&pointNear(bounds[1].max,{x:12,y:16}),
        'Debug geometric AABBs enclose admitted shapes');
    const link=byKind(before,'joint-link')[0];
    check(pointNear(link.from,{x:0,y:0})&&pointNear(link.to,state.position),'Debug joint link uses solver body origins');
    check(Object.isFrozen(before)&&Object.isFrozen(before.primitives)&&before.primitives.every(Object.isFrozen)
        &&Object.isFrozen(c.center)&&Object.isFrozen(p.points)&&p.points.every(Object.isFrozen),
        'Debug snapshot deeply frozen');
    let rejected=false;
    try{system.captureDebugSnapshot(6);}catch(error){rejected=String(error).includes('budget exceeded');}
    check(rejected,'Debug budget overflow rejected without partial result');
    world.teleport(dynamicBody,{position:{x:128,y:96},angle:0});
    const moved=capture();
    check(pointNear(byKind(moved,'circle')[0].center,{x:131,y:100})
        &&pointNear(c.center,expectedCenter),'New debug capture reflects native teleport; prior snapshot remains detached');
    world.setBodyControl(dynamicBody,{property:'enabled',value:false});
    check(capture().primitives.length===3,'Debug capture excludes disabled body, shape and joint');
    world.setBodyControl(dynamicBody,{property:'enabled',value:true});
    check(capture().primitives.length===7,'Debug capture includes re-enabled body');
    world.destroyJoint(joint);world.destroyShape(circle);world.destroyShape(box);
    world.destroyBody(dynamicBody);world.destroyBody(staticBody);
    const empty=capture();
    check(empty.primitives.length===0,'Debug capture excludes destroyed resources');
    cc.submitPhysics2DDebugSnapshot(empty,sink);
    check(frames.length===2&&frames[1].lines.length===0,'Physics debug line sink clears after teardown');
    check(await sampler.tick(100)==='sent'&&sampleCaptures===2&&sampled[1].frame.lines.length===0,
        'Runtime sampler sends empty frame after teardown');
    sampler.stop();browserPeer.close();
    check(await sampler.tick(200)==='stopped'&&sampleCaptures===2&&sampled.length===2,
        'Stopped runtime sampler does not capture');
    check(true,'Runtime debug browser transport qualified');
    check(true,'Runtime debug sampling qualified');
    check(true,'Runtime debug line submission qualified');
    requireNoEngineErrors('Runtime debug snapshot');
    check(true,'Runtime debug snapshot qualified');
}
async function run(){
    const config=await(await fetch('/config.json')).json();
    cc=await import(config.entry);
    // Bind the actual debug error channel to the observed browser console.
    // No scheduler, component, solver or Engine source is substituted.
    cc._resetDebugSetting(cc.DebugMode.ERROR);
    check(typeof cc.Node==='function'&&typeof cc.Scene==='function'&&typeof cc.PhysicsSystem2D==='function','Compiled public Engine exports');
    check(typeof cc.createBox2DComponentPlugin==='function'&&typeof cc.Box2DWasmHost==='function','Compiled backend exports');
    // The runner serves verified package bytes; glue is a trusted local
    // module. Runtime independently checks the manifest and WASM snapshot.
    const input=await cc.downloadBox2DWasmPackage({
        baseUrl:new URL('/solver/',location.href).href,
        expectedManifestSha256:config.manifestSha256,
        allowLoopbackHttp:true,
    },fetch,crypto.subtle);
    const wasm=input.wasm;
    check(wasm.length>0&&input.manifest.length>0,'Runtime bounded package transport completed');
    let factoryCalls=0;
    const factory=options=>{factoryCalls++;return createModule(options);};
    const tampered=new Uint8Array(wasm);tampered[tampered.length-1]^=1;
    let rejected=false;
    try{await cc.loadBox2DWasmHost({...input,wasm:tampered},factory,crypto.subtle);}
    catch(error){rejected=error instanceof Error&&error.message==='Physics WASM integrity mismatch';}
    check(rejected&&factoryCalls===0,'Runtime loader rejects tampered WASM before factory');
    const startupConfig={baseUrl:new URL('/solver/',location.href).href,
        expectedManifestSha256:config.manifestSha256,capacity:48,solverSubsteps:4};
    await cc.settings.init('',{physics:{backend2D:cc.BOX2D_COMPONENT_BACKEND_ID,box2DWasm:startupConfig}});
    let missing=false;
    try{cc.PhysicsSystem2D.constructAndRegister();}catch(error){
        missing=error instanceof Error&&error.message.includes('not explicitly prepared');
    }
    check(missing&&cc.selector.physicsWorld===null,'Configured backend without provider fails before world creation');
    const count=cc.listPhysics2DBackends().length;
    let selectedConfig=startupConfig;
    if(config.editorBootstrap){
        const {preparePhysicsPlayer}=await import('/physics-player-bootstrap.mjs');
        const original={overrideSettings:{physics:{gravity:{x:0,y:-10},collisionMatrix:{0:0,7:128}},launch:{testSentinel:true}}};
        const prepared=preparePhysicsPlayer(cc,original,{allowLoopbackHttp:true});
        const physics=prepared.overrideSettings.physics;
        selectedConfig=physics.box2DWasm;
        check(physics.backend2D===cc.BOX2D_COMPONENT_BACKEND_ID
            &&selectedConfig.baseUrl===new URL('/physics/',location.href).href
            &&selectedConfig.expectedManifestSha256===config.manifestSha256
            &&selectedConfig.capacity===48&&selectedConfig.solverSubsteps===4
            &&selectedConfig.timeoutMs===30000&&physics.gravity.y===-10
            &&prepared.overrideSettings.launch.testSentinel===true
            &&original.overrideSettings.physics.backend2D===undefined,
            'Actual Editor bootstrap prepared Engine settings');
        const expected=Object.fromEntries(Array.from({length:32},(_,i)=>[i,0]));
        Object.assign(expected,{0:1,1:2147483648,31:2});
        check(Object.keys(physics.collisionMatrix).length===32
            &&Object.entries(expected).every(([i,mask])=>physics.collisionMatrix[i]===mask)
            &&original.overrideSettings.physics.collisionMatrix[0]===0
            &&original.overrideSettings.physics.collisionMatrix[7]===128,
            'Actual Editor bootstrap replaces matrix without mutating input');
        await cc.settings.init('',prepared.overrideSettings);
    }else{
        cc.installBox2DWasmStartup({factory,fetch,crypto:crypto.subtle,allowLoopbackHttp:true});
    }
    cc.settings.overrideSettings(cc.SettingsCategory.PHYSICS,'box2DWasm',{...selectedConfig,expectedManifestSha256:'0'.repeat(64)});
    let badDigest=false;
    try{await cc.game.onPreSubsystemInitDelegate.dispatch();}catch(error){
        badDigest=error instanceof Error&&error.message==='Physics manifest integrity mismatch';
    }
    check(badDigest&&factoryCalls===0&&cc.listPhysics2DBackends().length===count&&cc.selector.physicsWorld===null,
        'Failed settings startup leaves registry and world unchanged');
    cc.settings.overrideSettings(cc.SettingsCategory.PHYSICS,'box2DWasm',selectedConfig);
    // Drive the real awaited Game delegate without initializing renderer.
    await Promise.all([cc.game.onPreSubsystemInitDelegate.dispatch(),cc.game.onPreSubsystemInitDelegate.dispatch()]);
    // The exported bootstrap owns its factory; the runner independently
    // counts its exact package requests. The direct path counts invocations.
    const expectedFactoryCalls=config.editorBootstrap?0:1;
    check(factoryCalls===expectedFactoryCalls&&cc.listPhysics2DBackends().length===count+1&&cc.selector.id===cc.BOX2D_COMPONENT_BACKEND_ID,
        'Runtime loader verified package and initialized real host');
    await cc.game.onPreSubsystemInitDelegate.dispatch();
    check(factoryCalls===expectedFactoryCalls&&cc.listPhysics2DBackends().length===count+1
        &&cc.selector.physicsWorld===null,'Startup delegate coalesces and does not create world');
    check(cc.selector.physicsWorld===null,'Explicit backend selected before world initialization');
    cc.PhysicsSystem2D.constructAndRegister();
    system=cc.PhysicsSystem2D.instance;world=system.physicsWorld;
    check(cc.director.getSystem(cc.PhysicsSystem2D.ID)===system,'Real Director system registration');
    check(world instanceof cc.Box2DPhysicsWorld,'Selected concrete PhysicsWorld');
    if(config.editorBootstrap){
        const expected=Object.fromEntries(Array.from({length:32},(_,i)=>[i,0]));
        Object.assign(expected,{0:1,1:2147483648,31:2});
        check(Object.entries(expected).every(([i,mask])=>system.collisionMatrix[1<<Number(i)]===mask),
            'Engine Settings restore all 32 matrix rows including signed category key');
    }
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
    await qualifyDebugSnapshot();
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
    const old=body.impl.impl,oldCircle=circle.impl.impl;
    ball.active=false;
    check(!body.enabledInHierarchy&&circle.impl.impl===null,'Node inactive releases collider');
    check(body.impl.impl===old&&!world.readBodyProperties(old).enabled,'Inactive body retains disabled native identity');
    checkStale(()=>world.readShapeFilter(oldCircle),'shape','Disabled collider handle rejected');
    ball.active=true;
    step(1);
    check(body.enabledInHierarchy&&body.impl.impl===old&&!!circle.impl.impl
        &&circle.impl.impl!==oldCircle&&world.readBodyProperties(old).enabled,'Node reactivation restores resource');
    checkStale(()=>world.readShapeFilter(oldCircle),'shape','Reactivated collider does not revive old handle');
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
    // CCObject._destruct clears Component references after onDestroy. Keep
    // the actual adapters and opaque handles independently to prove disposal,
    // rather than dereferencing a destroyed Component or accepting null alone.
    const jointResource=captureResource(relative,'RelativeJoint2D');
    const shapeResource=captureResource(shape,'Moving collider');
    const bodyResource=captureResource(movingBody,'Moving rigid body');
    const cloneJoint=captureResource(cloneSpring,'Cloned spring joint');
    const cloneBodies=[captureResource(cloneA,'Clone body A'),captureResource(cloneB,'Clone body B')];
    const sceneBodies=[captureResource(ground,'Floor body'),captureResource(body,'Ball body'),captureResource(anchor,'Joint anchor')];
    const sceneShapes=[captureResource(box,'Floor collider'),captureResource(circle,'Ball collider')];
    check(moving.destroy(),'Queue moving Node destruction');
    cc.CCObject._deferredDestroy();
    requireNoEngineErrors('Moving Node destruction');
    check(!cc.isValid(moving),'Moving Node destroyed');
    for(const resource of [jointResource,shapeResource,bodyResource])checkDestroyed(resource);
    checkStale(()=>world.readRelativeState(jointResource.handle),'joint','Destroyed relative joint handle rejected');
    checkStale(()=>world.readShapeFilter(shapeResource.handle),'shape','Destroyed moving collider handle rejected');
    checkStale(()=>world.readBody(bodyResource.handle),'body','Destroyed moving body handle rejected');
    check(!!world.readBody(anchor.impl.impl),'Other joint endpoint remains live');
    clone.destroy();group.destroy();cc.CCObject._deferredDestroy();
    requireNoEngineErrors('Clone destruction');
    for(const resource of [cloneJoint,...cloneBodies])checkDestroyed(resource);
    checkStale(()=>world.readSpringTuning(cloneJoint.handle),'joint','Destroyed clone spring handle rejected');
    for(const resource of cloneBodies)checkStale(()=>world.readBody(resource.handle),'body',resource.label+' handle rejected');
    // Destroy actual scene (including active body/shape components) before
    // closing backend. Check capacity reuse without closing/recreating world.
    scene.destroy();cc.CCObject._deferredDestroy();
    requireNoEngineErrors('Scene destruction');
    check(!cc.isValid(scene),'Scene destroyed');
    scene=null;
    for(const resource of [...sceneBodies,...sceneShapes])checkDestroyed(resource);
    for(const resource of sceneBodies)checkStale(()=>world.readBody(resource.handle),'body',resource.label+' handle rejected');
    for(const resource of sceneShapes)checkStale(()=>world.readShapeFilter(resource.handle),'shape',resource.label+' handle rejected');
    await qualifyAssets(ratio,step);
    if(config.editorBootstrap){
        await qualifyEditorScene(ratio,step);
        await qualifyEditorJoints(step);
        await qualifyEditorCollisionMatrix(step);
    }
    const reused=[];
    for(let i=0;i<48;i++)reused.push(world.createBody('static',{readPose:()=>({position:{x:i*ratio,y:0},angle:0}),writePose(){}}));
    check(new Set(reused).size===48,'Scene teardown releases all 48 resource slots');
    checkStale(()=>world.readRelativeState(jointResource.handle),'joint','Relative joint remains stale after capacity reuse');
    checkStale(()=>world.readBody(bodyResource.handle),'body','Moving body remains stale after capacity reuse');
    checkStale(()=>world.readShapeFilter(shapeResource.handle),'shape','Moving collider remains stale after capacity reuse');
    for(const resource of reused)world.destroyBody(resource);
    world.close();world=null;
    if(config.editorBootstrap)check(true,'Actual Editor package simulation qualified');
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
