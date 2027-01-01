'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const {inspectProject,legacyUuid,assertSameSnapshot}=require('./project-feature-plan.cjs');
const compiler=process.env.COCOS_FEATURE_TYPESCRIPT;
if(!compiler||!path.isAbsolute(compiler))throw Error('Set COCOS_FEATURE_TYPESCRIPT to pinned TS 5.8.3 module');
const ts=require(compiler);
const file=(path,data)=>({path,bytes:Buffer.from(typeof data==='string'?data:JSON.stringify(data))});
const assetID=p=>legacyUuid('db://'+p);
const prefab='assets/Base.prefab',so='assets/Data.asset',pic='assets/Tex.png',code='assets/scripts/Logic.ts';
const script="import {_decorator,Component, AudioSource as Audio, type MeshRenderer} from 'cc'; const {ccclass}= _decorator; @ccclass('Logic') export class Logic extends Component { Run(){ this.getComponent('cc.Sprite'); } }; import './Util';";
const doc={version:1,host:'Logic',document:{serialization_version:1,props:{nested:{t:'record',v:[{key:'evt',value:{t:'event',v:{declaration:{},bindings:[{method:{declaringTypeId:'cc.Label'},target:{kind:'scriptable',id:assetID(so)}}]}}}]}},managed_objects:{r1:{type_id:'cc.Sprite',fields:{pic:{t:'external_ref',v:{kind:'asset',id:assetID(pic)}}}}}}};
const scene={root:1,nodes:{1:{components:[{type_id:'Logic',enabled:false,props:{__editor_managed_document_v1:{t:'string',v:JSON.stringify(doc)}}},{type_id:'cc.Camera',props:{pic:{t:'asset',v:assetID(pic)}}}]}},animation:{clips:[{}]},runtime_ui:{texts:{1:{kind:'input'}},particles:{1:{}}}};
const fixture=()=>[
 file('assets/Main.scene',scene),file(prefab,{__type__:'prefab',root:1,nodes:[{components:[{type_id:'cc.RigidBody2D',enabled:false,props:{}}]}]}),
 file('assets/Variant.prefab',{__type__:'prefab-variant',base:assetID(prefab),overrides:{nodes:{1:{components:[{type:'cc.Label',nth:0,props:{}}],added_components:[{type_id:'cc.Button',props:{}}]}}}}),
 file(so,{__type__:'Logic',props:{}}),file(pic,'fake image bytes are hash-only, not qualification'),file(code,script),
 file('assets/scripts/Util.ts',"export { Sprite as Visual } from 'cc';"),file('assets/foo.effect','CCEffect'),file('assets/foo.effect.meta',{importer:'effect',uuid:'11111111-2222-3333-4444-555555555555'}),file('assets/Foo.mtl',{__type__:'cc.Material',_effectAsset:{__uuid__:'11111111-2222-3333-4444-555555555555',__expectedType__:'cc.EffectAsset'},_props:[{detailTexture:{__uuid__:assetID(pic),__expectedType__:'cc.Texture2D'}}]}),file('assets/thing.ttf','font bytes'),
 file('assets/future.feature-content.json',{version:1,id:'future',required:['audio'],preserve:['serialized-event-content']})
];
test('actual source/prefab/SO graphs, disabled and typed event roots, aliases, remote preserve, exact byte witnesses',()=>{
 const files=fixture();const r=inspectProject({files,excluded:['assets/editor']},ts);
 assert.equal(r.buildQualified,false);assert.equal(r.complete,false);assert.equal(r.conflict,null);
 for(const f of ['render-core','renderer-3d','renderer-2d','ui','text-input','text-ui','particle-cpu','physics-2d','audio','animation','shader-custom','text-core','serialized-events','remote-content'])assert.ok(r.required.includes(f),f);
 assert.ok(r.preserve.includes('serialized-event-content'));assert.ok(r.plan.included.includes('serialized-event-content'));
 assert.ok(r.references.some(x=>x.target==='assets/foo.effect'));assert.ok(r.references.some(x=>x.target===prefab));assert.ok(r.references.some(x=>x.target===so));assert.ok(r.references.some(x=>x.target===pic));
 assert.ok(r.modules.some(x=>x.target==='assets/scripts/Util.ts'));
 assert.ok(r.witnesses.every(w=>w.sha256===r.files.find(f=>f.path===w.source).sha256));
 assert.ok(!r.issues.some(i=>i.code==='unindexed-custom-class'),JSON.stringify(r.issues));
 assert.ok(r.issues.some(i=>i.code==='unverified-content'&&!i.reviewed));
 assert.equal(inspectProject({files:[...files].reverse(),excluded:['assets/editor']},ts).fingerprint,r.fingerprint);
 assert.notEqual(inspectProject({files:files.map(f=>f.path===pic?file(pic,'changed'):f),excluded:['assets/editor']},ts).fingerprint,r.fingerprint);
});
test('registered identity, exact review, missing reference, unsupported and conflict fail closed',()=>{
 const d='assets/Dynamic.ts',s="import * as cc from 'cc'; export const load=(x:string)=>cc.resources.load(x);";
 const digest=crypto.createHash('sha256').update(s).digest('hex');
 const preserved=file('settings/feature-preserve.json',{version:1,preserve:['shader-custom'],reviews:[{source:d,sha256:digest,reason:'Reviewed dynamic lookup',features:['audio']}]});
 let r=inspectProject({files:[file(d,s),preserved]},ts);
 assert.ok(r.issues.some(i=>i.reviewed));assert.ok(r.preserve.includes('audio'));
 r=inspectProject({files:[file(d,s+'\n'),preserved]},ts);assert.ok(r.issues.some(i=>i.code==='stale-review'));assert.ok(!r.preserve.includes('audio'));
 r=inspectProject({files:[...fixture(),file('settings/feature-preserve.json',{version:1,disable:['physics-2d']})]},ts);assert.equal(r.plan,null);assert.match(r.conflict,/Disabled required feature/);
 r=inspectProject({files:[file('assets/Compute.ts',"import {GPUParticleSystem} from 'cc';")]},ts);assert.equal(r.plan,null);assert.match(r.conflict,/Unsupported target/);
 const id='11111111-1111-1111-1111-111111111111';
 r=inspectProject({files:[file(pic,'abc'),file('assets/Main.scene',{root:1,nodes:{1:{components:[{type_id:'cc.Sprite',props:{sprite:{t:'asset',v:id}}}]}}}),file('settings/asset-identities.json',{version:1,rows:[{url:'db://'+pic,uuid:id,is_dir:false}]})]},ts);
 assert.ok(r.references.some(x=>x.target===pic));assert.ok(r.issues.some(i=>i.code==='unregistered-asset'));
 r=inspectProject({files:fixture().filter(f=>f.path!==so)},ts);assert.ok(r.issues.some(i=>i.code==='unresolved-asset-reference'));
});
test('actual legacy URL identity and paths/folds/quotas/cycles are rejected or diagnosed',()=>{
 assert.equal(legacyUuid('db://assets/prefabs/Slime.prefab'),'787f854e-292a-8bfd-41e5-a48e0117021c');
 for(const bad of [file('assets/../escape.ts','a'),file('assets/a\\b.ts','a'),file('assets/a:b.ts','a')])assert.throws(()=>inspectProject({files:[bad]},ts),/invalid/);
 assert.throws(()=>inspectProject({files:[file('assets/X.ts',''),file('assets/x.ts','')]},ts),/duplicate/);
 assert.throws(()=>inspectProject({files:[file('settings/feature-preserve.json',{version:1,preserve:['invented']})]},ts),/Invalid feature/);
 const cycle=inspectProject({files:[file(prefab,{__type__:'prefab-variant',base:assetID(prefab),overrides:{}})]},ts);assert.ok(cycle.issues.some(i=>i.code==='prefab-cycle'));
});
test('real read-only CLI excludes editor folders, refuses symlink and produces deterministic exact JSON',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fc1b-'));
 try{
  for(const f of fixture()){const full=path.join(dir,f.path);fs.mkdirSync(path.dirname(full),{recursive:true});fs.writeFileSync(full,f.bytes);}
  fs.mkdirSync(path.join(dir,'assets','Editor'));fs.writeFileSync(path.join(dir,'assets','Editor','Hidden.ts'),"import {GPUParticleSystem} from 'cc'");
  fs.mkdirSync(path.join(dir,'assets','marked'));fs.writeFileSync(path.join(dir,'assets','marked','.editor-only'),'');fs.writeFileSync(path.join(dir,'assets','marked','Hidden.ts'),"import {GPUParticleSystem} from 'cc'");
  const cli=path.join(__dirname,'plan-project-cli.mjs'),run=()=>spawnSync(process.execPath,[cli,dir,compiler],{encoding:'utf8',maxBuffer:5*1024*1024});
  const a=run(),b=run();assert.equal(a.status,0,a.stderr);assert.equal(a.stdout,b.stdout);
  const r=JSON.parse(a.stdout);assert.deepEqual(r.excluded,['assets/Editor','assets/marked']);assert.ok(!r.required.includes('particle-gpu'));assert.ok(!fs.existsSync(path.join(dir,'settings')));
  try{fs.symlinkSync(path.join(dir,pic),path.join(dir,'assets','link.png'));}catch(e){if(process.platform==='win32'&&e.code==='EPERM')return;throw e}
  const c=run();assert.notEqual(c.status,0);assert.match(c.stderr,/symlink|Nonplain/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('duplicate JSON keys and changed captured inventory are not accepted silently',()=>{
 const original={files:[file('assets/A.ts','import {Sprite} from "cc";')],excluded:[]};
 const changed={files:[file('assets/A.ts','import {Camera} from "cc";')],excluded:[]};
 assertSameSnapshot(original,original);assert.throws(()=>assertSameSnapshot(original,changed),/changed/);
 assert.throws(()=>assertSameSnapshot(original,{...original,excluded:['assets/editor']}),/changed/);
 const r=inspectProject({files:[file('assets/A.scene','{"root":1,"nodes":{},"nodes":{"1":{"components":[{"type_id":"cc.Sprite"}]}}}')]},ts);
 assert.ok(r.issues.some(i=>i.code==='invalid-authored-asset'&&/Duplicate/.test(i.detail)));assert.equal(r.complete,false);
 assert.throws(()=>inspectProject({files:[file('settings/feature-preserve.json','{"version":1,"preserve":["audio"],"preserve":[]}')]},ts),/Duplicate/);
});

test('bundle cycles, unverified package roots and ambiguous native Effect ids stay visible',()=>{
 const uuid='11111111-2222-3333-4444-555555555555';
 const make=(id,root,dependencies)=>({id,root:{uuid:assetID(root),url:'db://'+root},dependencies});
 const files=[file('assets/a/A.effect','shader'),file('assets/a/A.effect.meta',{uuid,importer:'effect'}),file('assets/b/B.effect','shader'),file('assets/b/B.effect.meta',{uuid,importer:'effect'}),file('assets/a/Mat.mtl',{_effectAsset:{__uuid__:uuid,__expectedType__:'cc.EffectAsset'}}),file('settings/asset-bundles.json',{version:1,main_dependencies:[],bundles:[make('a','assets/a',['b']),make('b','assets/b',['a'])]}),file('package.json',{dependencies:{'unresolved-library':'1.0.0'}})];
 const r=inspectProject({files},ts);
 for(const code of ['bundle-cycle','ambiguous-effect-uuid','unresolved-asset-reference','external-package-declaration'])assert.ok(r.issues.some(x=>x.code===code),code);
 assert.ok(!r.buildQualified&&!r.complete);
});
