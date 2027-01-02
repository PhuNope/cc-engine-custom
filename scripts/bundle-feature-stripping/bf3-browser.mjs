import {createServer} from 'node:http';import {spawn} from 'node:child_process';import {mkdtemp,readFile,rm} from 'node:fs/promises';import {join,isAbsolute} from 'node:path';import {tmpdir} from 'node:os';import assert from 'node:assert/strict';
import {verifyBF3} from './bf3-compiled-build.mjs';import pipeModule from '../physics/physics-debug-chromium-pipe.cjs';import {openGamePage} from '../managed-game/open-game-page.mjs';import {stopChromiumChild} from '../managed-game/child-shutdown.mjs';
const {ChromiumDebugPipe}=pipeModule;
export async function qualifyImports(root,chrome){
 assert.ok(isAbsolute(root)&&isAbsolute(chrome));const manifest=await verifyBF3(root);
 const allowed=new Map(manifest.executableFiles.map(f=>['/'+f.path,f])),requests=[];
 const server=createServer(async(req,res)=>{try{
  if(req.url==='/'||req.url==='/index.html'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><title>BF3 ESM import oracle</title><div id="GameDiv"><div id="Cocos3dGameContainer"><canvas id="GameCanvas" width="640" height="480"></canvas></div></div>');return;}
  const f=allowed.get(req.url);if(!f){res.writeHead(404);res.end();return;}
  const b=await readFile(join(root,f.path));requests.push(f.path);res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store','Content-Length':b.length});res.end(b);
 }catch{res.writeHead(500);res.end();}});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const profile=await mkdtemp(join(tmpdir(),'bf3-chrome-'));let child,pipe,exited;
 try{
  child=spawn(chrome,['--headless','--remote-debugging-pipe','--user-data-dir='+profile,'--no-first-run','--disable-background-networking','--disable-dev-shm-usage',...(process.env.COCOS_CHROMIUM_NO_SANDBOX==='1'?['--no-sandbox']:[]),'about:blank'],{windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
  exited=new Promise(ok=>{child.once('exit',(code,signal)=>ok({code,signal}));child.once('error',()=>ok({code:1}));});pipe=new ChromiumDebugPipe(child.stdio[3],child.stdio[4]);
  const {sessionId}=await openGamePage(pipe,'http://127.0.0.1:'+server.address().port+'/',{stopRequested:async()=>false,onPhase:()=>{}});
  async function evalJS(expression){const r=await pipe.command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId,8000);assert.ok(!r.exceptionDetails,r.exceptionDetails?.exception?.description??JSON.stringify(r.exceptionDetails));return r.result?.value;}
  const boot=manifest.chunks.find(c=>c.id==='boot'),actual=await evalJS('(async()=>{globalThis.BF3Boot=await import('+JSON.stringify('/'+boot.entry)+');return Object.keys(BF3Boot).sort()})()');
  assert.deepEqual(actual,boot.publicExports);assert.ok(['Node','Camera','SceneAsset','SerializableEvent'].every(x=>actual.includes(x)));
  const cold=[...new Set(requests)].sort();assert.deepEqual(cold,[...manifest.startupFiles].sort());const potential=new Set(manifest.startupPotentialFiles);assert.ok(cold.every(x=>potential.has(x)));
  const checks=[];
  for(const c of manifest.chunks.filter(c=>c.id!=='boot')){
   const before=requests.length;const names=await evalJS('(async()=>Object.keys(await import('+JSON.stringify('/'+c.entry)+')).sort())()');
   assert.deepEqual(names,c.publicExports);const late=[...new Set(requests.slice(before))].sort();assert.ok(late.every(p=>c.files.includes(p)));checks.push({id:c.id,features:c.features,publicExports:names,requests:late});
  }
  const again=requests.length;await evalJS('import('+JSON.stringify('/'+boot.entry)+').then(m=>m===BF3Boot)');assert.equal(requests.length,again);
  return {status:'esm-import-qualified',startupRequests:cold,late:checks,requestCount:requests.length,bootPublicExports:actual,gameInitialized:false,runtimeAdmission:false};
 }finally{if(child&&exited)await stopChromiumChild(child,exited,pipe).catch(()=>{child.kill()});server.closeAllConnections();await new Promise(ok=>server.close(ok));await rm(profile,{recursive:true,force:true});}
}
