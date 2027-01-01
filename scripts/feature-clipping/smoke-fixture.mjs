import {readFile} from 'node:fs/promises';
const ref=__id__=>({__id__}),v=(x,y,z)=>({__type__:'cc.Vec3',x,y,z});
const ids={texture:'96147cf7-8132-48a0-8ee4-738e0f228439',label:'a0000000-0000-4000-8000-000000000001',input:'a0000000-0000-4000-8000-000000000002',particles:'a0000000-0000-4000-8000-000000000003',mesh:'a0000000-0000-4000-8000-000000000004'};
export async function smokeFixture(){
 const t=JSON.parse(await readFile(new URL('../managed-game/fixtures/camera.scene.json',import.meta.url),'utf8'));
 const cam=t.find(x=>x.__type__==='cc.Camera');cam._orthoHeight=120;Object.assign(cam._color,{r:83,g:101,b:149,a:255});
 const node=(id,name,x,y,z=0)=>({__type__:'cc.Node',_name:name,_objFlags:0,_parent:ref(1),_children:[],_active:true,_components:[],_prefab:null,_lpos:v(x,y,z),_lrot:{__type__:'cc.Quat',x:0,y:0,z:0,w:1},_lscale:v(1,1,1),_euler:v(0,0,0),_layer:1073741824,_id:id});
 const meshChild=t[1]._children.length;t[1]._children.push(ref(t.length));t.push(node(ids.mesh,'FC7 Mesh',-75,-43));
 t[0].meshV1={child:meshChild,mesh:{uuid:'10000000-0000-4000-8000-000000000001',positions:[-30,-24,0,30,-24,0,0,32,0],indices:[0,1,2],colors:[255,255,255,255,255,255,255,255,255]},material:{uuid:'20000000-0000-4000-8000-000000000002',tint:[255,48,32]}};
 function addSprite(id,name,x,y,w,h){
  const k=t.length,n=node(id,name,x,y,1);n._components=[ref(k+1),ref(k+2)];t[1]._children.push(ref(k));t.push(n,{__type__:'cc.UITransform',_enabled:true,node:ref(k),_contentSize:{__type__:'cc.Size',width:w,height:h},_anchorPoint:{__type__:'cc.Vec2',x:.5,y:.5}},{__type__:'cc.Sprite',node:ref(k),_enabled:true,_type:0,_sizeMode:0,_color:{__type__:'cc.Color',r:255,g:255,b:255,a:255},_spriteFrame:{__uuid__:ids.texture,__expectedType__:'cc.SpriteFrame'}});
 }
 addSprite(ids.label,'FC7 Text',0,86,220,38);addSprite(ids.input,'FC7 Input',0,40,200,35);addSprite(ids.particles,'FC7 Particles',75,-42,36,36);
 const text={kind:'label',value:'FC7 • Real V2',placeholder:'',font_size:24,family:'sans',align:1,wrap:false,max_chars:128,translations:{vi:'FC7 • Xin chào'}};
 t[0].uiV1={version:1,groups:[],slices:[],language:'vi',controls:[{target:ids.input,control:{kind:'text_input',enabled:true,tab_order:0,checked:false,value:50,step:10}}],texts:[{target:ids.label,text},{target:ids.input,text:{...text,kind:'input',value:'',placeholder:'Nhập tiếng Việt',translations:{}}}],particles:[{target:ids.particles,emitter:{seed:12,capacity:12,rate:12,burst:8,lifetime:2,looped:true,radius:8,direction:90,spread:45,speed_min:4,speed_max:20,gravity:0,size_start:12,size_end:12,color_start:{r:0,g:255,b:80,a:255},color_end:{r:0,g:255,b:80,a:255}}}]};
 t[0].systemsV1={version:1,actions:[{name:'Move',dead_zone:0,bindings:['KeyW']}],services:[],navigation:null};
 const sprite=Buffer.concat([Buffer.from(ids.texture),Buffer.from([0,0,0,1,0,0,0,1,255,255,255,255])]);
 return {table:t,sprite,ids};
}
