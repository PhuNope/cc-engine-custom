'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {stripTypeScriptTypes}=require('node:module');
const {createHash,webcrypto}=require('node:crypto');
const source=name=>readFileSync(resolve(__dirname,'../../cocos/physics-2d/box2d-v3',name),'utf8');
const url=code=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code,{mode:'transform'})).toString('base64');
const runtime=import(url(source('wasm-loader.ts').replace("from './wasm-host';",'from '+JSON.stringify(url(source('wasm-host.ts')))+';')));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const wasm=Uint8Array.of(0,97,115,109,1,0,0,0);
function fixture(change=()=>{},binary=wasm){
    const manifest={version:1,backend:'box2d-v3',solverVersion:'3.2.0',abiVersion:1,target:'wasm32-scalar-single-thread',
        toolchain:'emscripten-4.0.10',sourceCommit:'a'.repeat(40),sourceInventorySha256:'b'.repeat(64),
        initialMemoryBytes:16777216,maximumMemoryBytes:268435456,
        files:['cocos-box2d-wasm-host.mjs','cocos-box2d-wasm-host.wasm','LICENSE.box2d'].map(path=>({path,bytes:binary.length,sha256:sha(binary)}))};
    change(manifest);
    const bytes=new TextEncoder().encode(JSON.stringify(manifest));
    return {manifest:bytes,expectedManifestSha256:sha(bytes),wasm:new Uint8Array(binary)};
}
test('rejects untrusted package before factory invocation',async()=>{
    const {loadBox2DWasmHost}=await runtime;
    const never=()=>assert.fail('factory must not run');
    const cases=[
        [{...fixture(),expectedManifestSha256:'0'.repeat(64)},/manifest integrity/],
        [{...fixture(),expectedManifestSha256:''},/Trusted physics/],
        [fixture(m=>{m.abiVersion=2;}),/metadata/],
        [fixture(m=>{m.target='wasm32-threaded';}),/metadata/],
        [fixture(m=>{m.files[0].path='../host.mjs';}),/file record/],
        [fixture(m=>{m.files.pop();}),/inventory/],
        [fixture(m=>{m.files[1].bytes++;}),/size mismatch/],
        [fixture(m=>{m.files[1].sha256='0'.repeat(64);}),/WASM integrity/],
        [fixture(()=>{},Uint8Array.of(1,2,3)),/Invalid physics WASM/],
    ];
    for(const [input,error] of cases)await assert.rejects(loadBox2DWasmHost(input,never,webcrypto.subtle),error);
});
test('snapshots inputs before await, passes verified bytes to factory and rejects invalid module',async()=>{
    const {loadBox2DWasmHost}=await runtime;
    const input=fixture();let calls=0;
    const pending=loadBox2DWasmHost(input,async options=>{
        calls++;assert.deepEqual(options.wasmBinary,wasm);
        return {}; // deliberately invalid module; real ABI tested in browser
    },webcrypto.subtle);
    input.manifest.fill(0);input.wasm.fill(0);
    await assert.rejects(pending,/Unsupported Box2D WASM ABI/);
    assert.equal(calls,1);
});
