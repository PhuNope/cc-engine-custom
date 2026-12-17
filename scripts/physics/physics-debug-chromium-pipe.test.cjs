'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {PassThrough}=require('node:stream');
const {ChromiumDebugPipe}=require('./physics-debug-chromium-pipe.cjs');

function fixture(){
    const input=new PassThrough(),output=new PassThrough();
    input.resume();
    return {input,output,pipe:new ChromiumDebugPipe(input,output)};
}

test('pipe distinguishes deadline, EOF, stream error and invalid reply without exposing payload',async()=>{
    for(const [reason,trigger] of [
        ['command-deadline',()=>{}],
        ['output-eof',f=>f.output.end()],
        ['input-error',f=>f.input.emit('error',new Error('private diagnostic'))],
        ['invalid-json',f=>f.output.write('private invalid payload\0')],
        ['reply-mismatch',f=>f.output.write(JSON.stringify({id:99,result:{}})+'\0')],
        ['message-budget',f=>f.output.write(Buffer.alloc(1024*1024+1,65))],
    ]){
        const f=fixture();
        const reply=f.pipe.command('Target.createTarget',{},undefined,reason==='command-deadline'?10:2000);
        const rejected=assert.rejects(reply,{message:'Chromium debug pipe closed: '+reason});
        trigger(f);
        await rejected;
        assert.equal(f.pipe.closed,true);
        assert.equal(f.pipe.closeReason,reason);
        f.pipe.close();
        assert.equal(f.pipe.closeReason,reason);
        await assert.rejects(f.pipe.command('Target.createTarget'),/unavailable/);
    }
});

test('valid reply leaves diagnostic unset until explicit close',async()=>{
    const f=fixture();
    const reply=f.pipe.command('Target.createTarget');
    f.output.write(JSON.stringify({id:1,result:{targetId:'fixture'}})+'\0');
    assert.deepEqual(await reply,{targetId:'fixture'});
    assert.equal(f.pipe.closeReason,null);
    f.pipe.close();
    assert.equal(f.pipe.closeReason,'explicit-close');
});

test('extra startup time is limited to the single loopback game navigation',async()=>{
    const {pipe,output}=fixture();
    const url='http://127.0.0.1:5555/';
    await assert.rejects(pipe.navigateGame(url,'s',12000),/navigation/);
    for(const [index,method] of ['Target.createTarget','Target.attachToTarget'].entries()){
        const reply=pipe.command(method);
        output.write(JSON.stringify({id:index+1,result:{}})+'\0');
        await reply;
    }
    await assert.rejects(pipe.command('Page.navigate',{url},'s',8001),/deadline/);
    for(const bad of ['http://example.org/',url+'path','http://127.0.0.1:65536/']){
        await assert.rejects(pipe.navigateGame(bad,'s',12000),/navigation/);
    }
    await assert.rejects(pipe.navigateGame(url,'s',15001),/navigation/);
    const reply=pipe.navigateGame(url,'s',12000);
    output.write(JSON.stringify({id:3,sessionId:'s',result:{frameId:'f'}})+'\0');
    assert.deepEqual(await reply,{frameId:'f'});
    await assert.rejects(pipe.navigateGame(url,'s',12000),/navigation/);
    pipe.close();
});
