import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
// Node 22.16 supports strip-types with flag; test actual TypeScript via
// minimal dependency-free erasable module source and data import, not mock.
import {stripTypeScriptTypes} from 'node:module';
test('AB4 Cocos native route close denies stale URL and supports a new scope',async()=>{
 const source=await readFile(new URL('../../cocos/asset/asset-manager/native-event-imports.ts',import.meta.url),'utf8');
 const m=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source)).toString('base64'));
 const a='ab400000-0000-4000-8000-000000000001',base='http://127.0.0.1:1234/ab4/one',p=base+'/ab/'+a+'.json';
 const mount=m.mountVerifiedNativeEventImports(base,[[a,'[{"x":1}]']]);assert.deepEqual(m.verifiedNativeEventImport(p).data,[{x:1}]);
 assert.throws(()=>mount.add([[a,'[{"x":2}]']]),/immutable/);mount.close();mount.close();
 assert.throws(()=>m.verifiedNativeEventImport(p),/retired/);assert.throws(()=>mount.add([]),/closed/);
 assert.throws(()=>m.mountVerifiedNativeEventImports(base,[]),/mounted/);
 const next=m.mountVerifiedNativeEventImports(base+'-next',[[a,'[{"x":2}]']]);assert.deepEqual(m.verifiedNativeEventImport(base+'-next/ab/'+a+'.json').data,[{x:2}]);
 assert.equal(m.verifiedNativeEventImport('http://example.com/x.json').matched,false);next.close();
});
