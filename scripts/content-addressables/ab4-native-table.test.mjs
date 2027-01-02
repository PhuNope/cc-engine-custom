import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectNativeTable} from './ab4-native-table.mjs';
const uuid='ab400000-0000-4000-8000-000000000001',dep='ab400000-0000-4000-8000-000000000002';
const row={uuid,id:uuid+':',subasset:null,type:'source:native-cc.JsonAsset',dependencies:[dep+':']},target={uuid:dep,id:dep+':',type:'source:native-cc.JsonAsset',subasset:null,dependencies:[]};
const map=new Map([[uuid,row],[dep,target]]),encode=x=>new TextEncoder().encode(JSON.stringify(x));
const table=[{__type__:'cc.JsonAsset',_native:'',json:{x:{__uuid__:dep,__expectedType__:'cc.JsonAsset'}}}];
test('AB4 explicit native imported table admits exact dependency and rejects raw Editor source',()=>{
 assert.deepEqual(inspectNativeTable(encode(table),row,map).table,table);
 assert.throws(()=>inspectNativeTable(encode(table),{...row,type:'source:scene'},map),/type/);
});
test('AB4 rejects missing undeclared or wrong native dependency, object range and external native binary',()=>{
 assert.throws(()=>inspectNativeTable(encode(table),row,new Map()),/missing native dependency/);
 assert.throws(()=>inspectNativeTable(encode(table),{...row,dependencies:[]},map),/inventory/);
 for(const mutate of [x=>x[0].json.x.__expectedType__='cc.Prefab',x=>x[0].json.x={__id__:2},x=>x[0]._native='bad.png',x=>x[0].__type__='cc.Prefab']){
  const copy=structuredClone(table);mutate(copy);assert.throws(()=>inspectNativeTable(encode(copy),row,map));
 }
});
test('AB4 explicit texture and material import DTOs are bounded and never arbitrary external code',()=>{
 const rgba={...row,type:'source:imported-rgba8',dependencies:[]};
 const tex={version:1,width:1,height:1,pixelsHex:'aabbccff'};
 assert.deepEqual(inspectNativeTable(encode(tex),rgba,map).factory.pixels,Uint8Array.of(170,187,204,255));
 assert.throws(()=>inspectNativeTable(encode({...tex,width:1025}),rgba,map),/RGBA8/);
 assert.throws(()=>inspectNativeTable(encode({...tex,url:'https://example.com/texture.png'}),rgba,map),/RGBA8/);
 const mat={...row,type:'source:imported-material-v1',dependencies:[]};
 assert.equal(inspectNativeTable(encode({version:1,effectName:'pipeline/copy-pass',technique:0}),mat,map).factory.kind,'material');
 assert.throws(()=>inspectNativeTable(encode({version:1,effectName:'https://invalid/script.js',technique:0}),mat,map),/material/);
});
