// Actual migrated archive player: nonempty boot/lazy/shared, address and
// label resolution, exact retained-source content, cold/warm and memory.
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
import {serveMigration} from './ab8-migrate.mjs';
const {ChromiumDebugPipe}=pipeModule,[root,out]=process.argv.slice(2),chrome=process.env.COCOS_TEST_CHROME;
assert.ok([root,out,chrome].every(x=>x&&isAbsolute(x)));const report=JSON.parse(await readFile(join(root,'report.json'))),results=[];let browser;
for(const row of report.results){
 const requests=[],srv=await serveMigration(join(root,row.mode+'-migration'),row.migrationPin,{observe:r=>requests.push(r)}),profile=await mkdtemp(join(tmpdir(),'ab8-browser-'));let child,pipe,exited;
 try{
  child=spawn(chrome,['--headless','--remote-debugging-pipe','--user-data-dir='+profile,'--window-size=640,480','--no-first-run','--disable-background-networking','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',...(process.env.COCOS_CHROMIUM_NO_SANDBOX==='1'?['--no-sandbox']:[]),'about:blank'],{windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});exited=new Promise(ok=>{child.once('exit',(code,signal)=>ok({code,signal}));child.once('error',()=>ok({code:1}));});pipe=new ChromiumDebugPipe(child.stdio[3],child.stdio[4]);
  const start=performance.now(),{sessionId}=await openGamePage(pipe,srv.url,{stopRequested:async()=>false,onPhase:()=>{},viewport:{width:640,height:480}});
  browser??=(await pipe.command('Browser.getVersion',{},undefined,4000)).product;await pipe.command('Performance.enable',{},sessionId,4000);
  const ev=async expression=>{const r=await pipe.command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId,8000);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??JSON.stringify(r.exceptionDetails));return r.result?.value;};
  const ready=async(old=null)=>{for(let i=0;i<300;i++){let p;try{p=await ev('({p:document.body?.dataset.gamePhase,f:document.body?.dataset.gameFailed,o:performance.timeOrigin})');}catch{await delay(100);continue;}if(p.o!==old){assert.notEqual(p.f,'true','AB8 game failed');if(p.p==='scene-active')return;}await delay(100);}throw Error('AB8 readiness timeout');};
  const data=(mark=0)=>requests.slice(mark).filter(r=>r.method==='GET'&&r.status===200&&r.path.endsWith('.data')),sum=rs=>rs.reduce((n,x)=>n+x.bytes,0),archive=path=>path.split('/').at(-1).replace(/\.data$/,'');
  await ready();const bootMs=performance.now()-start,boot=data(),samples=[await sampleMemory(pipe,sessionId)];assert.equal(sum(boot),row.totals.bootArchiveBytes);assert.deepEqual([...new Set(boot.map(r=>archive(r.path)))].sort(),row.bootArchiveIds);
  const picture=Buffer.from((await pipe.command('Page.captureScreenshot',{format:'png',fromSurface:true},sessionId,5000)).data,'base64');assert.ok(picture.length>1000);
  const pkgExpr=JSON.stringify(row.packageId),touch=async()=>ev(`(async()=>{const cc=await import('/engine/cc.js'),p=CocosContentPackages.Get(${pkgExpr}),initial=p.Stats();if(!cc.game.inited||!cc.director.getScene()?.getComponentInChildren(cc.Camera))throw Error('actual camera missing');
  const h=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
  const [a,b]=await Promise.all([p.LoadSource({address:'ui/shared'},'source:text'),p.LoadSource({address:'levels/shared'},'source:text')]);if(await h(a.Value)!==await h(b.Value)||a.Value===b.Value)throw Error('shared object digest or lease copy');
  const held=p.Stats();a.Release();b.Release();const dlc=await p.LoadSource({address:'dlc/season'},'source:text');if(!p.FindLabel('dlc').some(x=>x.id===${JSON.stringify(row.assetId)})||await h(dlc.Value)!==${JSON.stringify(row.oldSha)})throw Error('DLC address/label');dlc.Release();
  for(const x of p.Describe().catalog.assets){const l=await p.LoadSource({id:x.id},x.type);if(await h(l.Value)!==x.objectId)throw Error('asset hash');l.Release();}
  for(const x of p.Describe().receipt.runtime)if(await h(await p.ReadRuntime(x.path))!==x.objectId)throw Error('runtime hash');
  const after=p.Stats();if(JSON.stringify(initial.bundles)!==JSON.stringify(after.bundles)||JSON.stringify(initial.assets)!==JSON.stringify(after.assets)||after.pending!==0)throw Error('temporary lease leak');return {initial,held,after};})()`);
  const lazyStart=performance.now(),leases=await touch(),cold=data(),lazyMs=performance.now()-lazyStart;samples.push(await sampleMemory(pipe,sessionId));
  assert.equal(cold.length,row.totals.archives);assert.equal(sum(cold),row.totals.archiveBytes);assert.equal(cold.filter(r=>archive(r.path)===row.sharedArchive).length,1,'shared archive fetched twice');
  if(!row.bootArchiveIds.includes(row.dlcArchive))assert.ok(!boot.some(r=>archive(r.path)===row.dlcArchive),'lazy DLC fetched at boot');
  const mark=requests.length,origin=await ev('performance.timeOrigin'),warmStart=performance.now();await pipe.command('Page.reload',{},sessionId,8000);await ready(origin);const warmBootMs=performance.now()-warmStart;await touch();const warm=data(mark);assert.equal(warm.length,0);samples.push(await sampleMemory(pipe,sessionId));
  assert.equal(requests.filter(r=>r.method==='GET'&&/^(scene\.json|effects\.json|effect-settings\.bin|resources\/|sprite\.rgba)/.test(r.path)).length,0,'loose fallback');
  const prof=await ev('CocosAddressableProfiler.Sample()');assert.ok(prof.cache?.entries>0&&prof.cache.bytes>=row.totals.archiveBytes);
  const actual={mode:row.mode,sourceReceiptSha256:report.sourceReceiptSha256,playerPin:row.playerPin,bootMs,bootGets:boot.length,bootBytes:sum(boot),lazyMs,coldGets:cold.length,coldBytes:sum(cold),warmBootMs,warmGets:warm.length,warmBytes:sum(warm),sharedArchiveGets:1,dlcArchive:row.dlcArchive,cache:prof.cache,leases,patchPlannedBytes:row.updates[0].downloadBytes,memory:memoryEvidence(row.playerPin,browser,samples),frameSha256:createHash('sha256').update(picture).digest('hex')};results.push(actual);if(row.mode==='pack-all')await writeFile(out.replace(/\.json$/,'.png'),picture);
 }finally{try{if(child)await stopChromiumChild(child,exited,pipe)}finally{srv.server.closeAllConnections();await new Promise(ok=>srv.server.close(ok));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}}
}
assert.equal(new Set(results.map(r=>r.frameSha256)).size,1,'mode rendered frame mismatch');await writeFile(out,JSON.stringify({version:1,browser,sourceReceiptSha256:report.sourceReceiptSha256,results},null,2));console.log(JSON.stringify(results.map(r=>({mode:r.mode,boot:r.bootGets,bootBytes:r.bootBytes,cold:r.coldGets,coldBytes:r.coldBytes,warm:r.warmGets,patch:r.patchPlannedBytes,bootMs:r.bootMs}))));
