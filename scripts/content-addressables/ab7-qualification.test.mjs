import test from 'node:test';import assert from 'node:assert/strict';
import {validateWeb,WEB_DEFAULT,enforcePacked,bootClosure,comparePacked} from './ab7-qualification.mjs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{defaults,validateConfig}=require('./ab1-config.cjs');
test('AB7 web cache choice defaults and strict optional profile migration',()=>{
 const c=defaults();assert.doesNotThrow(()=>validateConfig(c,new Set(['main'])));const p=c.profiles[0];p.web={...WEB_DEFAULT,persistData:false};assert.equal(validateConfig(c,new Set(['main'])).profiles[0].web.persistData,false);p.web.persistData='false';assert.throws(()=>validateConfig(c,new Set(['main'])),/Web settings/);assert.throws(()=>validateWeb({persistData:false}),/Web policy/);
});
test('AB7 packed size caps block actual installed/boot and FC6 totals',()=>{
 const t={installedBytes:100,archiveBytes:50,bootArchiveBytes:25,rawTransferBytes:95,gzipTransferBytes:55,brotliTransferBytes:50};
 assert.equal(enforcePacked(t,WEB_DEFAULT).passed,true);
 for(const [k,n] of [['maxInstalledBytes',99],['maxArchiveBytes',49],['maxBootArchiveBytes',24]])assert.throws(()=>enforcePacked(t,{...WEB_DEFAULT,[k]:n}),/packed size budget exceeded/);
 assert.throws(()=>enforcePacked(t,WEB_DEFAULT,{installedBytes:99}),/packed size budget exceeded/);
});
test('AB7 boot closure follows dependencies; grouped archive counted once',()=>{
 const catalog={bundles:[{id:'main',archiveId:'front',dependencies:['ui','shared']},{id:'ui',archiveId:'front',dependencies:['shared']},{id:'shared',archiveId:'shared',dependencies:[]},{id:'optional',archiveId:'dlc',dependencies:[]}]};
 assert.deepEqual(bootClosure(catalog,[{bundleId:'main',activation:'boot'}]),['front','shared']);
});

test('AB7 comparison is limited to same sealed source and encoder',()=>{const r={status:'measured-packed-payload',source:{sourceReceiptSha256:'a'.repeat(64)},transport:{node:'24',zlib:'1'},totals:{archiveBytes:40,archives:1}};const b={...r,totals:{archiveBytes:50,archives:3}};assert.deepEqual(comparePacked(r,b),{archiveBytes:-10,archives:-2});assert.throws(()=>comparePacked(r,{...b,source:{sourceReceiptSha256:'b'.repeat(64)}}),/NOT_COMPARABLE/);});
