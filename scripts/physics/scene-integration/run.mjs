// Qualification against the actual ccbuild ESM engine, not the isolated
// Component harness. A fresh browser process owns the engine singleton.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve, relative, isAbsolute, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const engine = resolve(here, '../../..');
const require = createRequire(resolve(engine, 'package.json'));
const { verifyPackage } = require(resolve(here, '../package-box2d-wasm.cjs'));
const chrome = process.env.COCOS_TEST_CHROME;
const packageRoot = process.env.COCOS_BOX2D_WASM_PACKAGE;
const digest = process.env.COCOS_BOX2D_WASM_MANIFEST_SHA256;
assert.ok(chrome && packageRoot && digest, 'Explicit Chrome, solver package and trusted manifest digest required');
const { files } = verifyPackage(packageRoot, digest);
files.set('manifest.json',await readFile(resolve(packageRoot,'manifest.json')));
const editorOutput=process.env.COCOS_PHYSICS_EDITOR_OUTPUT;
const editorFiles=new Map();
if(editorOutput){
    const exported=verifyPackage(resolve(editorOutput,'physics'),digest);
    for(const [name,bytes] of exported.files){
        assert.deepEqual(bytes,files.get(name),'Editor changed solver file '+name);
    }
    assert.deepEqual(await readFile(resolve(editorOutput,'physics/manifest.json')),files.get('manifest.json'));
    for(const name of ['physics-player-bootstrap.mjs','physics-settings.json']){
        const file=resolve(editorOutput,name);
        const info=await stat(file);
        assert.ok(info.isFile()&&info.size>0&&info.size<=65536,'Invalid Editor output '+name);
        editorFiles.set(name,await readFile(file));
    }
    const scenePath=resolve(editorOutput,'scenes/current.cocos.scene');
    const sceneInfo=await stat(scenePath);
    assert.ok(sceneInfo.isFile()&&sceneInfo.size>0&&sceneInfo.size<=1024*1024,'Invalid Editor native scene output');
    const sceneBytes=await readFile(scenePath);
    const table=JSON.parse(sceneBytes.toString('utf8'));
    assert.ok(Array.isArray(table)&&table[0]?.__type__==='cc.SceneAsset','Expected actual Editor SceneAsset object table');
    for(const [type,count] of [['cc.RigidBody2D',2],['cc.BoxCollider2D',1],['cc.CircleCollider2D',1],['cc.SpringJoint2D',1]]){
        assert.equal(table.filter(record=>record?.__type__===type).length,count,'Editor scene component count: '+type);
    }
    editorFiles.set('fixtures/editor-physics.scene',sceneBytes);
    const prefabPath=resolve(editorOutput,'native-prefabs/AllJoints.prefab');
    const prefabInfo=await stat(prefabPath);
    assert.ok(prefabInfo.isFile()&&prefabInfo.size>0&&prefabInfo.size<=1024*1024,'Invalid Editor native prefab output');
    const prefabBytes=await readFile(prefabPath);
    const prefabTable=JSON.parse(prefabBytes.toString('utf8'));
    assert.ok(Array.isArray(prefabTable)&&prefabTable[0]?.__type__==='cc.Prefab','Expected actual Editor Prefab table');
    for(const name of ['Distance','Spring','Fixed','Hinge','Slider','Wheel','Relative','Mouse']){
        assert.equal(prefabTable.filter(record=>record?.__type__==='cc.'+name+'Joint2D').length,1,'Editor prefab joint count: '+name);
    }
    assert.equal(prefabTable.filter(record=>record?.__type__==='cc.RigidBody2D').length,8);
    assert.equal(prefabTable.filter(record=>record?.__type__==='cc.CircleCollider2D').length,7);
    editorFiles.set('fixtures/editor-joints.prefab',prefabBytes);
    const collisionPath=resolve(editorOutput,'native-prefabs/CollisionPairs.prefab');
    const collisionInfo=await stat(collisionPath);
    assert.ok(collisionInfo.isFile()&&collisionInfo.size>0&&collisionInfo.size<=1024*1024,'Invalid Editor collision prefab output');
    const collisionBytes=await readFile(collisionPath);
    const collisionTable=JSON.parse(collisionBytes.toString('utf8'));
    assert.ok(Array.isArray(collisionTable)&&collisionTable[0]?.__type__==='cc.Prefab','Expected actual collision Prefab table');
    assert.equal(collisionTable.filter(record=>record?.__type__==='cc.RigidBody2D').length,4);
    assert.equal(collisionTable.filter(record=>record?.__type__==='cc.CircleCollider2D').length,4);
    editorFiles.set('fixtures/editor-collision.prefab',collisionBytes);
    const collisionMatrix=Object.fromEntries(Array.from({length:32},(_,i)=>[i,0]));
    Object.assign(collisionMatrix,{0:1,1:2147483648,31:2});
    const exportedSettings=JSON.parse(editorFiles.get('physics-settings.json').toString('utf8'));
    assert.deepEqual(exportedSettings,{physics:{backend2D:'cocos.box2d-v3-components',collisionMatrix,box2DWasm:{
        baseUrl:'./physics/',expectedManifestSha256:digest,capacity:48,solverSubsteps:4,timeoutMs:30000,
    }}},'Editor settings contract mismatch');
    // Serve the verified published output rather than original source bytes.
    for(const [name,bytes] of exported.files)files.set(name,bytes);
    files.set('manifest.json',await readFile(resolve(editorOutput,'physics/manifest.json')));
}
const temp = await mkdtemp(resolve(tmpdir(), 'cocos-physics-scene-'));
const out = resolve(temp,'engine');
let server, browser, deadline, stderr = '', wasmRequests = 0, editorWasmRequests = 0, bootstrapRequests = 0, editorSceneRequests = 0, editorPrefabRequests = 0, editorCollisionRequests = 0;

function inside(root, name) {
    const file = resolve(root, name), rel = relative(root, file);
    if (rel === '..' || rel.startsWith('..'+sep) || isAbsolute(rel)) throw Error('Path outside engine root');
    return file;
}
const mime = { '.js':'text/javascript', '.mjs':'text/javascript', '.json':'application/json',
    '.wasm':'application/wasm', '.html':'text/html' };
function stop(signal) {
    if (!browser?.pid) return;
    try { if(process.platform!=='win32') process.kill(-browser.pid,signal); else browser.kill(signal); }
    catch(e) { if(e.code!=='ESRCH') throw e; }
}
try {
    const { buildEngine } = require('@cocos/ccbuild');
    // The framework feature exports the opt-in backend but does not import
    // a legacy solver. Keep the same browser build profile as editor smoke.
    const build = await buildEngine({ engine, out, moduleFormat:'esm', mode:'BUILD', platform:'HTML5',
        features:['base','2d','ui','gfx-webgl','legacy-pipeline','physics-2d-framework'],
        split:false, compress:false, sourceMap:false });
    if(build.hasCriticalWarns) throw Error('Engine build reported critical warnings');
    const entry=build.exports?.cc||'cc.js';
    await stat(inside(out,entry));
    const engineURL=name=>'/engine/'+name.replace(/^\.\//,'');
    const aliases=Object.fromEntries(Object.entries(build.chunkAliases||{}).map(([k,v])=>[k,engineURL(v)]));
    const config=JSON.stringify({ entry:engineURL(entry),manifestSha256:digest,editorBootstrap:!!editorOutput });
    // PAL ScreenAdapter resolves these real DOM elements during ESM evaluation.
    const html='<!doctype html><meta charset="utf-8"><body>'
        +'<div id="GameDiv"><div id="Cocos3dGameContainer"><canvas id="GameCanvas" width="640" height="480"></canvas></div></div>'
        +'<p>Running actual engine physics scene test</p>'
        +'<script type="importmap">'+JSON.stringify({imports:aliases}).replace(/</g,'\\u003c')+'</script>'
        +'<script type="module" src="/browser.mjs"></script>';
    let receive, reject;
    const resultPromise=new Promise((ok,fail)=>{receive=ok;reject=fail;});
    const debugPackets=[];
    server=createServer(async(req,res)=>{
        try {
            const url=new URL(req.url,'http://127.0.0.1');
            // Isolated CI endpoint, not a production Rust server or
            // bootstrap implementation. Real Chromium fetch and WASM data.
            if(req.method==='POST'&&req.url==='/__cocos_debug/physics-2d/v1/frame'){
                const host='127.0.0.1:'+server.address().port;
                assert.equal(req.headers.host,host);
                assert.equal(req.headers.origin,'http://'+host);
                assert.equal(req.headers.authorization,'Bearer '+'ab'.repeat(32));
                assert.equal(req.headers['content-type'],'application/json');
                assert.equal(req.headers.cookie,undefined);
                assert.equal(req.headers.referer,undefined);
                assert.ok(debugPackets.length<2);
                let size=0;const chunks=[];
                for await(const chunk of req){
                    size+=chunk.length;
                    assert.ok(size<=2*1024*1024);
                    chunks.push(chunk);
                }
                const packet=JSON.parse(Buffer.concat(chunks).toString('utf8'));
                assert.equal(packet.version,1);
                assert.equal(packet.kind,'physics-debug-2d');
                assert.equal(packet.session,'0123456789abcdef0123456789abcdef');
                assert.equal(packet.sequence,debugPackets.length+1);
                assert.equal(packet.frame.version,1);
                assert.equal(packet.frame.units,'game-units');
                assert.equal(packet.frame.lines.length,debugPackets.length===0?33:0);
                debugPackets.push(packet);
                res.writeHead(204,{'Cache-Control':'no-store'}).end();return;
            }
            if(req.method==='POST'&&url.pathname==='/result'){
                let size=0,body='';
                for await(const chunk of req){size+=chunk.length;if(size>128*1024)throw Error('Result too large');body+=chunk.toString();}
                const result=JSON.parse(body);res.end('ok');receive(result);return;
            }
            if(req.method!=='GET'){res.writeHead(405).end();return;}
            res.setHeader('Cache-Control','no-store');
            if(url.pathname==='/'){res.setHeader('Content-Type','text/html');res.end(html);return;}
            if(url.pathname==='/config.json'){res.setHeader('Content-Type','application/json');res.end(config);return;}
            const editorFile=editorFiles.get(url.pathname.slice(1));
            if(editorFile){
                if(url.pathname==='/physics-player-bootstrap.mjs')bootstrapRequests++;
                if(url.pathname==='/fixtures/editor-physics.scene')editorSceneRequests++;
                if(url.pathname==='/fixtures/editor-joints.prefab')editorPrefabRequests++;
                if(url.pathname==='/fixtures/editor-collision.prefab')editorCollisionRequests++;
                res.setHeader('Content-Type',mime[extname(url.pathname)]||'application/json');res.end(editorFile);return;
            }
            const prefix=url.pathname.startsWith('/solver/')?'/solver/':
                editorOutput&&url.pathname.startsWith('/physics/')?'/physics/':null;
            if(prefix){
                const name=url.pathname.slice(prefix.length), bytes=files.get(name);
                if(!bytes){res.writeHead(404).end();return;}
                if(name.endsWith('.wasm')){
                    wasmRequests++;
                    if(prefix==='/physics/')editorWasmRequests++;
                }
                res.setHeader('Content-Type',mime[extname(name)]||'text/plain');res.end(bytes);return;
            }
            const assetFixture=url.pathname==='/fixtures/physics.scene'?'physics.scene':
                url.pathname==='/fixtures/physics.prefab'?'physics.prefab':null;
            if(assetFixture){
                res.setHeader('Content-Type','application/json');
                res.end(await readFile(resolve(here,'fixtures',assetFixture)));
                return;
            }
            const file=url.pathname==='/browser.mjs'?resolve(here,'browser.mjs'):
                url.pathname.startsWith('/engine/')?inside(out,decodeURIComponent(url.pathname.slice(8))):null;
            if(!file||!(await stat(file)).isFile()){res.writeHead(404).end();return;}
            res.setHeader('Content-Type',mime[extname(file)]||'application/octet-stream');
            const stream=createReadStream(file);stream.on('error',()=>res.destroy());stream.pipe(res);
        }catch(error){res.writeHead(404).end(String(error));}
    });
    await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
    browser=spawn(chrome,['--headless','--disable-dev-shm-usage','--disable-gpu','--no-first-run','--no-default-browser-check',
        ...(process.env.COCOS_CHROMIUM_NO_SANDBOX==='1'?['--no-sandbox']:[]),
        '--user-data-dir='+resolve(temp,'profile'),'http://127.0.0.1:'+server.address().port+'/'],
        {stdio:['ignore','ignore','pipe'],detached:process.platform!=='win32'});
    browser.stderr.on('data',d=>{stderr=(stderr+d.toString()).slice(-16000);});
    browser.once('error',reject);
    browser.once('exit',code=>reject(Error('Chromium exited before result: '+code+'\n'+stderr)));
    deadline=setTimeout(()=>reject(Error('Scene qualification timed out (120s)\n'+stderr)),120000);
    const result=await resultPromise;
    console.log(JSON.stringify(result,null,2));
    assert.equal(result.status,'pass',result.error||'Scene qualification failed');
    assert.ok(Array.isArray(result.checks)&&result.checks.includes('Serialized assets and both prefab policies qualified')
        &&result.checks.includes('Scene teardown releases all 48 resource slots'),'Incomplete scene and asset qualification');
    assert.ok(result.checks.includes('Runtime loader verified package and initialized real host'),'Missing runtime loader qualification');
    assert.ok(result.checks.includes('Runtime bounded package transport completed'),'Missing transport qualification');
    assert.ok(result.checks.includes('Runtime debug snapshot qualified'),'Missing runtime debug snapshot qualification');
    assert.ok(result.checks.includes('Runtime debug line submission qualified'),'Missing runtime debug line submission qualification');
    assert.ok(result.checks.includes('Runtime debug sampling qualified'),'Missing runtime debug sampling qualification');
    assert.ok(result.checks.includes('Runtime debug browser transport qualified'),'Missing runtime debug browser transport qualification');
    assert.deepEqual(debugPackets.map(p=>p.sequence),[1,2]);
    assert.equal(debugPackets[0].frame.lines.filter(l=>l.role==='sensor-outline').length,16);
    assert.equal(debugPackets[0].frame.lines.filter(l=>l.role==='geometry-aabb').length,8);
    assert.equal(debugPackets[0].frame.lines.filter(l=>l.role==='joint-link').length,1);
    assert.deepEqual(debugPackets[1].frame.lines,[]);
    assert.ok(result.checks.includes('Startup delegate coalesces and does not create world'),'Missing settings startup qualification');
    assert.equal(wasmRequests,2,'Expected two explicit bounded WASM fetches (tamper probe and startup), no factory refetch');
    if(editorOutput){
        assert.ok(result.checks.includes('Actual Editor bootstrap prepared Engine settings'),'Missing actual Editor bootstrap qualification');
        assert.ok(result.checks.includes('Actual Editor package simulation qualified'),'Missing actual Editor runtime qualification');
        assert.ok(result.checks.includes('Actual Rust-exported Physics SceneAsset qualified'),'Missing actual Rust scene qualification');
        assert.equal(editorSceneRequests,1,'Expected exactly one actual Editor scene request');
        assert.ok(result.checks.includes('Actual Rust-exported all-Joint Prefab qualified'),'Missing actual Rust all-Joint Prefab qualification');
        assert.equal(editorPrefabRequests,1,'Expected exactly one actual Editor prefab request');
        assert.ok(result.checks.includes('Actual Rust-exported collision matrix qualified'),'Missing actual Rust collision matrix qualification');
        assert.equal(editorCollisionRequests,1,'Expected exactly one actual Editor collision prefab request');
        assert.equal(bootstrapRequests,1,'Expected exactly one published Editor bootstrap import');
        assert.equal(editorWasmRequests,1,'Expected one WASM fetch from Editor package URL');
    }
}finally{
    clearTimeout(deadline);
    if(browser){stop('SIGTERM');await new Promise(ok=>setTimeout(ok,300));stop('SIGKILL');}
    if(server){server.closeAllConnections?.();await new Promise(ok=>server.close(ok));}
    await rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
