'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {createSpirvArtifactCache}=require('./spirv-artifact-cache.cjs');
const hash=data=>createHash('sha256').update(data).digest('hex');
const key='a'.repeat(64),identity='b'.repeat(64);
function bytes() {
    // Synthetic header for envelope tests only; not a usable GPU module.
    const b=Buffer.alloc(24);b.writeUInt32LE(0x07230203);b.writeUInt32LE(0x00010300,4);b.writeUInt32LE(1,12);return b;
}
function fixture(t) {
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-spv-cache-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    return {dir,cache:createSpirvArtifactCache(dir),file:path.join(dir,key+'.spv-cache')};
}
test('persistent artifact survives reopening, returns defensive snapshots and exact hash',t=>{
    const {dir,cache}=fixture(t);assert.equal(cache.read(key,identity),null);
    const b=bytes(),expected=Buffer.from(b),record=cache.publish(key,identity,b);b.fill(0);
    const reopened=createSpirvArtifactCache(dir),read=reopened.read(key,identity);
    assert.equal(record.artifactSha256,hash(expected));assert.deepEqual(read.record,record);
    assert.deepEqual(read.bytes,expected);read.bytes.fill(0);
    assert.deepEqual(reopened.read(key).bytes,expected);
    assert.deepEqual(reopened.publish(key,identity,expected),record);
    assert.deepEqual(fs.readdirSync(dir),[key+'.spv-cache']);
});
test('reject path traversal, invalid binary, identity mismatch and conflicting immutable publication',t=>{
    const {cache,dir}=fixture(t),b=bytes();
    assert.throws(()=>createSpirvArtifactCache('relative'),/absolute/);
    assert.throws(()=>cache.read('../outside'),/SHA-256/);
    assert.throws(()=>cache.publish(key,identity,Buffer.alloc(24)),/SPIR-V bytes/);
    cache.publish(key,identity,b);
    assert.throws(()=>cache.read(key,'c'.repeat(64)),/identity mismatch/);
    b.writeUInt32LE(1,20);
    assert.throws(()=>cache.publish(key,identity,b),/Conflicting compiled artifact/);
    assert.deepEqual(cache.read(key).bytes,bytes());
    assert.deepEqual(fs.readdirSync(dir),[key+'.spv-cache']);
});
test('corrupted, truncated, oversized and malformed cache records fail closed',t=>{
    const {cache,file}=fixture(t);cache.publish(key,identity,bytes());
    const original=fs.readFileSync(file),changed=Buffer.from(original);changed[changed.length-1]^=1;
    fs.writeFileSync(file,changed);assert.throws(()=>cache.read(key),/SHA-256 mismatch/);
    fs.writeFileSync(file,original.subarray(0,-1));assert.throws(()=>cache.read(key),/byte count/);
    const header=Buffer.from(original);header.writeUInt32LE(8192);
    fs.writeFileSync(file,header);assert.throws(()=>cache.read(key),/header size/);
    fs.truncateSync(file,9*1024*1024);assert.throws(()=>cache.read(key),/file size/);
});
