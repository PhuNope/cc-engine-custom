// Actual existing GD15/FC6/FC8 Camera fixture, not a new .data player.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,isAbsolute,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {createHash} from 'node:crypto';
import png from 'pngjs';
import pipeModule from '../physics/physics-debug-chromium-pipe.cjs';
import {openGamePage} from '../managed-game/open-game-page.mjs';
import {stopChromiumChild} from '../managed-game/child-shutdown.mjs';
import {serveExport} from '../managed-game/export-server.mjs';
import {classify,auditArchive} from './ab0-source-audit.mjs';
const {ChromiumDebugPipe}=pipeModule,{PNG}=png;
const sha=b=>createHash('sha256').update(b).digest('hex');
const [root,out]=process.argv.slice(2);assert.ok(root&&out&&isAbsolute(root)&&isAbsolute(out)&&out.endsWith('.json'));
const chrome=process.env.COCOS_TEST_CHROME;assert.ok(chrome&&isAbsolute(chrome));
const pin=sha(await readFile(join(root,'export-receipt.json'))),inventory=await auditArchive(root,pin);
assert.deepEqual(inventory.unclassified,[],'baseline inventory contains unknown files');
const {server,url,receipt}=await serveExport(root,pin);assert.equal(receipt.preset.mode,'Release');
const requests=[];let run='cold',overflow=false,started=0,child,exited,pipe;
server.prependListener('request',(req,res)=>{
 const phase=run;if(++started>512){overflow=true;return;}
 // export-server writes headers directly with writeHead, not setHeader;
 // getHeader alone returns undefined for those committed response fields.
 const head=res.writeHead;let committed={};
 res.writeHead=function(status,...args){
  const fields=args.at(-1);
  if(fields&&typeof fields==='object'&&!Array.isArray(fields))committed=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k.toLowerCase(),v]));
  return head.apply(this,[status,...args]);
 };
 const field=name=>committed[name.toLowerCase()]??res.getHeader(name);
 res.once('finish',()=>{
  const path=req.url==='/'?'index.html':req.url?.slice(1);
  const value=field('Content-Length');
  requests.push({phase,method:req.method,path,status:res.statusCode,category:classify(path??''),bodyBytes:req.method==='GET'?(value===undefined?null:Number(value)):0,
   encoding:field('Content-Encoding')??'identity',cacheControl:field('Cache-Control')??null});
 });
});
const profile=await mkdtemp(join(tmpdir(),'ab0-loose-baseline-'));
let screen;
try{
 child=spawn(chrome,['--headless','--remote-debugging-pipe','--user-data-dir='+profile,'--no-first-run','--disable-background-networking','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',...(process.env.COCOS_CHROMIUM_NO_SANDBOX==='1'?['--no-sandbox']:[]),'about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe']});
 exited=new Promise(ok=>{child.once('exit',(code,signal)=>ok({code,signal}));child.once('error',()=>ok({code:1}));});
 pipe=new ChromiumDebugPipe(child.stdio[3],child.stdio[4]);
 const {sessionId,deadline}=await openGamePage(pipe,url,{stopRequested:async()=>false,onPhase:()=>{}});
 const wait=async(limit,oldOrigin)=>{
  let frames=0,last;
  while(performance.now()<limit){
   let r;try{r=await pipe.command('Runtime.evaluate',{expression:'({phase:document.body?.dataset.gamePhase,failed:document.body?.dataset.gameFailed,origin:performance.timeOrigin})',returnByValue:true},sessionId,4000);}catch(e){if(pipe.closed)throw e;await delay(100);continue;}
   last=r.result?.value;
   if(last?.origin!==oldOrigin&&last?.failed==='true')throw Error('Existing V2 runtime failed');
   if(last?.origin!==oldOrigin&&last?.phase==='scene-active'){
    const s=await pipe.command('Page.captureScreenshot',{format:'png',fromSurface:true},sessionId,4000),b=Buffer.from(s.data,'base64'),{data}=PNG.sync.read(b);
    let pixels=0;for(let i=0;i<data.length;i+=4)if(Math.abs(data[i]-83)<=2&&Math.abs(data[i+1]-101)<=2&&Math.abs(data[i+2]-149)<=2)pixels++;
    if(pixels>1000&&++frames===2){screen=b;return {pixels,timeOrigin:last.origin};}
   }await delay(100);
  }throw Error('AB0 baseline missing authored Camera pixel/scene-active evidence '+JSON.stringify(last));
 };
 const cold=await wait(deadline,null);await delay(150);
 run='same-profile-reload';await pipe.command('Page.reload',{},sessionId,8000);
 const warm=await wait(performance.now()+45000,cold.timeOrigin);await delay(150);
 assert.equal(overflow,false);assert.equal(requests.length,started,'incomplete request observation');
 const browser=(await pipe.command('Browser.getVersion',{},undefined,4000)).product;
 const passes=[['cold',cold],['same-profile-reload',warm]].map(([phase,e])=>{
  const observed=requests.filter(r=>r.phase===phase),ok=observed.filter(r=>r.method==='GET'&&r.status>=200&&r.status<300);
  assert.ok(ok.some(r=>r.path==='scene.json')&&ok.some(r=>r.path==='effects.json'),'expected real loose resource GETs');
  assert.ok(ok.every(r=>r.category!=='unclassified'&&Number.isSafeInteger(r.bodyBytes)&&r.bodyBytes>=0));
  assert.ok(ok.filter(r=>r.category==='runtime-resource').reduce((n,r)=>n+r.bodyBytes,0)>0,'missing actual resource body bytes');
  const groups=Object.fromEntries([...new Set(ok.map(r=>r.category))].sort().map(k=>[k,{requests:ok.filter(r=>r.category===k).length,servedBytes:ok.filter(r=>r.category===k).reduce((n,r)=>n+r.bodyBytes,0)}]));
  return {phase,pixelWitness:e.pixels,sceneActive:true,successfulGetCount:ok.length,servedBodyBytes:ok.reduce((n,r)=>n+r.bodyBytes,0),groups,requests:observed};
 });
 const report={version:1,scope:'AB0 real prior loose WebGL2 Camera fixture baseline, no data archive/production cache claim',receiptSha256:pin,browser,host:process.platform,archiveQualified:false,screenshotSha256:sha(screen),inventory,passes,limitation:'Same-profile reload uses existing no-store server (not a persistent cache-hit test); raw bundle source objects can be present but not fetched at boot. Body lengths are actual completed served Content-Length, not HTTP overhead.'};
 await writeFile(out,JSON.stringify(report,null,2));await writeFile(out.replace(/\.json$/,'.png'),screen);
 console.log('AB0 baseline '+JSON.stringify({receiptSha256:pin,browser,passes:passes.map(x=>({phase:x.phase,successfulGetCount:x.successfulGetCount,servedBodyBytes:x.servedBodyBytes,groups:x.groups,pixelWitness:x.pixelWitness}))}));
}finally{try{if(child)await stopChromiumChild(child,exited,pipe);}finally{server.closeAllConnections();await new Promise(ok=>server.close(ok));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}}
