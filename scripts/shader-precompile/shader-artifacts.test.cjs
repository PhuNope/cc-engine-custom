'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {verifyShaderArtifacts}=require('./shader-artifacts.cjs');
const fixture=()=>{
    const storage=new Map();
    const put=(text,dependencies=[])=>{
        const data=Buffer.from(text),sha256=createHash('sha256').update(data).digest('hex');storage.set(sha256,data);
        return {sha256,bytes:data.length,dependencies};
    };
    const common=put('common include'),effect=put('sprite shader',[common.sha256]),dlc=put('dlc shader',[common.sha256]),unused=put('unused');
    const variant=artifact=>({artifactSha256:artifact.sha256,program:'sprite',kind:'raster',defines:{TINT:true},requires:['ui']});
    const request={version:1,features:{version:1,target:'web-webgl2',enable:['ui']},toolchainSha256:'b'.repeat(64),boot:['core'],onDemand:['dlc'],packages:[{id:'core',dependencies:[],variants:[variant(effect)]},{id:'dlc',dependencies:['core'],variants:[variant(dlc)]}]};
    const manifest={version:1,artifacts:[effect,common,dlc,unused]};
    const reads=[];const reader=(id,bytes)=>{reads.push(id);assert.equal(storage.get(id).length,bytes);return storage.get(id);};
    return {request,manifest,common,effect,dlc,unused,storage,reads,reader};
};
const verify=f=>verifyShaderArtifacts(f.request,f.manifest,f.reader);
test('verify cross-package artifacts and shared include once; preserve boot and DLC jobs',()=>{
    const f=fixture(),result=verify(f),r=result.report;
    assert.equal(r.status,'artifacts-verified');assert.equal(r.buildQualified,false);
    assert.deepEqual(f.reads,[f.common.sha256,f.effect.sha256,f.dlc.sha256].sort());
    assert.equal(r.totalBytes,f.common.bytes+f.effect.bytes+f.dlc.bytes);
    assert.equal(r.jobs.length,2);assert.equal(r.jobs.find(j=>j.phase==='on-demand').artifacts.length,2);
    assert.throws(()=>result.readVerifiedArtifact(f.unused.sha256),/not verified/);
});
test('verified snapshot is independent of reader and consumer mutations',()=>{
    const f=fixture(),result=verify(f);f.storage.get(f.common.sha256).fill(0);
    const bytes=result.readVerifiedArtifact(f.common.sha256);assert.equal(bytes.toString(),'common include');bytes.fill(0);
    assert.equal(result.readVerifiedArtifact(f.common.sha256).toString(),'common include');
});
test('reject altered bytes, wrong type, size, or missing selected artifact',()=>{
    const f=fixture();f.storage.get(f.common.sha256).fill(0);assert.throws(()=>verify(f),/SHA-256 mismatch/);
    assert.throws(()=>verifyShaderArtifacts(f.request,f.manifest,()=>Buffer.alloc(0)),/size mismatch/);
    assert.throws(()=>verifyShaderArtifacts(f.request,f.manifest,()=>new Uint8Array(1)),/size mismatch/);
    f.manifest.artifacts=f.manifest.artifacts.filter(x=>x!==f.dlc);assert.throws(()=>verify(f),/Missing shader artifact/);
});
test('whole manifest rejects cycles, missing/duplicate dependencies, duplicates and oversized records before reads',()=>{
    for(const mutate of [f=>f.unused.dependencies=[f.unused.sha256],f=>f.unused.dependencies=['e'.repeat(64)],f=>f.effect.dependencies.push(f.common.sha256),f=>f.manifest.artifacts.push(f.common),f=>f.unused.bytes=9*1024*1024]) {
        const f=fixture();mutate(f);assert.throws(()=>verify(f),/cycle|Missing artifact|Duplicate|Invalid artifact size/);assert.equal(f.reads.length,0);
    }
});
test('canonical order stable, transitive manifest changes invalidate compile keys even when root bytes unchanged',()=>{
    const f=fixture(),first=verify(f).report;f.manifest.artifacts.reverse();assert.deepEqual(verify(f).report,first);
    f.common.dependencies=[f.unused.sha256];const changed=verify(f).report;
    assert.equal(first.planFingerprint,changed.planFingerprint);assert.notEqual(first.fingerprint,changed.fingerprint);
    for(const j of first.jobs)assert.notEqual(j.compileKey,changed.jobs.find(x=>x.planKey===j.planKey).compileKey);
});
test('reject aggregate budget before invoking reader',()=>{
    const f=fixture(),dependencies=[];
    for(let i=0;i<9;i++){const id=i.toString(16).padStart(64,'0');dependencies.push(id);f.manifest.artifacts.push({sha256:id,bytes:8*1024*1024,dependencies:[]});}
    f.effect.dependencies=dependencies;assert.throws(()=>verify(f),/byte budget/);assert.equal(f.reads.length,0);
});

test('explicit metadata roots verify source closure without adding compiler jobs',()=>{
    const f=fixture(),first=verify(f).report;
    const extended=verifyShaderArtifacts(f.request,f.manifest,f.reader,[f.unused.sha256]);
    assert.deepEqual(extended.report.jobs,first.jobs);
    assert.notEqual(extended.report.fingerprint,first.fingerprint);
    assert.equal(extended.readVerifiedArtifact(f.unused.sha256).toString(),'unused');
    f.storage.get(f.unused.sha256).fill(0);
    assert.throws(()=>verifyShaderArtifacts(f.request,f.manifest,f.reader,[f.unused.sha256]),/SHA-256 mismatch/);
    assert.throws(()=>verifyShaderArtifacts(f.request,f.manifest,f.reader,['f'.repeat(64)]),/Missing shader artifact/);
});
