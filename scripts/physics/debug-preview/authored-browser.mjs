// Bounded native SceneAsset physics-only preview. No game scripts,
// renderer, input, asset resolution or production Director loop.
import createModule from '/solver/cocos-box2d-wasm-host.mjs';
import {PreviewPlayback} from '/preview-clock.mjs';
import {disposePreviewResources} from '/preview-shutdown.mjs';
const configResponse=await fetch('/config.json');
if(!configResponse.ok)throw Error('Missing authored config');
const config=await configResponse.json();
const cc=await import(config.entry);
const check=(value,label)=>{if(!value)throw Error(label);};
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// Fixed diagnostic labels only: never expose exceptions, packet data or secrets.
const phase=name=>{document.body.dataset.previewPhase=name;};
async function simulate(options){
    const peer=new cc.Physics2DBrowserDebugPeer(options,(url,init)=>fetch(url,init));
    let sampler,scene,asset,control,system,leaving=false;
    let shutdownRequested=false,gracefulExit=false;
    const shutdownHook='__cocosRequestPhysicsPreviewShutdown';
    // Fixed one-shot lifecycle intent, no argument, credential or arbitrary
    // command sink. Only installed for an initialized controlled preview.
    const requestShutdown=()=>{
        if(leaving||shutdownRequested)return false;
        shutdownRequested=true;leaving=true;
        return true;
    };
    const leave=()=>{leaving=true;sampler?.stop();control?.close();peer.close();};
    addEventListener('pagehide',leave,{once:true});
    const originalError=console.error;
    let lifecycleError=false;
    console.error=(...args)=>{lifecycleError=true;originalError.apply(console,args);};
    try{
        phase('initialize');
        cc._resetDebugSetting(cc.DebugMode.ERROR);
        const physics=config.physics;
        await cc.settings.init('',{physics:{...physics,box2DWasm:{
            ...physics.box2DWasm,baseUrl:new URL('/solver/',location.href).href}}});
        cc.installBox2DWasmStartup({factory:createModule,fetch,crypto:crypto.subtle,allowLoopbackHttp:true});
        await cc.game.onPreSubsystemInitDelegate.dispatch();
        cc.PhysicsSystem2D.constructAndRegister();
        system=cc.PhysicsSystem2D.instance;
        check(system.physicsWorld instanceof cc.Box2DPhysicsWorld,'Expected Box2D world');
        system.gravity=new cc.Vec2(0,-10*cc.PHYSICS_2D_PTM_RATIO);
        const response=await fetch('/authored.scene');
        check(response.ok,'Missing authored scene');
        const details=new cc.Details();
        asset=cc.deserialize(await response.text(),details,{
            reportMissingClass:()=>{throw Error('Unknown serialized class');},
        });
        check(asset instanceof cc.SceneAsset&&asset.validate()&&details.uuidList.length===0,
            'Unsupported native scene or unresolved asset dependency');
        scene=asset.scene;
        scene._load();cc.director._nodeActivator.activateNode(scene,true);
        cc.director._compScheduler.startPhase();
        check(!lifecycleError,'Authored scene activation error');
        sampler=new cc.Physics2DDebugSampler(system,peer,{samplesPerSecond:10,maxPrimitives:4096,maxLines:8192});
        phase('initial-frame');
        check(await sampler.tick(performance.now())==='sent','Initial frame');
        if(config.mode==='continuous'||config.mode==='continuous-playback'){
            if(config.mode==='continuous-playback'){
                phase('control-import');
                const {BrowserPlaybackPeer}=await import('/playback-peer.mjs');
                if(leaving)return;
                control=new BrowserPlaybackPeer(options,(url,init)=>fetch(url,init));
                globalThis[shutdownHook]=requestShutdown;
            }
            let nextPoll=0;
            const playback=new PreviewPlayback(performance.now(),dt=>{
                system.postUpdate(dt+1e-8);
                check(!lifecycleError,'Authored scene step error');
            });
            // One awaited sample at a time. Time spent in HTTP or a stalled
            // browser is bounded by the clock, never queued as unbounded steps.
            while(!leaving){
                await delay(16);
                if(leaving)break;
                const now=performance.now();
                phase('solver-tick');
                playback.tick(now);
                check(!lifecycleError,'Authored scene step error');
                phase('geometry');
                await sampler.tick(now);
                // Poll at most 10Hz, after geometry and before the next tick.
                // Await the complete execution ACK; no parallel sends or debt.
                if(control&&!leaving&&performance.now()>=nextPoll){
                    phase('control-exchange');
                    try{await control.exchange(playback,()=>performance.now());}
                    catch(error){
                        const labels=['poll-request','poll-empty','command-decode','command-apply','ack-request','ack-empty'];
                        if(labels.includes(error?.phase))phase('control-'+error.phase);
                        throw error;
                    }
                    nextPoll=performance.now()+100;
                }
            }
            gracefulExit=shutdownRequested;
            return;
        }
        check(config.mode===undefined,'Unsupported authored preview mode');
        for(let i=0;i<30;i++)system.postUpdate(1/60+1e-8);
        check(!lifecycleError,'Authored scene step error');
        await delay(120);
        check(await sampler.tick(performance.now())==='sent','Stepped frame');
        scene.destroy();cc.CCObject._deferredDestroy();scene=undefined;
        asset.destroy();cc.CCObject._deferredDestroy();asset=undefined;
        check(!lifecycleError,'Authored scene teardown error');
        await delay(120);
        check(await sampler.tick(performance.now())==='sent','Clear frame');
    }finally{
        // Remove the hook before teardown. No tick or control exchange can
        // run after the loop exits. On errors still attempt each cleanup.
        delete globalThis[shutdownHook];
        removeEventListener('pagehide',leave);
        if(gracefulExit)phase('shutdown-cleanup');
        try{
            disposePreviewResources([
                ()=>sampler?.stop(),
                ()=>control?.close(),
                ()=>peer.close(),
                ()=>{if(scene){const owned=scene;scene=undefined;owned.destroy();cc.CCObject._deferredDestroy();}},
                ()=>{if(asset){const owned=asset;asset=undefined;owned.destroy();cc.CCObject._deferredDestroy();}},
            ],gracefulExit?()=>{
                check(!lifecycleError,'Authored shutdown lifecycle error');
                check(system.captureDebugSnapshot(4096).primitives.length===0,'Authored shutdown retained geometry');
            }:undefined);
            // Local cleanup confirmation, not proof of world/module disposal.
            // Only the trusted host observes this fixed boolean.
            if(gracefulExit)document.body.dataset.previewShutdownComplete='true';
        }finally{
            console.error=originalError;
        }
    }
}
globalThis.__cocosAcceptPhysicsDebugBootstrap=options=>{
    void simulate(options).catch(()=>{document.body.dataset.previewFailed='true';});
};
