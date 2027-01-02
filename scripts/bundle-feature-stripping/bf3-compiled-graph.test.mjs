import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {inspectModules,exportedNames,closure,auditCompilerGraph,auditSplit} from './bf3-compiled-graph.mjs';
const require=createRequire(import.meta.url),ts=require(process.env.COCOS_FEATURE_TYPESCRIPT),b=s=>Buffer.from(s);
test('BF3 real ESM named/star alias resolution and static vs dynamic dependencies',()=>{
 const files=new Map([['boot.mjs',b("export * from './base.js'; export * as ns from './base.js';")],['base.js',b('const a=1; export {a as Node};')],['lazy.mjs',b("import {Node} from './base.js'; export {Node as Audio}; export const load=()=>import('./later.js');")],['later.js',b('export const later=1;')]]);
 const g=inspectModules(ts,files);assert.deepEqual(exportedNames(g,'boot.mjs'),['Node','ns']);assert.deepEqual(exportedNames(g,'lazy.mjs'),['Audio','load']);assert.ok(!closure(g,['boot.mjs']).has('lazy.mjs'));assert.ok(!closure(g,['lazy.mjs']).has('later.js'));assert.ok(closure(g,['lazy.mjs'],{dynamic:true}).has('later.js'));
});
test('BF3 rejects unsealed external/native/computed imports and ambiguous star export',()=>{
 for(const source of ["import 'https://example.invalid/a.js';","import('./'+name);","require('native');","export * from '../missing.js';","import('./a.wasm');"])assert.throws(()=>inspectModules(ts,new Map([['boot.js',b(source)]])),/BF3/);
 const g=inspectModules(ts,new Map([['boot.js',b("export * from './a.js';export * from './b.js';")],['a.js',b('export const dup=1;')],['b.js',b('export const dup=2;')]]));assert.throws(()=>exportedNames(g,'boot.js'),/ambiguous/);
});
test('BF3 rejects actual compiler boot coupling or missing real source provenance',()=>{
 const plan={chunks:[{id:'boot',features:['base'],sources:[{path:'base.ts'}]},{id:'audio',features:['audio'],sources:[{path:'audio.ts'}]}]};
 const g=inspectModules(ts,new Map([['boot.js',b("export * from './base.js';")],['base.js',b('export const Node=1;')],['audio.js',b("import {Node} from './base.js';export const Audio=Node;")]]));
 const facades=new Map([['boot','boot.js'],['audio','audio.js']]),units=new Map([['audio',['audio.js']]]),src=new Map([['base.js',['base.ts']],['audio.js',['audio.ts']]]);
 const r=auditSplit(g,facades,plan,units,src);assert.ok(r.startup.includes('base.js')&&!r.startup.includes('audio.js'));assert.throws(()=>auditSplit(g,facades,plan,units,new Map()),/exclusive source/);
 const bad=inspectModules(ts,new Map([['boot.js',b("export * from './audio.js';")],['base.js',b('export const Node=1;')],['audio.js',b("import {Node} from './base.js';export const Audio=Node;")]]));assert.throws(()=>auditSplit(bad,facades,plan,units,src),/deferred/);
 assert.throws(()=>auditCompilerGraph(g,{hasCriticalWarns:false,chunkDepGraph:{},assetDepGraph:{}},''),/unreported/);
});
