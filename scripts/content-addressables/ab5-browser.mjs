// Exact compiled WebGL2 player served through AB4 Build and AB5 Preview entry.
// Compare actual screenshot and network data, not a DOM/mock preview.
import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,isAbsolute} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {serveBuild,verifyBuild} from './ab5-build.mjs';
import {servePlayer} from './ab4-player.mjs';
import pipeModule from '../physics/physics-debug-chromium-pipe.cjs';
import {openGamePage} from '../managed-game/open-game-page.mjs';
import {stopChromiumChild} from '../managed-game/child-shutdown.mjs';
const {ChromiumDebugPipe}=pipeModule;
const [root,out,singlePin]=process.argv.slice(2),chrome=process.env.COCOS_TEST_CHROME;
assert.ok([root,out,chrome].every(x=>x&&isAbsolute(x)));
const summary=singlePin?null:JSON.parse(await readFile(join(root,'report.json')));
const cases=[];let browser;
const digest=b=>createHash('sha256').update(b).digest('hex');
async function render(srv,rows,expectedMode,pkgId){
 const profile=await mkdtemp(join(tmpdir(),'ab5-chromium-'));let child,pipe,exited;
 try{
  child=spawn(chrome,['--headless','--remote-debugging-pipe','--user-data-dir='+profile,'--window-size=640,480','--no-first-run','--disable-background-networking','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',...(process.env.COCOS_CHROMIUM_NO_SANDBOX==='1'?['--no-sandbox']:[]),'about:blank'],{windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
  exited=new Promise(ok=>{child.once('exit',(code,signal)=>ok({code,signal}));child.once('error',()=>ok({code:1}));});pipe=new ChromiumDebugPipe(child.stdio[3],child.stdio[4]);
  const {sessionId}=await openGamePage(pipe,srv.url,{stopRequested:async()=>false,onPhase:()=>{},viewport:{width:640,height:480}});
  browser??=(await pipe.command('Browser.getVersion',{},undefined,4000)).product;
  const ev=async expression=>{const r=await pipe.command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId,8000);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??JSON.stringify(r.exceptionDetails));return r.result?.value;};
  let ready=false;for(let i=0;i<300;i++){const p=await ev('({p:document.body?.dataset.gamePhase,f:document.body?.dataset.gameFailed})');assert.notEqual(p?.f,'true','packed game failed in '+p?.p);if(p?.p==='scene-active'){ready=true;break}await delay(100);}assert.ok(ready,'scene not active');
  await delay(700);const picture=Buffer.from((await pipe.command('Page.captureScreenshot',{format:'png',fromSurface:true},sessionId,5000)).data,'base64');assert.ok(picture.length>1000);
  const bootGets=rows.filter(x=>x.path.endsWith('.data')).length;
  const stats=await ev(`(async()=>{
   const cc=await import('/engine/cc.js'),p=CocosContentPackages.Get(${JSON.stringify(pkgId)}),d=p.Describe(),leases=[],hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
   if(!cc.game.inited||!cc.director.getScene()||!cc.director.getScene().getComponentInChildren(cc.Camera))throw Error('actual Cocos camera not live');
   for(const b of d.catalog.bundles)leases.push(await p.LoadBundle(b.id));
   for(const a of d.catalog.assets){const l=await p.LoadSource({id:a.id},a.type);if(await hash(l.Value)!==a.objectId)throw Error('raw addressable digest');l.Release();if(a.address!==null){const addr=await p.LoadSource({address:a.address},a.type);if(await hash(addr.Value)!==a.objectId)throw Error('address resolution digest');addr.Release();}for(const label of a.labels)if(!p.FindLabel(label).some(row=>row.id===a.id))throw Error('label resolution missing');}
   for(const r of d.receipt.runtime)if(await hash(await p.ReadRuntime(r.path))!==r.objectId)throw Error('runtime object digest');
   for(const l of leases)l.Release();
   return {catalogMode:d.catalog.packingMode,assets:d.catalog.assets.length,runtime:d.receipt.runtime.length,stats:p.Stats(),scene:cc.director.getScene().name}
  })()`);assert.equal(stats.catalogMode,expectedMode);assert.deepEqual(stats.stats.assets,{});
  const data=rows.filter(x=>x.path.endsWith('.data')&&x.method==='GET');assert.equal(rows.filter(r=>/^(scene\.json|effects\.json|effect-settings\.bin|resources\/|sprite\.rgba)/.test(r.path)).length,0);
  return {picture,bootGets,gets:data.length,bytes:data.reduce((n,x)=>n+x.bytes,0),stats};
 }finally{try{if(child)await stopChromiumChild(child,exited,pipe)}finally{srv.server.closeAllConnections();await new Promise(ok=>srv.server.close(ok));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}}
}
const configs=singlePin?[{root,pin:singlePin}]:summary.results.map(x=>({root:join(root,x.mode),pin:x.pin}));
for(const c of configs){
 const v=await verifyBuild(c.root,c.pin),r=v.report,buildRows=[],previewRows=[];
 const a=await render(await servePlayer(join(c.root,'game'),r.playerReceiptSha256,{observe:x=>buildRows.push(x)}),buildRows,r.packingMode,r.packageId);
 const b=await render(await serveBuild(c.root,c.pin,{observe:x=>previewRows.push(x)}),previewRows,r.packingMode,r.packageId);
 assert.deepEqual(a.picture,b.picture,'Build vs Packed Preview screenshot parity');assert.equal(a.gets,r.summary.archives);assert.equal(b.gets,a.gets);assert.equal(b.bytes,a.bytes);assert.equal(a.bytes,r.summary.archiveBytes);
 cases.push({mode:r.packingMode,reportPin:c.pin,playerPin:r.playerReceiptSha256,buildGets:a.gets,previewGets:b.gets,bootGets:a.bootGets,bytes:a.bytes,sameFrame:true,frameSha256:digest(a.picture),stats:b.stats});
 if(r.packingMode==='pack-all'||singlePin)await writeFile(out.replace(/\.json$/,'.png'),b.picture);
}
await writeFile(out,JSON.stringify({version:1,browser,scope:'actual Build and Packed Preview, same verified AB5 player',cases},null,2));console.log(JSON.stringify(cases.map(c=>({mode:c.mode,buildGets:c.buildGets,previewGets:c.previewGets,sameFrame:c.sameFrame}))));
