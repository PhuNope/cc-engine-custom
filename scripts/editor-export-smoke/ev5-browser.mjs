// Actual optimized production bundle from the checked compiler + Rust package.
// Fresh page: native registry is not the EV2/EV3 fixture registry.
export async function verifyEV5(cc,check,read){
 const m=await read('ev5.json');
 const loader=await import('/fixtures/ev5-package/loader.mjs');
 const badLoader=await import('/fixtures/ev5-tampered/loader.mjs');
 let rejected=false;
 try{await badLoader.prepareNativeEventPackage(new URL('/fixtures/ev5-tampered/',location.href));}catch(e){rejected=String(e).includes('artifact hash mismatch bundle.mjs');}
 check(rejected&&!cc.nativeEventRuntimeInstalled()&&!cc.js.getClassById('EV5.ListenerOnly'),'EV5 altered bundle rejected before startup or registry install');
 const config=await (await fetch('/config.json')).json();let archive=null;
 if(config.ab4ArchivePin){const {ArchiveProvider,DEFAULT_POLICY}=await import('/ab4-modules/ab3-provider.mjs');const {ResourcePackage}=await import('/ab4-modules/ab4-resource-package.mjs');archive=new ResourcePackage(await ArchiveProvider.Open(new URL('/ab4-content/',location.href),config.ab4ArchivePin,{policy:{...DEFAULT_POLICY,memoryBytes:256*1024*1024}}));}
 const prepared=await loader.prepareNativeEventPackage(new URL('/fixtures/ev5-package/',location.href),archive);
 const manifest=prepared.manifest;
 check(manifest.optimized===true&&manifest.compilerInPlayer===false&&manifest.registryAbi===1&&manifest.artifacts.every(f=>/\.(mjs|map|json)$/.test(f.path)),'EV5 minified production ESM, no runtime TS compiler or source modules');
 check(manifest.requiredConverters.includes('EV5.Format')&&manifest.requiredMethods.length>5&&manifest.assets.length>=6,'EV5 exact callable/converter ABI and complete native import closure');
 const Listener=cc.js.getClassById('EV5.ListenerOnly'),Service=cc.js.getClassById('EV3.Service'),Host=cc.js.getClassById('EV3.Host'),Receiver=cc.js.getClassById('EV3.Receiver');
 check(Listener&&Service&&Host&&Receiver&&Listener.total===0&&Service.message===''&&cc.nativeEventRuntimeInstalled(),'EV5 private listener-only module retained and registry installed without invocation');
 const scene=await prepared.loadScene();
 const root=scene.scene.children[0],host=root.getComponent(Host),twins=root.children[0].getComponents(Receiver);
 check(host.loaded===0&&twins[0].sum===0&&twins[1].sum===0&&Listener.total===0,'EV5 native asset load is inert before activation');
 scene.scene._load();cc.director._nodeActivator.activateNode(scene.scene,true);
 check(host.loaded===1&&twins[0].sum===0&&twins[1].sum===2&&Listener.total===2&&Service.message==='ev5:2','EV5 actual native lifecycle calls private static listener-only and converter-only exactly once in optimized bundle');
 const load=uuid=>new Promise((ok,fail)=>cc.assetManager.loadAny({uuid},(e,v)=>e?fail(e):ok(v)));
 const prefab=await load(m.prefab),variant=await load(m.variant);
 const a=cc.instantiate(prefab),b=cc.instantiate(variant),ah=a.getComponent(Host),bh=b.getComponent(Host);
 const at=a.children[0].getComponents(Receiver)[1],bt=b.children[0].getComponents(Receiver)[1];
 ah.hit.invoke(3);bh.hit.invoke(4);
 check(at.sum===3&&bt.sum===19&&Listener.total===9&&Service.message==='ev5:4','EV5 prefab + variant and shared generated registry survive tree shaking');
 const cfg=await load(m.config);check(cfg.value.ready&&cfg.value.total===9,'EV5 ScriptableObject target loaded canonically through package');
 const ui=await prepared.loadScene(m.uiScene),uiRoot=ui.scene.children[0],button=uiRoot.children.find(n=>n.name==='Button').getComponent(cc.Button);
 const label=uiRoot.children.find(n=>n.name==='Label target').getComponent(cc.Label);
 ui.scene._load();cc.director._nodeActivator.activateNode(ui.scene,true);
 let nodeClicks=0;button.node.on(cc.Button.EventType.CLICK,()=>nodeClicks++);
 button.node.emit(cc.Node.EventType.TOUCH_START,{propagationStopped:false});button.node.emit(cc.Node.EventType.TOUCH_END,{propagationStopped:false});
 const target=uiRoot.children.find(n=>n.name==='Receivers').getComponents(Receiver)[1];
 check(target.sum===5&&label.string==='native label'&&nodeClicks===1,'EV5 real native Button typed and curated Label callables in optimized production package');
 let unknown=false;try{await prepared.loadScene('00000000-0000-4000-8000-000000000000');}catch(e){unknown=String(e).includes('unknown scene');}
 check(unknown,'EV5 unknown scene rejected before asset loading');
 check(await loader.prepareNativeEventPackage(new URL('/fixtures/ev5-package/',location.href),archive)===prepared,'EV5 bootstrap idempotent in same package');
}
