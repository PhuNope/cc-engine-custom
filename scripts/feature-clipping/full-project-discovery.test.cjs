'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process'),{fullProject}=require('./full-project-discovery.cjs'),{legacyUuid}=require('./project-feature-plan.cjs');
const compiler=process.env.COCOS_FEATURE_TYPESCRIPT;if(!compiler||!path.isAbsolute(compiler))throw Error('Pinned TS compiler path required');
const ts=require(compiler),file=(path,data)=>({path,bytes:Buffer.from(typeof data==='string'?data:JSON.stringify(data))}),uuid=p=>legacyUuid('db://'+p);
const declarations=`declare module 'cc' {
 export class Node { getComponent<T>(): T|null; }
 export class Component { node:Node; getComponent<T>(): T|null; }
 export class Sprite extends Component {} export class AudioSource extends Component {} export class MeshRenderer extends Component {}
 export function EventConverter(options:{id:string}):MethodDecorator;
 export class Camera extends Component {} export class Label extends Component {}
 export namespace _decorator { function ccclass(id:string):ClassDecorator; }
}`;
const fixture=()=>[
 file('types/cc.d.ts',declarations),file('settings/feature-discovery.json',{version:1,entries:['assets/Start.ts'],declarations:['types/cc.d.ts'],preserveAssets:['assets/Keep.png']}),
 file('settings/project.json',{game_start_scene:uuid('assets/Main.scene')}),
 file('assets/Facade.ts',"export {Sprite as Visual,_decorator as deco} from 'cc';"),
 file('assets/Target.ts',"import {Component,_decorator} from 'cc'; const {ccclass}=_decorator; export interface ITarget { Run():void }; @ccclass('Target') export class Target extends Component implements ITarget { Run(){} }"),
 file('assets/Derived.ts',"import {Target} from './Target'; import {_decorator} from 'cc'; const {ccclass}=_decorator; @ccclass('Derived') export class Derived extends Target {}"),
 file('assets/Start.ts',"import {Node,Component} from 'cc'; import {Visual,deco} from './Facade'; import {Target,type ITarget} from './Target'; import {sound} from 'fx'; const {ccclass:register}=deco; @register('Controller') export class Controller extends Component { private visual:Visual|null=null; Run(){ const target=this.node.getComponent<ITarget>(); target?.Run();this.node.getComponent<Target>();sound(); } }"),
 file('settings/interface-ids.json',{'assets/Target.ts#ITarget':'if_11111111-2222-3333-4444-555555555555'}),file('assets/Converter.ts',"import {_decorator,EventConverter} from 'cc'; const {ccclass}=_decorator; @ccclass('Converter') export class Converter { @EventConverter({id:'test:format'}) static Format(n:number){return String(n);} }"),
 file('assets/Service.ts',"import {_decorator} from 'cc'; const {ccclass}=_decorator; @ccclass('Service') export class Service { static Run() {} }"),
 file('assets/Main.scene',{root:1,nodes:{1:{components:[{type_id:'Controller',props:{__editor_managed_document_v1:{t:'string',v:JSON.stringify({version:1,host:'Controller',document:{serialization_version:1,props:{e:{t:'event',v:{declaration:{},bindings:[{method:{declaringTypeId:'Service'},target:{kind:'static',id:'Service'},arguments:[{source:'converted',converterId:'test:format'}]}]}}},managed_objects:{}}})}}}]}}}),
 file('assets/Unused.scene',{root:1,nodes:{1:{components:[{type_id:'cc.MeshRenderer',props:{}}]}}}),file('assets/Keep.png','pixel'),file('assets/Unused.png','unused'),
 file('assets/future.feature-content.json',{version:1,id:'future',preserve:['serialized-event-content'],assets:['assets/Future.png']}),file('assets/Future.png','future'),
 file('package.json',{dependencies:{fx:'1.0.0'}}),
 file('node_modules/fx/package.json',{name:'fx',version:'1.0.0',exports:{'.':{types:'./index.d.ts',browser:'./browser.js',default:'./node.js'}}}),
 file('node_modules/fx/index.d.ts','export function sound():void;'),file('node_modules/fx/browser.js',"import { AudioSource } from 'cc'; export function sound(){return AudioSource;}"),
 file('node_modules/fx/node.js',"import {MeshRenderer} from 'cc'; export function sound(){return MeshRenderer;}")
];
test('exact TypeChecker symbol origins, alias and registered interface, listener-only class, browser package and candidate closure',()=>{
 const files=fixture(),r=fullProject({files},ts);
 assert.equal(r.version,2);assert.equal(r.buildQualified,false);assert.equal(r.complete,false);
 assert.ok(r.semantic.engineDeclarations.includes('types/cc.d.ts'));
 assert.ok(r.semantic.classes.some(x=>x.id==='Controller'&&x.source==='assets/Start.ts'),JSON.stringify(r.semantic.classes));
 assert.ok(r.semantic.classes.some(x=>x.id==='Service'));assert.ok(r.semantic.classes.some(x=>x.id==='Target'&&x.interfaces.some(i=>i.endsWith('#ITarget'))));
 assert.ok(r.semantic.symbols.some(x=>x.source==='assets/Start.ts'&&x.symbol==='Sprite'));
 assert.ok(r.semantic.generic.some(x=>x.classIds.includes('Target')&&x.classIds.includes('Derived')),JSON.stringify(r.semantic.generic));assert.ok(r.semantic.classes.some(x=>x.id==='Derived'&&x.baseClassIds.includes('Target')));
 assert.ok(r.semantic.edges.some(x=>x.specifier==='fx'&&x.runtime==='node_modules/fx/browser.js'&&x.types==='node_modules/fx/index.d.ts'),JSON.stringify(r.semantic.edges));
 assert.ok(r.issues.some(i=>i.code==='external-module'&&i.resolved));
 const reached=r.closure.reachable.map(x=>x.file);
 for(const p of ['assets/Main.scene','assets/Start.ts','assets/Target.ts','assets/Derived.ts','assets/Service.ts','assets/Converter.ts','assets/Keep.png','assets/Future.png','node_modules/fx/browser.js'])assert.ok(reached.includes(p),p);
 assert.ok(r.closure.edges.some(e=>e.kind==='registered-class'&&e.target==='assets/Service.ts'));assert.ok(r.closure.edges.some(e=>e.kind==='registered-converter'&&e.target==='assets/Converter.ts'));assert.ok(r.semantic.interfaceIds.some(x=>x.key==='assets/Target.ts#ITarget'));assert.ok(r.closure.edges.some(e=>e.kind==='generic-interface-class'&&e.target==='assets/Target.ts'));
 assert.ok(r.closure.notReached.includes('assets/Unused.scene'));assert.ok(r.closure.notReached.includes('assets/Unused.png'));assert.ok(!reached.includes('node_modules/fx/node.js'));assert.ok(r.closure.notReached.includes('node_modules/fx/node.js'));
 assert.ok(r.required.includes('renderer-3d'));assert.ok(!r.closure.candidateRequired.includes('renderer-3d'));assert.ok(r.closure.candidateRequired.includes('audio'));
 assert.equal(r.fingerprint,fullProject({files:[...files].reverse()},ts).fingerprint);if(process.env.COCOS_FC1_EVIDENCE)fs.writeFileSync(process.env.COCOS_FC1_EVIDENCE,JSON.stringify(r)+'\n');assert.equal(r.closure.status,'review-required'); // unsigned content deliberately unqualified
});
test('missing declaration, unresolved runtime, dynamic and conflicting feature remain explicit',()=>{
 const files=fixture().filter(f=>f.path!=='types/cc.d.ts'&&f.path!=='node_modules/fx/browser.js');
 const r=fullProject({files},ts);assert.ok(r.issues.some(i=>i.code==='missing-cc-declarations'));assert.ok(r.issues.some(i=>i.code==='unresolved-runtime-module'));assert.equal(r.closure.status,'review-required');
 const more=[...fixture(),file('settings/feature-preserve.json',{version:1,disable:['audio']}),file('assets/Dynamic.ts','export const load=(x:string)=>import(x);')];
 const q=fullProject({files:more},ts);assert.ok(q.issues.some(i=>i.code==='semantic-dynamic-import'));assert.equal(q.plan,null);assert.match(q.conflict,/Disabled required feature/);
 assert.throws(()=>fullProject({files:[...fixture().filter(f=>f.path!=='settings/feature-discovery.json'),file('settings/feature-discovery.json',{version:1,entries:['../bad.ts']})]},ts),/Invalid FC1/);
});
test('real local asset dependency edges and malformed references',()=>{
 const r=fullProject({files:[file('assets/S.effect','#include "chunks/a"'),file('assets/chunks/a.chunk','shader'),file('assets/T.gltf',{buffers:[{uri:'T.bin'}],images:[{uri:'P.png'},{uri:'https://example.invalid/x.png'}]}),file('assets/T.bin','bytes'),file('assets/P.png','pixel'),file('assets/Bitmap.fnt','page id=0 file="P.png"'),file('settings/feature-discovery.json',{version:1,preserveAssets:['assets/S.effect','assets/T.gltf','assets/Bitmap.fnt']})]},ts);
 for(const k of ['shader-include','gltf-resource','font-page'])assert.ok(r.closure.edges.some(e=>e.kind===k),k);
 assert.ok(r.issues.some(i=>i.code==='external-resource-uri'));assert.ok(r.closure.reachable.some(x=>x.file==='assets/T.bin'));
});
test('real CLI captures declared installed packages and explicit types with no writes',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fc1full-'));
 try{const files=fixture();for(const f of files){const p=path.join(dir,...f.path.split('/'));fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,f.bytes);}
 const cli=path.join(__dirname,'plan-project-cli.mjs'),run=()=>spawnSync(process.execPath,[cli,dir,compiler],{encoding:'utf8',maxBuffer:5*1024*1024,timeout:60000});
 const a=run(),b=run();assert.equal(a.status,0,a.stderr);assert.equal(b.status,0,b.stderr);assert.equal(a.stdout,b.stdout);
 const r=JSON.parse(a.stdout);assert.ok(r.semantic.packages.some(p=>p.name==='fx'));assert.ok(r.closure.reachable.some(p=>p.file==='node_modules/fx/browser.js'));
 for(const f of files)assert.deepEqual(fs.readFileSync(path.join(dir,...f.path.split('/'))),f.bytes);
 assert.ok(!fs.existsSync(path.join(dir,'temp')));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('exact wildcard browser export does not fall through missing target',()=>{
 const files=[file('types/cc.d.ts',declarations),file('assets/X.ts',"import {fx} from 'wild/tone'; fx();"),file('package.json',{dependencies:{wild:'1'}}),file('node_modules/wild/package.json',{name:'wild',version:'1.0.0',exports:{'./*':{types:'./types/*.d.ts',browser:'./browser/*.js',default:'./fallback/*.js'}}}),file('node_modules/wild/types/tone.d.ts','export function fx():void;'),file('node_modules/wild/browser/tone.js','export function fx(){}'),file('node_modules/wild/fallback/tone.js','export function fx(){}')];
 const r=fullProject({files},ts);assert.ok(r.semantic.edges.some(e=>e.specifier==='wild/tone'&&e.runtime==='node_modules/wild/browser/tone.js'));
 const missing=fullProject({files:files.filter(f=>f.path!=='node_modules/wild/browser/tone.js')},ts);
 assert.ok(missing.issues.some(i=>i.code==='package-runtime-selection'&&/absent/.test(i.detail)));
 assert.ok(missing.semantic.edges.some(e=>e.specifier==='wild/tone'&&e.runtime===null));
});

test('semantic-only review retains exact source-bound preserve feature',()=>{
 const source="import {UnknownThing as Local} from './Facade'; export const selected=Local;";
 const digest=crypto.createHash('sha256').update(source).digest('hex');
 const files=[file('types/cc.d.ts',"declare module 'cc' { export const UnknownThing: number; }"),file('assets/Facade.ts',"export {UnknownThing} from 'cc';"),file('assets/Source.ts',source),file('settings/feature-preserve.json',{version:1,reviews:[{source:'assets/Source.ts',sha256:digest,reason:'Reviewed unknown declaration',features:['audio']}]})];
 const r=fullProject({files},ts);assert.ok(r.issues.some(i=>i.code==='unknown-semantic-engine-symbol'&&i.source==='assets/Source.ts'&&i.reviewed));assert.ok(r.preserve.includes('audio'));assert.ok(r.plan.inputs.preserve.includes('audio'));
 assert.ok(r.witnesses.some(w=>w.kind==='preserve'&&w.feature==='audio'&&w.source==='assets/Source.ts'));
});
