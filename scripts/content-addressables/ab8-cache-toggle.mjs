// Actual cache setting switch on the SAME loopback origin/profile. Serve
// only two independently verified AB7 production snapshots; no user DB access.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,isAbsolute} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {verifyProduction} from './ab7-package.mjs';
import {verifyPlayer} from './ab4-player.mjs';
import {verifyBuild} from './ab5-build.mjs';
import pipeModule from '../physics/physics-debug-chromium-pipe.cjs';
import {openGamePage} from '../managed-game/open-game-page.mjs';
import {stopChromiumChild} from '../managed-game/child-shutdown.mjs';
const {ChromiumDebugPipe}=pipeModule,[root,out]=process.argv.slice(2),chrome=process.env.COCOS_TEST_CHROME;
assert.ok([root,out,chrome].every(x=>x&&isAbsolute(x)));const r=JSON.parse(await readFile(join(root,'report.json')));
const modes={};
for(const name of ['pack-all','pack-all-ram']){
 const row=r.cases.find(x=>x.name===name),dir=join(root,name+'-production'),p=await verifyProduction(dir,row.productionPin,row.signerPin),player=await verifyPlayer(join(dir,'player/game'),p.manifest.playerReceiptSha256);
 const b=await verifyBuild(join(dir,'player'),p.manifest.buildReportSha256);modes[name]={row,player,archives:b.report.archives,cfg:JSON.parse(player.files.get('config.json'))};
}
assert.deepEqual(modes['pack-all'].archives,modes['pack-all-ram'].archives,'toggle must preserve exact physical archive bytes/pins');
let active='pack-all';const requests=[],server=createServer((req,res)=>{
 const path=req.url==='/'?'index.html':req.url?.slice(1),bytes=modes[active].player.files.get(path),ok=req.method==='GET'&&req.headers.host==='127.0.0.1:'+server.address().port&&bytes!==undefined&&!req.headers.range;
 const body=ok?bytes:Buffer.alloc(0),type=/\.(js|mjs)$/.test(path??'')?'text/javascript':path==='index.html'?'text/html':path?.endsWith('.json')?'application/json':'application/octet-stream';
 res.writeHead(ok?200:404,{'Content-Type':type,'Content-Length':body.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(body);res.once('finish',()=>requests.push({mode:active,path,status:ok?200:404,bytes:body.length}));
});
await new Promise((ok,bad)=>{server.once('error',bad);server.listen(0,'127.0.0.1',ok);});const url='http://127.0.0.1:'+server.address().port+'/',profile=await mkdtemp(join(tmpdir(),'ab8-cache-toggle-'));let child,pipe,exited;
try{
 child=spawn(chrome,['--headless','--remote-debugging-pipe','--user-data-dir='+profile,'--window-size=640,480','--no-first-run','--disable-background-networking','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',...(process.env.COCOS_CHROMIUM_NO_SANDBOX==='1'?['--no-sandbox']:[]),'about:blank'],{windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});exited=new Promise(ok=>{child.once('exit',(code,signal)=>ok({code,signal}));child.once('error',()=>ok({code:1}));});pipe=new ChromiumDebugPipe(child.stdio[3],child.stdio[4]);
 const {sessionId}=await openGamePage(pipe,url,{stopRequested:async()=>false,onPhase:()=>{},viewport:{width:640,height:480}});
 const ev=async expression=>{const r=await pipe.command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId,8000);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??JSON.stringify(r.exceptionDetails));return r.result?.value;};
 const ready=async(old=null)=>{for(let i=0;i<300;i++){let p;try{p=await ev('({p:document.body?.dataset.gamePhase,f:document.body?.dataset.gameFailed,o:performance.timeOrigin})');}catch{await delay(100);continue;}if(p.o!==old){assert.notEqual(p.f,'true');if(p.p==='scene-active')return;}await delay(100);}throw Error('AB8 toggle readiness timeout');};
 const report=async()=>{const stats=await ev('CocosAddressableProfiler.Sample()'),dbs=await ev('(async()=> (await indexedDB.databases()).map(x=>x.name).sort())()');return{persist:stats.persistData,cache:stats.cache,databases:dbs};};
 const reload=async(mode)=>{const mark=requests.length,origin=await ev('performance.timeOrigin');active=mode;await pipe.command('Page.reload',{},sessionId,8000);await ready(origin);return requests.slice(mark).filter(x=>x.path.endsWith('.data')&&x.status===200).length;};
 await ready();const cold=requests.filter(x=>x.path.endsWith('.data')&&x.status===200).length,on=await report();assert.equal(cold,1);assert.equal(on.persist,true);assert.ok(on.cache?.entries>=2&&on.databases.length>0);
 const offGets=await reload('pack-all-ram'),off=await report();assert.equal(offGets,1);assert.equal(off.persist,false);assert.equal(off.cache,null);assert.deepEqual(off.databases,on.databases,'switch off unexpectedly created/deleted DB');
 const disabled=await ev('(async()=>{try{await CocosArchivedUpdates.Open({});return false}catch(e){return /requires persistent IndexedDB/.test(String(e))}})()');assert.equal(disabled,true);
 const onAgainGets=await reload('pack-all'),onAgain=await report();assert.equal(onAgainGets,0);assert.equal(onAgain.persist,true);assert.equal(onAgain.cache.bytes,on.cache.bytes);assert.deepEqual(onAgain.databases,on.databases);
 const result={version:1,scope:'actual verified production snapshots on same origin and browser profile',persistentReceiptPin:modes['pack-all'].cfg.ab4.receiptSha256,ramReceiptPin:modes['pack-all-ram'].cfg.ab4.receiptSha256,physicalArchives:modes['pack-all'].archives,coldGets:cold,offGets,onAgainGets,durableCachePreserved:true,on,off,onAgain};await writeFile(out,JSON.stringify(result,null,2));console.log(JSON.stringify({cold,offGets,onAgainGets,durableCachePreserved:true}));
}finally{try{if(child)await stopChromiumChild(child,exited,pipe)}finally{server.closeAllConnections();await new Promise(ok=>server.close(ok));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}}
