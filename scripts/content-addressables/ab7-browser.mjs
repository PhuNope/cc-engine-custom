// Real archived production player: cold/warm transport, actual active camera,
// same page leases, persistent cache opt-out and sampled memory separate.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,isAbsolute} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createHash} from 'node:crypto';
import pipeModule from '../physics/physics-debug-chromium-pipe.cjs';
import {openGamePage} from '../managed-game/open-game-page.mjs';
import {stopChromiumChild} from '../managed-game/child-shutdown.mjs';
import {sampleMemory,memoryEvidence} from '../managed-game/size-memory.mjs';
import {serveProduction} from './ab7-package.mjs';
const {ChromiumDebugPipe}=pipeModule,[root,out]=process.argv.slice(2),chrome=process.env.COCOS_TEST_CHROME;
assert.ok([root,out,chrome].every(x=>x&&isAbsolute(x)));
const report=JSON.parse(await readFile(join(root,'report.json'))),results=[];let browser;
for(const row of report.cases){
 const requests=[],srv=await serveProduction(join(root,row.name+'-production'),row.productionPin,row.signerPin,{observe:x=>requests.push(x)}),profile=await mkdtemp(join(tmpdir(),'ab7-chromium-'));
 let child,pipe,exited;
 try{
  child=spawn(chrome,['--headless','--remote-debugging-pipe','--user-data-dir='+profile,'--window-size=640,480','--no-first-run','--disable-background-networking','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',...(process.env.COCOS_CHROMIUM_NO_SANDBOX==='1'?['--no-sandbox']:[]),'about:blank'],{windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
  exited=new Promise(ok=>{child.once('exit',(code,signal)=>ok({code,signal}));child.once('error',()=>ok({code:1}));});pipe=new ChromiumDebugPipe(child.stdio[3],child.stdio[4]);
  const start=performance.now(),{sessionId}=await openGamePage(pipe,srv.url,{stopRequested:async()=>false,onPhase:()=>{},viewport:{width:640,height:480}});
  browser??=(await pipe.command('Browser.getVersion',{},undefined,4000)).product;
  await pipe.command('Performance.enable',{},sessionId,4000);const samples=[];
  const ev=async expression=>{const r=await pipe.command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId,8000);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??JSON.stringify(r.exceptionDetails));return r.result?.value;};
  const ready=async(oldOrigin=null)=>{for(let i=0;i<300;i++){const p=await ev('({p:document.body?.dataset.gamePhase,f:document.body?.dataset.gameFailed})');assert.notEqual(p?.f,'true','packed game failed '+p?.p);if(p?.p==='scene-active'&&(oldOrigin===null||await ev('performance.timeOrigin')!==oldOrigin))return;await delay(100);}throw Error('AB7 scene not ready');};
  const bodyRows=(from)=>requests.slice(from).filter(x=>x.method==='GET'&&x.status===200&&x.path.endsWith('.data'));
  const sum=rows=>rows.reduce((n,x)=>n+x.bytes,0);
  await ready();const bootMs=performance.now()-start,bootRows=bodyRows(0);await delay(500);
  const pic=Buffer.from((await pipe.command('Page.captureScreenshot',{format:'png',fromSurface:true},sessionId,5000)).data,'base64');assert.ok(pic.length>1000);
  const sample=async()=>{const result=await ev('CocosAddressableProfiler.Sample()');samples.push(await sampleMemory(pipe,sessionId));return result;};
  const boot=await sample();assert.equal(boot.persistData,row.persist);assert.equal(boot.package.transport.cacheErrors,0);
  async function touchAll(){
   return ev(`(async()=>{const cc=await import('/engine/cc.js'),p=CocosContentPackages.Get(${JSON.stringify(row.packageId)}),d=p.Describe(),before=p.Stats(),leases=[];if(!cc.game.inited||!cc.director.getScene()?.getComponentInChildren(cc.Camera))throw Error('no native camera');
   for(const b of d.catalog.bundles)leases.push(await p.LoadBundle(b.id));for(const a of d.catalog.assets){const l=await p.LoadSource({id:a.id},a.type);l.Release();}
   const held=await CocosAddressableProfiler.Sample();for(const l of leases)l.Release();const after=p.Stats();if(JSON.stringify(before.bundles)!==JSON.stringify(after.bundles)||JSON.stringify(before.assets)!==JSON.stringify(after.assets))throw Error('lease leak');return held;})()`);
  }
  const held=await touchAll(),cold=bodyRows(0),coldSample=await sample();
  assert.equal(cold.length,row.totals.archives);assert.equal(sum(cold),row.totals.archiveBytes);assert.equal(coldSample.package.pending,0);assert.deepEqual(coldSample.package.assets,{});
  if(row.persist){assert.ok(coldSample.cache?.entries>0&&coldSample.cache?.bytes>=row.totals.archiveBytes,'no actual IndexedDB cache');}
  else{assert.equal(coldSample.cache,null);const dbs=await ev('indexedDB.databases()');assert.ok(dbs.every(x=>!x.name?.startsWith("cocos-ab")),'persistent database created despite opt-out');const denied=await ev('(async()=>{try{await CocosArchivedUpdates.Open({});return false}catch(e){return /requires persistent IndexedDB/.test(String(e))}})()');assert.ok(denied);}
  const mark=requests.length,oldOrigin=await ev('performance.timeOrigin');await pipe.command('Page.reload',{ignoreCache:true},sessionId,8000);await delay(200);await ready(oldOrigin);await touchAll();const warm=bodyRows(mark),warmSample=await sample();
  assert.equal(warm.length,row.persist?0:row.totals.archives);assert.equal(sum(warm),row.persist?0:row.totals.archiveBytes);
  const memory=memoryEvidence(row.playerPin,browser,samples);assert.ok(memory.jsHeapPeakSampledBytes!==null||memory.residentPeakSampledBytes!==null,'AB7 actual memory sample unavailable');
  const payload={name:row.name,mode:row.mode,persist:row.persist,productionPin:row.productionPin,bootMs,bootGets:bootRows.length,bootBytes:sum(bootRows),coldGets:cold.length,coldBytes:sum(cold),warmGets:warm.length,warmBytes:sum(warm),cache:coldSample.cache,leases:{boot:boot.package.bundles,held:held.package.bundles,after:coldSample.package.bundles,assets:coldSample.package.assets},memory,frameSha256:createHash('sha256').update(pic).digest('hex')};results.push(payload);
  if(row.name==='pack-all')await writeFile(out.replace(/\.json$/,'.png'),pic);
 }finally{try{if(child)await stopChromiumChild(child,exited,pipe)}finally{srv.server.closeAllConnections();await new Promise(ok=>srv.server.close(ok));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}}
}
assert.equal(new Set(results.map(x=>x.frameSha256)).size,1,'packing/persistence changed rendered frame');
await writeFile(out,JSON.stringify({version:1,browser,sourceReceiptSha256:report.sourceReceiptSha256,results},null,2));console.log(JSON.stringify(results.map(x=>({name:x.name,cold:x.coldGets,warm:x.warmGets,bytes:x.coldBytes,bootMs:x.bootMs}))));
