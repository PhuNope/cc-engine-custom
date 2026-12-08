'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {stripTypeScriptTypes}=require('node:module');
const {createHash,webcrypto}=require('node:crypto');
const source=name=>readFileSync(resolve(__dirname,'../../cocos/physics-2d/box2d-v3',name),'utf8');
const url=code=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code,{mode:'transform'})).toString('base64');
const loaderUrl=url(source('wasm-loader.ts').replace("from './wasm-host';",'from '+JSON.stringify(url(source('wasm-host.ts')))+';'));
const runtime=import(loaderUrl);
const transport=import(url(source('wasm-transport.ts').replace("from './wasm-loader';",'from '+JSON.stringify(loaderUrl)+';')));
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

const baseUrl='https://physics.example.test/package/';
const optionsFor=input=>({baseUrl,expectedManifestSha256:input.expectedManifestSha256});
function streamed(bytes){
    return new Response(new ReadableStream({start(controller){
        const middle=Math.floor(bytes.length/2);
        controller.enqueue(bytes.slice(0,middle));controller.enqueue(bytes.slice(middle));controller.close();
    }}));
}
test('bounded transport authenticates manifest before downloading exact WASM bytes',async()=>{
    const {downloadBox2DWasmPackage}=await transport;
    const input=fixture(),calls=[];
    const downloaded=await downloadBox2DWasmPackage(optionsFor(input),async (url,init)=>{
        calls.push(url);assert.equal(init.redirect,'error');assert.equal(init.credentials,'omit');
        assert.equal(init.cache,'no-store');assert.equal(init.referrerPolicy,'no-referrer');
        return streamed(calls.length===1?input.manifest:input.wasm);
    },webcrypto.subtle);
    assert.deepEqual(calls,[baseUrl+'manifest.json',baseUrl+'cocos-box2d-wasm-host.wasm']);
    assert.deepEqual(downloaded,input);
    for(const bad of [{...input,expectedManifestSha256:'0'.repeat(64)},fixture(m=>{m.abiVersion=2;})]){
        let count=0;
        await assert.rejects(downloadBox2DWasmPackage(optionsFor(bad),async()=>{count++;return streamed(bad.manifest);},webcrypto.subtle),
            /manifest integrity|metadata/);
        assert.equal(count,1);
    }
});
test('transport rejects redirects, oversized or truncated decoded streams and unsafe origins',async()=>{
    const {downloadBox2DWasmPackage}=await transport;
    const input=fixture(),options=optionsFor(input);
    for(const badUrl of ['http://example.test/','https://user:password@example.test/','https://example.test/path','https://example.test/?q=1','http://127.0.0.1/']){
        await assert.rejects(downloadBox2DWasmPackage({...options,baseUrl:badUrl},()=>assert.fail('unsafe URL fetched'),webcrypto.subtle),/HTTPS/);
    }
    await assert.rejects(downloadBox2DWasmPackage(options,async()=>new Response(null,{status:302}),webcrypto.subtle),/HTTP response/);
    await assert.rejects(downloadBox2DWasmPackage(options,async()=>streamed(new Uint8Array(65537)),webcrypto.subtle),/byte limit/);
    for(const bytes of [new Uint8Array(9),new Uint8Array(7)]){
        let count=0;
        await assert.rejects(downloadBox2DWasmPackage(options,async()=>streamed(++count===1?input.manifest:bytes),webcrypto.subtle),/byte limit|Truncated/);
        assert.equal(count,2);
    }
});
test('transport cancellation and timeout abort request without fallback',async()=>{
    const {downloadBox2DWasmPackage}=await transport;
    const input=fixture(),options=optionsFor(input),controller=new AbortController();
    controller.abort();
    await assert.rejects(downloadBox2DWasmPackage({...options,signal:controller.signal},()=>assert.fail('aborted request fetched'),webcrypto.subtle),/cancelled/);
    const pendingFetch=async(url,{signal})=>new Promise((resolve,reject)=>{
        signal.addEventListener('abort',()=>reject(Error('aborted')), {once:true});
    });
    await assert.rejects(downloadBox2DWasmPackage({...options,timeoutMs:5},pendingFetch,webcrypto.subtle),/timed out/);
    const active=new AbortController();
    const pending=downloadBox2DWasmPackage({...options,signal:active.signal},pendingFetch,webcrypto.subtle);
    active.abort();
    await assert.rejects(pending,/cancelled/);
    let calls=0;
    await assert.rejects(downloadBox2DWasmPackage({...options,baseUrl:'http://127.0.0.1:1234/solver/',allowLoopbackHttp:true},
        async()=>{calls++;return new Response(null,{status:404});},webcrypto.subtle),/HTTP response/);
    assert.equal(calls,1);
});

test('startup settings validate resource bounds and reject executable/transport policy fields',async()=>{
    const {parseBox2DWasmStartupSettings}=await import(url(source('startup-config.ts')));
    const valid={baseUrl:'https://example.test/solver/',expectedManifestSha256:'a'.repeat(64),capacity:48,solverSubsteps:4};
    const config=parseBox2DWasmStartupSettings(valid);
    assert.equal(config.capacity,48);assert.ok(Object.isFrozen(config));
    for(const bad of [null,{...valid,capacity:0},{...valid,capacity:65537},{...valid,solverSubsteps:17},
        {...valid,timeoutMs:120001},{...valid,expectedManifestSha256:'invalid'},{...valid,allowLoopbackHttp:true},
        {...valid,factory:'remote.mjs'}])assert.throws(()=>parseBox2DWasmStartupSettings(bad));
});
