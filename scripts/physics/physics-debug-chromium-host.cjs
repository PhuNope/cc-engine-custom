'use strict';
// Trusted development/CI host. No credential-bearing flags, URL, assets,
// storage, stdout/stderr or listening DevTools port. The page must be
// explicitly staged by the caller and install a synchronous one-shot sink.
const fs=require('node:fs/promises');
const {lstatSync}=require('node:fs');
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

// Separate, optional cooperative signal. The existing abort signal is
// still immediate cancellation and may interrupt startup or cleanup.
async function finishPreview(pipe,sessionId,page,signal){
    const until=performance.now()+2000;
    const remaining=()=>{
        const ms=Math.floor(until-performance.now());
        if(signal?.aborted||ms<1)throw Error('Controlled preview shutdown deadline');
        return Math.min(ms,500);
    };
    const samePage='window.top===window&&location.href==='+JSON.stringify(page);
    const hook='__cocosRequestPhysicsPreviewShutdown';
    // Never retry this one-shot invocation after an ambiguous delivery.
    const request='(()=>{if(!('+samePage+'))return false;const key='+JSON.stringify(hook)
        +';const stop=globalThis[key];if(typeof stop!=="function"||!Reflect.deleteProperty(globalThis,key))return false;return stop()===true;})()';
    if(!await evaluate(pipe,sessionId,request,remaining()))throw Error('Controlled preview shutdown unavailable');
    while(true){
        if(await evaluate(pipe,sessionId,'Boolean('+samePage+'&&document.body?.dataset.previewFailed==="true")',remaining()))
            throw Error('Controlled preview shutdown failed');
        if(await evaluate(pipe,sessionId,'Boolean('+samePage+'&&document.body?.dataset.previewShutdownComplete==="true")',remaining()))
            return;
        await delay(25);
    }
}

async function run(input,chrome,{headless=true,noSandbox=false,signal,observePreviewFailure=false,gracefulSignal}={}){
    if(!path.isAbsolute(chrome)||(await fs.stat(chrome)).isFile()===false)throw Error('Explicit Chromium executable required');
    const bootstrap=await createPhysicsDebugBootstrapReader(input);
    if(bootstrap.port===80)throw Error('Invalid browser debug port');
    if(signal?.aborted)return; // Valid bootstrap consumed; no browser started.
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
        // Only the explicit CI oracle observes the fixed failure flag/phase.
        // Never retrieve console output, exception text, DOM or credentials.
        let nextObservation=0;
        const samePage='window.top===window&&location.href==='+JSON.stringify(page);
        const failed=samePage+'&&document.body?.dataset.previewFailed==="true"';
        while(!signal?.aborted&&!pipe.closed&&child.exitCode===null&&child.signalCode===null){
            if(gracefulSignal?.aborted){
                await finishPreview(pipe,sessionId,page,signal);
                return {shutdown:'confirmed'};
            }
            if(observePreviewFailure&&performance.now()>=nextObservation){
                if(await evaluate(pipe,sessionId,'Boolean('+failed+')',500)){
                    const phases=['initialize','initial-frame','control-import','solver-tick','geometry','control-exchange',
                        'control-poll-request','control-poll-empty','control-command-decode','control-command-apply',
                        'control-ack-request','control-ack-empty','shutdown-cleanup'];
                    let label='unknown';
                    for(const candidate of phases){
                        if(await evaluate(pipe,sessionId,'Boolean('+failed+'&&document.body.dataset.previewPhase==='+JSON.stringify(candidate)+')',500)){
                            label=candidate;break;
                        }
                    }
                    throw Error('Controlled preview runtime failed at '+label);
                }
                nextObservation=performance.now()+250;
            }
            await delay(50);
        }
        if(!signal?.aborted){
            const result=await Promise.race([exited,delay(100).then(()=>null)]);
            if(!result||result.code!==0)throw Error('Chromium debug host disconnected');
        }
    }catch(error){
        // Explicit cancellation can interrupt startup/CDP. Cleanup errors
        // in finally still propagate and are never masked as success.
        if(!signal?.aborted)throw error;
    }finally{
        signal?.removeEventListener('abort',abort);
        if(child){
            if(pipe&&!pipe.closed){
                try{await pipe.command('Browser.close',{},undefined,500);}catch{}
            }
            pipe?.close();
            if(child.exitCode===null&&child.signalCode===null)child.kill();
            const result=await Promise.race([exited,delay(2000).then(()=>null)]);
            if(!result)throw Error('Chromium direct child did not exit');
        }
        await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});
    }
}

// Optional local lifecycle signal from the trusted Rust owner. No file
// content is read; an empty regular marker is the only accepted signal.
// Not an authentication boundary against hostile local processes.
const CONFIRMED_SHUTDOWN_EXIT=10;

function stopRequested(marker,name='stop'){
    if(!['stop','shutdown'].includes(name)||typeof marker!=='string'||!path.isAbsolute(marker)||path.basename(marker)!==name)
        throw Error('Invalid browser stop marker');
    const parent=lstatSync(path.dirname(marker));
    if(!parent.isDirectory())throw Error('Invalid browser stop directory');
    let info;
    try{info=lstatSync(marker);}
    catch(error){if(error.code==='ENOENT')return false;throw error;}
    if(!info.isFile()||info.size!==0)throw Error('Invalid browser stop marker');
    return true;
}

async function main(args,input){
    const [chrome,mode,marker]=args;
    if(!chrome||![2,3].includes(args.length)||!['--headless','--windowed'].includes(mode))
        throw Error('Invalid browser host arguments');
    const controller=new AbortController();
    const graceful=new AbortController();
    const abort=()=>controller.abort();
    const cooperative=marker!==undefined&&path.basename(marker)==='shutdown';
    const immediate=cooperative?path.join(path.dirname(marker),'stop'):marker;
    let timer,markerFailure=false;
    const poll=()=>{
        try{
            // The legacy immediate stop always wins, including during
            // cooperative cleanup. Only the explicit shutdown path opts in.
            if(stopRequested(immediate))abort();
            else if(cooperative&&stopRequested(marker,'shutdown'))graceful.abort();
        }catch{markerFailure=true;abort();}
    };
    process.once('SIGINT',abort);
    process.once('SIGTERM',abort);
    try{
        if(marker!==undefined){
            // A stop requested immediately after spawn is valid too.
            poll();
            if(!controller.signal.aborted)timer=setInterval(poll,25);
        }
        const result=await run(input,chrome,{headless:mode==='--headless',
            noSandbox:process.env.COCOS_CHROMIUM_NO_SANDBOX==='1',signal:controller.signal,
            gracefulSignal:cooperative?graceful.signal:undefined});
        if(markerFailure)throw Error('Browser stop marker failed');
        // A normal/early exit or immediate cancellation is never proof of
        // scene cleanup. The distinct status is emitted only after run's
        // finally has completed browser cleanup.
        if(cooperative&&graceful.signal.aborted&&!controller.signal.aborted&&result?.shutdown==='confirmed')
            return CONFIRMED_SHUTDOWN_EXIT;
        if(cooperative&&graceful.signal.aborted&&!controller.signal.aborted)
            throw Error('Controlled preview shutdown unconfirmed');
        return 0;
    }finally{
        clearInterval(timer);
        process.removeListener('SIGINT',abort);
        process.removeListener('SIGTERM',abort);
    }
}

module.exports={run,readyExpression,injectionExpression,stopRequested,CONFIRMED_SHUTDOWN_EXIT};
if(require.main===module){
    main(process.argv.slice(2),process.stdin).then(code=>{process.exitCode=code;}).catch(()=>{process.exitCode=1;});
}
