// CI-only compiled runtime. No embedded session or bearer, no renderer
// initialization and no automatic registration in shipping game assets.
import createModule from '/solver/cocos-box2d-wasm-host.mjs';
const config=await (await fetch('/config.json')).json();
const cc=await import(config.entry);
const check=(value)=>{if(!value)throw Error('Compiled preview qualification failed');};
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function simulate(options){
    const peer=new cc.Physics2DBrowserDebugPeer(options,(url,init)=>fetch(url,init));
    let sampler,scene;
    try{
        cc._resetDebugSetting(cc.DebugMode.ERROR);
        await cc.settings.init('',{physics:{backend2D:cc.BOX2D_COMPONENT_BACKEND_ID,box2DWasm:{
            baseUrl:new URL('/solver/',location.href).href,expectedManifestSha256:config.manifestSha256,
            capacity:48,solverSubsteps:4}}});
        cc.installBox2DWasmStartup({factory:createModule,fetch,crypto:crypto.subtle,allowLoopbackHttp:true});
        await cc.game.onPreSubsystemInitDelegate.dispatch();
        cc.PhysicsSystem2D.constructAndRegister();
        const system=cc.PhysicsSystem2D.instance;
        check(system.physicsWorld instanceof cc.Box2DPhysicsWorld);
        const ratio=cc.PHYSICS_2D_PTM_RATIO;
        // PhysicsSystem2D gravity is expressed in game units; the world
        // converts it to solver meters using PTM_RATIO.
        system.gravity=new cc.Vec2(0,-10*ratio);
        scene=new cc.Scene('Compiled debug preview');
        const ball=new cc.Node('Ball');ball.parent=scene;ball.setPosition(0,4*ratio,0);
        const body=ball.addComponent(cc.RigidBody2D);body.type=cc.ERigidBody2DType.Dynamic;
        const circle=ball.addComponent(cc.CircleCollider2D);circle.radius=ratio/2;
        scene._load();cc.director._nodeActivator.activateNode(scene,true);
        cc.director._compScheduler.startPhase();
        check(!!body.impl?.impl&&!!circle.impl?.impl);
        sampler=new cc.Physics2DDebugSampler(system,peer,{samplesPerSecond:10,maxPrimitives:3,maxLines:22});
        check(await sampler.tick(performance.now())==='sent');
        const before=ball.worldPosition.y;
        for(let i=0;i<30;i++)system.postUpdate(1/60+1e-8);
        check(Number.isFinite(ball.worldPosition.y)&&ball.worldPosition.y<before-1);
        await delay(120);
        check(await sampler.tick(performance.now())==='sent');
        scene.destroy();cc.CCObject._deferredDestroy();scene=undefined;
        await delay(120);
        check(await sampler.tick(performance.now())==='sent');
    }finally{
        sampler?.stop();peer.close();
        if(scene){scene.destroy();cc.CCObject._deferredDestroy();}
    }
}
// The trusted private-pipe host deletes this one-shot hook before calling.
// Never expose options through DOM, persistent state, console or result route.
globalThis.__cocosAcceptPhysicsDebugBootstrap=options=>{
    void simulate(options).catch(()=>{document.body.dataset.previewFailed='true';});
};
