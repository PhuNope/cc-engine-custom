'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const os=require('node:os');
const {spawn}=require('node:child_process');
const {stripTypeScriptTypes}=require('node:module');
const chrome=process.env.COCOS_TEST_CHROME;
test('real browser IndexedDB CAS, reopen, cache persistence and corruption rejection',{skip:!chrome,timeout:45000},async()=>{
    const source=fs.readFileSync(path.join(__dirname,'../../cocos/asset/asset-manager/shader-delivery-indexeddb.ts'),'utf8');
    const moduleSource=stripTypeScriptTypes(source,{mode:'transform'});
    const html=`<!doctype html><body>RUNNING<script type="module">
    import {IndexedDbShaderDeliveryStore as Store} from '/store.js';
    const assert=(v)=>{if(!v)throw Error('assertion failed');};
    const ns=JSON.stringify(['game','studio','stable']), a={sequence:7,manifestSha256:'a'.repeat(64)}, b={sequence:8,manifestSha256:'b'.repeat(64)};
    const id='c'.repeat(64);
    try {
        let first=await Store.open(indexedDB,'fixture'), second=await Store.open(indexedDB,'fixture');
        assert(await first.read(ns)===null);
        const wins=await Promise.all([first.compareAndSet(ns,null,a),second.compareAndSet(ns,null,b)]);
        assert(wins.filter(Boolean).length===1);
        const accepted=await first.read(ns);
        assert(accepted.sequence===(wins[0]?7:8));
        await first.cache.put(id,new Uint8Array([1,2,3]));
        first.close();second.close();
        first=await Store.open(indexedDB,'fixture');
        assert((await first.read(ns)).sequence===accepted.sequence);
        assert((await first.cache.read(id)).join(',')==='1,2,3');
        assert(await first.cache.read('d'.repeat(64))===null);
        assert(await first.compareAndSet(ns,null,b)===false);
        let rejected=false;try{await first.compareAndSet(ns,accepted,{sequence:1,manifestSha256:id});}catch{rejected=true;}
        assert(rejected);
        const active={sequence:9,manifestSha256:id,manifest:new Uint8Array([1,2]),signature:new Uint8Array([3])};
        assert(await first.commitActive(ns,accepted,active));
        assert((await first.read(ns)).sequence===9);
        assert((await first.readActive(ns)).manifest.join(',')==='1,2');
        assert(await first.commitActive(ns,accepted,active)===false);
        rejected=false;try{await first.compareAndSet(ns,active,{sequence:10,manifestSha256:id});}catch{rejected=true;}assert(rejected);
        first.close();first=await Store.open(indexedDB,'fixture');
        assert((await first.readActive(ns)).sequence===9);
        assert((await first.readActive(ns)).signature[0]===3);
        first.close();
        const raw=await new Promise((resolve,reject)=>{const q=indexedDB.open('cocos-shader-delivery-fixture',1);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});
        await new Promise((resolve,reject)=>{const tx=raw.transaction('sequences','readwrite');tx.objectStore('sequences').put({namespace:ns,sequence:0,manifestSha256:id});tx.oncomplete=resolve;tx.onabort=reject;});
        raw.close();first=await Store.open(indexedDB,'fixture');
        rejected=false;try{await first.read(ns);}catch{rejected=true;}assert(rejected);
        first.close();await fetch('/result',{method:'POST',body:'INDEXEDDB_PASS'});
    }catch(e){await fetch('/result',{method:'POST',body:'INDEXEDDB_FAIL '+e.message});}
    </script></body>`;
    let report;
    const reported=new Promise(resolve=>{report=resolve;});
    const server=http.createServer((req,res)=>{
        if(req.url==='/result'&&req.method==='POST'){
            let result='';
            req.on('data',b=>{result+=b;if(result.length>4096)req.destroy();});
            req.on('end',()=>{res.end('ok');report(result);});return;
        }
        res.setHeader('Content-Type',req.url==='/store.js'?'text/javascript':'text/html');
        res.end(req.url==='/store.js'?moduleSource:html);
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const profile=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP||os.tmpdir(),'cocos-idb-'));
    try{
        const group=process.platform!=='win32';
        const child=spawn(chrome,['--headless','--no-sandbox','--disable-dev-shm-usage','--disable-gpu',
            '--disable-breakpad','--disable-crash-reporter','--no-first-run','--no-default-browser-check',
            '--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port],
            {stdio:['ignore','ignore','ignore'],detached:group});
        const stop=(signal)=>{
            if(!child.pid)return;
            try{if(group)process.kill(-child.pid,signal);else child.kill(signal);}
            catch(error){if(error.code!=='ESRCH')throw error;}
        };
        const exited=new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',resolve);});
        let timer;
        try {
            const result=await Promise.race([reported,exited.then(code=>'Chrome exited: '+code),
                new Promise(resolve=>{timer=setTimeout(()=>resolve('Browser test timed out'),30000);})]);
            assert.equal(result,'INDEXEDDB_PASS');
        } finally {
            clearTimeout(timer);
            stop('SIGTERM');
            // The browser parent can exit before its renderer/utility children.
            // Kill the isolated process group after a short grace period.
            await new Promise(resolve=>setTimeout(resolve,300));
            stop('SIGKILL');
            await exited.catch(()=>{});
        }
    }finally{
        server.close();
        try{fs.rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
        catch(error){
            // Only temporary profile cleanup races are nonfatal; keep browser
            // assertion result authoritative and let runner temp cleanup own it.
            if(!['ENOTEMPTY','EBUSY','EPERM'].includes(error.code))throw error;
            console.warn('Temporary Chrome profile cleanup deferred: '+error.code);
        }
    }
});
