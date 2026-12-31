// Native Cocos old object-table conversion: actual Touch and EditBox dispatch
// and newly typed remaining built-in media/coordinate callbacks.
export async function verifyEV7(cc,native,check,read){
 const m=await read('ev7.json');
 const load=id=>new Promise((ok,fail)=>cc.assetManager.loadAny({uuid:id},(e,v)=>e?fail(e):ok(v)));
 const scene=await load(m.scene),root=scene.scene.children[0],by=name=>root.children.find(n=>n.name===name);
 const [first,receiver]=by('Receivers').getComponents(native.Receiver),button=by('Button').getComponent(cc.Button),label=by('Label target').getComponent(cc.Label);
 const edit=by('Edit').getComponent(cc.EditBox);
 check(button.clickEvents.length===0&&button.serializedClickSignals.length===0&&edit.textChanged.length===0&&receiver.count===0,'EV7 migrated legacy raw Cocos table is inert before lifecycle and old lists empty');
 scene.scene._load();cc.director._nodeActivator.activateNode(scene.scene,true);
 check(button.clickEvent.persistentDocument.bindings.length===2&&edit.textChangedEvent.persistentDocument.bindings.length===1,'EV7 migrated ordered ClickEvent + GD3d and exact receiver ready');
 let count=0;button.node.on(cc.Button.EventType.CLICK,()=>count++);
 button.node.emit(cc.Node.EventType.TOUCH_START,{propagationStopped:false});button.node.emit(cc.Node.EventType.TOUCH_END,{propagationStopped:false});
 check(first.count===0&&receiver.count===1&&receiver.text==='explicit custom'&&label.string==='migrated label'&&count===1,'EV7 physical native touch uses explicit custom data and migrated GD3d exactly once');
 edit._editBoxTextChanged('Tiếng Việt EV7');
 check(first.count===0&&receiver.count===2&&receiver.text==='Tiếng Việt EV7','EV7 migrated text dynamic Unicode exact target');
 const media=cc.instantiate(await load(m.media));
 const vp=media.getComponent(cc.VideoPlayer),wv=media.getComponent(cc.WebView);vp.playOnAwake=false;
 const received=[];vp.videoEvent.subscribe(v=>received.push('v:'+v));wv.webEvent.subscribe(v=>received.push('w:'+v));
 vp.onPlaying();vp.onPaused();wv.onLoaded();wv.onError('error fixture');
 check(received.join(',')==='v:playing,v:paused,w:loaded,w:error','EV7 remaining Video/WebView notification call sites expose typed event without network or playback');
 const t=media.getComponent(cc.UICoordinateTracker);
 t._target=media;t._canMove=true;t._useScale=false;
 t._lastWPos.set(99,99,99);
 t._camera={camera:{update(){}},node:{worldPosition:new cc.Vec3(1,0,0)},convertToUINode(w,n,o){o.set(2,3,4);}};
 let coords;t.syncEvent.subscribe((...args)=>coords=args);t.update();
 check(JSON.stringify(coords)==='[2,3,4,1]','EV7 actual coordinate tracker update exposes typed XYZ + scale with disabled scale = 1');
}
