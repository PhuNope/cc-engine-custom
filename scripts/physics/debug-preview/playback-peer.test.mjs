import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BrowserPlaybackPeer} from './playback-peer.mjs';
import {PreviewPlayback} from './preview-clock.mjs';

const options={pageOrigin:'http://127.0.0.1:43123',session:'0123456789abcdef0123456789abcdef',tokenHex:'ab'.repeat(32)};
const command=(sequence,action)=>({version:1,kind:'physics-playback-command',session:options.session,sequence,command:action});
const empty=()=>new Response(null,{status:204});
const raw=(text,length=Buffer.byteLength(text))=>new Response(text,{status:200,headers:{
    'Content-Type':'application/json','Content-Length':String(length),
}});
const reply=packet=>raw(JSON.stringify(packet));

function harness(responses,step=()=>{}){
    const calls=[];
    const playback=new PreviewPlayback(0,step);
    const peer=new BrowserPlaybackPeer(options,async(url,init)=>{
        assert.equal(url,options.pageOrigin+'/__cocos_debug/physics-2d/v1/playback');
        assert.equal(init.method,'POST');assert.equal(init.credentials,'omit');
        assert.equal(init.mode,'same-origin');assert.equal(init.redirect,'error');
        assert.equal(init.cache,'no-store');assert.equal(init.referrerPolicy,'no-referrer');
        assert.equal(init.headers.Authorization,'Bearer '+options.tokenHex);
        assert.equal(init.headers['Content-Type'],'application/json');
        calls.push(JSON.parse(init.body));
        const response=responses.shift();
        assert.ok(response,'Unexpected retry');
        return typeof response==='function'?response(init):response;
    });
    return {calls,playback,peer};
}

test('idle, pause, single step and resume send exact execution acknowledgements',async()=>{
    const steps=[];
    const h=harness([empty(),reply(command(1,'pause')),empty(),
        reply(command(2,'step')),empty(),reply(command(3,'resume')),empty()],dt=>steps.push(dt));
    h.playback.tick(17);
    assert.equal(await h.peer.exchange(h.playback,()=>17),null);
    assert.deepEqual(await h.peer.exchange(h.playback,()=>20),{sequence:1,state:'paused',completedSteps:1});
    assert.equal(h.playback.tick(10020),0);
    assert.deepEqual(await h.peer.exchange(h.playback,()=>10020),{sequence:2,state:'paused',completedSteps:2});
    assert.deepEqual(await h.peer.exchange(h.playback,()=>20020),{sequence:3,state:'running',completedSteps:2});
    assert.deepEqual(steps,[1/60,1/60]);
    assert.equal(h.playback.tick(20035),0);
    assert.equal(h.playback.tick(20037),1);
    assert.deepEqual(h.calls.filter(p=>p.kind==='physics-playback-ack'),[
        {version:1,kind:'physics-playback-ack',session:options.session,sequence:1,state:'paused',completedSteps:1},
        {version:1,kind:'physics-playback-ack',session:options.session,sequence:2,state:'paused',completedSteps:2},
        {version:1,kind:'physics-playback-ack',session:options.session,sequence:3,state:'running',completedSteps:2},
    ]);
    h.peer.close();
});

test('invalid session, sequence, command and ambiguous JSON never execute or retry',async()=>{
    const base=JSON.stringify(command(1,'pause'));
    for(const response of [
        reply({...command(1,'pause'),session:'0'.repeat(32)}),
        reply(command(2,'pause')),reply(command(0,'pause')),reply(command(4294967296,'pause')),
        reply(command(1,'unknown')),reply({...command(1,'pause'),extra:true}),
        raw(base.replace('"version":1','"version":1,"version":1')),
        raw(base,1025),raw(base,Buffer.byteLength(base)+1),raw(base,1),
        new Response(base,{status:200,headers:{'Content-Type':'text/plain','Content-Length':String(base.length)}}),
    ]){
        let steps=0;
        const h=harness([response],()=>steps++);
        await assert.rejects(h.peer.exchange(h.playback,()=>0),/exchange failed/);
        assert.equal(h.playback.snapshot().state,'running');
        await assert.rejects(h.peer.exchange(h.playback,()=>1),/unavailable/);
        assert.equal(h.calls.length,1);assert.equal(steps,0);
    }
});

test('solver failure does not send success ACK',async()=>{
    const h=harness([reply(command(1,'pause')),empty(),reply(command(2,'step'))],()=>{throw Error('solver');});
    await h.peer.exchange(h.playback,()=>0);
    await assert.rejects(h.peer.exchange(h.playback,()=>1),/exchange failed/);
    assert.equal(h.playback.snapshot().state,'failed');
    assert.equal(h.calls.length,3);
});

test('ambiguous ACK closes peer and never repeats a step',async()=>{
    let steps=0;
    const h=harness([reply(command(1,'pause')),empty(),reply(command(2,'step')),
        ()=>{throw Error('lost reply');}],()=>steps++);
    await h.peer.exchange(h.playback,()=>0);
    await assert.rejects(h.peer.exchange(h.playback,()=>1),/exchange failed/);
    await assert.rejects(h.peer.exchange(h.playback,()=>2),/unavailable/);
    assert.equal(steps,1);assert.equal(h.calls.length,4);
});

test('one active exchange and explicit close abort pending fetch',async()=>{
    const h=harness([init=>new Promise((_,reject)=>{
        init.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true});
    })]);
    const pending=h.peer.exchange(h.playback,()=>0);
    await assert.rejects(h.peer.exchange(h.playback,()=>0),/unavailable/);
    h.peer.close();
    await assert.rejects(pending,/exchange failed/);
    assert.equal(h.calls.length,1);
});

test('rejects invalid endpoint or bootstrap without fetch',()=>{
    for(const changes of [{pageOrigin:'http://localhost:43123'},{pageOrigin:'http://127.0.0.1:80'},
        {pageOrigin:'http://127.0.0.1:43123/'},{tokenHex:'0'.repeat(64)},{session:'bad'}]){
        assert.throws(()=>new BrowserPlaybackPeer({...options,...changes},()=>assert.fail('fetch')));
    }
});


test('204 accepts a browser empty stream but never a payload or declared length',async()=>{
    const streamed=bytes=>({status:204,headers:new Headers(),url:'',redirected:false,
        body:new ReadableStream({start(controller){if(bytes)controller.enqueue(bytes);controller.close();}})});
    const h=harness([streamed(),reply(command(1,'pause')),streamed()]);
    assert.equal(await h.peer.exchange(h.playback,()=>0),null);
    assert.deepEqual(await h.peer.exchange(h.playback,()=>1),{sequence:1,state:'paused',completedSteps:0});
    for(const invalid of [streamed(Uint8Array.of(1)),{...streamed(),headers:new Headers({'Content-Length':'0'})}]){
        const bad=harness([invalid]);
        await assert.rejects(bad.peer.exchange(bad.playback,()=>0),error=>error.message==='Playback exchange failed'&&error.phase==='poll-empty');
        await assert.rejects(bad.peer.exchange(bad.playback,()=>1),/unavailable/);
    }
});
