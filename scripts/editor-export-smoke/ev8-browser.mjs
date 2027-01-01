// EV8: old GD3d behavior is now exercised using the actual typed registry,
// never a legacy adapter. Old input is tested only as a rejection control.
export async function verifyEV8(cc,check,expectError,read){
 const m=await read('ev8.json'),load=id=>new Promise((ok,fail)=>cc.assetManager.loadAny({uuid:id},(e,v)=>e?fail(e):ok(v)));
 check(cc.EventHandler===undefined&&cc.Component.EventHandler===undefined&&cc.js.getClassById('cc.ClickEvent')===undefined&&cc.js.getClassById('cc.SerializedSignalBinding')===undefined,'EV8 retired API/classes are not registered');
 let findings=0;
 const finder={classFinder(){findings++;return cc.Component;}};
 expectError(()=>cc.deserialize([{__type__:'cc.ClickEvent'}],new cc.Details(),finder),'EV8 retired authored callback','EV8 dynamic legacy class rejected before class finder');
 expectError(()=>cc.deserialize([{__type__:'cc.Button',clickEvents:[]}],new cc.Details(),finder),'EV8 retired authored callback','EV8 empty retired field rejected rather than silently discarded');
 expectError(()=>cc.deserialize([1,0,0,[['cc.Button',['clickEvents'],3]],0,[],0,0,[],[],[]],new cc.Details(),finder),'EV8 retired authored callback','EV8 compiled class layout rejected before lookup');
 expectError(()=>cc.deserialize([1,0,0,['cc.ClickEvent'],0,[],0,0,[],[],[]],new cc.Details(),finder),'EV8 retired authored callback','EV8 compiled class ID rejected before lookup');
 check(findings===0,'EV8 no class finders/construction before legacy failure');
 let rejected=false;try{await load(m.legacy)}catch(e){rejected=String(e).includes('EV8 retired authored callback');}
 check(rejected,'EV8 actual AssetManager legacy asset rejected');
 for(const [kind,caption] of [['base','Base label'],['variant','Variant label']]){
    const source=await load(m[kind]),a=cc.instantiate(source),b=cc.instantiate(source),root=source.data;
    const aButton=a.getComponent(cc.Button),bButton=b.getComponent(cc.Button),aLabel=a.children[0].getComponent(cc.Label),bLabel=b.children[0].getComponent(cc.Label);
    const doc=aButton.clickEvent.persistentDocument;
    check(doc.bindings.length===6&&doc.bindings[0].listenerId==='click-1'&&doc.bindings[5].target.id==='self'&&aButton._managedGraphReferences[0]===aLabel&&bButton._managedGraphReferences[0]===bLabel,kind+': EV8 typed native refs and clone remap');
    check(aLabel.string===caption&&bLabel.string===caption&&aLabel.fontSize===24,kind+': EV8 no dispatch on deserialize/instantiate');
    aButton.transition=0;aButton.interactable=true;a._activeInHierarchy=true;
    let clicks=0;a.on('click',()=>clicks++);
    cc.startEventProfile();aButton._onTouchBegan();aButton._onTouchEnded();
    const captured=cc.stopEventProfile();
    const observed=captured.rows.filter(r=>r.eventId===doc.declaration.eventId);
    check(observed.length===6&&observed.reduce((n,r)=>n+r.called,0)===4&&observed.reduce((n,r)=>n+r.disabled,0)===2&&doc.bindings.every(b=>observed.some(r=>r.listenerId===b.listenerId&&r.called===Number(b.enabled)&&r.disabled===Number(!b.enabled)&&r.failed===0&&r.unresolved===0))&&captured.dropped===0,kind+': EV9 real native Button listener profile');
    check(cc.eventProfileSnapshot()===undefined&&observed.every(r=>r.totalMs>=r.maxMs&&r.maxMs>=0&&!('payload' in r)),kind+': EV9 stopped detached timing snapshot');
    check(aLabel.string==='Signal last'&&aLabel.fontSize===32&&!aButton.interactable&&clicks===1,kind+': EV8 real Button typed ordered string/number/bool and Node click once');
    check(bLabel.string===caption&&bLabel.fontSize===24&&root.children[0].getComponent(cc.Label).string===caption&&!doc.bindings.find(x=>x.listenerId==='missing-reviewed').enabled,kind+': EV8 isolated prefabs and disabled migrated rows inert');
    aLabel.string='after';aButton._onTouchBegan();aButton._onTouchEnded();
    check(aLabel.string==='after'&&clicks===1,kind+': EV8 disabled Button suppresses second dispatch');a._activeInHierarchy=false;
    // Wrong/missing references in the typed ABI are now rejected by real native
    // preflight instead of silently skipping an arbitrary old method.
    const table=await read('s6-import/'+m[kind].slice(0,2)+'/'+m[kind]+'.json');
    const bi=table.findIndex(x=>x.__type__==='cc.Button');
    table[bi]._managedGraphReferences[0]={__id__:bi};
    let invalid=false;try{cc.validateNativeEventContentTables([[m[kind],table]])}catch{invalid=true;}
    check(invalid&&aLabel.string==='after',kind+': EV8 wrong typed reference rejected before mount/dispatch');
 }
}
