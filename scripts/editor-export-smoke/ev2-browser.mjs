// Generated and type-checked authored callables against the actual Cocos engine.
export async function verifyEV2(cc,check,expectError,read){
 const catalog=await read('ev2-catalog.json'),native=await import('/fixtures/ev2-runtime.mjs');
 const {a,b,asset,node,isLiveA,isLiveB}=native.createTargets();
 check(a instanceof cc.Component&&b instanceof cc.Component&&a.node===node&&b.node===node&&a!==b&&asset instanceof cc.ScriptableObject,'EV2 real duplicate component identities and ScriptableObject');
 const registry=native.createCallableRegistry(),notices=[],event=new native.SerializableEvent(n=>notices.push(n));
 const sub=registry.attachTarget({kind:'component',id:'scene/child',value:a,isLive:isLiveA});
 registry.attachTarget({kind:'component',id:'scene/base',value:b,isLive:isLiveB});
 const assetSub=registry.attachTarget({kind:'scriptable',id:'asset/config',value:asset,isLive:()=>true});
 const find=name=>catalog.methods.find(m=>m.name===name);
 const make=(name,kind,id,argument)=>({listenerId:name,enabled:true,target:{kind,id},method:find(name).method,arguments:[{parameterId:find(name).method.parameters[0].id,...argument}]});
 const doc={declaration:{version:1,eventId:'ev2',parameters:[{id:'n',type:'number'}]},bindings:[
 make('Add','component','scene/child',{source:'event',eventParameterId:'n'}),
 make('Secret','component','scene/child',{source:'event',eventParameterId:'n'}),
 make('Amount','component','scene/base',{source:'constant',value:20}),
 make('Return','component','scene/child',{source:'constant',value:2}),
 make('Play','static','EV2.Service',{source:'converted',eventParameterId:'n',converterId:'EV2.Format'}),
 make('SetValue','scriptable','asset/config',{source:'constant',value:'ready'})]};
 registry.configureEvent(event,doc);
 check(a.total===0&&b.total===0&&asset.value===''&&native.Service.value==='','EV2 configure and metadata never invoke authored method');
 check(catalog.events.length===1&&catalog.events[0].parameterNames.join(',')==='amount,critical'&&catalog.events[0].declaration.parameters[1].type==='boolean','EV2 inferred typed event tuple labels');
 check(!find('Hidden')&&!find('Query')&&find('Secret').access==='private'&&find('Amount').member==='setter','EV2 compiler discovery policy private opt-in, setter, pure getter hidden');
 event.invoke(4);
 check(a.total===14&&b.total===20&&asset.value==='ready'&&native.Service.value==='hit:4','EV2 actual generated public/private/setter/static/SO invocation and conversion');
 const add=find('Add').method,secret=find('Secret');
 const target={kind:'component',id:'scene/child'};
 check(registry.resolve(target,add)===registry.resolve(target,add),'EV2 cached exact live callable');
 check(registry.repairAlias(secret.aliases[0]).id===secret.method.id&&registry.resolve(target,{...secret.method,id:secret.aliases[0]})===undefined,'EV2 explicit rename alias is not runtime fallback');
 const invalid=structuredClone(doc);invalid.bindings[0].method.signatureId='bad';
 expectError(()=>registry.configureEvent(event,invalid),'signature','EV2 mismatched generated signature fails atomically');
 a.enabled=false;event.invoke(1);check(a.total===14&&b.total===20&&native.Service.value==='hit:1'&&notices.some(n=>n.kind==='unresolved'),'EV2 disabled instance isolated; static/other targets still invoked');
 a.enabled=true;const stale=registry.resolve(target,add);sub.dispose();expectError(()=>stale(12),'unavailable','EV2 detached target invalidates retained callable');
 assetSub.dispose();registry.dispose();event.invoke(4);check(a.total===14&&native.Service.value==='hit:1','EV2 disposed scope blocks all persistent invocation');
 node.destroy();
}
