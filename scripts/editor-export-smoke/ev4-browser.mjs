// EV4 native controls. Actual Cocos node dispatch for Button, actual control
// notification methods for others; no manual SerializableEvent.invoke to fake UI.
export async function verifyEV4(cc,native,check,expectError,read){
 const m=await read('ev4.json'),load=id=>new Promise((ok,fail)=>cc.assetManager.loadAny({uuid:id},(e,v)=>e?fail(e):ok(v)));
 const scene=await load(m.scene),root=scene.scene.children[0],by=name=>root.children.find(n=>n.name===name);
 const receivers=by('Receivers').getComponents(native.Receiver),[first,receiver]=receivers;
 const button=by('Button').getComponent(cc.Button),nativeLabel=by('Label target').getComponent(cc.Label);
 check(button.interactable&&button.transition===0&&!button.clickEvent.persistentDocument&&receiver.sum===0,'EV4 native ordinary Button fields preserved and no editor/load invocation');
 scene.scene._load();cc.director._nodeActivator.activateNode(scene.scene,true);
 check(button.clickEvent.persistentDocument.bindings.length===4&&receiver.sum===0,'EV4 hydrated builtin listener rows before control dispatch');
 let nodeClick=0,transient=0;
 button.node.on(cc.Button.EventType.CLICK,()=>nodeClick++);
 const retiredAbsent=cc.EventHandler===undefined&&cc.Component.EventHandler===undefined&&!("clickEvents" in button);
 button.clickEvent.subscribe(()=>transient++);
 function click(b){b.node.emit(cc.Node.EventType.TOUCH_START,{propagationStopped:false});b.node.emit(cc.Node.EventType.TOUCH_END,{propagationStopped:false});}
 click(button);
 check(first.sum===0&&receiver.sum===5&&nativeLabel.string==='native label'&&native.Service.message==='button'&&nodeClick===1&&transient===1&&retiredAbsent,'EV4 Button real touch invokes selected duplicate component, native Label and static once; retired API absent; Node click unchanged');
 button.interactable=false;click(button);
 check(receiver.sum===5&&nodeClick===1,'EV4 disabled Button no invocation');
 const toggle=by('Toggle').getComponent(cc.Toggle);let toggleNode=0;toggle.node.on(cc.Toggle.EventType.TOGGLE,()=>toggleNode++);
 toggle._emitToggleEvents();
 check(receiver.flag===toggle.isChecked&&receiver.count===1&&toggleNode===1,'EV4 Toggle boolean dynamic mapping and Node notification');
 const slider=by('Slider').getComponent(cc.Slider);slider.progress=0.75;let slideNode=0;slider.node.on('slide',()=>slideNode++);
 slider._emitSlideEvent();
 check(Math.abs(receiver.sum-5.75)<1e-6&&slideNode===1,'EV4 Slider progress and Node notification');
 const scroll=by('Scroll').getComponent(cc.ScrollView);let scrollNode=0;scroll.node.on('scrolling',()=>scrollNode++);
 scroll._dispatchEvent('scrolling');
 check(receiver.text==='scrolling'&&scrollNode===1,'EV4 ScrollView eventType and Node scroll');
 const page=by('Page').getComponent(cc.PageView);page._lastPageIdx=-1;page._curPageIdx=2;let pageNode=0;page.node.on('page-turning',()=>pageNode++);
 page._dispatchPageTurningEvent();
 check(Math.abs(receiver.sum-7.75)<1e-6&&pageNode===1,'EV4 PageView numeric index and Node page turn');
 const edit=by('Edit').getComponent(cc.EditBox);let editNode=0;edit.node.on('text-changed',()=>editNode++);
 edit._editBoxTextChanged('Tiếng Việt');
 check(receiver.text==='Tiếng Việt'&&editNode===1,'EV4 EditBox Unicode text and Node notification');
 const container=by('Container').getComponent(cc.ToggleContainer);
 // Native container path emits only on a valid selected Toggle.
 const child=new cc.Node('group toggle');child.addComponent(cc.UITransform);child.setParent(container.node);
 const item=child.addComponent(cc.Toggle);item.setIsCheckedWithoutNotify(true);
 const before=receiver.count;container.notifyToggleCheck(item);
 check(receiver.count===before+1&&receiver.flag===true,'EV4 ToggleContainer checked notification');
 const prefab=await load(m.prefab),a=cc.instantiate(prefab),b=cc.instantiate(prefab);
 const source=a.children.find(n=>n.name==='Button').getComponent(cc.Button),target=a.children.find(n=>n.name==='Receivers').getComponents(native.Receiver)[1];
 const secondTarget=b.children.find(n=>n.name==='Receivers').getComponents(native.Receiver)[1];
 // Native Prefab already hydrated before activation; no copied runtime subscription.
 check(source.clickEvent.persistentDocument.bindings.length===4&&target.sum===0&&secondTarget.sum===0,'EV4 prefab persisted bindings and separate target identities');
 const parent=new cc.Node('EV4 parent');parent.setParent(root);a.setParent(parent);b.setParent(parent);
 click(source);
 check(target.sum===5&&secondTarget.sum===0&&transient===1,'EV4 cloned Button actual touch isolated from source and other prefab');
 const retained=source.clickEvent;source.destroy();const total=target.sum;retained.invoke();
 check(target.sum===total,'EV4 destroyed Button retained listener is inert');
}
