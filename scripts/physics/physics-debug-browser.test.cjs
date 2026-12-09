'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {stripTypeScriptTypes}=require('node:module');
const base=path.join(__dirname,'../../cocos/physics-2d/framework');
const source=name=>fs.readFileSync(path.join(base,name),'utf8');
const url=code=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code,{mode:'transform'})).toString('base64');
const wire=url(source('physics-debug-wire.ts'));
const runtime=import(url(source('physics-debug-browser.ts')
    .replace("from './physics-debug-wire';",'from '+JSON.stringify(wire)+';')));
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'../../docs/contracts/physics-debug-2d-v1.json'),'utf8'));
const options={pageOrigin:'http://127.0.0.1:43123',session:fixture.session,tokenHex:'ab'.repeat(32)};
const empty={...fixture.frame,lines:[]};
const ack=()=>new Response(null,{status:204});

test('browser peer accepts only canonical local preview origin and valid credentials',async()=>{
    const {Physics2DBrowserDebugPeer:Peer}=await runtime;
    for(const pageOrigin of ['http://localhost:43123','http://127.0.0.1','https://127.0.0.1:43123',
        'http://127.0.0.1:43123/','http://127.0.0.1:43123?x=1','http://127.0.0.1:43123#x',
        'http://user@127.0.0.1:43123','http://127.0.0.1.evil:43123','http://127.0.0.1:0',
        'http://127.0.0.1:80','http://127.0.0.1:65536','http://127.0.0.1:043123','http://127.0.0.1:43123\n'])
        assert.throws(()=>new Peer({...options,pageOrigin},async()=>ack()));
    for(const tokenHex of ['0'.repeat(64),'ab','AB'.repeat(32),options.tokenHex+'\n'])
        assert.throws(()=>new Peer({...options,tokenHex},async()=>ack()),/token/);
    assert.throws(()=>new Peer({...options,session:'wrong'},async()=>ack()),/session/);
});
test('one authenticated same-origin request per frame, exact acknowledgement and clear',async()=>{
    const {Physics2DBrowserDebugPeer:Peer,PHYSICS_DEBUG_BROWSER_PATH:route}=await runtime;
    const calls=[];
    const peer=new Peer(options,async(url,init)=>{calls.push({url,init});return ack();});
    assert.equal(await peer.send(fixture.frame),1);
    await assert.rejects(peer.send({...fixture.frame,version:2}),/wire frame/);
    assert.equal(await peer.send(empty),2);
    assert.equal(calls.length,2);
    for(const call of calls){
        assert.equal(call.url,options.pageOrigin+route);
        assert.equal(call.init.method,'POST');
        assert.equal(call.init.mode,'same-origin');
        assert.equal(call.init.credentials,'omit');
        assert.equal(call.init.redirect,'error');
        assert.equal(call.init.cache,'no-store');
        assert.equal(call.init.referrerPolicy,'no-referrer');
        assert.deepEqual(call.init.headers,{'Content-Type':'application/json',Authorization:'Bearer '+options.tokenHex});
    }
    assert.deepEqual(JSON.parse(calls[0].init.body),fixture);
    assert.deepEqual(JSON.parse(calls[1].init.body),{...fixture,sequence:2,frame:empty});
    peer.close();await assert.rejects(peer.send(empty),/closed/);
});
test('busy send does not queue; close aborts active request and prevents acknowledgement',async()=>{
    const {Physics2DBrowserDebugPeer:Peer}=await runtime;
    let signal,finish,calls=0;
    const peer=new Peer(options,async(_url,init)=>{
        calls++;signal=init.signal;return new Promise(resolve=>{finish=resolve;});
    });
    const pending=peer.send(empty);
    await assert.rejects(peer.send(empty),/in flight/);
    assert.equal(calls,1);
    peer.close();assert.equal(signal.aborted,true);
    finish(ack());await assert.rejects(pending,/request failed/);
    await assert.rejects(peer.send(empty),/closed/);
});
test('non-204, redirected response or network error is terminal without leaking diagnostics',async()=>{
    const {Physics2DBrowserDebugPeer:Peer}=await runtime;
    for(const fetcher of [
        async()=>new Response(options.tokenHex,{status:403}),
        async()=>({status:204,redirected:true}),
        async()=>({status:204,url:'http://127.0.0.1:43210/'}),
        async()=>{throw Error(options.tokenHex);},
    ]){
        const peer=new Peer(options,fetcher);
        await assert.rejects(peer.send(empty),{message:'Physics debug browser request failed'});
        await assert.rejects(peer.send(empty),/closed/);
    }
});
test('absolute fetch deadline aborts request and makes peer terminal',{timeout:6000},async()=>{
    const {Physics2DBrowserDebugPeer:Peer}=await runtime;
    let signal;
    const peer=new Peer(options,async(_url,init)=>{
        signal=init.signal;
        return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));
    });
    await assert.rejects(peer.send(empty),/request failed/);
    assert.equal(signal.aborted,true);
    await assert.rejects(peer.send(empty),/closed/);
});
