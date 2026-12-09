'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const net=require('node:net');
const {once}=require('node:events');
const {PassThrough}=require('node:stream');
const {spawn}=require('node:child_process');
const {stripTypeScriptTypes}=require('node:module');
const {decodePhysicsDebugBootstrap:decode,createPhysicsDebugBootstrapReader:read}=require('./physics-debug-bootstrap.cjs');
const {openPhysicsDebugNodePeer:open}=require('./physics-debug-node-peer.cjs');
const base=path.join(__dirname,'../../cocos/physics-2d/framework');
const url=source=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'transform'})).toString('base64');
const wire=url(fs.readFileSync(path.join(base,'physics-debug-wire.ts'),'utf8'));
const codecs=import(url(fs.readFileSync(path.join(base,'physics-debug-stream.ts'),'utf8')
    .replace("from './physics-debug-wire';",'from '+JSON.stringify(wire)+';')));
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'../../docs/contracts/physics-debug-2d-v1.json'),'utf8'));
const token=Buffer.alloc(32,0xab);
function bootstrap(port) {
    const b=Buffer.alloc(54);
    b.write('CDB1');b.writeUInt16BE(port,4);
    Buffer.from(fixture.session,'hex').copy(b,6);token.copy(b,22);
    return b;
}
function input(bytes) {
    const stream=new PassThrough();stream.end(bytes);return stream;
}
test('bootstrap validates exact binary layout, token and port',()=>{
    assert.deepEqual(decode(bootstrap(12345)),{port:12345,session:fixture.session,tokenHex:token.toString('hex')});
    const magic=bootstrap(12345);magic[0]=0;
    const zero=bootstrap(12345);zero.fill(0,22);
    for(const bytes of [magic,zero,bootstrap(0),bootstrap(12345).subarray(0,53),Buffer.alloc(55)])
        assert.throws(()=>decode(bytes),/bootstrap/);
});
test('private pipe reader waits for EOF, handles split input and rejects extra data',async()=>{
    const stream=new PassThrough();
    let completed=false;
    const reading=read(stream).then(value=>{completed=true;return value;});
    const b=bootstrap(12345);
    stream.write(b.subarray(0,7));stream.write(b.subarray(7));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(completed,false);
    stream.end();
    assert.deepEqual(await reading,decode(b));
    await assert.rejects(read(input(b.subarray(0,53))),/bootstrap/);
    await assert.rejects(read(input(Buffer.concat([b,Buffer.from([0])]))),/bootstrap/);
});
test('bootstrap requires EOF before absolute deadline',{timeout:6000},async()=>{
    const stream=new PassThrough();
    const reading=read(stream);
    stream.write(bootstrap(12345));
    await assert.rejects(reading,/bootstrap/);
    assert.equal(stream.destroyed,true);
});
async function server(t) {
    const listener=net.createServer();
    const connections=new Set();
    listener.on('connection',socket=>{connections.add(socket);socket.on('error',()=>{});socket.once('close',()=>connections.delete(socket));});
    t.after(()=>{for(const s of connections)s.destroy();listener.close();});
    listener.listen(0,'127.0.0.1');
    await once(listener,'listening');
    return listener;
}
async function receive(socket,count) {
    let buffer=Buffer.alloc(0);
    const frames=[];
    let preamble=false;
    for await(const chunk of socket) {
        buffer=Buffer.concat([buffer,chunk]);
        if(!preamble&&buffer.length>=36){
            assert.equal(buffer.subarray(0,4).toString(),'CPD1');
            assert.deepEqual(buffer.subarray(4,36),token);
            buffer=buffer.subarray(36);preamble=true;
        }
        while(preamble&&buffer.length>=4){
            const n=buffer.readUInt32BE(0);
            assert.ok(n>0&&n<=2*1024*1024);
            if(buffer.length<4+n)break;
            frames.push(JSON.parse(buffer.subarray(4,4+n)));
            buffer=buffer.subarray(4+n);
            if(frames.length===count)return frames;
        }
    }
    throw new Error('Unexpected EOF before complete test frames');
}
test('real loopback peer rejects overlapping writes and malformed frames without sequence gaps',{timeout:10000},async t=>{
    const listener=await server(t);
    const incoming=once(listener,'connection');
    const peer=await open(input(bootstrap(listener.address().port)),await codecs);
    t.after(()=>peer.close());
    const [socket]=await incoming;
    const received=receive(socket,2);
    const first=peer.send(fixture.frame);
    await assert.rejects(peer.send(fixture.frame),/in flight/);
    assert.equal(await first,1);
    await assert.rejects(peer.send({...fixture.frame,version:2}),/wire frame/);
    assert.equal(await peer.send({...fixture.frame,lines:[]}),2);
    assert.deepEqual(await received,[fixture,{...fixture,sequence:2,frame:{...fixture.frame,lines:[]}}]);
    peer.close();
    await assert.rejects(peer.send(fixture.frame),/closed/);
});
test('actual Node child accepts credentials exclusively through stdin and sends canonical packet',{timeout:10000},async t=>{
    const listener=await server(t);
    const incoming=once(listener,'connection');
    const child=spawn(process.execPath,[path.join(__dirname,'physics-debug-node-probe.cjs')],{stdio:['pipe','ignore','ignore']});
    t.after(()=>child.kill());
    const exit=once(child,'exit');
    child.stdin.end(bootstrap(listener.address().port));
    const [socket]=await incoming;
    const frames=await receive(socket,1);
    assert.deepEqual(frames,[fixture]);
    assert.deepEqual(await exit,[0,null]);
});

test('actual Node sampled child sends moving origins and an empty replacement',{timeout:10000},async t=>{
    const listener=await server(t);
    const incoming=once(listener,'connection');
    const child=spawn(process.execPath,[path.join(__dirname,'physics-debug-sampled-probe.cjs')],{stdio:['pipe','ignore','ignore']});
    t.after(()=>child.kill());
    const exit=once(child,'exit');
    child.stdin.end(bootstrap(listener.address().port));
    const [socket]=await incoming;
    const frames=await receive(socket,3);
    assert.deepEqual(frames.map(f=>f.sequence),[1,2,3]);
    assert.ok(frames.every(f=>f.session===fixture.session&&f.version===1&&f.kind==='physics-debug-2d'
        &&f.frame.version===1&&f.frame.units==='game-units'));
    for(let i=0;i<2;i++){
        const x=10*(i+1);
        assert.deepEqual(frames[i].frame.lines,[
            {from:{x:x-2,y:20},to:{x:x+2,y:20},role:'dynamic-origin'},
            {from:{x,y:18},to:{x,y:22},role:'dynamic-origin'},
        ]);
    }
    assert.deepEqual(frames[2].frame.lines,[]);
    assert.deepEqual(await exit,[0,null]);
});

test('sampled child hold mode keeps latest geometry until explicit clear marker',{timeout:10000},async t=>{
    const os=require('node:os');
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-debug-sample-'));
    t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
    const marker=path.join(root,'clear');
    const listener=await server(t);
    const incoming=once(listener,'connection');
    const child=spawn(process.execPath,[path.join(__dirname,'physics-debug-sampled-probe.cjs'),'--hold-until-stop',marker],{stdio:['pipe','ignore','ignore']});
    t.after(()=>child.kill());
    const exit=once(child,'exit');
    child.stdin.end(bootstrap(listener.address().port));
    const [socket]=await incoming;
    // Keep one stream iterator for the whole connection. The one-shot
    // receive helper would destroy the socket on early iterator return.
    let buffer=Buffer.alloc(0),preamble=false,previous=0,nonempty=0,empty=0;
    for await(const chunk of socket){
        buffer=Buffer.concat([buffer,chunk]);
        if(!preamble){
            if(buffer.length<36)continue;
            assert.equal(buffer.subarray(0,4).toString(),'CPD1');
            assert.deepEqual(buffer.subarray(4,36),token);
            buffer=buffer.subarray(36);preamble=true;
        }
        while(buffer.length>=4){
            const length=buffer.readUInt32BE(0);
            assert.ok(length>0&&length<=2*1024*1024);
            if(buffer.length<length+4)break;
            const packet=JSON.parse(buffer.subarray(4,4+length));
            buffer=buffer.subarray(4+length);
            assert.equal(packet.session,fixture.session);
            assert.equal(packet.sequence,++previous);
            if(packet.frame.lines.length){
                assert.equal(empty,0);
                assert.equal(packet.frame.lines.length,2);
                nonempty++;
                if(nonempty===2)fs.writeFileSync(marker,'');
            }else{
                assert.ok(nonempty>=2);
                empty++;
            }
            if(empty===2){
                child.kill();
                break;
            }
        }
        if(empty===2)break;
    }
    assert.equal(empty,2);
    assert.ok(nonempty>=2);
    await exit;
});
