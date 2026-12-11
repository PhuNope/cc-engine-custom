'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PassThrough}=require('node:stream');
const {once}=require('node:events');
const {createServer}=require('node:http');
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const os=require('node:os');
const {stripTypeScriptTypes}=require('node:module');
const {ChromiumDebugPipe}=require('./physics-debug-chromium-pipe.cjs');
const {readyExpression,injectionExpression,stopRequested,CONFIRMED_SHUTDOWN_EXIT}=require('./physics-debug-chromium-host.cjs');

test('private pipe fragmented replies, events, single flight and generic failure',async()=>{
    const input=new PassThrough(),output=new PassThrough();
    input.resume();
    const pipe=new ChromiumDebugPipe(input,output);
    const first=pipe.command('Target.createTarget');
    await assert.rejects(pipe.command('Target.createTarget'),/unavailable/);
    output.write('{"method":"event"}\0{"id":1,"res');
    output.write('ult":{"targetId":"test"}}\0');
    assert.deepEqual(await first,{targetId:'test'});
    const second=pipe.command('Runtime.evaluate',{},'session');
    output.write('{"id":2,"sessionId":"session","error":{"message":"secret"}}\0');
    await assert.rejects(second,{message:'Chromium debug command failed'});
    const third=pipe.command('Target.createTarget');
    output.write(Buffer.alloc(1024*1024+1,97));
    await assert.rejects(third,/closed/);
});
test('credential injection checks exact top-level document and removes sink before use',()=>{
    const page='http://127.0.0.1:43123/';
    const bootstrap={port:43123,session:'ab'.repeat(16),tokenHex:'cd'.repeat(32)};
    for(const [href,top,expected] of [[page,true,true],[page,false,false],
        [page+'other',true,false],['http://127.0.0.1:43124/',true,false]]){
        const window={};window.top=top?window:{};
        let accepted;
        const context=vm.createContext({window,location:{href},__cocosAcceptPhysicsDebugBootstrap(value){accepted=value;}});
        assert.equal(vm.runInContext(readyExpression(page),context),expected);
        assert.equal(vm.runInContext(injectionExpression(page,bootstrap),context),expected);
        if(expected){
            assert.equal(accepted.session,bootstrap.session);
            assert.equal(accepted.tokenHex,bootstrap.tokenHex);
            assert.equal(accepted.pageOrigin,page.slice(0,-1));
            assert.equal(vm.runInContext(injectionExpression(page,bootstrap),context),false);
        }else assert.equal(accepted,undefined);
    }
});

test('stop marker accepts only an empty regular file in an explicit directory',()=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-debug-stop-test-'));
    try{
        const marker=path.join(dir,'stop');
        assert.equal(stopRequested(marker),false);
        assert.throws(()=>stopRequested('stop'),/Invalid browser stop marker/);
        fs.mkdirSync(marker);
        assert.throws(()=>stopRequested(marker),/Invalid browser stop marker/);
        fs.rmdirSync(marker);
        fs.writeFileSync(marker,'unexpected');
        assert.throws(()=>stopRequested(marker),/Invalid browser stop marker/);
        fs.writeFileSync(marker,'');
        assert.equal(stopRequested(marker),true);
        const shutdown=path.join(dir,'shutdown');
        assert.equal(stopRequested(shutdown,'shutdown'),false);
        assert.throws(()=>stopRequested(shutdown),/Invalid browser stop marker/);
        assert.throws(()=>stopRequested(marker,'shutdown'),/Invalid browser stop marker/);
        fs.writeFileSync(shutdown,'');
        assert.equal(stopRequested(shutdown,'shutdown'),true);
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

for(const mode of ['signal','marker','cooperative','missing-hook','cooperative-immediate'])test('actual Chromium private-pipe host frames and '+mode+' shutdown',{timeout:25000},async t=>{
    const cooperative=['cooperative','missing-hook','cooperative-immediate'].includes(mode);
    const chrome=process.env.COCOS_TEST_CHROME;
    assert.ok(chrome&&path.isAbsolute(chrome),'Explicit Chromium executable required');
    const base=path.join(__dirname,'../../cocos/physics-2d/framework');
    const source=name=>stripTypeScriptTypes(fs.readFileSync(path.join(base,name),'utf8'),{mode:'transform'});
    const wire=source('physics-debug-wire.ts');
    const peer=source('physics-debug-browser.ts').replace("from './physics-debug-wire';","from '/wire.mjs';");
    const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'../../docs/contracts/physics-debug-2d-v1.json'),'utf8'));
    const token=Buffer.alloc(32,0xab);
    const page='<!doctype html><meta name="referrer" content="no-referrer"><script type="module" src="/runtime.mjs"></script>';
    const runtime="import {Physics2DBrowserDebugPeer} from '/peer.mjs';\n"
        +"globalThis.__cocosAcceptPhysicsDebugBootstrap=options=>{const peer=new Physics2DBrowserDebugPeer(options,fetch);"
        +(mode==='cooperative'?"globalThis.__cocosRequestPhysicsPreviewShutdown=()=>{peer.close();document.body.dataset.previewShutdownComplete='true';return true;};":"")
        +"void(async()=>{await peer.send("+JSON.stringify(fixture.frame)+");await peer.send("+JSON.stringify({...fixture.frame,lines:[]})+");peer.close();})();};";
    const frames=[];
    let received,failed;
    const result=new Promise((resolve,reject)=>{received=resolve;failed=reject;});
    // Avoid unhandled rejection if startup fails before result is awaited.
    result.catch(()=>{});
    const server=createServer(async(req,res)=>{
        try{
            if(req.method==='GET'){
                const assets={'/':page,'/runtime.mjs':runtime,'/wire.mjs':wire,'/peer.mjs':peer};
                const body=Object.hasOwn(assets,req.url)?assets[req.url]:null;
                if(body===null){res.writeHead(404).end();return;}
                assert.ok(!body.includes(token.toString('hex')));
                res.writeHead(200,{'Content-Type':req.url==='/'?'text/html':'text/javascript','Cache-Control':'no-store',
                    'Referrer-Policy':'no-referrer'}).end(body);return;
            }
            assert.equal(req.method,'POST');
            assert.equal(req.url,'/__cocos_debug/physics-2d/v1/frame');
            assert.equal(req.headers.origin,'http://127.0.0.1:'+server.address().port);
            assert.equal(req.headers.authorization,'Bearer '+token.toString('hex'));
            assert.equal(req.headers.cookie,undefined);
            const chunks=[];let bytes=0;
            for await(const chunk of req){bytes+=chunk.length;assert.ok(bytes<=2*1024*1024);chunks.push(chunk);}
            frames.push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
            res.writeHead(204,{'Cache-Control':'no-store'}).end();
            if(frames.length===2)received();
        }catch(error){res.writeHead(400).end();failed(error);}
    });
    server.listen(0,'127.0.0.1');await once(server,'listening');
    t.after(()=>{server.closeAllConnections();server.close();});
    const bytes=Buffer.alloc(54);
    bytes.write('CDB1');bytes.writeUInt16BE(server.address().port,4);
    Buffer.from(fixture.session,'hex').copy(bytes,6);token.copy(bytes,22);
    const directory=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-debug-host-test-'));
    const marker=path.join(directory,cooperative?'shutdown':'stop');
    const child=spawn(process.execPath,[path.join(__dirname,'physics-debug-chromium-host.cjs'),chrome,'--headless',
        ...(mode==='signal'?[]:[marker])],{stdio:['pipe','ignore','ignore']});
    const exit=once(child,'exit');
    t.after(async()=>{try{if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await exit;}}
        finally{fs.rmSync(directory,{recursive:true,force:true});}});
    child.stdin.end(bytes);
    let timer;
    try{
        await Promise.race([result,exit.then(()=>{throw Error('Host exited before browser frames');}),
            new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Browser frame deadline')),15000);})]);
    }finally{clearTimeout(timer);}
    assert.deepEqual(frames,[fixture,{...fixture,sequence:2,frame:{...fixture.frame,lines:[]}}]);
    if(mode==='signal')child.kill('SIGTERM');
    else fs.writeFileSync(mode==='cooperative-immediate'?path.join(directory,'stop'):marker,'');
    const expected=mode==='cooperative'?CONFIRMED_SHUTDOWN_EXIT:mode==='missing-hook'?1:0;
    assert.deepEqual(await exit,[expected,null]);
});
