/** Real Cocos compiled engine + actual AssetManager import/UUID dependency
 * loading and native prefab/component lifecycle. No JSON emulator. */
export async function verifyS6(cc,m,check,expectError,read,extra) {
    if(!m?.schema) throw Error('S6 fixtures missing');
    const meta=await read(m.schema);
    const {ccclass}=cc._decorator;
    class Attack {constructor(){this.damage=0;this.next=null;this.after=0;} onAfterDeserialize(){if(this.next.next!==this)throw Error('S6 attack cycle');this.after++;}}
    class Stats {constructor(){this.linked=null;this.enabled=false;}}
    class Config extends cc.ScriptableObject {constructor(){super();this.after=0;}onAfterDeserialize(){if(this.primary!==this.secondary||this.primary.next.next!==this.primary)throw Error('S6 config graph');this.after++;}}
    class Host extends cc.Component {
        constructor(){super();this.after=0;this.loaded=0;this.enabledCount=0;}
        onAfterDeserialize(){if(this.failAfter)throw Error('S7 host callback rejected');if(this.primary!==this.secondary||this.primary.next.next!==this.primary||this.config!==this.configAgain||this.component.node!==this.target)throw Error('S6 host graph');this.after++;}
        onLoad(){if(this.after!==1||this.byNode.get(this.target)!==this.component||this.config.title!=='shared config')throw Error('S6 lifecycle before hydration');this.loaded++;}
        onEnable(){if(!this.loaded)throw Error('S6 onEnable before onLoad');this.enabledCount++;}
    }
    const constructors=new Map();
    for(const ctor of [Attack,Stats,Config,Host]){const native=ccclass(ctor.name)(ctor)||ctor;constructors.set(ctor.name,native);}
    const nativeHost=constructors.get('Host');
    const fields=c=>Object.fromEntries(c.fields.map(f=>[f.name,f.schema]));
    const bindings=meta.classes.filter(c=>c.managedEligible).map(c=>({classId:c.classId,ctor:constructors.get(c.classId),fields:fields(c),baseClassIds:c.baseClassIds,interfaceIds:c.interfaces}));
    const schemas=new Map(meta.classes.map(c=>[c.classId,fields(c)]));
    const raw=await read(m.importBase+'/'+m.scene.slice(0,2)+'/'+m.scene+'.json');
    expectError(()=>cc.deserialize(structuredClone(raw)),'registry','S6 rejects native graph before generated registry');
    cc.installNativeManagedRuntime(extra?bindings.concat(extra.managedBindings):bindings,extra?new Map([...schemas,...extra.hostSchemas]):schemas);
    const broken=structuredClone(raw);broken.find(row=>row.__type__==='Host').__type__='NonexistentS6Host';
    expectError(()=>cc.deserialize(broken),'unregistered serialized host','S6 missing native host fails before constructor');
    // Real Cocos AssetManager dynamically fetches native UUID tables and
    // assigns dependencies, including the shared Scriptable carrier.
    cc.assetManager.init({importBase:location.origin+'/fixtures/'+m.importBase});
    const load=uuid=>new Promise((resolve,reject)=>cc.assetManager.loadAny({uuid},(e,value)=>e?reject(e):resolve(value)));
    const sceneAsset=await load(m.scene);
    check(sceneAsset instanceof cc.SceneAsset,'S6 native AssetManager SceneAsset');
    const root=sceneAsset.scene.children[0], host=root.getComponent(nativeHost);
    check(host instanceof nativeHost&&host.after===0&&host.loaded===0,'S6 asset load does not invoke gameplay before hydration');
    // Actual native NodeActivator, not a hand-invoked lifecycle. No renderer
    // is required for this serialization-focused scene.
    sceneAsset.scene._load();
    cc.director._nodeActivator.activateNode(sceneAsset.scene,true);
    const cfg=await load(m.config), data=await load(m.data);
    check(cfg instanceof cc.ManagedScriptableAsset&&cfg.value instanceof Config&&cfg.value===host.config&&cfg.value===host.configAgain&&cfg.value.after===1,'S6 AssetManager shared ScriptableObject canonical identity');
    check(host.icon===data&&data instanceof cc.JsonAsset&&data.json.value===42,'S6 AssetManager actual external asset UUID resolution');
    check(host.primary instanceof Attack&&host.primary===host.secondary&&host.primary.next.next===host.primary&&host.primary.after===1&&host.primary.next.after===1,'S6 native shared cycle and callback once');
    check(host.record['a.b[0]'] instanceof Stats&&host.record['a.b[0]'].linked===host.primary.next&&host.map.get(host.primary)===host.primary.next&&host.mixed.get(1)===true&&host.mixed.get('1')===false,'S6 record/inline/typed Map identity');
    check(host.target===root.children[0]&&host.component===root.children[0].getComponent(cc.UITransform)&&host.byNode.get(host.target)===host.component,'S6 native Node/Component keys and values');
    check(host.loaded===1&&host.enabledCount===1&&host.after===1,'S6 native hydration before onLoad and onEnable');
    cc.director._nodeActivator.activateNode(sceneAsset.scene,false);
    cc.director._nodeActivator.activateNode(sceneAsset.scene,true);
    check(host.loaded===1&&host.after===1&&host.enabledCount===2,'S6 reactivation does not rerun hydration/callback');
    // Native prefab loader + instantiate, including S5 typed variant resolution.
    const prefab=await load(m.prefab), variant=await load(m.variant);
    check(prefab instanceof cc.Prefab&&variant instanceof cc.Prefab,'S6 native prefab assets loaded');
    const a=cc.instantiate(prefab),b=cc.instantiate(prefab),v=cc.instantiate(variant);
    const ha=a.getComponent(nativeHost), hb=b.getComponent(nativeHost), hv=v.getComponent(nativeHost);
    check(ha!==hb&&ha.primary!==hb.primary&&ha.primary.next.next===ha.primary&&hb.primary.next.next===hb.primary,'S6 native two prefab clones independent cycles');
    check(ha.target===a.children[0]&&hb.target===b.children[0]&&ha.component===a.children[0].getComponent(cc.UITransform)&&ha.byNode.get(ha.target)===ha.component,'S6 instantiate remaps native reference keys and values');
    check(ha.config===cfg.value&&hb.config===cfg.value&&ha.icon===data&&hv.primary.damage===81&&ha.primary.damage===10,'S6 variant override and shared external asset identity');
    ha.primary.damage=67;
    const clone=cc.instantiate(a),hc=clone.getComponent(nativeHost);
    check(hc.primary.damage===67&&hc.primary!==ha.primary&&hc.target===clone.children[0]&&hc.map.get(hc.primary)===hc.primary.next&&hc.config===cfg.value,'S6 live node clone preserves current managed values and remaps references');
    check(ha.after===1&&hb.after===1&&hc.after===1&&ha.loaded===0&&hb.loaded===0,'S6 instantiate hydrates without running onLoad');
    // Deserializer records missing assets; activation must fail closed until
    // dependency assignment and must not invoke gameplay callbacks.
    const missing=cc.deserialize(structuredClone(raw),new cc.Details());
    const missingHost=missing.scene.children[0].getComponent(nativeHost);
    expectError(()=>cc.director._nodeActivator.activateNode(missing.scene,true),'Unresolved','S6 unresolved external native dependency blocks activation');
    check(missingHost.loaded===0&&missingHost.after===0,'S6 failed graph no host lifecycle/callback');
    const malformed=structuredClone(raw), row=malformed.find(r=>r.__type__==='Host');
    row._managedGraphDocument=row._managedGraphDocument.replace('"version":1','"version":1,"version":1');
    expectError(()=>cc.deserialize(malformed),'duplicate','S7 native duplicate header member rejected');
    const wrong=structuredClone(raw), wrongRow=wrong.find(r=>r.__type__==='Host');
    const env=JSON.parse(wrongRow._managedGraphDocument);env.host='Config';wrongRow._managedGraphDocument=JSON.stringify(env);
    expectError(()=>cc.deserialize(wrong),'binding mismatch','S7 native declared/actual host mismatch');
    const details=new cc.Details(), failed=cc.deserialize(structuredClone(raw),details);
    for(let i=0;i<details.uuidList.length;i++){
        const asset=details.uuidList[i]===m.config?cfg:details.uuidList[i]===m.data?data:null;
        if(!asset)throw Error('Unexpected S7 fixture dependency '+details.uuidList[i]);
        details.uuidObjList[i][details.uuidPropList[i]]=asset;
    }
    const failedHost=failed.scene.children[0].getComponent(nativeHost);
    failedHost.primary='old';failedHost.failAfter=true;
    expectError(()=>cc.director._nodeActivator.activateNode(failed.scene,true),'S7 host callback rejected','S7 native callback failure blocks scene activation');
    check(failedHost.primary==='old'&&failedHost.loaded===0&&cfg.value===host.config,'S7 native rollback preserves owner descriptors and canonical shared asset');
    expectError(()=>cc.director._nodeActivator.activateNode(failed.scene,true),'S7 host callback rejected','S7 failed owner cannot restart lifecycle');
    const ref={kind:'managed-reference',classId:'Attack'};
    const registry=new cc.ManagedGraphRegistry(bindings);
    const field=registry.prepareFields({head:ref,record:{kind:'record',key:{kind:'string'},value:ref,partial:false},map:{kind:'map',key:ref,value:ref}});
    const nodes=Array.from({length:4000},(_,i)=>Object.assign(new (constructors.get('Attack'))(),{damage:i}));
    nodes.forEach((o,i)=>o.next=nodes[i^1]);
    const record=Object.create(null);
    for(let i=0;i<12000;i++)record['key'+String(i).padStart(5,'0')]=nodes[i%nodes.length];
    const codec=new cc.ManagedGraphCodec(registry),start=performance.now();
    const packed=JSON.stringify(codec.encode({head:nodes[0],record,map:new cc.SerializableMap(nodes.map(o=>[o,o.next]))},field));
    const encode=performance.now()-start,begin=performance.now();
    const copy=codec.decodeJson(packed,()=>({}),field),decode=performance.now()-begin;
    check(Object.keys(copy.record).length===12000&&copy.map.size===4000&&copy.map.get(copy.head)===copy.head.next&&copy.head.next.next===copy.head,'S7 actual compiled codec 4000 objects/12000 Record/4000 Map');
    check(JSON.stringify(codec.encode(copy,field))===packed&&packed.length<8388608&&encode<12000&&decode<12000,'S7 deterministic bounded large graph bytes='+packed.length+' encode='+Math.round(encode)+'ms decode='+Math.round(decode)+'ms');
}
