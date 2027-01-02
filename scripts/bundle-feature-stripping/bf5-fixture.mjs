// Synthetic qualification data only. Real CCDATA archive writer and native
// object tables, no pretend source-to-native import or gameplay compilation.
import {readFile} from 'node:fs/promises';
import {stagePackage} from '../content-addressables/ab2-package.mjs';
import {canonical,hash} from '../content-addressables/ab2-archive.mjs';
const uuid=n=>'bf500000-0000-4000-8000-'+String(n).padStart(12,'0');
const sort=(a,b)=>a.id<b.id?-1:1;
export async function fixtureArchive(out,manifest,mode,{unknown=false}={}){
 const scene=JSON.parse(await readFile(new URL('../managed-game/fixtures/camera.scene.json',import.meta.url)));
 for(const k of ['meshV1','meshV2','meshV3','audioV1','systemsV1','animationV1','spriteV1','spriteV2','spriteV3','spritePassV1','rendererFeaturesV1'])delete scene[0][k];
 const node=structuredClone(scene.find(x=>x.__type__==='cc.Node'));Object.assign(node,{_name:'BF5 Audio Prefab',_parent:null,_children:[],_components:[{__id__:2}],_prefab:null,_id:'bf5-audio-prefab'});
 const component={__type__:unknown?'cc.RigidBody':'cc.AudioSource',_name:'',_objFlags:0,node:{__id__:1},_enabled:true,__prefab:null,_clip:null,_playOnAwake:false,_loop:false,_volume:0.2};
 const prefab=[{__type__:'cc.Prefab',_name:'BF5 audio prefab',_native:'',data:{__id__:1}},node,component];
 const json=(name,value)=>[{__type__:'cc.JsonAsset',_name:name,_native:'',json:value}];
 const sharedRef={__uuid__:uuid(1),__expectedType__:'cc.JsonAsset'};
 const levelScene=structuredClone(scene);levelScene[0]._name='BF5 Native Level';levelScene[1]._name='BF5 Native Level';
 const rows=[
  {id:1,bundle:'main',address:'shared',type:'cc.JsonAsset',table:json('Shared',{score:42}),deps:[]},
  {id:2,bundle:'dlc',address:'dlc/audio',type:'cc.Prefab',table:prefab,deps:[]},
  {id:3,bundle:'dlc',address:'dlc/config',type:'cc.JsonAsset',table:json('DLC',{shared:sharedRef}),deps:[1]},
  {id:4,bundle:'levels',address:'levels/config',type:'cc.JsonAsset',table:json('Level',{shared:sharedRef}),deps:[1]},
  {id:5,bundle:'levels',address:'levels/scene',type:'cc.SceneAsset',table:levelScene,deps:[]},
  {id:6,bundle:'ui',address:'ui/config',type:'cc.JsonAsset',table:json('UI',{theme:'red'}),deps:[]},
 ];
 const ids=['dlc','levels','main','ui'],assign=id=>mode==='pack-all'?'game':mode==='custom'&&['dlc','levels'].includes(id)?'gameplay':id;
 const bundles=ids.map(id=>({id,archiveId:assign(id),dependencies:id==='main'?[]:['main']}));
 const archiveIds=[...new Set(ids.map(assign))].sort(),archives=archiveIds.map(id=>({id,alias:id+'.data',bundleIds:ids.filter(b=>assign(b)===id)}));
 const groups=new Map(archives.map(a=>[a.id,new Map()])),assets=[],routes=[];
 const catalog={version:1,packageId:'bf5-fixture',generation:1,target:'web-webgl2',mode:'release',abi:manifest.compiledAbiSha256,packingMode:mode,bundles,archives,assets};
 const body=canonical(scene),sceneId=hash(body);groups.get(assign('main')).set(sceneId,{id:sceneId,kind:'scene',bytes:body,owners:['main']});
 for(const row of rows){const b=canonical(row.table),id=hash(b),archiveId=assign(row.bundle),a={id:uuid(row.id)+':',uuid:uuid(row.id),subasset:null,type:'source:native-'+row.type,address:row.address,labels:['fixture'],bundleId:row.bundle,objectId:id,dependencies:row.deps.map(n=>uuid(n)+':')};assets.push(a);routes.push({id:a.id,archiveId,objectId:id});groups.get(archiveId).set(id,{id,kind:'raw',bytes:b,owners:[row.bundle]});}
 assets.sort(sort);routes.sort(sort);
 const fingerprint=hash(canonical({mode,rows:assets}));
 return stagePackage(out,{catalog,groups,assets:routes,bundlePolicies:bundles.map(b=>({bundleId:b.id,scope:'local',channel:'builtin',activation:b.id==='main'?'boot':'on-demand'})),runtime:[{path:'scene.json',archiveId:assign('main'),objectId:sceneId,bytes:body.length,kind:'scene'}],markers:[],sourceReceiptSha256:hash(body),sourceFingerprint:fingerprint,planFingerprint:fingerprint});
}
