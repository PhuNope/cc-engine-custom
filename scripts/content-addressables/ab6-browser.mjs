// Actual Chromium / actual WebGL2 player, Ed25519, archive transfers and
// atomic persistent IndexedDB generation. Test fault injection is host-only.
import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,isAbsolute} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {serveDemo} from './ab6-serve.mjs';
import pipeModule from '../physics/physics-debug-chromium-pipe.cjs';
import {openGamePage} from '../managed-game/open-game-page.mjs';
import {stopChromiumChild} from '../managed-game/child-shutdown.mjs';
const {ChromiumDebugPipe}=pipeModule;
const [root,out]=process.argv.slice(2),chrome=process.env.COCOS_TEST_CHROME;assert.ok([root,out,chrome].every(x=>x&&isAbsolute(x)));
const report=JSON.parse(await readFile(join(root,'report.json'))),cases=[];let browser;
for(const row of report.results){
 let faultMode='',requests=[],child,pipe,exited;
 const profile=await mkdtemp(join(tmpdir(),'ab6-browser-')),srv=await serveDemo(join(root,row.mode),row,{observe:r=>requests.push(r),fault:(path,b,bad)=>{
  if(!path.startsWith('/update-2/'))return null;
  if(faultMode==='signature'&&path.endsWith('signature.json')){const e=JSON.parse(b);e.signature=(e.signature[0]==='A'?'B':'A')+e.signature.slice(1);return {body:Buffer.from(JSON.stringify(e,Object.keys(e).sort()))};}
  if(faultMode==='abi'&&path.endsWith('manifest.json'))return {body:bad.manifest};
  if(faultMode==='abi'&&path.endsWith('signature.json'))return {body:bad.signature};
  if(faultMode==='tamper'&&path.endsWith('.data')){b[b.length-1]^=1;return {body:b}}
  if(faultMode==='slow'&&path.endsWith('.data'))return {delayMs:2500};
  return null;
 }});
 const dataFrom=start=>requests.slice(start).filter(x=>x.path.startsWith('/update-')&&x.path.endsWith('.data'));
 try{
  const launch=async()=>{
  child=spawn(chrome,['--headless','--remote-debugging-pipe','--user-data-dir='+profile,'--window-size=640,480','--no-first-run','--disable-background-networking','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',...(process.env.COCOS_CHROMIUM_NO_SANDBOX==='1'?['--no-sandbox']:[]),'about:blank'],{windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
  exited=new Promise(ok=>{child.once('exit',(code,signal)=>ok({code,signal}));child.once('error',()=>ok({code:1}));});pipe=new ChromiumDebugPipe(child.stdio[3],child.stdio[4]);
  const page=await openGamePage(pipe,srv.url,{stopRequested:async()=>false,onPhase:()=>{},viewport:{width:640,height:480}});
  return page.sessionId;
  };let sessionId=await launch();
  browser??=(await pipe.command('Browser.getVersion',{},undefined,4000)).product;
  const ev=async expression=>{const r=await pipe.command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId,8000);assert.ok(!r.exceptionDetails,r.exceptionDetails?.exception?.description??JSON.stringify(r.exceptionDetails));return r.result?.value;};
  const readiness=async()=>{for(let i=0;i<300;i++){const p=await ev('({p:document.body?.dataset.gamePhase,f:document.body?.dataset.gameFailed})');assert.notEqual(p?.f,'true','actual game failed in '+p?.p);if(p?.p==='scene-active')return;await delay(100);}throw Error('game not active');};
  await readiness();
  await ev(`(async()=>{globalThis.info=${JSON.stringify(row)};globalThis.sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');globalThis.expectFail=async(f,re)=>{try{await f();throw Error('unexpected success')}catch(e){if(!re.test(String(e)))throw e;return String(e);}};globalThis.pkg=CocosContentPackages.Get(info.packageId??'ab2-fixture');for(const b of pkg.Describe().catalog.bundles){const l=await pkg.LoadBundle(b.id);l.Release();}globalThis.s=await CocosArchivedUpdates.Open(info.trust,{cacheName:'ab6-actual'});globalThis.read=async view=>view.LoadSource({id:info.assetId},'source:text');globalThis.old=await read(s.Current());if(await sha(old.Value)!==info.oldSha)throw Error('installed base content differs');return s.Describe()})()`);
  // Signed metadata/ABI/tampered archive/cancel fail without active generation.
  for(const [f,re] of [['signature','signature|canonical'],['abi','identity|ABI'],['tamper','hash'],['slow','cancel|abort']]){
   faultMode=f;const start=requests.length;
   let x;
   if(f==='slow'){
    // Do not assume a wall-clock metadata transfer time. Start asynchronously,
    // wait for the real changed archive HTTP request, then cancel its waiter.
    await ev(`(()=>{globalThis.cancelledUpdate=new AbortController();globalThis.cancelledPromise=expectFail(()=>s.Install(location.origin+'/update-2/',{signal:cancelledUpdate.signal}),/cancel|abort/i);return true})()`);
    for(let i=0;i<150&&!dataFrom(start).length;i++)await delay(40);
    assert.equal(dataFrom(start).length,1,'cancel oracle did not observe the actual changed archive request');
    x=await ev(`(async()=>{cancelledUpdate.abort();const error=await cancelledPromise;if(s.Describe().generation!==1||await sha(old.Value)!==info.oldSha)throw Error('cancel changed old');return {error,state:s.Describe()}})()`);
   }else{
    x=await ev(`(async()=>{const error=await expectFail(()=>s.Install(location.origin+'/update-2/'),/${re}/i);if(s.Describe().generation!==1||await sha(old.Value)!==info.oldSha)throw Error('failed admission changed old');return {error,state:s.Describe()}})()`);
   }
   const data=dataFrom(start);if(f==='signature'||f==='abi')assert.equal(data.length,0);if(f==='tamper'||f==='slow')assert.equal(data.length,1);
   cases.push({mode:row.mode,name:f,dataRequests:data.length,result:x});
  }
  faultMode='';let start=requests.length;
  const two=await ev(`(async()=>{const x=await s.Install(location.origin+'/update-2/');globalThis.second=await read(s.Current());if(await sha(second.Value)!==info.v2Sha||await sha(old.Value)!==info.oldSha||CocosContentPackages.Get(info.packageId??'ab2-fixture')!==s.Current())throw Error('generation 2 data / old handle / registry');return x})()`);
  let data=dataFrom(start);assert.equal(data.length,1);assert.equal(data[0].bytes,row.updates[0].downloadBytes);assert.equal(two.previousArchiveRequests,0);cases.push({mode:row.mode,name:'v1-v2',dataRequests:data.length,bytes:data[0].bytes,result:two});
  start=requests.length;const replay=await ev(`expectFail(()=>s.Install(location.origin+'/update-2/'),/replay|previous/) `);assert.equal(dataFrom(start).length,0);cases.push({mode:row.mode,name:'replay',result:replay});
  // Actual IndexedDB abort injection before pointer publication: separate
  // resumed generation session sharing the same durable journal.
  start=requests.length;
  const aborted=await ev(`(async()=>{const {ArchiveProvider,DEFAULT_POLICY}=await import('/ab3-provider.mjs'),{ResourcePackage}=await import('/ab4-resource-package.mjs'),{ArchiveGenerationSession}=await import('/ab6-session.mjs'),{GenerationJournal}=await import('/ab6-journal.mjs');const cfg=await (await fetch('/config.json')).json(),p=await ArchiveProvider.Open(new URL('/content/',location.href),cfg.ab4.receiptSha256,{policy:{...DEFAULT_POLICY,memoryBytes:128*1024*1024}}),pkg=new ResourcePackage(p),j=await GenerationJournal.Open('ab6-actual');const wrapper={Load:k=>j.Load(k),Commit:async(k,prev,record)=>{const c=new AbortController();const pending=j.Commit(k,prev,record,c.signal);c.abort();return pending;},Close:()=>j.Close()};const crash=await ArchiveGenerationSession.Open({baseProvider:p,basePackage:pkg,witness:cfg.ab6,trust:info.trust,journal:wrapper});const err=await expectFail(()=>crash.Install(location.origin+'/update-3/'),/abort|cancel/i);if(crash.Describe().generation!==2)throw Error('aborted durable transaction advanced');crash.Close();pkg.Close();return err})()`);
  cases.push({mode:row.mode,name:'journal-abort',dataRequests:dataFrom(start).length,result:aborted});
  start=requests.length;
  const three=await ev(`(async()=>{const x=await s.Install(location.origin+'/update-3/');const third=await read(s.Current());if(await sha(third.Value)!==info.v3Sha||await sha(second.Value)!==info.v2Sha||await sha(old.Value)!==info.oldSha)throw Error('generation 3 / live old leases');third.Release();if(s.Collect()!==1)throw Error('old generation not retained');second.Release();if(s.Collect()!==0)throw Error('retired generation leak');old.Release();return x})()`);
  data=dataFrom(start);assert.equal(data.length,1);assert.equal(data[0].bytes,row.updates[1].downloadBytes);assert.equal(three.previousArchiveRequests,0);cases.push({mode:row.mode,name:'v2-v3',dataRequests:data.length,bytes:data[0].bytes,result:three});
  // Actual page restart; then disable network before reopening the durable
  // signed content session. This proves content offline, not offline HTML boot.
  const origin=await ev('performance.timeOrigin');await pipe.command('Page.reload',{},sessionId,8000);
  for(let i=0;i<150;i++){try{if(await ev('performance.timeOrigin')!==origin)break}catch{}await delay(50)}assert.notEqual(await ev('performance.timeOrigin'),origin);await readiness();
  await pipe.command('Network.enable',{},sessionId,4000);
  await pipe.command('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:-1,uploadThroughput:-1},sessionId,4000);start=requests.length;
  const restored=await ev(`(async()=>{const info=${JSON.stringify(row)},s=await CocosArchivedUpdates.Open(info.trust,{cacheName:'ab6-actual'});const l=await s.Current().LoadSource({id:info.assetId},'source:text',{offline:true}),h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',l.Value)),x=>x.toString(16).padStart(2,'0')).join('');l.Release();if(h!==info.v3Sha||s.Describe().generation!==3)throw Error('offline restore failed');return s.Describe()})()`);
  assert.equal(requests.length,start,'offline restoration made HTTP requests');cases.push({mode:row.mode,name:'offline-idb-restore',dataRequests:0,result:restored});
  await pipe.command('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1},sessionId,4000);
  if(row.mode==='pack-all')await writeFile(out.replace(/\.json$/,'.png'),Buffer.from((await pipe.command('Page.captureScreenshot',{format:'png',fromSurface:true},sessionId,5000)).data,'base64'));
  if(row.restartPersistent){
   await stopChromiumChild(child,exited,pipe);child=null;pipe=null;sessionId=await launch();await readiness();
   await pipe.command('Network.enable',{},sessionId,4000);await pipe.command('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:-1,uploadThroughput:-1},sessionId,4000);start=requests.length;
   const restart=await ev(`(async()=>{globalThis.info=${JSON.stringify(row)};globalThis.s=await CocosArchivedUpdates.Open(info.trust,{cacheName:'ab6-actual'});const l=await s.Current().LoadSource({id:info.assetId},'source:text',{offline:true}),h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',l.Value)),x=>x.toString(16).padStart(2,'0')).join('');l.Release();if(h!==info.v3Sha||s.Describe().generation!==3)throw Error('full process restart lost signed v3');return s.Describe()})()`);
   assert.equal(requests.length,start,'same-profile process restart offline restore made HTTP requests');
   await pipe.command('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1},sessionId,4000);start=requests.length;
   const replayAfterRestart=await ev(`(async()=>{try{await s.Install(location.origin+'/update-2/');throw Error('unexpected success')}catch(e){if(!/replay|previous/.test(String(e)))throw e;return String(e)}})()`);
   assert.equal(dataFrom(start).length,0);cases.push({mode:row.mode,name:'process-restart-offline-and-replay',dataRequests:0,result:{restart,replayAfterRestart}});
  }

 }finally{try{if(child)await stopChromiumChild(child,exited,pipe)}finally{srv.server.closeAllConnections();await new Promise(ok=>srv.server.close(ok));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}}
}
await writeFile(out,JSON.stringify({version:1,browser,scope:'actual signed archive update and offline IndexedDB restore',cases},null,2));console.log(JSON.stringify(cases.map(x=>({mode:x.mode,name:x.name,requests:x.dataRequests,bytes:x.bytes}))));
