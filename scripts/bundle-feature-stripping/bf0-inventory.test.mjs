import test from 'node:test';import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {scanAst,targetMatrix,validateOverrides,classifyFeature,inventory} from './bf0-inventory.mjs';
const require=createRequire(import.meta.url),root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),ts=require(process.env.COCOS_FEATURE_TYPESCRIPT??'typescript');
test('BF0 AST separates value, type, dynamic and computed import boundaries and captures registration',()=>{
 const code=`import type {Type} from './type';
 import {type A, B} from './value'; export type {T} from './export';
 export {Thing} from './runtime'; import './side';
 const p=import('./later'); const q=import(path); const z=require('./maybe');
 @ccclass('Fixture') class Fixture { @serializable field=1; }
 game.onPostSubsystemInitDelegate.add(()=>director.registerSystem('fixture',sys,10));
 legacyCC.Fixture=Fixture; downloader.register({x:load}); const a=WebAssembly;
 // import './not-code'
 `;
 const r=scanAst(ts,'exports/fixture.ts',code,s=>({kind:'local',target:s}));
 assert.equal(r.parseDiagnostics,0);assert.deepEqual(r.edges.map(e=>[e.kind,e.specifier]),[['type','./type'],['static','./value'],['type','./export'],['static','./runtime'],['static','./side'],['dynamic','./later'],['dynamic',null],['require','./maybe']]);
 assert.ok(r.witnesses.some(w=>w.kind==='class-registration'&&w.scope==='module'));assert.ok(r.witnesses.some(w=>w.kind==='system-registration'&&w.scope==='function'));
 for(const kind of ['serialization-metadata','init-subscription','legacy-global','asset-registration','wasm-boundary'])assert.ok(r.witnesses.some(w=>w.kind===kind),kind);
});
test('BF0 target matrix has no executable lazy enable or fallback',async()=>{
 const c=JSON.parse(await readFile(resolve(root,'scripts/feature-clipping/feature-catalog.json'),'utf8')),rows=targetMatrix(c);
 assert.equal(rows.length,9);assert.ok(rows.every(r=>!r.lazyEnabled));assert.equal(rows.find(r=>r.id==='web-webgl2').status,'audit-only');
 assert.match(rows.find(r=>r.id==='windows-vulkan').tooltip,/Only works on HTML\/Web/);assert.match(rows.find(r=>r.id==='web-webgpu').tooltip,/unqualified/);
});
test('BF0 unknown ccbuild predicates and active path templates fail before upstream evaluation',()=>{
 let invoked=false;const query={evaluateModuleOverrides(){invoked=true;return{}}};
 assert.throws(()=>validateOverrides({moduleOverrides:[{test:'process.exit(0)',isVirtualModule:false,overrides:{}}]},root,query),/unknown override predicate/);
 assert.throws(()=>validateOverrides({moduleOverrides:[{test:'true',isVirtualModule:false,overrides:{'cocos/a.ts':'{{context.platform}}.ts'}}]},root,query),/unreviewed override path/);assert.equal(invoked,false);
});
test('BF0 conservative source candidates never become executable authorization',()=>{
 const modules=new Map([['audio',{entryInBoot:false,allDirectTargetsInBoot:false,blockers:['registry-before-deserialization']}],['mask',{entryInBoot:false,allDirectTargetsInBoot:true,blockers:[]}],['base',{entryInBoot:true,allDirectTargetsInBoot:true,blockers:[]}]]);
 for(const [id,expected] of [['audio','lazy-candidate'],['mask','resident'],['base','resident'],['physics-ammo','unsupported']]){
  const r=classifyFeature(id,{modules:id==='physics-ammo'?[]:[id],overrideConstants:{TEST:true}},modules);
  assert.equal(r.status,expected);assert.equal(r.lazyEnabled,false);assert.equal(r.byteEstimate,null);assert.ok(r.blockers.includes('compile-time-constant-or-flag'));
 }
});
test('BF0 actual pinned ccbuild StatsQuery + TS source graph matches checked capability inventory',async()=>{
 const expected=JSON.parse(await readFile(resolve(root,'scripts/bundle-feature-stripping/bf0-capabilities.json'),'utf8')),r=await inventory(root),s=r.summary;
 assert.deepEqual(s,expected,'regenerate BF0 on actual Engine source/config changes');
 assert.equal(s.buildQualified,false);assert.equal(s.lazyEnabled,false);assert.equal(s.compiler.length,55);assert.equal(s.modules.length,47);assert.equal(s.logical.length,38);
 assert.ok(s.stats.sourceFiles>1200&&s.stats.bootSourceFiles>600&&s.stats.staticEdges>7000&&s.stats.cycleGroups>0);assert.equal(s.stats.parseDiagnostics,0);
 for(const [state,count] of [['resident',8],['lazy-candidate',8],['unsupported',39]])assert.equal(s.compiler.filter(x=>x.status===state).length,count);
 for(const id of ['mask','rich-text']){const m=s.modules.find(x=>x.id===id);assert.ok(m.allDirectTargetsInBoot&&m.bootWitnessPaths.length>0);for(const p of m.bootWitnessPaths)assert.equal(p.path.at(-1),p.target);}
 assert.ok(s.modules.find(x=>x.id==='audio').witnesses.some(w=>w.path==='cocos/audio/audio-downloader.ts'&&w.kind==='asset-registration'));
 assert.ok(s.modules.find(x=>x.id==='tween').witnesses.some(w=>w.kind==='system-registration'));
 assert.ok(s.compiler.find(x=>x.id==='physics-2d-box2d-wasm').status==='unsupported');
 assert.ok(r.full.bootFiles.some(p=>p.startsWith('engine-features/')));assert.ok(s.anchors.some(a=>a.label==='SerializableEvent callable registry')&&s.anchors.some(a=>a.label==='managed native object hydration'));
 assert.ok(s.boundaries.some(b=>b.resolution==='compiler-virtual'&&b.bootEdges>0));assert.ok(s.boundaries.some(b=>b.resolution==='external-native-or-wasm'));
 assert.equal(r.full.files.length,s.stats.sourceFiles);assert.equal(r.full.sourceCycles.length,s.stats.cycleGroups);
});
