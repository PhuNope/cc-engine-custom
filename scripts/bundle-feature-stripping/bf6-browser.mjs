import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {serveBuild,verifyBuild} from '../content-addressables/ab5-build.mjs';
import {servePlayer} from '../content-addressables/ab4-player.mjs';
import pipeModule from '../physics/physics-debug-chromium-pipe.cjs';
import {openGamePage} from '../managed-game/open-game-page.mjs';
import {stopChromiumChild} from '../managed-game/child-shutdown.mjs';
const {ChromiumDebugPipe}=pipeModule,hash=b=>createHash('sha256').update(b).digest('hex');
export async function qualifyBF6(root,pin,chrome,out){
 const v=await verifyBuild(root,pin),r=v.report;assert.ok(r.bf6);const cases=[];
 for(const kind of ['build','preview']){
  const requests=[],profile=await mkdtemp(join(tmpdir(),'bf6-chrome-'));let child,pipe,exited,srv;
  try{
   srv=kind==='build'?await servePlayer(join(root,'game'),r.playerReceiptSha256,{observe:x=>requests.push(x)}):await serveBuild(root,pin,{observe:x=>requests.push(x)});
   child=spawn(chrome,['--headless','--remote-debugging-pipe','--user-data-dir='+profile,'--window-size=640,480','--no-first-run','--disable-background-networking','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',...(process.env.COCOS_CHROMIUM_NO_SANDBOX==='1'?['--no-sandbox']:[]),'about:blank'],{windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});exited=new Promise(ok=>{child.once('exit',(code,signal)=>ok({code,signal}));child.once('error',()=>ok({code:1}));});pipe=new ChromiumDebugPipe(child.stdio[3],child.stdio[4]);
   const {sessionId}=await openGamePage(pipe,srv.url,{stopRequested:async()=>false,onPhase:()=>{},viewport:{width:640,height:480}});
   const ev=async expression=>{const a=await pipe.command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId,8000);assert.ok(!a.exceptionDetails,a.exceptionDetails?.exception?.description??JSON.stringify(a.exceptionDetails));return a.result.value;};
   let ready=false;for(let i=0;i<400;i++){const p=await ev('({p:document.body?.dataset.gamePhase,f:document.body?.dataset.gameFailed})');assert.notEqual(p?.f,'true','BF6 game failed in '+p?.p);if(p?.p==='scene-active'){ready=true;break}await delay(100);}assert.ok(ready,'BF6 scene inactive');
   await delay(250);const frame=Buffer.from((await pipe.command('Page.captureScreenshot',{format:'png',fromSurface:true},sessionId,5000)).data,'base64');const before=requests.filter(x=>x.path.startsWith('engine/')).length;
   const stats=await ev(`(async()=>{const cc=globalThis.__BF6_CC,p=CocosContentPackages.Get(${JSON.stringify(r.packageId)}),before=p.Stats();if(!cc.game.inited||cc.director.root.device.gfxAPI!==cc.gfx.API.WEBGL2||!cc.director.getScene()?.getComponentInChildren(cc.Camera))throw Error('BF6 real game not live');const cold=!cc.js.getClassByName('cc.AudioSource');const leases=[];for(const b of p.Describe().catalog.bundles)leases.push(await p.LoadBundle(b.id));const after=p.Stats();for(const l of leases)l.Release();return {cold,before,after,release:p.Stats(),audio:!!cc.js.getClassByName('cc.AudioSource'),scene:cc.director.getScene().name,updates:typeof globalThis.CocosArchivedUpdates}})()`);
   assert.equal(stats.updates,'undefined');assert.ok(stats.after.featureAdmission.resident.readyChunks>=stats.before.featureAdmission.resident.readyChunks);assert.equal(requests.some(x=>x.path==='engine/cc.js'),false);
   cases.push({kind,bootEngineRequests:before,totalEngineRequests:requests.filter(x=>x.path.startsWith('engine/')).length,stats,frameSha256:hash(frame),requests});
   if(kind==='preview')await writeFile(join(out,'bf6-preview.png'),frame);
  }finally{try{if(child)await stopChromiumChild(child,exited,pipe)}finally{if(srv){srv.server.closeAllConnections();await new Promise(ok=>srv.server.close(ok));}await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}}
 }
 assert.equal(cases[0].frameSha256,cases[1].frameSha256);assert.equal(cases[0].bootEngineRequests,cases[1].bootEngineRequests);assert.equal(cases[0].totalEngineRequests,cases[1].totalEngineRequests);
 const report={version:1,status:'bf6-packed-player-preview-parity',target:'web-webgl2',bf6:r.bf6,cases,runtimeQualified:true,deviceQualified:false};await writeFile(join(out,'bf6-browser.json'),JSON.stringify(report,null,2));return report;
}
if(process.argv[1]&&process.argv[1].endsWith('bf6-browser.mjs')){const [root,pin,out]=process.argv.slice(2);try{await qualifyBF6(root,pin,process.env.COCOS_TEST_CHROME,out);}catch(e){console.error(e.stack);process.exitCode=1;}}
