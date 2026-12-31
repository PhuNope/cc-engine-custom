// Native Cocos AssetManager and generated optimized registry, no synthetic invocation.
export async function verifyEV6(cc,check,read){
 const m=await read('ev6.json'),policy=await read('ev6-policy.json');
 const loader=await import('/fixtures/ev5-package/loader.mjs');
 const base=await loader.prepareNativeEventPackage(new URL('/fixtures/ev5-package/',location.href));
 const install=name=>base.installContentBundle(new URL('/fixtures/'+name+'/',location.href),policy);
 const Listener=cc.js.getClassById('EV5.ListenerOnly'),Service=cc.js.getClassById('EV3.Service'),Host=cc.js.getClassById('EV3.Host'),Receiver=cc.js.getClassById('EV3.Receiver');
 check(base.activeContentBundle()===null&&Listener.total===0&&cc.nativeEventRuntimeInstalled(),'EV6 preserved base registry and initial generation inert');
 const first=await install('ev6-one');
 check(first.sequence===1&&first.roots.includes(m.remote1)&&first.roots.includes(m.remotePrefab)&&Listener.total===0,'EV6 signed remote scene/prefab admitted without lifecycle');
 const baseFile=await fetch('/fixtures/ev5-package/import/'+m.remote1.slice(0,2)+'/'+m.remote1+'.json');
 check(baseFile.status===404,'EV6 remote UUID has no base server file; actual asset manager must use verified bytes');
 const scene=await base.loadScene(m.remote1),root=scene.scene.children[0],host=root.getComponent(Host),twins=root.children[0].getComponents(Receiver);
 check(host.loaded===0&&Listener.total===0,'EV6 remote native asset load inert');
 scene.scene._load();cc.director._nodeActivator.activateNode(scene.scene,true);
 check(host.loaded===1&&twins[1].sum===2&&Listener.total===2&&Service.message==='ev5:2','EV6 remote SceneAsset invokes only preserved generated method and converter');
 const prefab=await new Promise((ok,fail)=>cc.assetManager.loadAny({uuid:m.remotePrefab},(e,v)=>e?fail(e):ok(v)));
 const node=cc.instantiate(prefab);node.getComponent(Host).hit.invoke(3);
 check(node.children[0].getComponents(Receiver)[1].sum===3&&Listener.total===5,'EV6 remote prefab native clone resolves exact listener');
 for(const name of ['ev6-tampered','ev6-wrong-base','ev6-stale-method','ev6-missing-callback','ev6-unknown-class','ev6-wrong-key','ev6-one']){
    let failed=false;try{await install(name)}catch(e){failed=true;console.log(name,String(e))}
    check(failed&&base.activeContentBundle()===first&&Listener.total===5,'EV6 '+name+' rejected; previous generation unchanged');
 }
 let retired=false;try{await install('ev8-retired-content')}catch(e){retired=String(e).includes('EV8 retired authored callback');}
 check(retired&&base.activeContentBundle()===first&&Listener.total===5,'EV8 valid signature with retired field rejected before remote mount, prior generation intact');
 let absent=false;try{await base.loadScene(m.remote2)}catch{absent=true}
 check(absent,'EV6 failed updates did not mount candidate UUID');
 const second=await install('ev6-two');
 check(second.sequence===2&&base.activeContentBundle()===second&&(await base.loadScene(m.remote1)).scene.children[0].getComponent(Host) instanceof Host,'EV6 successful newer signed generation retains immutable older assets');
 const s2=await base.loadScene(m.remote2);s2.scene._load();cc.director._nodeActivator.activateNode(s2.scene,true);
 check(Listener.total===7&&Service.message==='ev5:2','EV6 new generation native activation works');
}
