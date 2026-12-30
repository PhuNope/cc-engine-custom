import test from 'node:test';
import assert from 'node:assert/strict';
import {ninePatches,responsiveLayout,validateUi,validateTextureSlices,installResponsive,UI_SYSTEM,atlasUv,clipPatch,validateAtlas,validateClip,installAtlas,ATLAS_SYSTEM,validateControl,controlState,controlRouter,controlTint,validatePanel,panelParent,effectiveClip,visiblePanelBounds,scrollPanel} from './runtime-ui.mjs';
const insets={left:12,right:12,bottom:12,top:12};
const layout={size:{x:480,y:360},mode:'anchor',anchor:{x:1,y:1},stretch:[false,false],margin:{x:15,y:15},gap:8,columns:2,resize_parent:false};
test('nine patch preserves border UV and area, collapsed center has no negative quads',()=>{
 const p=ninePatches(120,90,.5,.5,48,48,insets);assert.equal(p.length,9);
 assert.deepEqual(p[0],{geometry:[12,12,-60,-45],uv:[0,1,.25,.75]});
 assert.deepEqual(p[4],{geometry:[96,66,-48,-33],uv:[.25,.75,.75,.25]});
 for(const [w,h] of [[120,90],[8,8],[12,60]]){const patches=ninePatches(w,h,.5,.5,48,48,insets);assert.ok(Math.abs(patches.reduce((sum,p)=>sum+p.geometry[0]*p.geometry[1],0)-w*h)<1e-6);assert.ok(patches.every(p=>p.geometry[0]>0&&p.geometry[1]>0));}
 assert.throws(()=>ninePatches(80,80,.5,.5,20,20,insets),/borders/);
});
test('responsive anchor/aspect and small view shrink-to-fit',()=>{
 const items=[{width:120,height:90,anchorX:.5,anchorY:.5}];
 const landscape=responsiveLayout(layout,items,480,360)[0],portrait=responsiveLayout(layout,items,270,360)[0];
 assert.deepEqual(landscape,{width:120,height:90,x:165,y:120});assert.deepEqual(portrait,{width:120,height:90,x:60,y:120});
 const tiny=responsiveLayout({...layout,mode:'grid'},[...items,...items,...items],10,10);assert.ok(tiny.every(p=>p.width>0&&p.height>0&&p.width<=10&&p.height<=10));
});
const spriteTable=()=>{
 const tr={_euler:{x:0,y:0,z:0},_lscale:{x:1,y:1,z:1}};
 return [{uiV1:{version:1,groups:[{layout,targets:['sprite']}],slices:[{target:'sprite',insets}]}},{_children:[{__id__:2},{__id__:3}]},
 {__type__:'cc.Node',_id:'cam',_parent:{__id__:1},...tr,_active:true,_components:[{__id__:4}]},
 {__type__:'cc.Node',_id:'sprite',_parent:{__id__:1},...tr,_active:true,_components:[{__id__:5},{__id__:6}]},
 {__type__:'cc.Camera',node:{__id__:2},_projection:0},{__type__:'cc.Sprite',_type:1,_spriteFrame:{__uuid__:'tex'}},{__type__:'cc.UITransform'}];
};
test('packet validates exact-root ownership and decoded texture dimensions',()=>{
 const t=spriteTable();assert.equal(validateUi(t),t[0].uiV1);validateTextureSlices(t,new Map([['tex',{width:48,height:48}]]));
 assert.throws(()=>validateTextureSlices(t,new Map([['tex',{width:20,height:48}]])),/borders/);
 for(const change of [t=>t[0].uiV1.groups[0].targets.push('sprite'),t=>t[0].uiV1.groups[0].targets[0]='missing',t=>t[5]._type=0,t=>t[4]._projection=1,t=>t[3]._lscale.x=2,t=>t[0].animationV1={clips:[{tracks:[{target:'sprite'}]}]}]){const t=spriteTable();change(t);assert.throws(()=>validateUi(t),/Managed UI/);}
});
test('System updates actual adapter dimensions and unregisters',()=>{
 const ui={width:120,height:90,anchorX:.5,anchorY:.5,setContentSize(w,h){this.width=w;this.height=h;}},node={uuid:'sprite',position:{z:0},getComponent:()=>ui,setPosition(x,y,z){this.position={x,y,z};}},scene={children:[node]};
 const camera={camera:{aspect:4/3},orthoHeight:180,node:{worldPosition:{x:0,y:0,z:100}}};
 let system;const cc={System:class{},UITransform:class{},director:{getScene:()=>scene,getSystem:()=>system,registerSystem(id,s){assert.equal(id,UI_SYSTEM);system=s;},unregisterSystem(s){assert.equal(s,system);system=null;}}};
 const dispose=installResponsive(cc,scene,camera,spriteTable()[0].uiV1);assert.equal(node.position.x,165);camera.camera.aspect=.75;system.update();assert.equal(node.position.x,60);dispose();assert.equal(system,null);
});

test('atlas cells and normalized clip preserve exact UVs including sliced patches',()=>{
 const a={columns:2,rows:2,first:1,count:3,fps:60,looped:true};
 validateAtlas(a,32,32);assert.throws(()=>validateAtlas(a,31,32),/divide/);
 assert.deepEqual(atlasUv(a,0),[.5,.5,1,0]);assert.deepEqual(atlasUv(a,1),[0,1,.5,.5]);
 const p={geometry:[100,80,-50,-40],uv:[.5,.5,1,0]};
 assert.deepEqual(clipPatch(p,100,80,.5,.5,{x:0,y:0,w:.5,h:1}),{geometry:[50,80,-50,-40],uv:[.5,.5,.75,0]});
 assert.equal(clipPatch({geometry:[10,10,40,0],uv:[0,1,1,0]},100,80,.5,.5,{x:0,y:0,w:.4,h:1}),null);
 assert.throws(()=>validateClip({x:.5,y:0,w:.8,h:1}),/clip/);
 const ps=ninePatches(120,90,.5,.5,48,48,insets).map(p=>clipPatch(p,120,90,.5,.5,{x:0,y:0,w:.5,h:1})).filter(Boolean);
 assert.equal(ps.reduce((sum,p)=>sum+p.geometry[0]*p.geometry[1],0),120*90/2);
});
test('atlas packet strict and dt-based looping/hold, exact update and detach',()=>{
 const t=spriteTable();t[0].uiV1.slices=[];t[5]._type=0;
 const atlas={columns:2,rows:1,first:0,count:2,fps:60,looped:true};
 t[0].uiV1.flipbooks=[{target:'sprite',atlas}];t[0].uiV1.clips=[{target:'sprite',rect:{x:0,y:0,w:.5,h:1}}];
 validateUi(t);validateTextureSlices(t,new Map([['tex',{width:32,height:16}]]));
 assert.throws(()=>validateTextureSlices(t,new Map([['tex',{width:31,height:16}]])),/divide/);
 t[0].uiV1.flipbooks.push({target:'sprite',atlas});assert.throws(()=>validateUi(t),/duplicate/);t[0].uiV1.flipbooks.pop();
 const scene={};let system;const cc={System:class{},director:{getScene:()=>scene,getSystem:()=>system,registerSystem(id,s){assert.equal(id,ATLAS_SYSTEM);system=s;},unregisterSystem(s){assert.equal(s,system);system=null;}}};
 const loop={atlas,clock:0,frame:0},hold={atlas:{...atlas,looped:false},clock:0,frame:0};
 const dispose=installAtlas(cc,scene,new Map([['a',loop],['b',hold]]));system.update(1/60);assert.equal(loop.frame,1);system.update(1/60);assert.equal(loop.frame,0);assert.equal(hold.frame,1);system.update(0);assert.equal(loop.frame,0);dispose();assert.equal(system,null);
});

test('controls focus wraps, skips disabled, routes topmost and cancels armed input',()=>{
 const base={kind:'button',enabled:true,tab_order:0,checked:false,value:50,step:10};
 const b=controlState(base,0),d=controlState({...base,tab_order:1,enabled:false},1),t=controlState({...base,kind:'toggle',tab_order:2},2),s=controlState({...base,kind:'slider',tab_order:3},3);
 const states=new Map([['b',b],['d',d],['t',t],['s',s]]);
 const rects=[[0,0,40,20],[50,0,90,20],[100,0,140,20],[0,-60,100,-40]];
 for(const [id,c] of states)c.target=id;
 let events=[];const router=controlRouter(states,c=>{const [x0,y0,x1,y1]=rects[c.child],full={x0,y0,x1,y1};return {full,clip:c===b?{...full,x1:20}:full};},(c,e,v)=>events.push([c.target,e,v]));
 router.sync();assert.equal(d.enabled,false);
 router.key(9,true);assert.equal(b.focused,true);router.key(13,true);assert.equal(b.activations,1);
 router.key(9,true);assert.equal(t.focused,true);router.key(32,true);assert.equal(t.checked,true);
 router.key(16,true);router.key(9,true);router.key(16,false);assert.equal(b.focused,true);
 router.key(39,true);assert.equal(t.focused,true);router.key(9,true);assert.equal(s.focused,true);
 router.key(39,true);assert.equal(s.value,60);
 router.down({x:85,y:-50});assert.equal(s.value,90);router.move({x:100,y:-50});router.up({x:100,y:-50});assert.equal(s.value,100);
 router.down({x:30,y:10});router.up({x:30,y:10});assert.equal(b.activations,1,'clipped out');
 router.down({x:10,y:10});assert.equal(b.pressed,true);router.cancel();router.up({x:10,y:10});assert.equal(b.activations,1);
 assert.equal(router.snapshot().filter(c=>c.focused).length,1);assert.ok(events.some(e=>e[0]==='s'&&e[1]==='managed-ui-change'));assert.notDeepEqual(controlTint(b),controlTint(d));
});
test('control packet rejects foreign owners, duplicates, animation, Render Objects and invalid steps',()=>{
 const base={kind:'button',enabled:true,tab_order:0,checked:false,value:50,step:10};validateControl(base);assert.throws(()=>validateControl({...base,step:0}),/control/);
 const table=spriteTable();table[0].uiV1.controls=[{target:'sprite',control:base}];validateUi(table);
 for(const edit of [t=>t[0].uiV1.controls.push({target:'sprite',control:base}),t=>t[0].uiV1.controls[0].target='foreign',t=>t[0].renderObjectsV2=[],t=>t[3]._euler.z=1]){
   const t=structuredClone(table);edit(t);assert.throws(()=>validateUi(t),/Managed UI/);
 }
});

test('nested Panel metadata and clipping validate exact hierarchy and wheel offset',()=>{
 const outer={width:160,height:120,content_height:240,offset:0,step:120},inner={width:100,height:100,content_height:100,offset:0,step:40};validatePanel(outer);assert.throws(()=>validatePanel({...outer,offset:121}),/Panel/);
 const t=spriteTable();t[0].uiV1.groups=[];const tr={_euler:{x:0,y:0,z:0},_lscale:{x:1,y:1,z:1}};
 t[1]._children=[{__id__:2},{__id__:7}];t[3]._parent={__id__:8};t[3]._children=[];
 t.push({__type__:'cc.Node',_id:'outer',_active:true,_parent:{__id__:1},_children:[{__id__:8}],_components:[],...tr},{__type__:'cc.Node',_id:'inner',_active:true,_parent:{__id__:7},_children:[{__id__:3}],_components:[],...tr});
 t[0].uiV1.panels=[{target:'outer',panel:outer},{target:'inner',panel:inner}];validateUi(t);assert.equal(panelParent(t,3),true);
 const copy=structuredClone(t);copy[8]._parent={__id__:8};assert.throws(()=>validateUi(copy),/Panel|Sprite/);
 const a={uuid:'outer',worldPosition:{x:0,y:0}},b={uuid:'inner',worldPosition:{x:0,y:-100},parent:a,position:{x:0,y:-100,z:0},setPosition(x,y,z){this.worldPosition={x,y};this.position={x,y,z};}};
 const leaf={parent:b,get worldPosition(){return b.worldPosition;}};
 const states=new Map([['outer',{node:a,spec:outer,offset:0,children:[{node:b,xyz:[0,-100,0]}]}],['inner',{node:b,spec:inner,offset:0,children:[]}]]);
 assert.deepEqual(effectiveClip(leaf,{width:160,height:60,anchorX:.5,anchorY:.5},null,states),{x:0,y:0,w:0,h:0});
 assert.ok(scrollPanel(states.get('outer'),1));assert.equal(states.get('outer').offset,120);
 assert.deepEqual(effectiveClip(leaf,{width:160,height:60,anchorX:.5,anchorY:.5},null,states),{x:.1875,y:0,w:.625,h:1});
 assert.deepEqual(visiblePanelBounds(states.get('inner'),states),{x0:-50,y0:-30,x1:50,y1:60});
 assert.equal(scrollPanel(states.get('outer'),1),false);assert.ok(scrollPanel(states.get('outer'),-1));assert.equal(states.get('outer').offset,0);
});
