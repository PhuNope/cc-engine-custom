import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateCatalog,validateIndex,parseHeader,validatePins} from './ab0-contract.mjs';
const golden=JSON.parse(await readFile(new URL('./fixtures/ab0-golden.json',import.meta.url)));
assert.equal(golden.version,1);
for(const c of golden.catalogs)test('AB0 catalog '+c.name,()=>{
 const act=()=>validateCatalog(Buffer.from(c.json));
 if(c.accept)assert.ok(act());else assert.throws(act);
});
for(const c of golden.indices)test('AB0 archive metadata '+c.name,()=>{
 const act=()=>validateIndex(Buffer.from(c.indexJson),parseHeader(Buffer.from(c.headerHex,'hex'),c.actualLength));
 if(c.accept)assert.ok(act());else assert.throws(act);
});
for(const c of golden.pins)test('AB0 root pins '+c.name,()=>{
 const act=()=>validatePins(Buffer.from(c.json),validateCatalog(Buffer.from(c.catalog)));
 if(c.accept)assert.ok(act());else assert.throws(act);
});
test('AB0 rejects malformed UTF8 and oversized metadata, no build or payload read',()=>{
 assert.throws(()=>validateCatalog(Buffer.from([0xff,0xfe])));
 assert.throws(()=>validateCatalog(Buffer.alloc(4*1024*1024+1)));
 assert.throws(()=>parseHeader(Buffer.alloc(63),63));
});
