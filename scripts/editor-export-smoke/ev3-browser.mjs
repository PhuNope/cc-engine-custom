// Actual generated callable bundle + Rust native tables + Cocos AssetManager,
// native NodeActivator, prefab instantiate, and live clone. No JSON emulator.
export async function verifyEV3(cc,native,check,expectError,read){
 const m=await read('ev3.json'),raw=await read(m.importBase+'/'+m.scene.slice(0,2)+'/'+m.scene+'.json');
 expectError(()=>cc.deserialize(structuredClone(raw)),'EV3 generated callable registry','EV3 rejects native event tables before callable startup');
 cc.installNativeEventRuntime(native.createCallableRegistry);
 const load=id=>new Promise((ok,fail)=>cc.assetManager.loadAny({uuid:id},(e,v)=>e?fail(e):ok(v)));
 const scene=await load(m.scene),asset=await load(m.config);
 const host=scene.scene.children[0].getComponent(native.Host),twins=scene.scene.children[0].children[0].getComponents(native.Receiver),cfg=asset.value;
 check(host instanceof native.Host&&cfg instanceof native.Config&&cfg.ready&&host.after===0&&twins.length===2&&twins[0]!==twins[1],'EV3 AssetManager actual scene/SO and duplicate native components');
 check(cfg.changed instanceof cc.SerializableEvent&&cfg.changed.persistentDocument.bindings.length===1&&cfg.total===0,'EV3 ScriptableObject event restored before callback; no listener invoked by loading');
 cfg.changed.invoke(3);check(cfg.total===3,'EV3 ScriptableObject self target');
 scene.scene._load();cc.director._nodeActivator.activateNode(scene.scene,true);
 check(host.loaded===1&&host.after===1&&host.hit instanceof cc.SerializableEvent&&host.first===host.same&&host.first.next===host.first,'EV3 nested graph events linked before serialization callback and onLoad');
 check(twins[0].sum===0&&twins[1].sum===2&&host.own===2&&cfg.total===5&&native.Service.message==='value:2','EV3 native onLoad exact component, self, static converter and shared SO dispatch');
 host.first.pulse.invoke(1);host.record.one.invoke(1);host.map.get('one').invoke(1);
 check(twins[0].sum===7&&twins[1].sum===18,'EV3 nested event managed cycle/Record/Map constant values');
 const prefab=await load(m.prefab),variant=await load(m.variant);
 const a=cc.instantiate(prefab),b=cc.instantiate(prefab),v=cc.instantiate(variant);
 const ha=a.getComponent(native.Host),hb=b.getComponent(native.Host),hv=v.getComponent(native.Host);
 const at=a.children[0].getComponents(native.Receiver),bt=b.children[0].getComponents(native.Receiver),vt=v.children[0].getComponents(native.Receiver);
 check(ha.hit!==hb.hit&&ha.first!==hb.first&&ha.first===ha.same&&ha.first.next===ha.first&&ha.loaded===0&&hb.loaded===0,'EV3 two prefab scopes independent, callbacks before gameplay');
 ha.hit.invoke(4);hb.hit.invoke(6);hv.hit.invoke(1);
 check(at[0].sum===0&&at[1].sum===4&&bt[0].sum===0&&bt[1].sum===6&&vt[1].sum===19,'EV3 native clone exact duplicate component remap and variant stable listener override');
 check(hv.hit.persistentDocument.bindings[0].listenerId==='self'&&hv.hit.persistentDocument.bindings[1].listenerId==='target','EV3 variant listener reorder by stable identity');
 let transient=0;ha.hit.subscribe(()=>transient++);ha.hit.invoke(1);
 const clone=cc.instantiate(a),hc=clone.getComponent(native.Host),ct=clone.children[0].getComponents(native.Receiver);
 const cloneBaseline=ct[1].sum;hc.hit.invoke(8);
 check(transient===1&&at[1].sum===5&&ct[1].sum===cloneBaseline+8&&hc.first!==ha.first,'EV3 live Node clone re-encodes persistent wire, excludes runtime subscriptions and remaps target: runtime='+transient+' source='+at[1].sum+' clone='+cloneBaseline+'→'+ct[1].sum);
 const revisedNode=cc.instantiate(prefab),rh=revisedNode.getComponent(native.Host),revised=structuredClone(rh.hit.persistentDocument);
 const edited=revised.bindings.find(row=>row.listenerId==='target');
 edited.arguments=[{parameterId:edited.method.parameters[0].id,source:'constant',value:23}];
 const resolver=native.createCallableRegistry();rh.hit.configure(revised,()=>undefined,resolver.resolveConversion);
 const revisedClone=cc.instantiate(revisedNode),rc=revisedClone.getComponent(native.Host),rcTarget=revisedClone.children[0].getComponents(native.Receiver)[1];
 rc.hit.invoke(1);check(rcTarget.sum===23&&revisedNode.children[0].getComponents(native.Receiver)[1].sum===0,'EV3 live clone preserves explicitly revised persistent listener data');
 at[1].enabled=false;ha.hit.invoke(3);check(at[1].sum===5&&ha.own===8&&native.Service.message==='value:3','EV3 disabled target skipped and other live targets continue');
 const prior=ha.hit;ha.destroy();const oldSum=at[1].sum;prior.invoke(7);check(at[1].sum===oldSum&&native.Service.message==='value:3','EV3 destroyed owner blocks retained event');
 // Inject real loaded SO into detached malformed SceneAsset dependency slots.
 function decode(table){const details=new cc.Details(),copy=cc.deserialize(table,details);for(let i=0;i<details.uuidList.length;i++){const id=details.uuidList[i];if(id===m.config)details.uuidObjList[i][details.uuidPropList[i]]=asset;}return copy;}
 const stale=structuredClone(raw),carrier=stale.find(r=>r.__type__==='EV3.Host'),doc=JSON.parse(carrier._managedGraphDocument);
 doc.document.props.hit.v.bindings[0].method.signatureId='stale';carrier._managedGraphDocument=JSON.stringify(doc);
 const malformed=decode(stale),mh=malformed.scene.children[0].getComponent(native.Host);
 expectError(()=>cc.director._nodeActivator.activateNode(malformed.scene,true),'signature','EV3 stale signature fails before activation');
 check(mh.loaded===0&&mh.after===0&&!mh.hit.persistentDocument,'EV3 malformed event invokes no lifecycle or gameplay');
 const missing=cc.deserialize(structuredClone(raw),new cc.Details()),miss=missing.scene.children[0].getComponent(native.Host);
 expectError(()=>cc.director._nodeActivator.activateNode(missing.scene,true),'Unresolved','EV3 missing external ScriptableObject blocks hydration');
 check(miss.loaded===0&&miss.after===0,'EV3 unresolved dependency fails closed');
 const event=cfg.changed,total=cfg.total;asset.destroy();event.invoke(10);check(cfg.total===total,'EV3 released ScriptableObject disposes retained event');
}
