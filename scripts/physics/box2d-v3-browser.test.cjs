'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { stripTypeScriptTypes } = require('node:module');
const { verifyPackage } = require('./package-box2d-wasm.cjs');

const chrome = process.env.COCOS_TEST_CHROME;
const root = process.env.COCOS_BOX2D_WASM_PACKAGE;
const digest = process.env.COCOS_BOX2D_WASM_MANIFEST_SHA256;
assert.ok(chrome && root && digest, 'Explicit Chrome, WASM package and trusted digest required');
const { files, manifest } = verifyPackage(root, digest);
const source = name => fs.readFileSync(path.join(__dirname, '../../cocos', name), 'utf8');
const transpile = code => stripTypeScriptTypes(code, { mode: 'transform' });

test('package rejects wrong digest and modified WASM even with valid original manifest', () => {
    assert.throws(() => verifyPackage(root, '0'.repeat(64)), /manifest integrity/);
    const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'cocos-wasm-tamper-'));
    try {
        for (const name of fs.readdirSync(root)) fs.copyFileSync(path.join(root, name), path.join(copy, name));
        const wasm = path.join(copy, 'cocos-box2d-wasm-host.wasm');
        const bytes = fs.readFileSync(wasm);
        bytes[bytes.length - 1] ^= 1;
        fs.writeFileSync(wasm, bytes);
        assert.throws(() => verifyPackage(copy, digest), /inventory or metadata/);
    } finally { fs.rmSync(copy, { recursive: true, force: true }); }
});

test('real browser loads packaged solver and runs TypeScript world', { timeout: 60000 }, async () => {
    const routes = new Map();
    const add = (url, type, body) => routes.set(url, { type, body });
    add('/lifecycle.js', 'text/javascript', transpile(source('physics-shared/world-lifecycle.ts')));
    add('/host-world.js', 'text/javascript', transpile(source('physics-2d/box2d-v3/host-world.ts')
        .replace("'../../physics-shared/world-lifecycle'", "'/lifecycle.js'")));
    add('/wasm-host.js', 'text/javascript', transpile(source('physics-2d/box2d-v3/wasm-host.ts')));
    for (const [name, bytes] of files) {
        add('/' + name, name.endsWith('.wasm') ? 'application/wasm' : name.endsWith('.mjs') ? 'text/javascript' : 'text/plain', bytes);
    }
    add('/manifest.json', 'application/json', JSON.stringify(manifest));
    add('/', 'text/html', '<!doctype html><body><script type="module" src="/fixture.js"></script></body>');
    add('/fixture.js', 'text/javascript', `
        import createModule from '/cocos-box2d-wasm-host.mjs';
        import { Box2DV3HostWorld } from '/host-world.js';
        import { Box2DV3WasmHost } from '/wasm-host.js';
        const check = (v, message) => { if (!v) throw Error(message); };
        const near = (v, e, t) => check(Number.isFinite(v) && Math.abs(v-e)<=t, 'Expected '+v+' near '+e);
        let a, b;
        try {
            check(typeof process === 'undefined' && typeof require === 'undefined', 'Not a browser runtime');
            const module = await createModule();
            const host = new Box2DV3WasmHost(module);
            const config = {gravity:{x:0,y:-320}, unitsPerMeter:32, capacity:16, solverSubsteps:4};
            a = new Box2DV3HostWorld(host,config);
            b = new Box2DV3HostWorld(host,{...config,gravity:{x:0,y:0}});
            const floor = a.createBody('static',{x:0,y:-32},0);
            a.createBox(floor,320,32,1);
            const body = a.createBody('dynamic',{x:0,y:128},0);
            const shape = a.createCircle(body,16,1);
            const other = b.createBody('kinematic',{x:0,y:0},0);
            b.createCircle(other,16,1);
            b.setVelocity(other,{x:32,y:0});
            a.setAllowSleep(false);
            a.setGravity({x:0,y:-320});
            a.setTransform(body,{x:0,y:128},0);
            const before = a.readBodies([body])[0];
            const old = module.HEAPU8.buffer;
            const ptr = module._malloc(module.HEAPU8.byteLength);
            check(ptr && old !== module.HEAPU8.buffer,'WASM memory did not grow');
            module._free(ptr);
            for(let i=0;i<180;i++){
                a.stepFixed(1/60);
                if(i<60)b.stepFixed(1/60);
                if(i===29)check(a.readBodies([body])[0].position.y<112,'Gravity failed');
            }
            const [settled,ground]=a.readBodies([body,floor]);
            near(settled.position.y,16,4.8);near(settled.velocity.y,0,4.8);
            near(ground.position.y,-32,.01);near(before.position.y,128,.01);
            near(b.readBodies([other])[0].position.x,32,.5);
            let rejected=false;try{a.readBodies([other]);}catch{rejected=true;}check(rejected,'Foreign handle accepted');
            a.destroyShape(shape);a.destroyBody(body);
            rejected=false;try{a.readBodies([body]);}catch{rejected=true;}check(rejected,'Stale handle accepted');
            a.close();a=null;b.stepFixed(1/60);b.close();b=null;
            await fetch('/result',{method:'POST',body:JSON.stringify({ok:true,y:settled.position.y,vy:settled.velocity.y})});
        }catch(e){
            await fetch('/result',{method:'POST',body:JSON.stringify({ok:false,error:String(e)})});
        }finally{if(a)a.close();if(b)b.close();}
    `);
    let report;
    const reported = new Promise(resolve => { report = resolve; });
    let wasmRequests = 0;
    const server = http.createServer((req, res) => {
        if (req.url === '/result' && req.method === 'POST') {
            let body = '';
            req.on('data', chunk => { body += chunk; if (body.length > 4096) req.destroy(); });
            req.on('end', () => { res.end('ok'); report(body); });
            return;
        }
        const route = req.method === 'GET' && routes.get(req.url);
        if (!route) { res.writeHead(404).end(); return; }
        if (req.url.endsWith('.wasm')) wasmRequests++;
        res.writeHead(200, { 'Content-Type': route.type, 'Cache-Control': 'no-store' });
        res.end(route.body);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cocos-box2d-browser-'));
    const child = spawn(chrome, ['--headless', '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu',
        '--disable-breakpad', '--disable-crash-reporter', '--no-first-run', '--no-default-browser-check',
        '--user-data-dir=' + profile, 'http://127.0.0.1:' + server.address().port], { stdio: 'ignore', detached: true });
    const exited = new Promise((resolve, reject) => { child.on('error', reject); child.on('close', resolve); });
    const stop = signal => {
        if (child.pid) try { process.kill(-child.pid, signal); } catch (e) { if (e.code !== 'ESRCH') throw e; }
    };
    let timer;
    try {
        const raw = await Promise.race([reported, exited.then(code => { throw Error('Chrome exited: ' + code); }),
            new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Browser timeout')), 40000); })]);
        const result = JSON.parse(raw);
        assert.equal(result.ok, true, result.error);
        assert.ok(wasmRequests > 0, 'Browser did not request actual WASM');
        console.log('browser Box2D result:', result);
    } finally {
        clearTimeout(timer);
        stop('SIGTERM');
        await new Promise(resolve => setTimeout(resolve, 300));
        stop('SIGKILL');
        await exited.catch(() => {});
        server.close();
        try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
        catch (e) { if (!['ENOTEMPTY','EBUSY','EPERM'].includes(e.code)) throw e; }
    }
});
