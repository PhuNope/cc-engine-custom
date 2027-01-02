import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {hash,canonical} from './ab2-archive.mjs';
import {stagePackage} from './ab2-package.mjs';
import {serveArchives} from './ab3-serve.mjs';
import {ArchiveProvider,DEFAULT_POLICY,ValidatePolicy} from './ab3-provider.mjs';
import {MemoryArchiveCache} from './ab3-cache.mjs';
const fixture=JSON.parse(await readFile(new URL('./fixtures/ab3-policy.json',import.meta.url)));
for(const x of fixture.cases)test('AB3 policy '+x.name,()=>{if(x.accept)assert.doesNotThrow(()=>ValidatePolicy(x.policy));else assert.throws(()=>ValidatePolicy(x.policy));});
test('AB3 memory LRU quota and zero storage',()=>{
    const c=new MemoryArchiveCache(4),v=n=>({bytes:new Uint8Array(n)});assert.ok(c.Put('a',v(2)));assert.ok(c.Put('b',v(2)));c.Get('a');c.Put('c',v(2));assert.equal(c.Get('b'),undefined);assert.equal(c.Stats().bytes,4);assert.equal(c.Put('d',v(5)),false);assert.equal(new MemoryArchiveCache(0).Put('a',v(0)),false);
});
async function setup(t,{fault,effectBytes=25000}={}){
    const root=await mkdtemp(join(tmpdir(),'ab3-'));t.after(()=>rm(root,{recursive:true,force:true}));
    const dir=join(root,'package'),main='main',scene=Buffer.from('actual cooked scene bytes'),effect=Buffer.alloc(effectBytes,18),empty=Buffer.alloc(0);
    const rows=[['scene.json','scene',scene],['effects.json','effect',effect],['sprite.rgba','texture',empty]],objects=new Map();
    for(const [path,kind,b] of rows)objects.set(hash(b),{id:hash(b),kind,bytes:b,owners:[main]});
    const catalog={version:1,packageId:'test',generation:1,target:'web-webgl2',mode:'release',abi:'a'.repeat(64),packingMode:'pack-all',bundles:[{id:main,archiveId:'game',dependencies:[]}],archives:[{id:'game',alias:'game.data',bundleIds:[main]}],assets:[]};
    const a=await stagePackage(dir,{catalog,groups:new Map([['game',objects]]),bundlePolicies:[{bundleId:main,scope:'local',channel:'builtin',activation:'boot'}],assets:[],runtime:rows.map(([path,kind,b])=>({path,kind,bytes:b.length,objectId:hash(b),archiveId:'game'})).sort((a,b)=>a.path.localeCompare(b.path)),markers:[],sourceReceiptSha256:'a'.repeat(64),sourceFingerprint:'b'.repeat(64),planFingerprint:'c'.repeat(64)});
    const observed=[];const srv=await serveArchives([{prefix:'package',root:dir,pin:a.receiptSha256}],{fault,observe:x=>observed.push(x)});
    t.after(async()=>{srv.server.closeAllConnections();await new Promise(ok=>srv.server.close(ok));});
    const parts=await Promise.all(['ab2-receipt.json','catalog.json','pins.json'].map(x=>readFile(join(dir,x))));
    const provider=async (policy={},opts={})=>ArchiveProvider.FromMetadata(srv.url+'package/',a.receiptSha256,parts,{policy:{...DEFAULT_POLICY,memoryBytes:MiB,persistentBytes:0,...policy},...opts});
    return {provider,observed,a,rows,url:srv.url,parts,dir};
}
const MiB=1024*1024, dataRows=o=>o.filter(x=>x.path.endsWith('.data'));
const nap=ms=>new Promise(ok=>setTimeout(ok,ms));
class FakeStore {
    rows=new Map();
    async Get(k,n,max){const b=this.rows.get(k);return b&&b.length<=max&&(n===undefined||b.length===n)?b.slice():undefined;}
    async Put(k,b){this.rows.set(k,b.slice());return true;}
    async Delete(k){this.rows.delete(k);}
    async Clear(){this.rows.clear();}
    async Stats(){return {entries:this.rows.size,bytes:[...this.rows.values()].reduce((a,b)=>a+b.length,0)};}
}
test('AB3 shared FullFile one GET, copies not exposed, lazy source, memory hit',async t=>{
    const f=await setup(t,{fault:()=>({delayMs:20})}),p=await f.provider(),progress=[];
    const a=await Promise.all([p.LoadRuntime('scene.json',{onProgress:e=>progress.push(e)}),p.LoadRuntime('effects.json'),p.LoadRuntime('sprite.rgba')]);
    assert.deepEqual(Buffer.from(a[0]),f.rows[0][2]);assert.equal(a[2].length,0);a[0][0]^=255;
    assert.deepEqual(Buffer.from(await p.LoadRuntime('scene.json')),f.rows[0][2]);assert.equal(dataRows(f.observed).length,1);assert.equal(p.Stats().sharedWaiters,2);assert.ok(progress.some(x=>x.phase==='verified'));p.Close();
});
test('AB3 cancellation isolates waiters, cancels last shared transfer, later retry',async t=>{
    const f=await setup(t,{fault:()=>({delayMs:80})}),p=await f.provider();
    const c=new AbortController(),first=p.LoadRuntime('scene.json',{signal:c.signal}),second=p.LoadRuntime('effects.json');setTimeout(()=>c.abort(),10);
    await assert.rejects(first,e=>e.name==='AbortError');assert.equal((await second).length,25000);assert.equal(p.Stats().requests,1);p.Close();
    const q=await f.provider({memoryBytes:0}),cc=new AbortController(),v=q.LoadRuntime('scene.json',{signal:cc.signal});await nap(10);cc.abort();await assert.rejects(v,e=>e.name==='AbortError');
    assert.deepEqual(Buffer.from(await q.LoadRuntime('scene.json')),f.rows[0][2]);assert.equal(q.Stats().requests,2);
    // A zero-memory, nonpersistent caller must not join an already-settled flight.
    await q.LoadRuntime('scene.json');assert.equal(q.Stats().requests,3);q.Close();
});
test('AB3 persistent hit, corrupt entry eviction and offline fail closed',async t=>{
    const f=await setup(t),store=new FakeStore(),p=await f.provider({memoryBytes:0},{persistent:store});
    await p.LoadRuntime('scene.json');p.Close();
    const q=await f.provider({memoryBytes:0},{persistent:store});assert.equal((await q.LoadRuntime('effects.json',{offline:true})).length,25000);
    assert.equal(q.Stats().requests,0);const k=[...store.rows.keys()][0];store.rows.get(k)[0]^=255;
    await assert.rejects(q.LoadRuntime('scene.json',{offline:true}),/offline cache miss/);assert.equal(store.rows.size,0);assert.equal(q.Stats().integrityFailures,1);
    await q.LoadRuntime('scene.json');assert.equal(q.Stats().requests,1);q.Close();
});
test('AB3 authenticated Range shares index and object slice; zero length and no fallback',async t=>{
    const f=await setup(t),p=await f.provider({mode:'range'});
    assert.equal((await p.PreloadArchive('game')).coverage,'verified-index');
    const [a,b]=await Promise.all([p.LoadRuntime('scene.json'),p.LoadRuntime('scene.json')]);assert.deepEqual(a,b);assert.deepEqual(Buffer.from(a),f.rows[0][2]);await p.LoadRuntime('sprite.rgba');
    const seen=dataRows(f.observed);assert.ok(seen.every(x=>x.status===206));assert.ok(seen.length>=3&&seen.length<=4);assert.equal(seen[0].range[0],0);assert.equal(seen[0].range[1],63);
    assert.ok(seen.reduce((n,x)=>n+x.sentBytes,0)<f.a.summary.archiveBytes);assert.equal(p.Stats().sharedWaiters,1);p.Close();
});
test('AB3 strict HTTP Range invalid 200/206/Content-Range/hash rejects; no retries on integrity',async t=>{
    let kind='200';const f=await setup(t,{fault:({range,body,headers})=>{
        if(kind==='200')return {status:200};
        if(kind==='wrong-range')return {headers:{...headers,'Content-Range':'bytes 0-1/2'}};
        if(kind==='hash'&&range&&range[0]>64){body[body.length-1]^=1;return {body};}
        if(kind==='encoding')return {headers:{...headers,'Content-Encoding':'gzip'}};
    }});
    for(const [k,pattern] of [['200',/unexpected HTTP/],['wrong-range',/Content-Range/],['encoding',/encoded transport/],['hash',/hash|padding/]]){
        kind=k;const p=await f.provider({mode:'range'});await assert.rejects(p.LoadRuntime('scene.json'),pattern);assert.equal(p.Stats().retries,0);p.Close();
    }
});
test('AB3 retries transient HTTP, timeout and truncated transfer; blocks tamper',async t=>{
    let kind='retry',n=0;const f=await setup(t,{fault:({body,headers})=>{
        n++;
        if(kind==='retry'&&n===1)return {status:503,body:Buffer.alloc(0),headers:{...headers,'Content-Length':0}};
        if(kind==='timeout'&&n===1)return {delayMs:700};
        if(kind==='truncated'&&n===1)return {truncate:true};
        if(kind==='tamper'){body[body.length-1]^=1;return {body};}
    }});
    for(const k of ['retry','timeout','truncated']){
        kind=k;n=0;const p=await f.provider({timeoutMs:300,attempts:2,backoffMs:0});assert.equal((await p.LoadRuntime('scene.json')).length,f.rows[0][2].length);assert.equal(p.Stats().retries,1);assert.equal(p.Stats().requests,2);if(k==='timeout')assert.equal(p.Stats().timeouts,1);p.Close();
    }
    kind='tamper';n=0;const p=await f.provider();await assert.rejects(p.LoadRuntime('scene.json'),/hash/);assert.equal(p.Stats().retries,0);assert.equal(p.Stats().integrityFailures,1);p.Close();
});
test('AB3 pinned metadata offline reopen and missing route; metadata tamper denied before archive GET',async t=>{
    const f=await setup(t),store=new FakeStore(),p=await ArchiveProvider.Open(f.url+'package/',f.a.receiptSha256,{persistent:store});await p.LoadRuntime('scene.json');p.Close();
    const q=await ArchiveProvider.Open(f.url+'package/',f.a.receiptSha256,{persistent:store,offline:true});assert.equal((await q.LoadRuntime('scene.json',{offline:true})).length,f.rows[0][2].length);assert.equal(q.Stats().requests,0);
    assert.throws(()=>q.LoadRuntime('../scene.json'),/unknown runtime/);q.Close();
    const bad=f.parts.map(b=>b.slice());bad[1][0]^=1;
    await assert.rejects(ArchiveProvider.FromMetadata(f.url+'package/',f.a.receiptSha256,bad),/catalog\/pins drift/);
    await assert.rejects(ArchiveProvider.Open(f.url+'package/','d'.repeat(64),{persistent:store,offline:true}),/offline metadata/);
});
test('AB3 server refuses unsafe and invalid ranges, no arbitrary loose content',async t=>{
    const f=await setup(t);
    for(const range of ['bytes=-1','bytes=0-1,3-4','bytes=0-999999999','bytes=1-0','bytes=01-2'])assert.equal((await fetch(f.url+'package/game.data',{headers:{Range:range}})).status,416);
    assert.equal((await fetch(f.url+'package/scene.json')).status,404);assert.equal((await fetch(f.url+'package/game.data?x=1')).status,404);
});

test('AB3 in-flight limit blocks oversized FullFile; Range still reads small frame',async t=>{
    const f=await setup(t,{effectBytes:2*MiB}),p=await f.provider({maxInFlightBytes:MiB});
    await assert.rejects(p.LoadRuntime('scene.json'),/in-flight quota/);assert.equal(p.Stats().requests,0);p.Close();
    const q=await f.provider({mode:'range',maxInFlightBytes:MiB});assert.deepEqual(Buffer.from(await q.LoadRuntime('scene.json')),f.rows[0][2]);
    await assert.rejects(q.LoadRuntime('effects.json'),/in-flight quota/);assert.ok(dataRows(f.observed).every(x=>x.status===206));q.Close();
});
test('AB3 closing provider immediately rejects current and queued waiters',async t=>{
    const f=await setup(t,{fault:()=>({delayMs:100})}),p=await f.provider({memoryBytes:0});
    const a=p.LoadRuntime('scene.json'),b=p.LoadRuntime('effects.json');await nap(15);p.Close();
    await Promise.all([assert.rejects(a,e=>e.name==='AbortError'),assert.rejects(b,e=>e.name==='AbortError')]);
    await assert.rejects(p.LoadRuntime('scene.json'),/provider closed/);
});
