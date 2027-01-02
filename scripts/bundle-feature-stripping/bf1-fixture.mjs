import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {canonical,digest} from './bf1-discovery.mjs';
const require=createRequire(import.meta.url),{legacyUuid}=require('../feature-clipping/project-feature-plan.cjs');
const sha=b=>createHash('sha256').update(b).digest('hex'),uuid=p=>legacyUuid('db://'+p);
const file=(path,data)=>({path,bytes:Buffer.from(typeof data==='string'?data:JSON.stringify(data))});
const scene=(...types)=>({root:1,nodes:{1:{components:types.map(type_id=>({type_id,props:{}}))}}});
export function fixture(mode='per-bundle',{dynamic=false,review=false,disable=false,stale=false}={}){
 const groups=['dlc','excluded','levels','ui'];
 const profile={id:'release',packageId:'main',generation:1,mode:'release',packingMode:mode,packAllName:'game',selectedBundles:['dlc','levels','ui'],archiveGroups:mode==='custom'?[{id:'frontend',bundleIds:['main','ui']}]:[],policies:[]};
 const config={version:1,entries:[],collectors:[],profiles:[profile],selected:'release'};
 const settings={version:2,main_dependencies:[],bundles:groups.map(id=>({id,name:id,root:{uuid:uuid('assets/'+id),url:'db://assets/'+id},dependencies:id==='levels'?['ui']:[]})),addressables:config};
 const declarations="declare module 'cc' { export class Node { getComponent<T>():T|null } export class Component { node:Node; } export class Camera extends Component {} export class Sprite extends Component {} export class AudioSource extends Component {} export class Label extends Component {} export class Graphics extends Component {} export class MeshRenderer extends Component {} export class Tween {} export function tween(x:unknown):Tween; export function EventConverter(options:{id:string}):MethodDecorator; export namespace _decorator { function ccclass(id:string):ClassDecorator; } }";
 const controller=scene('Controller','cc.AudioSource');
 controller.nodes[1].components[0].props.__editor_managed_document_v1={t:'string',v:JSON.stringify({version:1,host:'Controller',document:{serialization_version:1,props:{e:{t:'event',v:{declaration:{},bindings:[{method:{declaringTypeId:'Service'},target:{kind:'static',id:'Service'},arguments:[{source:'converted',converterId:'test:format'}]}]}}},managed_objects:{}}})};
 controller.nodes[1].components[0].props.resource={t:'asset',v:uuid('assets/levels/Logic.asset')};
 const files=[
 file('settings/asset-bundles.json',settings),file('settings/project.json',{export_presets:{presets:[{id:'release',target:'webgl2',mode:'Release',scene_uuid:uuid('assets/Main.scene')},{id:'other',target:'webgl2',mode:'Release',scene_uuid:uuid('assets/excluded/Other.scene')}]}}),
 file('settings/feature-discovery.json',{version:1,entries:['assets/Boot.ts'],declarations:['types/cc.d.ts']}),file('types/cc.d.ts',declarations),
 file('assets/Main.scene',scene('cc.Camera')),file('assets/Boot.ts',"import {Camera} from 'cc'; export const cam=Camera;"),
 file('assets/ui/Menu.prefab',{__type__:'prefab',nodes:[{components:[{type_id:'cc.Graphics',props:{}},{type_id:'cc.Label',props:{}}]}]}),file('assets/ui/Variant.prefab',{__type__:'prefab-variant',base:uuid('assets/ui/Menu.prefab'),overrides:{}}),
 file('assets/ui/shared.txt','shared bytes'),file('assets/levels/shared.txt','shared bytes'),
 file('assets/levels/Level.scene',controller),
 file('assets/levels/Controller.ts',"import {Component,_decorator,tween} from 'cc'; const {ccclass}=_decorator; @ccclass('Controller') export class Controller extends Component { Run(){tween(this);} }"),
 file('assets/levels/Service.ts',"import {_decorator} from 'cc'; const {ccclass}=_decorator; @ccclass('Service') export class Service { static Run(){} }"),
 file('assets/levels/Converter.ts',"import {_decorator,EventConverter} from 'cc'; const {ccclass}=_decorator; @ccclass('Converter') export class Converter { @EventConverter({id:'test:format'}) static Format(n:number){return String(n);} }"),
 file('assets/levels/Logic.asset',{__type__:'Service'}),file('assets/dlc/Dlc.scene',scene('cc.AudioSource')),file('assets/excluded/Other.scene',scene('cc.MeshRenderer'))];
 if(dynamic){const src="export const load=(s:string)=>import(s);";files.push(file('assets/levels/Dynamic.ts',src+(stale?'\n// changed':'')));if(review)files.push(file('settings/feature-preserve.json',{version:1,reviews:[{source:'assets/levels/Dynamic.ts',sha256:sha(src),reason:'Reviewed dynamic audio',features:['audio']}]}));}
 if(disable)files.push(file('settings/feature-preserve.json',{version:1,disable:['audio']}));
 const owner=p=>groups.find(g=>p.startsWith('assets/'+g+'/'))??'main',kind=p=>p.endsWith('.scene')?'scene':p.endsWith('.prefab')?'prefab':p.endsWith('.asset')?'scriptable':'text';
 const assets=files.filter(f=>f.path.startsWith('assets/')&&!f.path.endsWith('.ts')).map(f=>({uuid:uuid(f.path),url:'db://'+f.path,kind:kind(f.path),bundle:owner(f.path),bytes:f.bytes.length,sourceSha256:sha(f.bytes),importKey:kind(f.path)==='text'?digest(['raw-source-v1','text','txt']):digest(['isolated-source-v1',uuid(f.path),kind(f.path),null])})).sort((a,b)=>a.uuid.localeCompare(b.uuid));
 const inventory={bundles:[{id:'main',dependencies:[]},...settings.bundles.map(({id,dependencies})=>({id,dependencies}))].sort((a,b)=>a.id.localeCompare(b.id)),assets,edges:[{from:uuid('assets/ui/Variant.prefab'),to:uuid('assets/ui/Menu.prefab')},{from:uuid('assets/levels/Level.scene'),to:uuid('assets/levels/Logic.asset')}].sort((a,b)=>a.from.localeCompare(b.from)),issues:[],excludedScripts:files.filter(f=>f.path.startsWith('assets/')&&f.path.endsWith('.ts')).length};
 const request={version:1,target:'web-webgl2',presetId:'release',savedRevision:sha(files[0].bytes),addressables:{version:1,config,profileId:'release',inventory,sourceFingerprint:digest(inventory)}};
 return {snapshot:{files,directories:groups.map(g=>'assets/'+g),excluded:[],target:'web-webgl2'},request};
}
export function runFixture(out,mode,opts={}){
 const {snapshot,request}=fixture(mode,opts);const root=join(out,'project');mkdirSync(root,{recursive:true});
 for(const f of snapshot.files){const p=join(root,f.path);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,f.bytes);}
 const input=join(out,'request.json');writeFileSync(input,canonical(request));
 const cli=fileURLToPath(new URL('../feature-clipping/plan-project-cli.mjs',import.meta.url));
 const run=()=>spawnSync(process.execPath,[cli,'--bundle-features',root,process.env.COCOS_FEATURE_TYPESCRIPT,input],{encoding:'utf8',maxBuffer:9*1024*1024,timeout:120000});
 const r=run();if(r.status!==0)throw Error(r.stderr||String(r.error));const verify=run();if(verify.status!==0||verify.stdout!==r.stdout)throw Error('BF1 nondeterministic CLI');
 for(const f of snapshot.files)if(!readFileSync(join(root,f.path)).equals(f.bytes))throw Error('BF1 modified source');
 writeFileSync(join(out,'report.json'),r.stdout);return JSON.parse(r.stdout);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const out=resolve(process.argv[2]);for(const mode of ['per-bundle','pack-all','custom','unknown','conflict']){
 const r=runFixture(join(out,mode),['unknown','conflict'].includes(mode)?'per-bundle':mode,{dynamic:mode==='unknown',disable:mode==='conflict'});console.log(mode,r.status,r.bundles.length,r.unknownCount,r.conflictCount,r.fingerprint);
 }
}
