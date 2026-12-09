'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {stripTypeScriptTypes}=require('node:module');
const base=path.join(__dirname,'../../cocos/physics-2d/framework');
const url=source=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'transform'})).toString('base64');
const wire=url(fs.readFileSync(path.join(base,'physics-debug-wire.ts'),'utf8'));
const runtime=import(url(fs.readFileSync(path.join(base,'physics-debug-stream.ts'),'utf8')
    .replace("from './physics-debug-wire';",'from '+JSON.stringify(wire)+';')));
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'../../docs/contracts/physics-debug-2d-v1.json'),'utf8'));
test('stream preamble has fixed magic and raw token bytes',async()=>{
    const {createPhysics2DDebugStreamPreamble:create}=await runtime;
    const token='ab'.repeat(32);
    const bytes=create(token);
    assert.equal(bytes.length,36);
    assert.equal(Buffer.from(bytes.subarray(0,4)).toString('ascii'),'CPD1');
    assert.equal(Buffer.from(bytes.subarray(4)).toString('hex'),token);
    for(const bad of ['', 'ab'.repeat(31),token+'\\n',token.toUpperCase(),'0'.repeat(64),null])
        assert.throws(()=>create(bad),/token/);
});
test('stream frame is length-prefixed canonical JSON, including empty frame',async()=>{
    const {encodePhysics2DDebugStreamFrame:encode}=await runtime;
    const bytes=Buffer.from(encode(fixture.session,fixture.sequence,fixture.frame));
    assert.equal(bytes.readUInt32BE(0),bytes.length-4);
    assert.deepEqual(JSON.parse(bytes.subarray(4).toString('utf8')),fixture);
    const empty=Buffer.from(encode(fixture.session,2,{version:1,units:'game-units',lines:[]}));
    const stream=Buffer.concat([bytes,empty]);
    const next=4+stream.readUInt32BE(0);
    assert.equal(next,bytes.length);
    assert.equal(stream.readUInt32BE(next),empty.length-4);
    assert.deepEqual(JSON.parse(stream.subarray(next+4).toString('utf8')).frame.lines,[]);
    assert.throws(()=>encode(fixture.session,0,fixture.frame),/sequence/);
});
