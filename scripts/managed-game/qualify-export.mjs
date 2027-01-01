// Paired GD15 actual standalone output launch through its verified HTTP server.
// Fixture Camera solid clear is sampled from the real browser screenshot.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp,rm,readFile,readdir,writeFile } from 'node:fs/promises';
import {createServer} from 'node:http';
import { tmpdir } from 'node:os';
import { join,isAbsolute } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import pipeModule from '../physics/physics-debug-chromium-pipe.cjs';
import { openGamePage } from './open-game-page.mjs';
import { stopChromiumChild } from './child-shutdown.mjs';
import { serveExport } from './export-server.mjs';
import {sampleMemory,memoryEvidence} from './size-memory.mjs';
import png from 'pngjs';
const { PNG }=png;
const {ChromiumDebugPipe}=pipeModule;
const root=process.argv[2];
assert.ok(root&&isAbsolute(root));
const chrome=process.env.COCOS_TEST_CHROME;
assert.ok(chrome&&isAbsolute(chrome));
const profile=await mkdtemp(join(tmpdir(),'gd15-export-chrome-'));
const {server,url,receipt,receiptSha256}=await serveExport(root);
let child,exited,pipe;
try{
    child=spawn(chrome,['--headless','--remote-debugging-pipe','--user-data-dir='+profile,'--no-first-run','--disable-background-networking','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',...(process.env.COCOS_CHROMIUM_NO_SANDBOX==='1'?['--no-sandbox']:[]),'about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe']});
    exited=new Promise(resolve=>{child.once('exit',(code,signal)=>resolve({code,signal}));child.once('error',()=>resolve({code:1}));});
    pipe=new ChromiumDebugPipe(child.stdio[3],child.stdio[4]);
    const {sessionId,deadline}=await openGamePage(pipe,url,{stopRequested:async()=>false,onPhase:()=>{}});
    const measureMemory=!!process.env.COCOS_FC6_MEMORY_EVIDENCE;let browserVersion=null;
    if(measureMemory){try{const version=await pipe.command('Browser.getVersion',{},undefined,4000);browserVersion=version.product??null;await pipe.command('Performance.enable',{},sessionId,4000);}catch{}}
    let frames=0,last;
    while(performance.now()<deadline){
        const r=await pipe.command('Runtime.evaluate',{expression:'({phase:document.body?.dataset.gamePhase,failed:document.body?.dataset.gameFailed})',returnByValue:true},sessionId,4000);
        last=r.result?.value;
        if(last?.failed==='true')throw Error('Exported runtime failed: '+JSON.stringify(last));
        if(last?.phase==='scene-active'){
            const snap=await pipe.command('Page.captureScreenshot',{format:'png',fromSurface:true},sessionId,4000);
            const {data}=PNG.sync.read(Buffer.from(snap.data,'base64'));
            let count=0;for(let i=0;i<data.length;i+=4)if(Math.abs(data[i]-83)<=2&&Math.abs(data[i+1]-101)<=2&&Math.abs(data[i+2]-149)<=2)count++;
            if(count>1000&&++frames===2)break;
        }
        await delay(100);
    }
    assert.equal(frames,2,'Standalone Camera screenshot did not contain authored clear pixels: '+JSON.stringify(last));
    if(receipt.feature_profile){
        const r=await pipe.command('Runtime.evaluate',{expression:`(async()=>{const cc=await import('/engine/cc.js'),m=await(await fetch('/fc3-receipt.json')).json();return {status:m.status,actual:Object.keys(cc).sort(),expected:m.publicExports,registered:Object.fromEntries(['Node','Camera','AudioSource','Animation','RigidBody','RigidBody2D','VideoPlayer','WebView'].map(n=>[n,!!cc.js.getClassByName('cc.'+n)]))}})()`,awaitPromise:true,returnByValue:true},sessionId,8000);
        const result=r.result?.value;
        assert.equal(result?.status,'compiled-selected-webgl2','Missing physical browser evidence');
        assert.deepEqual(result.actual,result.expected,'Actual Chromium ESM exports differ');
        assert.equal(result.registered.Node,true);assert.equal(result.registered.Camera,true);
        for(const n of ['AudioSource','Animation','VideoPlayer','WebView'])assert.equal(result.registered[n],result.actual.includes(n),n+' side-effect registration mismatch');
        for(const n of ['RigidBody','RigidBody2D'])assert.equal(result.registered[n],false,n+' unexpectedly registered');
        console.log('FC3 Chromium: exact public export set and side-effect class witnesses '+JSON.stringify(result.registered));
    }
    if(process.env.COCOS_FC5_PATCH_DIR){
        const good=process.env.COCOS_FC5_PATCH_DIR,bad=process.env.COCOS_FC5_BAD_DIR;
        const policy=JSON.parse(await readFile(process.env.COCOS_FC5_POLICY,'utf8'));
        const paths=new Map();
        for(const [dir,prefix] of [[good,'good'],[bad,'bad']]){
            for(const name of ['manifest.json','signature.json'])paths.set('/'+prefix+'/'+name,await readFile(join(dir,name)));
            if(prefix==='good')for(const name of await readdir(join(dir,'objects')))paths.set('/good/objects/'+name,await readFile(join(dir,'objects',name)));
        }
        const patchServer=createServer((req,res)=>{const b=paths.get(req.url);if(!b){res.writeHead(404);res.end();return;}
            res.writeHead(200,{'Access-Control-Allow-Origin':new URL(url).origin,'Content-Length':b.length,'Content-Type':'application/octet-stream'});res.end(b);});
        await new Promise(ok=>patchServer.listen(0,'127.0.0.1',ok));
        try{
            const endpoint='http://127.0.0.1:'+patchServer.address().port+'/';
            const expression=`(async()=>{const s=globalThis.CocosFeatureContent,p=${JSON.stringify(policy)},u=${JSON.stringify(endpoint)},id=${JSON.stringify(process.env.COCOS_FC5_ROOT)};if(!s)throw Error('Missing FC5 player adapter');const first=await s.install(u+'good/',p),value=new TextDecoder().decode(await s.read(id));let replay='',missing='';try{await s.install(u+'good/',p)}catch(e){replay=e.message}try{await s.install(u+'bad/',p)}catch(e){missing=e.message}return {value,sequence:first.sequence,active:s.active().sequence,replay,missing}})()`;
            const r=await pipe.command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId,8000);
            const result=r.result?.value;assert.equal(result?.value,process.env.COCOS_FC5_EXPECT,JSON.stringify(r));assert.equal(result.sequence,1);assert.equal(result.active,1);
            assert.match(result.replay,/replay/);assert.match(result.missing,/NEW_APP_REQUIRED/);
            console.log('FC5 Chromium signed install, replay and missing feature rejection PASS');
        }finally{patchServer.closeAllConnections();await new Promise(ok=>patchServer.close(ok));}
    }
    if(measureMemory){
        const samples=[];for(let n=0;n<3;n++){samples.push(await sampleMemory(pipe,sessionId));await delay(100);}
        const evidence=memoryEvidence(receiptSha256,browserVersion,samples);
        if(evidence.jsHeapPeakSampledBytes===null&&evidence.residentPeakSampledBytes===null)throw Error('FC6 memory sample unavailable');
        await writeFile(process.env.COCOS_FC6_MEMORY_EVIDENCE,JSON.stringify(evidence));
        console.log('FC6 measured memory '+JSON.stringify({sampleCount:evidence.sampleCount,residentPeakSampledBytes:evidence.residentPeakSampledBytes,jsHeapPeakSampledBytes:evidence.jsHeapPeakSampledBytes,gpuAllocationBytes:null}));
    }
    console.log('GD15 actual standalone '+receipt.preset.mode+' scene-active / two Camera screenshots at '+url);
}finally{
    try{if(child)await stopChromiumChild(child,exited,pipe);}
    finally{server.closeAllConnections();await new Promise(ok=>server.close(ok));await rm(profile,{recursive:true,force:true});}
}
