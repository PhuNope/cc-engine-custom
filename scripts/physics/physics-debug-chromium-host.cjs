'use strict';
// Trusted development/CI host. No credential-bearing flags, URL, assets,
// storage, stdout/stderr or listening DevTools port. The page must be
// explicitly staged by the caller and install a synchronous one-shot sink.
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {spawn}=require('node:child_process');
const {performance}=require('node:perf_hooks');
const {setTimeout:delay}=require('node:timers/promises');
const {createPhysicsDebugBootstrapReader}=require('./physics-debug-bootstrap.cjs');
const {ChromiumDebugPipe}=require('./physics-debug-chromium-pipe.cjs');

const HOOK='__cocosAcceptPhysicsDebugBootstrap';
function readyExpression(page){
    return '(()=>{if(window.top!==window||location.href!=='+JSON.stringify(page)
        +')return false;return typeof globalThis['+JSON.stringify(HOOK)+']==="function";})()';
}
function injectionExpression(page,bootstrap){
    // Recheck the actual document at execution, not merely a stale
    // navigation result. Remove the callback before calling it, once.
    const options={pageOrigin:new URL(page).origin,session:bootstrap.session,tokenHex:bootstrap.tokenHex};
    return '(()=>{if(window.top!==window||location.href!=='+JSON.stringify(page)
        +')return false;const key='+JSON.stringify(HOOK)
        +';const accept=globalThis[key];if(typeof accept!=="function"||!Reflect.deleteProperty(globalThis,key))return false;'
        +'accept(Object.freeze('+JSON.stringify(options)+'));return true;})()';
}
async function evaluate(pipe,session,expression,timeoutMs){
    const reply=await pipe.command('Runtime.evaluate',{expression,returnByValue:true,silent:true,awaitPromise:false},session,timeoutMs);
    if(reply.exceptionDetails||reply.result?.type!=='boolean')throw Error('Chromium debug evaluation failed');
    return reply.result.value===true;
}

async function run(input,chrome,{headless=true,noSandbox=false,signal}={}){
    if(!path.isAbsolute(chrome)||(await fs.stat(chrome)).isFile()===false)throw Error('Explicit Chromium executable required');
    const bootstrap=await createPhysicsDebugBootstrapReader(input);
    if(bootstrap.port===80)throw Error('Invalid browser debug port');
    if(signal?.aborted)throw Error('Browser debug launch cancelled');
    const page='http://127.0.0.1:'+bootstrap.port+'/';
    const profile=await fs.mkdtemp(path.join(os.tmpdir(),'cocos-physics-browser-'));
    let child,pipe,exited;
    const abort=()=>pipe?.close();
    signal?.addEventListener('abort',abort,{once:true});
    try{
        if(signal?.aborted)throw Error('Browser debug launch cancelled');
        const args=['--remote-debugging-pipe','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check',
            '--disable-background-networking','--disable-dev-shm-usage','--disable-gpu',
            ...(headless?['--headless']:[]),...(noSandbox?['--no-sandbox']:[]),'about:blank'];
        child=spawn(chrome,args,{stdio:['ignore','ignore','ignore','pipe','pipe'],windowsHide:true});
        exited=new Promise(resolve=>{
            child.once('exit',(code,signal)=>resolve({code,signal}));
            child.once('error',()=>resolve({code:1,signal:null}));
        });
        pipe=new ChromiumDebugPipe(child.stdio[3],child.stdio[4]);
        const until=performance.now()+8000;
        const remaining=()=>{
            const ms=Math.floor(until-performance.now());
            if(signal?.aborted||ms<1)throw Error('Browser debug startup deadline');
            return Math.min(ms,8000);
        };
        const {targetId}=await pipe.command('Target.createTarget',{url:'about:blank'},undefined,remaining());
        if(typeof targetId!=='string'||!targetId)throw Error('Chromium target unavailable');
        const {sessionId}=await pipe.command('Target.attachToTarget',{targetId,flatten:true},undefined,remaining());
        if(typeof sessionId!=='string'||!sessionId)throw Error('Chromium session unavailable');
        const navigation=await pipe.command('Page.navigate',{url:page},sessionId,remaining());
        if(navigation.errorText)throw Error('Chromium navigation failed');
        while(!await evaluate(pipe,sessionId,readyExpression(page),remaining())){
            await delay(25);
        }
        // Never retry injection after ambiguous delivery or an exception.
        if(!await evaluate(pipe,sessionId,injectionExpression(page,bootstrap),remaining())){
            throw Error('Chromium bootstrap not accepted');
        }
        // Stay alive until the owned browser exits or explicit cancellation.
        while(!signal?.aborted&&!pipe.closed&&child.exitCode===null&&child.signalCode===null){
            await delay(50);
        }
        if(!signal?.aborted){
            const result=await Promise.race([exited,delay(100).then(()=>null)]);
            if(!result||result.code!==0)throw Error('Chromium debug host disconnected');
        }
    }finally{
        signal?.removeEventListener('abort',abort);
        if(child){
            if(pipe&&!pipe.closed){
                try{await pipe.command('Browser.close',{},undefined,500);}catch{}
            }
            pipe?.close();
            if(child.exitCode===null&&child.signalCode===null)child.kill();
            await Promise.race([exited,delay(2000)]);
        }
        await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});
    }
}

module.exports={run,readyExpression,injectionExpression};
if(require.main===module){
    const controller=new AbortController();
    process.once('SIGINT',()=>controller.abort());
    process.once('SIGTERM',()=>controller.abort());
    const [chrome,mode]=process.argv.slice(2);
    if(!chrome||process.argv.length!==4||!['--headless','--windowed'].includes(mode)){
        process.exitCode=1;
    }else{
        run(process.stdin,chrome,{headless:mode==='--headless',
            noSandbox:process.env.COCOS_CHROMIUM_NO_SANDBOX==='1',signal:controller.signal})
            .catch(()=>{if(!controller.signal.aborted)process.exitCode=1;});
    }
}
