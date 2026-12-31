// Runs inside Chromium using the actual compiled Cocos engine, not a JSON emulator.
const completed = [];
function check(condition, label) {
    if (!condition) throw new Error(label);
    completed.push(label);
}
function close(a,b) { return Number.isFinite(a) && Math.abs(a-b)<1e-5; }
function vec(v,x,y,z) { return close(v.x,x)&&close(v.y,y)&&(z===undefined||close(v.z,z)); }
async function read(name) {
    const response=await fetch('/fixtures/'+name);
    if (!response.ok) throw new Error('Fixture missing: '+name);
    return response.json();
}
function registerScripts(cc) {
    const {ccclass,property}=cc._decorator;
    class Stats { constructor(){ this.speed=0; } }
    property({})(Stats.prototype,'speed');
    const StatsClass=ccclass('E2Stats')(Stats)||Stats;
    class Probe extends cc.Component {
        constructor(){
            super(); this.hp=0; this.title=''; this.armed=false; this.velocity=new cc.Vec3();
            this.target=null; this.targets=[]; this.stats=null; this.spawnPrefab=null;
        }
    }
    for (const key of ['hp','title','armed']) property({})(Probe.prototype,key);
    for (const [key,type] of Object.entries({velocity:cc.Vec3,target:cc.Node,targets:[cc.Node],stats:StatsClass,spawnPrefab:cc.Prefab})) {
        property({type})(Probe.prototype,key);
    }
    const ProbeClass=ccclass('E2Probe')(Probe)||Probe;
    check(cc.js.getClassById('E2Probe')===ProbeClass && cc.js.getClassById('E2Stats')===StatsClass,'registered script class IDs');
    return {ProbeClass,StatsClass};
}

// The engine's dynamic deserializer records dependencies in Details; inject
// fixture assets explicitly, mirroring the deferred assignment boundary.
// No asset bundles/import pipeline or renderer are claimed by this test.
function decode(cc, table, assets) {
    const details=new cc.Details();
    const value=cc.deserialize(structuredClone(table),details,{
        classFinder(id) {
            const ctor=cc.js.getClassById(id);
            if (!ctor) throw new Error('Unregistered serialized class: '+id);
            return ctor;
        },
    });
    const uuids=details.uuidList||[];
    for(let i=0;i<uuids.length;i++){
        const uuid=uuids[i], asset=assets.get(uuid);
        if (!asset) throw new Error('Unresolved asset UUID: '+uuid);
        const expected=details.uuidTypeList[i];
        if(expected){
            const ctor=cc.js.getClassById(expected);
            if(!ctor||!(asset instanceof ctor)) throw new Error('Asset type mismatch: '+uuid);
        }
        details.uuidObjList[i][details.uuidPropList[i]]=asset;
    }
    return {value,dependencies:[...uuids]};
}
function expectError(fn,match,label) {
    let caught;
    try { fn(); } catch(e){caught=e;}
    check(caught && String(caught).includes(match),label);
}
function prefab(cc,table,name,caption,scale){
    const {value}=decode(cc,table,new Map());
    check(value instanceof cc.Prefab && value.data instanceof cc.Node,name+': native Prefab');
    value.onLoaded();
    const root=value.data;
    check(root.name===name&&root.children.length===1&&root.children[0].parent===root,name+': hierarchy');
    check(root.children[0].getComponent(cc.Label).string===caption,name+': label override');
    check(vec(root.scale,scale,scale,1),name+': scale');
    check(root.getComponent(cc.Button).target===root.children[0]&&!root.getComponent(cc.Button).interactable,name+': component reference');
    check(root._prefab.root===root&&root._prefab.asset===value&&typeof root._prefab.fileId==='string'&&root._prefab.fileId.length>0,name+': prefab metadata');
    const a=cc.instantiate(value), b=cc.instantiate(value);
    check(a!==b&&a!==root&&a.children[0]!==b.children[0],name+': independent instances');
    check(a.getComponent(cc.Button).target===a.children[0]&&b.getComponent(cc.Button).target===b.children[0],name+': cloned internal reference');
    // Actual compiled native deserialization and Button handler boundary. The
    // fixture deliberately controls active-in-hierarchy without starting an
    // unrelated renderer. This is not a physical pointer/GUI test.
    const aButton=a.getComponent(cc.Button), bButton=b.getComponent(cc.Button);
    const aLabel=a.children[0].getComponent(cc.Label), bLabel=b.children[0].getComponent(cc.Label);
    check(aButton.serializedClickSignals.length===6 && aButton.serializedClickSignals[0].target===aLabel
        && bButton.serializedClickSignals[0].target===bLabel
        && aButton.serializedClickSignals[5].target===aButton, name+': native signal component refs and clone remap');
    check(aLabel.string===caption && bLabel.string===caption && aLabel.fontSize===24, name+': no dispatch on deserialize/instantiate');
    // One deliberately wrong runtime target; it must not execute or stop the
    // remaining valid listeners. Keep the serialized fixture itself valid.
    aButton.serializedClickSignals.splice(1,0,Object.assign(new (aButton.serializedClickSignals[0].constructor)(),{
        id:'wrong-target',enabled:true,action:'cc.Label.SetText.v1',target:aButton,textValue:'WRONG',
    }));
    aButton.transition=0;
    aButton.interactable=true;
    a._activeInHierarchy=true;
    let clicks=0;
    a.on('click',()=>{clicks++;});
    aButton._onTouchBegan();
    aButton._onTouchEnded();
    check(aLabel.string==='Signal last' && aLabel.fontSize===32 && !aButton.interactable && clicks===1,
        name+': actual Button end dispatch order, typed string/number/bool and Node click exactly once');
    check(bLabel.string===caption && bLabel.fontSize===24 && root.children[0].getComponent(cc.Label).string===caption,
        name+': isolated prefabs and disabled/missing/wrong binding does not execute');
    // No second dispatch: disabled Button cannot press/release.
    aLabel.string='after';
    aButton._onTouchBegan();
    aButton._onTouchEnded();
    check(aLabel.string==='after' && clicks===1,name+': disabled Button suppresses second dispatch');
    a._activeInHierarchy=false;

    a.children[0].getComponent(cc.Label).string='changed';
    check(b.children[0].getComponent(cc.Label).string===caption&&root.children[0].getComponent(cc.Label).string===caption,name+': clone isolation');
    return value;
}
async function run(){
    const config=await (await fetch('/config.json')).json();
    const cc=await import(config.entry);
    check(typeof cc.deserialize==='function'&&typeof cc.instantiate==='function'&&typeof cc.Details==='function','actual engine APIs available');
    if(config.ev6Only){const {verifyEV6}=await import("/ev6-browser.mjs");await verifyEV6(cc,check,read);return {status:"pass",checks:completed};}
    if(config.ev5Only){const {verifyEV5}=await import('/ev5-browser.mjs');await verifyEV5(cc,check,read);return {status:'pass',checks:completed};}
    const {ProbeClass,StatsClass}=registerScripts(cc);
    const m=await read('manifest.json');
    check(m.version===1&&m.generator==='rust-export-runtime-fixtures','fixture contract v1');
    const baseTable=await read(m.base), variantTable=await read(m.variant), sceneTable=await read(m.scene);
    prefab(cc,baseTable,'Base','Base label',1);
    const variant=prefab(cc,variantTable,'Variant','Variant label',2);
    const frame=new cc.SpriteFrame();
    const assets=new Map([[m.frameUuid,frame],[m.prefabUuid,variant]]);
    const {value,dependencies}=decode(cc,sceneTable,assets);
    check(value instanceof cc.SceneAsset&&value.scene instanceof cc.Scene,'SceneAsset and Scene');
    const scene=value.scene;
    check(scene.name==='E2 Scene'&&scene.children.map(n=>n.name).join('|')==='Canvas|Nested snapshot','scene root and order');
    const [canvas,snapshot]=scene.children;
    const [camera,actor,inactive]=canvas.children;
    check(canvas.children.map(n=>n.name).join('|')==='Camera|Actor|Inactive'&&actor.parent===canvas&&inactive.active===false,'hierarchy and active flag');
    check(vec(actor.position,12,34,5)&&vec(actor.scale,2,3,1),'local TRS');
    const q=cc.Quat.fromEuler(new cc.Quat(),30,45,60);
    check(vec(actor.rotation,q.x,q.y,q.z)&&close(actor.rotation.w,q.w),'mixed Euler quaternion matches engine');
    const ui=actor.getComponent(cc.UITransform);
    check(ui.contentSize.width===64&&ui.contentSize.height===48,'UITransform Size');
    check(canvas.getComponent(cc.Canvas).cameraComponent===camera.getComponent(cc.Camera)&&camera.getComponent(cc.Camera).priority===7,'Canvas forward camera reference');
    check(actor.getComponent(cc.Sprite).spriteFrame===frame&&dependencies.includes(m.frameUuid),'SpriteFrame deferred dependency');
    const probe=actor.getComponent(ProbeClass);
    check(probe instanceof ProbeClass&&probe.hp===42&&probe.title==='probe'&&probe.armed===true,'registered script scalar values');
    check(probe.velocity instanceof cc.Vec3&&vec(probe.velocity,1,2,3),'script typed Vec3');
    check(probe.target===inactive&&probe.targets[0]===camera&&probe.targets[1]===inactive,'script node and array references');
    check(probe.stats instanceof StatsClass&&close(probe.stats.speed,3.5),'nested serializable class');
    check(probe.spawnPrefab===variant&&dependencies.includes(m.prefabUuid),'script Prefab asset reference');
    check(snapshot.getComponent(cc.Label).string==='Instance override'&&snapshot._prefab==null,'flattened scene snapshot');
    check(scene.globals&&scene.globals.ambient,'SceneGlobals');
    expectError(()=>decode(cc,sceneTable,new Map()),'Unresolved asset UUID','missing asset fails');
    const broken=structuredClone(sceneTable);
    broken.find(r=>r.__type__==='E2Probe').__type__='UnregisteredE2Probe';
    expectError(()=>decode(cc,broken,assets),'Unregistered serialized class','missing class fails');
    const ev3=config.ev3?await import('/fixtures/ev3-runtime.mjs'):undefined;
    if(m.s6){const {verifyS6}=await import('/s6-browser.mjs');await verifyS6(cc,m.s6,check,expectError,read,ev3);}
    if(config.ev2){const {verifyEV2}=await import('/ev2-browser.mjs');await verifyEV2(cc,check,expectError,read);}
    if(ev3){const {verifyEV3}=await import('/ev3-browser.mjs');await verifyEV3(cc,ev3,check,expectError,read);const {verifyEV4}=await import('/ev4-browser.mjs');await verifyEV4(cc,ev3,check,expectError,read);const {verifyEV7}=await import("/ev7-browser.mjs");await verifyEV7(cc,ev3,check,read);}
    return {status:'pass',checks:completed};
}
let result;
try { result=await run(); } catch(error){ result={status:'fail',checks:completed,error:String(error?.stack||error)}; }
document.body.textContent=JSON.stringify(result,null,2);
await fetch('/result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(result)});
