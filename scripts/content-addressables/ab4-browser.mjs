import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,isAbsolute} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {servePlayer} from './ab4-player.mjs';
import {serveExport} from '../managed-game/export-server.mjs';
import pipeModule from '../physics/physics-debug-chromium-pipe.cjs';
import {openGamePage} from '../managed-game/open-game-page.mjs';
import {stopChromiumChild} from '../managed-game/child-shutdown.mjs';
const {ChromiumDebugPipe}=pipeModule;
const [source,root,out]=process.argv.slice(2),chrome=process.env.COCOS_TEST_CHROME;
assert.ok([source,root,out,chrome].every(x=>x&&isAbsolute(x)));
const report=JSON.parse(await readFile(join(root,'report.json'))),profile=await mkdtemp(join(tmpdir(),'ab4-browser-'));
const cases=[];let child,pipe,exited,shot,browser;
const digest=b=>createHash('sha256').update(b).digest('hex');
const close=async srv=>{srv.server.closeAllConnections();await new Promise(ok=>srv.server.close(ok));};
try {
 async function resetBrowser(){
    if(child){await stopChromiumChild(child,exited,pipe);child=undefined;}
    const user=await mkdtemp(join(profile,'mode-'));
    child=spawn(chrome,['--headless','--remote-debugging-pipe','--user-data-dir='+user,'--window-size=640,480','--no-first-run','--disable-background-networking','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',...(process.env.COCOS_CHROMIUM_NO_SANDBOX==='1'?['--no-sandbox']:[]),'about:blank'],{windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
    exited=new Promise(ok=>{child.once('exit',(code,signal)=>ok({code,signal}));child.once('error',()=>ok({code:1}));});pipe=new ChromiumDebugPipe(child.stdio[3],child.stdio[4]);
 }
 async function page(srv,expectFailure=false){
  await resetBrowser();
  const {sessionId}=await openGamePage(pipe,srv.url,{stopRequested:async()=>false,onPhase:()=>{},viewport:{width:640,height:480}});
  browser??=(await pipe.command('Browser.getVersion',{},undefined,4000)).product;
  const ev=async expression=>{const r=await pipe.command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId,8000);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??JSON.stringify(r.exceptionDetails));return r.result?.value;};
  for(let i=0;i<300;i++){let st=await ev('({p:document.body?.dataset.gamePhase,f:document.body?.dataset.gameFailed})');if(st?.f==='true'){assert.ok(expectFailure,'player failed in '+st.p);return {ev,sessionId,failed:st.p};}if(st?.p==='scene-active'){assert.ok(!expectFailure,'corrupt archive activated');await delay(800);return {ev,sessionId};}await delay(100);}
  throw Error('AB4 game did not reach expected state');
 }
 const cap=async sessionId=>Buffer.from((await pipe.command('Page.captureScreenshot',{format:'png',fromSurface:true},sessionId,5000)).data,'base64');
 // Render unmodified prior sealed build as independent baseline.
 const loose=await serveExport(source,report.sourceReceiptSha256);
 let baseline;
 try{const p=await page(loose);baseline=await cap(p.sessionId);await writeFile(out.replace(/\.json$/,'-baseline.png'),baseline);}finally{await close(loose)}
 for(const r of report.results){
  const requests=[],srv=await servePlayer(join(root,r.mode),r.playerPin,{observe:x=>requests.push(x)});
  try{
   const p=await page(srv),image=await cap(p.sessionId);
   // Identical scene, view, engine and frame output to actual loose build.
   assert.ok(image.length>1000,'empty frame');assert.deepEqual(image,baseline,'archived framebuffer differs from loose baseline');
   const initialData=requests.filter(x=>x.path?.endsWith('.data')&&x.method==='GET');
   assert.equal(initialData.length,1,'only boot content archive');assert.ok(initialData.every(x=>x.status===200));
   const result=await p.ev(`(async()=>{
    const cc=await import('/engine/cc.js'),p=CocosContentPackages.Get('ab2-fixture');
    const scene=cc.director.getScene(),sceneName=scene.name,cam=scene.getComponentInChildren(cc.Camera);
    if(!scene||!cam||!cc.game.inited)throw Error('native camera scene not active');
    const fail=async (f,re)=>{try{const x=await f();x?.Release?.();throw Error('unexpected success')}catch(e){if(!re.test(String(e)))throw e;return String(e);}};
    await fail(()=>p.LoadAsset({address:'ab4/prefab'},'cc.SceneAsset'),/type/);
    await fail(()=>p.LoadScene({address:'absent'}),/unknown/);
    const cancel=new AbortController();cancel.abort();await fail(()=>p.LoadAsset({address:'ab4/prefab'},'cc.Prefab',{signal:cancel.signal}),/cancel/i);
    const [a,b]=await Promise.all([p.LoadAsset({address:'ab4/level-config'},'cc.JsonAsset'),p.LoadAsset({address:'ab4/ui-config'},'cc.JsonAsset')]);
    const shared=await p.LoadAsset({address:'ab4/shared'},'cc.JsonAsset');
    if(a.Value.json.shared!==shared.Value||b.Value.json.shared!==shared.Value||shared.Value.json.score!==42)throw Error('real native dependencies did not resolve shared UUID identity');
    const before=p.Stats();
    a.Release();if(!cc.isValid(shared.Value)||shared.Value.json.score!==42)throw Error('released shared dependency too early');
    b.Release();shared.Release();
    const x=await p.Instantiate({address:'ab4/prefab'}),y=await p.Instantiate({address:'ab4/prefab'});
    if(!(x.Value instanceof cc.Node)||x.Value===y.Value||x.Value.parent||y.Value.parent)throw Error('native prefab clone identity');
    x.Value.setPosition(123,4,5);if(y.Value.position.x===123)throw Error('prefab clones aliased');x.Release();y.Release();
    const tex=await p.LoadAsset({address:'ab4/texture'},'cc.Texture2D'),mat=await p.LoadAsset({address:'ab4/material'},'cc.Material');
    if(!(tex.Value instanceof cc.Texture2D)||tex.Value.width!==2||tex.Value.height!==2||!tex.Value.getGFXTexture()||!(mat.Value instanceof cc.Material)||!mat.Value.passes.length)throw Error('native imported GPU resource unavailable');
    const sf=new cc.SpriteFrame();sf.texture=tex.Value;if(sf.texture!==tex.Value)throw Error('native sprite frame texture binding');sf.destroy();tex.Release();mat.Release();
    const prior=cam.node.position.clone();cam.node.setPosition(prior.x+2,prior.y,prior.z);const moved=cam.node.position.x!==prior.x;cam.node.setPosition(prior);
    const l=await p.LoadScene({address:'ab4/scene'});if(!(l.Value instanceof cc.SceneAsset)||cc.director.getScene()!==scene||l.Value.scene===scene)throw Error('scene load unexpectedly activated');
    if(p.ActivateScene(l)!==l.Value.scene||cc.director.getScene()!==l.Value.scene)throw Error('explicit native scene activation failed');
    let guarded=false;try{l.Release()}catch(e){guarded=/active scene/.test(String(e));}if(!guarded||l.IsReleased)throw Error('release active scene was not guarded');
    const next=new cc.Scene('AB4 detached transition');cc.director.runSceneImmediate(next);l.Release();
    const after=p.Stats();if(Object.keys(after.assets).length||after.bundles.main!==1||after.nativeAssets!==0)throw Error('asset lease leak '+JSON.stringify(after));
    if(!moved)throw Error('camera interaction unavailable');return {scene:sceneName,api:cc.director.root.device.gfxAPI,before,after,labels:p.FindLabel('ab4-demo').length,prefabs:2,shared:true,gpuTexture:true,material:true,moved};
   })()`);
   const data=requests.filter(x=>x.path?.endsWith('.data')&&x.method==='GET');
   assert.equal(data.length,r.archives,'once per used physical archive');assert.equal(data.reduce((n,x)=>n+x.bytes,0),r.archiveBytes);
   assert.equal(requests.filter(x=>/^(?:scene\.json|effects\.json|effect-settings\.bin|sprite\.rgba|resources\/|content\/native-import\/)/.test(x.path)).length,0,'no loose/import asset requests');
   assert.ok(result.shared&&result.prefabs===2&&result.moved);
   cases.push({mode:r.mode,initialDataRequests:initialData.length,dataRequests:data.length,dataBytes:data.reduce((n,x)=>n+x.bytes,0),frameSha256:digest(image),samePngAsBaseline:image.equals(baseline),result,requests});
   if(r.mode==='pack-all'){shot=image;await writeFile(out.replace(/\.json$/,'.png'),shot);}
  }finally{await close(srv);}
 }
 const r=report.results.find(x=>x.mode==='pack-all'),requests=[],bad=await servePlayer(join(root,r.mode),r.playerPin,{observe:x=>requests.push(x),fault:(_p,b)=>{b[b.length-1]^=1;return b;}});
 try{const failed=await page(bad,true);assert.notEqual(failed.failed,'scene-active');assert.equal(requests.filter(x=>x.path?.endsWith('.data')).length,1);cases.push({mode:'tamper',failed:failed.failed,requests});}finally{await close(bad)}
 const evidence={version:1,scope:'actual-sealed-WebGL2-archived-managed-game-and-native-asset-manager',browser,sourceReceiptSha256:report.sourceReceiptSha256,baselineSha256:digest(baseline),cases};
 await writeFile(out,JSON.stringify(evidence,null,2));console.log('AB4 real Chromium '+JSON.stringify(cases.map(c=>({mode:c.mode,dataRequests:c.dataRequests,samePngAsBaseline:c.samePngAsBaseline,failed:c.failed}))));
} finally {try{if(child)await stopChromiumChild(child,exited,pipe);}finally{await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}}
