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
