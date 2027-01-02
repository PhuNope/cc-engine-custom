// Real Chromium qualification against actual sealed AB2 archives, not a
// game player. The browser uses ordinary fetch + IndexedDB + WebCrypto.
import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,isAbsolute} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {serveArchives} from './ab3-serve.mjs';
import pipeModule from '../physics/physics-debug-chromium-pipe.cjs';
import {openGamePage} from '../managed-game/open-game-page.mjs';
import {stopChromiumChild} from '../managed-game/child-shutdown.mjs';
const {ChromiumDebugPipe}=pipeModule;
const [root,out]=process.argv.slice(2),chrome=process.env.COCOS_TEST_CHROME;
assert.ok(root&&out&&chrome&&isAbsolute(root)&&isAbsolute(out)&&isAbsolute(chrome));
const report=JSON.parse(await readFile(join(root,'report.json'))),requests=[],cases=[];
let phase='setup',faultMode='',faultNumber=0;
const srv=await serveArchives(report.results.map(x=>({prefix:x.mode,root:join(root,x.mode),pin:x.pin})),{
    observe:x=>requests.push({...x,phase}),
    fault:({range,body,headers})=>{
        faultNumber++;
        if(faultMode==='slow')return {delayMs:120};
        if(faultMode==='retry'&&faultNumber===1)return {status:503,body:Buffer.alloc(0),headers:{...headers,'Content-Length':0}};
        if(faultMode==='timeout'&&faultNumber===1)return {delayMs:700};
        if(faultMode==='truncated'&&faultNumber===1)return {truncate:true};
        if(faultMode==='bad-range')return {headers:{...headers,'Content-Range':'bytes 0-1/2'}};
        if(faultMode==='range-200')return {status:200};
        if(faultMode==='tamper'){body[body.length-1]^=1;return {body};}
        return null;
    }
});
const profile=await mkdtemp(join(tmpdir(),'ab3-browser-'));let child,pipe,exited,screenshot;
const dataSince=(start)=>requests.slice(start).filter(r=>r.path.endsWith('.data')&&r.method==='GET');
function setPhase(name,fault=''){phase=name;faultMode=fault;faultNumber=0;return requests.length;}
try{
 child=spawn(chrome,['--headless','--remote-debugging-pipe','--user-data-dir='+profile,'--window-size=1080,820','--no-first-run','--disable-background-networking','--disable-dev-shm-usage',...(process.env.COCOS_CHROMIUM_NO_SANDBOX==='1'?['--no-sandbox']:[]),'about:blank'],{windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
 exited=new Promise(ok=>{child.once('exit',(code,signal)=>ok({code,signal}));child.once('error',()=>ok({code:1}));});pipe=new ChromiumDebugPipe(child.stdio[3],child.stdio[4]);
 const {sessionId}=await openGamePage(pipe,srv.url,{stopRequested:async()=>false,onPhase:()=>{}});
 const evaluate=async expression=>{
    const r=await pipe.command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId,8000);
    assert.ok(!r.exceptionDetails,r.exceptionDetails?.exception?.description??JSON.stringify(r.exceptionDetails));return r.result?.value;
 };
 const imports=async()=>{for(let i=0;i<100;i++){if(await evaluate('document.readyState==="complete"'))break;await delay(50);}
    await evaluate(`(async()=>{globalThis.ab=await import('/ab3-provider.mjs');globalThis.meta=await import('/ab3-metadata.mjs');globalThis.cache=await import('/ab3-cache.mjs');globalThis.pins=${JSON.stringify(srv.pins)};globalThis.mk=async(prefix,name,mode='full-file',extra={},offline=false)=>ab.ArchiveProvider.Open(location.origin+'/'+prefix+'/',pins[prefix],{policy:{...ab.DEFAULT_POLICY,mode,memoryBytes:1024*1024,persistentBytes:1024*1024,...extra},cacheName:name,offline});globalThis.readAll=async(p,offline=false)=>{const r=p.Describe().receipt;const rows=await Promise.all([...r.runtime.map(async t=>({id:t.path,expected:t.objectId,hash:await meta.sha256(await p.LoadRuntime(t.path,{offline}))})),...r.assets.map(async t=>({id:t.id,expected:t.objectId,hash:await meta.sha256(await p.LoadSource(t.id,{offline}))}))]);if(rows.some(x=>x.hash!==x.expected))throw Error('object equality');return rows;};globalThis.expectFail=async(fn,re)=>{try{await fn();throw Error('unexpected success')}catch(e){if(!re.test(e.message))throw e;return e.message}};return true})()`);
 };
 await imports();
 for(const item of report.results){
    const mode=item.mode,start=setPhase(mode+'-cold');
    const result=await evaluate(`(async()=>{const p=await mk(${JSON.stringify(mode)},'cold-${mode}');const rows=await readAll(p);const warm=await readAll(p);const before=p.Stats();for(const a of p.Describe().catalog.archives)await p.PreloadArchive(a.id);const after=p.Stats(),durable=await p.CacheStats();p.Close();return {rows,warm,before,after,durable}})()`);
    const data=dataSince(start);assert.equal(data.length,item.summary.archives);assert.equal(data.reduce((n,x)=>n+x.sentBytes,0),item.summary.archiveBytes);assert.ok(data.every(x=>x.status===200&&x.range===null&&x.completed));assert.equal(result.before.requests,4,'3 bootstrap + one content GET');assert.ok(result.before.sharedWaiters>=1);assert.deepEqual(result.rows,result.warm);
    cases.push({name:mode+'-cold-and-memory',dataRequests:data.length,dataBytes:data.reduce((n,x)=>n+x.sentBytes,0),result});
 }
 // Reopen after actual Chromium navigation, with network disabled through CDP.
 phase='reload';const oldOrigin=await evaluate('performance.timeOrigin');await pipe.command('Page.reload',{},sessionId,8000);for(let i=0;i<100;i++){try{if(await evaluate('performance.timeOrigin')!==oldOrigin)break;}catch{}await delay(50);}assert.notEqual(await evaluate('performance.timeOrigin'),oldOrigin);await imports();await pipe.command('Network.enable',{},sessionId,4000);
 const online=offline=>pipe.command('Network.emulateNetworkConditions',{offline,latency:0,downloadThroughput:offline?0:-1,uploadThroughput:offline?0:-1},sessionId,4000);
 const offStart=setPhase('packall-offline-reload');await online(true);
 const off=await evaluate(`(async()=>{const p=await mk('pack-all','cold-pack-all','full-file',{},true);const rows=await readAll(p,true),stats=p.Stats();p.Close();return {rows,stats}})()`);
 await online(false);assert.equal(off.stats.requests,0);assert.equal(dataSince(offStart).length,0);assert.ok(off.stats.persistentHits>=2);cases.push({name:'offline-reload-indexeddb',dataRequests:0,result:off});
 // Authenticated Range: exact header, index, requested frame; no full-body GET.
 const rs=setPhase('range-cold');const rr=await evaluate(`(async()=>{const p=await mk('pack-all','range','range');const [a,b]=await Promise.all([p.LoadRuntime('scene.json'),p.LoadRuntime('scene.json')]);if(await meta.sha256(a)!==await meta.sha256(b))throw Error('shared range mismatch');const stats=p.Stats();p.Close();return {bytes:a.length,hash:await meta.sha256(a),stats}})()`);
 const ranges=dataSince(rs);assert.equal(ranges.length,3);assert.ok(ranges.every(x=>x.status===206&&x.completed&&x.range));assert.deepEqual(ranges[0].range,[0,63]);assert.ok(ranges.reduce((n,x)=>n+x.sentBytes,0)<report.results.find(x=>x.mode==='pack-all').summary.archiveBytes);
 cases.push({name:'range-cold',dataRequests:ranges.length,dataBytes:ranges.reduce((n,x)=>n+x.sentBytes,0),result:rr});
 const ro=setPhase('range-offline');await online(true);
 const rw=await evaluate(`(async()=>{const p=await mk('pack-all','range','range',{},true);const b=await p.LoadRuntime('scene.json',{offline:true}),stats=p.Stats();p.Close();return {hash:await meta.sha256(b),stats}})()`);
 await online(false);assert.equal(rw.hash,rr.hash);assert.equal(rw.stats.requests,0);assert.equal(dataSince(ro).length,0);cases.push({name:'range-offline',dataRequests:0,result:rw});
 // Two waiters, cancellation isolated, one real response.
 const cs=setPhase('cancel-shared','slow');
 const cr=await evaluate(`(async()=>{const p=await mk('pack-all','cancel','full-file',{persistentBytes:0,memoryBytes:0});const c=new AbortController();const a=expectFail(()=>p.LoadRuntime('scene.json',{signal:c.signal}),/cancelled/),b=p.LoadRuntime('effects.json');setTimeout(()=>c.abort(),20);const err=await a,bytes=(await b).length,stats=p.Stats();p.Close();return {err,bytes,stats}})()`);
 assert.equal(cr.stats.requests,4);assert.equal(cr.stats.cancelledWaiters,1);assert.equal(dataSince(cs).length,1);cases.push({name:'cancel-shared',dataRequests:1,result:cr});
 const ls=setPhase('cancel-last','slow');
 const last=await evaluate(`(async()=>{const p=await mk('pack-all','cancel-last','full-file',{persistentBytes:0,memoryBytes:0});const c=new AbortController();const a=expectFail(()=>p.LoadRuntime('scene.json',{signal:c.signal}),/cancelled/);setTimeout(()=>c.abort(),30);await a;const b=await p.LoadRuntime('scene.json'),stats=p.Stats();p.Close();return {bytes:b.length,stats}})()`);
 await delay(160);assert.equal(last.stats.requests,5);assert.equal(last.stats.cancelledWaiters,1);assert.ok(dataSince(ls).some(r=>!r.completed));cases.push({name:'cancel-last-restart',dataRequests:dataSince(ls).length,result:last});
 // Durable cache corruption: actual IDB edit, fail offline, then re-fetch.
 const ks=setPhase('cache-corruption');
 const corrupt=await evaluate(`(async()=>{const db=await new Promise((ok,bad)=>{const r=indexedDB.open('cocos-ab3-cold-pack-all',1);r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)});const tx=db.transaction('bytes','readwrite'),done=new Promise((ok,bad)=>{tx.oncomplete=ok;tx.onabort=bad});const store=tx.objectStore('bytes');const rows=await new Promise((ok,bad)=>{const r=store.getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)});const full=rows.find(x=>x.key.startsWith('full:'));new Uint8Array(full.data)[0]^=255;store.put(full);await done;db.close();const p=await mk('pack-all','cold-pack-all','full-file',{},true);const err=await expectFail(()=>p.LoadRuntime('scene.json',{offline:true}),/offline cache miss/);const data=await p.LoadRuntime('scene.json'),stats=p.Stats();p.Close();return {err,bytes:data.length,stats}})()`);
 assert.equal(corrupt.stats.integrityFailures,1);assert.equal(dataSince(ks).length,1);cases.push({name:'corrupt-cache-recovery',dataRequests:1,result:corrupt});
 const qs=setPhase('cache-quota');
 const quota=await evaluate(`(async()=>{const c=await cache.IndexedDbArchiveCache.Open('tiny',100);await c.Put('a',new Uint8Array(60));await c.Put('b',new Uint8Array(60));if(await c.Get('a',60)!==undefined)throw Error('LRU failed');if((await c.Get('b',60)).length!==60)throw Error('LRU current');const over=await c.Put('big',new Uint8Array(101)),stats=await c.Stats();c.Close();const p=await mk('pack-all','quota','full-file',{memoryBytes:0,persistentBytes:12000});await p.LoadRuntime('scene.json');await expectFail(()=>p.LoadRuntime('scene.json',{offline:true}),/offline cache miss/);const network=p.Stats();p.Close();return {over,stats,network}})()`);
 assert.equal(quota.over,false);assert.equal(quota.stats.bytes,60);assert.ok(quota.network.cacheRejected>=1);assert.equal(dataSince(qs).length,1);cases.push({name:'cache-quota-lru',dataRequests:1,result:quota});
 // Retryable transport only; malformed ranges/integrity failures never fallback.
 for(const kind of ['retry','timeout','truncated','bad-range','range-200','tamper']){
    const s=setPhase(kind,kind),range=['bad-range','range-200'].includes(kind),bad=range||kind==='tamper';
    const res=await evaluate(`(async()=>{const p=await mk('pack-all','fault-${kind}','${range?'range':'full-file'}',{persistentBytes:0,memoryBytes:0,attempts:2,timeoutMs:350,backoffMs:0});let result;if(${bad})result=await expectFail(()=>p.LoadRuntime('scene.json'),/${kind==='bad-range'?'Content-Range':kind==='range-200'?'unexpected HTTP':'hash'}/);else result=(await p.LoadRuntime('scene.json')).length;const stats=p.Stats();p.Close();return {result,stats}})()`);
    if(bad){assert.equal(res.stats.retries,0);assert.equal(res.stats.requests,4);}else{assert.equal(res.stats.retries,1);assert.equal(res.stats.requests,5);}
    if(kind==='timeout')assert.equal(res.stats.timeouts,1);cases.push({name:kind,dataRequests:dataSince(s).length,result:res});
 }
 // Actual demo screenshot generated from its buttons and verified runtime readback.
 setPhase('demo');await evaluate(`(async()=>{while(!document.getElementById('package').options.length)await new Promise(r=>setTimeout(r,20));document.getElementById('package').value='pack-all';document.getElementById('open').click();for(let i=0;i<100&&!document.getElementById('status').textContent.includes('ready');i++)await new Promise(r=>setTimeout(r,20));document.getElementById('load').click();for(let i=0;i<200&&!document.getElementById('status').textContent.includes('Verified all');i++)await new Promise(r=>setTimeout(r,20));if(!document.getElementById('status').textContent.includes('Verified all'))throw Error(document.getElementById('status').textContent);return true})()`);
 screenshot=Buffer.from((await pipe.command('Page.captureScreenshot',{format:'png',fromSurface:true},sessionId,5000)).data,'base64');
 const browser=(await pipe.command('Browser.getVersion',{},undefined,4000)).product;
 assert.ok(requests.some(r=>r.path.endsWith('.data')&&r.completed));assert.equal(requests.filter(r=>/\/scene\.json$|\/effects\.json$/.test(r.path)).length,0);
 const evidence={version:1,scope:'real-browser-archive-provider-not-player',browser,sourceReceiptSha256:report.sourceReceiptSha256,archiveRuntimeQualified:false,cases,requests,screenshotSha256:createHash('sha256').update(screenshot).digest('hex')};
 await writeFile(out,JSON.stringify(evidence,null,2));await writeFile(out.replace(/\.json$/,'.png'),screenshot);console.log('AB3 real Chromium '+JSON.stringify({browser,cases:cases.map(x=>({name:x.name,dataRequests:x.dataRequests,dataBytes:x.dataBytes}))}));
}finally{try{if(child)await stopChromiumChild(child,exited,pipe);}finally{srv.server.closeAllConnections();await new Promise(ok=>srv.server.close(ok));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}}
