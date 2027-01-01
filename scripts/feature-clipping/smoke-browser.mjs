import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {writeFile} from 'node:fs/promises';
import {join,isAbsolute} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import png from 'pngjs';
import {checks} from './smoke-matrix.mjs';
import {hash} from './physical-selection.mjs';
import {serveExport} from '../managed-game/export-server.mjs';
import {openGamePage} from '../managed-game/open-game-page.mjs';
import {stopChromiumChild} from '../managed-game/child-shutdown.mjs';
import pipeModule from '../physics/physics-debug-chromium-pipe.cjs';
const {PNG}=png,{ChromiumDebugPipe}=pipeModule;
export async function probe(out,root,physical,ids){
 const chrome=process.env.COCOS_TEST_CHROME;assert.ok(chrome&&isAbsolute(chrome),'Actual Chrome required');
 const {server,url,receiptSha256}=await serveExport(out);
 let child,exited,pipe;let stderr='';
 try{
  child=spawn(chrome,['--headless','--remote-debugging-pipe','--user-data-dir='+join(root,'browser'),'--no-first-run','--disable-background-networking','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',...(process.env.COCOS_CHROMIUM_NO_SANDBOX==='1'?['--no-sandbox']:[]),'about:blank'],{stdio:['ignore','ignore','pipe','pipe','pipe']});
  child.stderr.on('data',b=>{stderr=(stderr+b).slice(-4000);});
  exited=new Promise(ok=>{child.once('exit',(code,signal)=>ok({code,signal}));child.once('error',()=>ok({code:1}));});
  pipe=new ChromiumDebugPipe(child.stdio[3],child.stdio[4]);const {sessionId,deadline}=await openGamePage(pipe,url,{stopRequested:async()=>false,onPhase:()=>{},viewport:{width:640,height:480}});
  const evaluate=async expression=>{const r=await pipe.command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId,8000);assert.ok(!r.exceptionDetails,JSON.stringify(r.exceptionDetails));return r.result?.value;};
  const run=source=>evaluate('(async()=>{const cc=await import("/engine/cc.js"),d=cc.director;'+source+'})()');
  const read=()=>run('return {phase:document.body.dataset.gamePhase,failed:document.body.dataset.gameFailed,frames:d.getTotalFrames(),particles:d.getSystem("managed-editor-particles-v1")?.snapshot(),texts:d.getSystem("managed-editor-text-v1")?.snapshot(),input:d.getSystem("managed-editor-systems-v1")?.snapshot()}');
  let phase;while(performance.now()<deadline){phase=await evaluate('({phase:document.body?.dataset.gamePhase,failed:document.body?.dataset.gameFailed})');assert.notEqual(phase.failed,'true',JSON.stringify(phase));if(phase.phase==='scene-active')break;await delay(100);}
  assert.equal(phase?.phase,'scene-active');
  let info;while(performance.now()<deadline){info=await read();assert.notEqual(info.failed,'true',JSON.stringify(info));if(info.particles?.[0]?.steps>=2)break;await delay(100);}
  assert.equal(info?.phase,'scene-active');assert.ok(info.particles[0].alive>0&&info.particles[0].steps>1);assert.equal(info.texts.find(x=>x.target===ids.label).value,'FC7 • Xin chào');
  const snapshot=await pipe.command('Page.captureScreenshot',{format:'png',fromSurface:true},sessionId,8000);
  const screen=Buffer.from(snapshot.data,'base64'),{data,width,height}=PNG.sync.read(screen);if(process.env.COCOS_FC7_DIAGNOSTIC)await writeFile(process.env.COCOS_FC7_DIAGNOSTIC,screen);
  const counts={mesh:0,particles:0,text:0,clear:0};for(let i=0;i<data.length;i+=4){const [r,g,b]=data.subarray(i,i+3);if(r>160&&g<90&&b<90)counts.mesh++;if(g>160&&r<90&&b<150)counts.particles++;if(r>200&&g>200&&b>200)counts.text++;if(Math.abs(r-83)<=2&&Math.abs(g-101)<=2&&Math.abs(b-149)<=2)counts.clear++;}
  assert.ok(counts.mesh>100&&counts.particles>100&&counts.text>40&&counts.clear>1000,JSON.stringify(counts));
  assert.ok((await read()).frames>0);
  const core=await run('const cam=d.getScene().getComponentInChildren(cc.Camera);const mesh=d.getScene().getChildByName("FC7 Mesh")?.getComponent(cc.MeshRenderer);const cls=cc.js.getClassByName("cc.AudioSource");const name=["Audio","Source"].join("");return {actual:Object.keys(cc).sort(),gpu:d.root.device.gfxAPI===cc.gfx.API.WEBGL2,cam:!!cam,mesh:!!mesh?.mesh,audio:typeof cc[name]==="function"&&cls===cc[name],rigid:!!cc.js.getClassByName("cc.RigidBody"),debug:typeof globalThis.__managedDebug!=="undefined",legacy:d.root.pipeline?.constructor?.name??""}');
  assert.deepEqual(core.actual,physical.publicExports);assert.ok(core.gpu&&core.cam&&core.mesh&&core.audio);assert.equal(core.rigid,false);assert.equal(core.debug,false);
  assert.ok(physical.omittedCompilerFeatures.includes('legacy-pipeline'));assert.equal(physical.flags.DEBUG,false);
  // Native browser module linking must reject a missing named export, not just absence from a JS object.
  const negative=await run('let linkage="",missing="";const blob=URL.createObjectURL(new Blob(["import { RigidBody } from "+JSON.stringify(location.origin+"/engine/cc.js")+"; export default RigidBody;"],{type:"text/javascript"}));try{await import(blob)}catch(e){linkage=e.name+":"+e.message}finally{URL.revokeObjectURL(blob)}try{cc.deserialize([{__type__:"cc.RigidBody"}],new cc.Details(),{reportMissingClass:n=>{throw Error("excluded-class:"+n)}})}catch(e){missing=e.message}return {linkage,missing}');
  assert.match(negative.linkage,/SyntaxError:.*(?:export named|exported).*RigidBody/i);assert.match(negative.missing,/excluded-class:cc.RigidBody/);
  await run('d.getSystem("managed-editor-systems-v1").capture();document.getElementById("GameCanvas").focus();return true');
  await pipe.command('Input.dispatchKeyEvent',{type:'keyDown',key:'w',code:'KeyW',windowsVirtualKeyCode:87},sessionId,8000);
  await delay(100);let down=await read();assert.equal(down.input.actions[0].strength,1);
  await pipe.command('Input.dispatchKeyEvent',{type:'keyUp',key:'w',code:'KeyW',windowsVirtualKeyCode:87},sessionId,8000);
  await delay(100);let up=await read();assert.equal(up.input.actions[0].strength,0);assert.ok(up.input.actions[0].presses>=1&&up.input.actions[0].releases>=1);
  // Actual hidden input and Chromium IME composition/commit, not manual JS mutation of text state.
  await run('const s=d.getSystem("managed-editor-text-v1");s.focusControl('+JSON.stringify(ids.input)+',{});return s.canReceive()');
  await pipe.command('Input.imeSetComposition',{text:'Vi',selectionStart:2,selectionEnd:2},sessionId,8000);await delay(100);
  let composing=(await read()).texts.find(x=>x.target===ids.input);assert.equal(composing.composing,true);assert.equal(composing.value,'');
  await pipe.command('Input.insertText',{text:'Việt Nam'},sessionId,8000);await delay(150);
  const final=await read(),field=final.texts.find(x=>x.target===ids.input);assert.equal(field.value,'Việt Nam');assert.equal(field.composing,false);assert.ok(final.particles[0].steps>info.particles[0].steps);
  const browser=(await pipe.command('Browser.getVersion',{},undefined,8000)).product;
  return {evidence:{version:1,target:'web-webgl2',mode:'release',receiptSha256,engineSha256:physical.engineFile.sha256,compilerSourceSha256:physical.compilerSourceSha256,screenshotSha256:hash(screen),browser,passed:checks.slice(0,6).map(([id])=>id),pixels:{width,height,...counts},particleSteps:[info.particles[0].steps,final.particles[0].steps],text:field.value,input:up.input.actions[0],negative,renderer:core.legacy},screen};
 }catch(e){throw Error('FC7 actual browser: '+e.message+'\n'+stderr,{cause:e});}
 finally{try{if(child)await stopChromiumChild(child,exited,pipe);}finally{server.closeAllConnections();await new Promise(ok=>server.close(ok));}}
}
