// Actual Chromium qualification of the unmodified staged game entry.
// No generic CDP bridge, production authentication or GPU pixel claim.
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, lstat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, isAbsolute, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { stageGame, CAMERA_PROFILE } from './stage.mjs';
import { spriteLayout, spriteGroups, projectFeatures, textureRuns } from './sprite-layout.mjs';
import { verifyMaterial } from './sprite-material.mjs';
import { isSpriteProfile } from './sprite-source.mjs';
import { captureEditorFrame, validateCameraPng } from './editor-frame.mjs';
import { openGamePage } from './open-game-page.mjs';
import { stopChromiumChild } from './child-shutdown.mjs';
import { LinuxQualificationScope } from './linux-qualification-scope.mjs';
import { artifactIdentity } from './artifact-identity.mjs';
import { cameraExpectation } from './camera-expectation.mjs';
import { validateMesh,resolveMeshPath } from './camera-mesh.mjs';
import { installDebugPage } from './editor-debug-page.mjs';
const require = createRequire(import.meta.url);
const { ChromiumDebugPipe } = require('../physics/physics-debug-chromium-pipe.cjs');

function childState(child) {
    if (!child) return 'not-started';
    if (child.signalCode != null) return 'signal';
    if (child.exitCode == null) return 'live';
    return child.exitCode === 0 ? 'exit-zero' : 'exit-nonzero';
}

export async function snapshot(root) {
    const assets = new Map();
    let total = 0;
    let entries = 0;
    async function walk(dir, prefix, depth = 0) {
        assert.ok(depth <= 16 && (await lstat(dir)).isDirectory(), 'Invalid snapshot directory');
        for (const name of await readdir(dir)) {
            assert.ok(++entries <= 8192, 'Snapshot entry budget');
            const path = join(dir, name), key = prefix + name;
            const info = await lstat(path);
            if (info.isDirectory()) { await walk(path, key + '/', depth + 1); continue; }
            assert.ok(info.isFile() && info.size <= 32 * 1024 * 1024);
            const bytes = await readFile(path);
            total += bytes.length;
            assert.ok(total <= 128 * 1024 * 1024 && assets.size < 4096);
            assets.set(key, bytes);
        }
    }
    await walk(root, '/');
    return assets;
}

export async function qualifyBoot(cameraProfile, authored, whileLive, stopRequested = async () => false, { linuxScope = false, onFailure = () => {}, editorFrame, editorCI = false, inputCI = false, sceneCamera = false,gameDebug=false,systemsTransitionCI=false } = {}) {
    const chrome = editorFrame ? process.env.COCOS_MANAGED_GAME_CHROME : process.env.COCOS_TEST_CHROME;
    assert.ok(chrome && isAbsolute(chrome), 'Explicit absolute Chromium path required');
    const root = await mkdtemp(join(tmpdir(), 'cocos-managed-boot-'));
    let server, child, pipe, exited, bootFailure, chromiumShutdown, stderr = '', phase = 'stage';
    let launchAt, spawnErrorCode = null, scope, scopeCleanup;
    let scopeWasPopulated = false;
    // Capture the first failure before teardown can replace pipe state.
    // Observability is never cleanup evidence or an alternate success path.
    let failureState;
    const report = cleanup => {
        if (!failureState && !cleanup) return;
        try { onFailure({ ...(failureState ?? { phase, pipe: 'none', child: 'unknown' }), cleanup }); }
        catch {} // Diagnostic delivery must not replace the original failure.
    };
    try {
        let assetsPath;
        if (authored !== undefined) {
            phase = 'authored-snapshot';
            assert.ok(cameraProfile && typeof authored.assetsPath === 'string'
                && isAbsolute(authored.assetsPath), 'Explicit absolute authored Camera assets required');
            assert.match(authored.sceneSha256, /^[a-f0-9]{64}$/, 'Expected independent scene SHA-256 required');
            assetsPath = authored.assetsPath;
        } else {
            assetsPath = join(root, 'assets');
            await mkdir(assetsPath);
            const fixture = cameraProfile ? './fixtures/camera.scene.json' : './fixtures/boot.scene.json';
            await stageGame({ scenePath: fileURLToPath(new URL(fixture, import.meta.url)),
                assets: assetsPath, width: 640, height: 480, ...(cameraProfile ? { profile: CAMERA_PROFILE } : {}) });
        }
        const assets = await snapshot(assetsPath);
        const config = JSON.parse(assets.get('/config.json').toString('utf8'));
        assert.equal(config.version, 1);
        const sprite = isSpriteProfile(config.profile);
        if (sprite) assert.ok(cameraProfile && authored?.genericCamera && editorFrame, 'Sprite requires the Editor Camera');
        else assert.equal(config.profile, cameraProfile ? CAMERA_PROFILE : 'managed-game-webgl-scene-v1');
        const generic = authored?.genericCamera === true;
        if (generic) assert.ok(cameraProfile && whileLive !== undefined, 'Generic Camera requires live artifact qualification');
        else assert.deepEqual(config.design, { width: 640, height: 480 });
        if (authored !== undefined) {
            assert.equal(createHash('sha256').update(assets.get('/scene.json')).digest('hex'), authored.sceneSha256,
                'Detached authored scene bytes mismatch');
            assert.ok(!assets.has('/game-receipt.json'), 'Receipt must not be served');
            if (whileLive !== undefined) {
                assert.equal(artifactIdentity(assets).receiptSha256, authored.receiptSha256, 'Detached artifact receipt mismatch');
            }
        }
        const sceneMetadata=JSON.parse(assets.get('/scene.json'))[0];
        const features = projectFeatures(sceneMetadata);
        const measureProjection = inputCI && Boolean(sceneMetadata.meshV2);
        verifyMaterial(assets, features);
        const expected = generic ? cameraExpectation(assets.get('/scene.json'), config.design, config.profile) : null;
        if(gameDebug)assert.ok(generic&&editorFrame&&!sceneCamera&&!inputCI,'Game Debug requires private Game Camera');
        if(sceneCamera)assert.ok(generic&&editorFrame&&!inputCI&&expected.owner==='__EditorSceneCamera'&&expected.path.length===1,'Scene navigation requires the generated Editor Camera root child');
        let scenePosition=expected?.position;
        // Bind Scene-only transformations to the validated staged root mesh
        // inventory, never to an arbitrary node name/path from an input packet.
        const sceneTable=sceneCamera?JSON.parse(assets.get('/scene.json')):undefined;
        const sceneBindings=sceneCamera?(['meshV1','meshV2','meshV3'].some(k=>Object.hasOwn(sceneTable[0],k))?validateMesh(sceneTable):[]).map(b=>{
            const path=b.path??[b.child];
            const extent=[0,0,0];for(const i of b.mesh.indices)for(let k=0;k<3;k++)extent[k]=Math.max(extent[k],Math.abs(b.mesh.positions[i*3+k]));
            return {path,name:resolveMeshPath(sceneTable,path)._name,mesh:b.mesh,extent};
        }):undefined;
        const sceneOwners=sceneCamera?new Map(sceneBindings.filter(b=>b.path.length===1).map(b=>[b.path[0],b])):undefined;

        if (await stopRequested()) return;
        const locate = generic
            ? 'const node=' + JSON.stringify(expected?.path) + '.reduce((parent,index)=>parent?.children[index],scene);'
            : 'const node=scene?.getChildByName("BootProbe");';
        const cameraLocate = generic
            ? 'const camera=' + JSON.stringify(expected?.path) + '.reduce((parent,index)=>parent?.children[index],scene)?.getComponent(cc.Camera);'
            : 'const camera=scene?.getChildByName("RenderCamera")?.getComponent(cc.Camera);';
        const mime = { '.rgba': 'application/octet-stream', '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
            '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css' };
        const requests = new Set(), missing = new Set();
        server = createServer((req, res) => {
            const host = '127.0.0.1:' + server.address().port;
            if (req.method !== 'GET' || req.headers.host !== host) {
                res.writeHead(403).end(); return;
            }
            const path = req.url === '/' ? '/index.html' : req.url;
            const bytes = assets.get(path);
            if (!bytes) {
                if (missing.size < 32) missing.add(path.slice(0, 160));
                res.writeHead(404).end(); return;
            }
            requests.add(path);
            res.writeHead(200, { 'content-type': mime[extname(path)] || 'application/octet-stream',
                'content-length': bytes.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
            res.end(bytes);
        });
        await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok); });
        const page = 'http://127.0.0.1:' + server.address().port + '/';
        if (await stopRequested()) return;
        phase = 'chromium-launch';
        launchAt = performance.now();
        if (linuxScope) scope = await LinuxQualificationScope.create();
        const browserArgs = ['--headless', '--remote-debugging-pipe', '--user-data-dir=' + join(root, 'profile'),
            '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
            '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
            ...((!editorFrame || editorCI) && process.env.COCOS_CHROMIUM_NO_SANDBOX === '1' ? ['--no-sandbox'] : []), 'about:blank'];
        const options = { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] };
        child = scope ? scope.launch(chrome, browserArgs, options).child : spawn(chrome, browserArgs, options);
        exited = new Promise(resolve => {
            child.once('exit', (code, signal) => resolve({ code, signal }));
            child.once('error', error => {
                // Error code only; no command line, path or raw error object.
                spawnErrorCode = /^[A-Z][A-Z0-9_]{0,31}$/.test(error.code ?? '') ? error.code : 'UNKNOWN';
                resolve({ code: 1 });
            });
        });
        child.stderr.on('data', bytes => { if (stderr.length < 4096) stderr += bytes.toString().slice(0, 4096 - stderr.length); });
        pipe = new ChromiumDebugPipe(child.stdio[3], child.stdio[4]);
        const viewport = (sceneMetadata.uiV1?.groups?.length||sceneMetadata.uiV1?.controls?.length||sceneMetadata.uiV1?.panels?.length||sceneMetadata.uiV1?.texts?.length) ? (() => {
            const {width,height}=config.design, scale=Math.min(1,960/Math.max(width,height));
            return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
        })() : undefined;
        const opened = await openGamePage(pipe, page, {
            viewport,
            stopRequested, onPhase: current => { phase = current; },
        });
        if (opened === undefined) return;
        const { sessionId, deadline } = opened;
        async function evaluate(expression, awaitPromise = false) {
            const reply = await pipe.command('Runtime.evaluate', { expression, awaitPromise, returnByValue: true, silent: true }, sessionId, 4000);
            assert.ok(!reply.exceptionDetails, 'Game probe evaluation failed');
            return reply.result?.value;
        }
        const onPage = 'window.top===window&&location.href===' + JSON.stringify(page);
        phase = 'await-scene';
        let state;
        while (performance.now() < deadline) {
            if (await stopRequested()) return;
            state = await evaluate('(' + onPage + ')?{phase:document.body?.dataset.gamePhase||"",failed:document.body?.dataset.gameFailed==="true"}:null');
            if (state?.failed) throw new Error('Game boot failed at ' + state.phase);
            if (state?.phase === 'scene-active') break;
            await delay(100);
        }
        assert.equal(state?.phase, 'scene-active', 'Game startup deadline');
        if(viewport){const actual=await evaluate('({width:innerWidth,height:innerHeight})');assert.deepEqual(actual,viewport,'Responsive browser viewport mismatch');}
        phase = 'director-oracle';
        // Independent read of the real Engine singleton from the same module.
        // The page phase alone is insufficient to satisfy the gate.
        const probe = '(async()=>{if(!(' + onPage + '))return null;const cc=await import('
            + JSON.stringify(config.entry) + ');const scene=cc.director.getScene(),root=cc.director.root;'
            + locate
            + 'return {inited:cc.game.inited,paused:cc.game.isPaused(),debugPaused:globalThis.__managedDebug?.paused(),scene:scene?.name,nodeName:node?.name,nodeActive:node?.activeInHierarchy,'
            + 'position:node?[node.position.x,node.position.y,node.position.z]:null,frames:cc.director.getTotalFrames(),'
            + 'pipeline:!!root?.pipeline,swapchain:!!root?.mainWindow?.swapchain,'
            + (cameraProfile ? 'builtin:root?.usesCustomPipeline&&root.pipeline===root.customPipeline&&'
                + 'root.device.gfxAPI===cc.gfx.API.WEBGL2&&cc.macro.CUSTOM_PIPELINE_NAME==="Builtin"&&'
                + 'cc.rendering.customPipelineBuilderMap.has("Builtin"),' : '')
            + 'webgl:[cc.gfx.API.WEBGL,cc.gfx.API.WEBGL2].includes(root?.device.gfxAPI),failed:document.body.dataset.gameFailed==="true"};})()';
        function check(value,allowPaused=false) {
            assert.ok(value?.inited && !value.failed && (allowPaused&&gameDebug?value.paused===value.debugPaused:!value.paused));
            assert.equal(value.scene, generic ? expected.scene : 'ManagedBoot');
            assert.equal(value.nodeActive, true);
            if (generic) {
                assert.equal(value.nodeName, expected.owner);
                assert.ok(Array.isArray(value.position) && value.position.length === 3 &&
                    value.position.every((v, i) => Number.isFinite(v) &&
                        Math.abs(v - (sceneCamera?scenePosition:expected.position)[i]) <= 1e-5 * Math.max(1, Math.abs((sceneCamera?scenePosition:expected.position)[i]))),
                    'Camera local position mismatch');
            } else assert.deepEqual(value.position, [42, 7, 0]);
            assert.ok(value.pipeline && value.swapchain && value.webgl);
            if (cameraProfile) assert.equal(value.builtin, true, 'Managed Camera needs Builtin WebGL2');
            assert.ok(Number.isSafeInteger(value.frames));
        }
        if (await stopRequested()) return;
        const first = await evaluate(probe, true);
        check(first);
        let last = first;
        while (performance.now() < deadline && last.frames < first.frames + 3) {
            if (await stopRequested()) return;
            await delay(100);
            last = await evaluate(probe, true);
            check(last);
        }
        assert.ok(last.frames >= first.frames + 3, 'Director did not advance three frames');
        if (await stopRequested()) return;
        if (cameraProfile) {
            phase = 'render-submission-oracle';
            // Test-only observers wrap actual engine methods, preserve receiver
            // and arguments, increment only after the original call returns.
            // No extra draw, synthetic frame, fake queue or production hook.
            const table = sprite && editorCI ? JSON.parse(assets.get('/scene.json')) : null;
            const passes = table && spriteGroups(spriteLayout(table), table[0]).flatMap(group => group.passes);
            const draws = passes?.flatMap(pass => pass.items);
            const install = '(async()=>{if(!(' + onPage + '))return false;const cc=await import('
                + JSON.stringify(config.entry) + ');const root=cc.director.root,scene=cc.director.getScene();'
                + cameraLocate
                + 'if(!camera?.enabledInHierarchy||!camera.camera?.scene||camera.camera.window!==root.mainWindow)return false;'
                + (generic
                    ? 'if(camera.clearFlags!==7||camera.projection!==' + expected.projection
                        + '||JSON.stringify([camera.clearColor.r,camera.clearColor.g,camera.clearColor.b,camera.clearColor.a])!=='
                        + JSON.stringify(JSON.stringify(expected.color)) + ')return false;'
                    : 'if(camera.clearFlags!==7||camera.clearColor.r!==40||camera.clearColor.g!==80||camera.clearColor.b!==120)return false;')
                + 'const device=root.device,queue=device.queue,cmd=device.commandBuffer,counts={passes:0,submits:0,presents:0,renders:0};'
                + 'let inPass=false;const originals=[];const wrap=(obj,key,count)=>{const original=obj[key];'
                + 'if(typeof original!=="function")throw Error("Missing render method");'
                + 'const had=Object.hasOwn(obj,key);const wrapper=function(...args){const result=original.apply(this,args);counts[count]++;'
                + 'if(count==="begins")inPass=true;if(count==="passes")inPass=false;'
                + 'if(count==="spriteDraws"){if(!inPass)throw Error("Sprite draw outside CRP pass");counts.instances+=args[3];}return result;};'
                + 'obj[key]=wrapper;if(obj[key]!==wrapper)throw Error("Cannot observe render method");'
                + 'originals.push(()=>{if(had)obj[key]=original;else delete obj[key];});};'
                + 'wrap(cmd,"endRenderPass","passes");wrap(queue,"submit","submits");wrap(device,"present","presents");'
                + (draws ? 'counts.begins=0;counts.spriteDraws=0;counts.instances=0;wrap(cmd,"beginRenderPass","begins");wrap(device.gl,"drawArraysInstanced","spriteDraws");' : '')
                + 'const rendered=()=>counts.renders++;cc.director.on(cc.Director.EVENT_AFTER_RENDER,rendered);'
                + 'globalThis.__managedGameRenderTest={counts,restore:()=>{cc.director.off(cc.Director.EVENT_AFTER_RENDER,rendered);'
                + 'originals.reverse().forEach(restore=>restore());delete globalThis.__managedGameRenderTest;}};return true;})()';
            assert.equal(await evaluate(install, true), true, 'Actual on-screen camera unavailable');
            const renderDeadline = performance.now() + 10000;
            let counts;
            do {
                if (await stopRequested()) return;
                await delay(100);
                check(await evaluate(probe, true));
                counts = await evaluate('(' + onPage + ')?globalThis.__managedGameRenderTest?.counts:null');
                assert.ok(counts, 'Render observation unavailable');
            } while (performance.now() < renderDeadline && Object.values(counts).some(n => n < 3));
            for (const key of ['passes', 'submits', 'presents', 'renders']) {
                assert.ok(Number.isSafeInteger(counts[key]) && counts[key] >= 3, 'Missing actual render operation: ' + key);
            }
            if (draws) {
                assert.equal(counts.begins, counts.passes, 'Unbalanced Camera render passes');
                assert.equal(counts.instances, counts.renders * draws.length, 'Unexpected Sprite instance count');
                assert.equal(counts.spriteDraws, counts.renders * passes.flatMap(pass => textureRuns(pass.items)).length, 'Unexpected Sprite draw count');
            }
            assert.equal(await evaluate('(()=>{if(!(' + onPage + '))return false;globalThis.__managedGameRenderTest.restore();return true;})()'), true);
        }
        if (cameraProfile) for (const path of ['/camera-pipeline.mjs', '/builtin-runtime.mjs', '/builtin.mjs',
            '/builtin-meta.json', '/effects.json', '/effect-settings.bin']) {
            assert.ok(requests.has(path), 'Missing Builtin request: ' + path);
        }
        if(sceneMetadata.audioV1)for(const path of ['/runtime-audio.mjs','/audio.wavpack'])assert.ok(requests.has(path),'Missing managed audio request');
        if(sceneMetadata.systemsV1)assert.ok(requests.has('/runtime-systems.mjs'),'Missing managed runtime systems request');
        if (features.length) assert.ok(requests.has('/sprite-pass.json'), 'Missing Material pass request');
        if (sprite) for (const path of ['/sprite.rgba', '/sprite-layout.mjs', '/camera-sprite.mjs', '/sprite-resources.mjs', '/sprite-events.mjs', '/runtime-ui.mjs']) {
            assert.ok(requests.has(path), 'Missing Sprite request: ' + path);
        }
        for (const path of ['/index.html', '/game-entry.mjs', '/config.json', '/scene.json', config.entry]) {
            assert.ok(requests.has(path), 'Missing actual browser request: ' + path);
        }
        assert.deepEqual([...missing].filter(path => path !== '/favicon.ico'), [], 'Unexpected missing game resources');
        if (await stopRequested()) return;
        if(systemsTransitionCI){
            // Explicit test-only fixture, no CLI/runtime request selects this.
            // Use actual Director scene transfers and observe object identity.
            assert.ok(!whileLive&&!editorFrame&&sceneMetadata.systemsV1?.services?.length===2);
            const probeTransition='(async()=>{if(!('+onPage+'))return false;const cc=await import('+JSON.stringify(config.entry)+');'
                +'const d=cc.director,s=d.getSystem("managed-editor-systems-v1"),before=s.snapshot().services;'
                +'if(before.length!==2||before.map(r=>r.name).join(",")!=="Score,Clock"||!before.every(r=>r.persistent&&r.in_scene))return false;'
                +'const value=s.service("Score");if(value.value!==7||!value.set(19))return false;'
                +'const old=d.getScene(),nodes=before.map(r=>old.children.find(n=>n.uuid===r.id));'
                +'if(nodes.some(n=>!n))return false;'
                +'for(const name of ["GD13SceneB","GD13SceneC"]){const next=new cc.Scene(name);d.runSceneImmediate(next);'
                +'const after=s.snapshot().services;if(d.getScene()!==next||after.length!==2||!after.every((r,i)=>r.id===before[i].id&&r.persistent&&r.in_scene&&nodes[i].parent===next&&next.children.filter(n=>n.uuid===r.id).length===1)||s.service("Score")!==value||value.value!==19)return false;}'
                +'s.dispose();if(d.getSystem("managed-editor-systems-v1")||nodes.some(n=>d.isPersistRootNode(n)))return false;cc.game.pause();return true;})()';
            assert.equal(await evaluate(probeTransition,true),true,'Native startup root scene transfer or teardown mismatch');
            console.log('GD13 native Director retained both ordered root identities and state through A → B → C, then cleared ownership');
        }
        if (whileLive !== undefined) {
            if (scope) {
                scopeWasPopulated = await scope.populated();
                assert.ok(scopeWasPopulated, 'Actual browser scope must be populated before readiness');
            }
            phase = 'live-qualification';
            assert.ok(authored && cameraProfile && typeof whileLive === 'function');
            const bounds = () => evaluate('(()=>{if(!(' + onPage + '))return null;'
                + 'const r=document.getElementById("GameCanvas")?.getBoundingClientRect();'
                + 'if(!r)return null;const x=Math.max(0,r.left),y=Math.max(0,r.top);'
                + 'return {x,y,width:Math.min(r.right,innerWidth)-x,height:Math.min(r.bottom,innerHeight)-y};})()');
            if(gameDebug){
                const ids=JSON.parse(assets.get('/scene.json')).filter(n=>['cc.Node','cc.Scene'].includes(n?.__type__)&&typeof n._id==='string').map(n=>n._id);
                const install='(async()=>{if(!('+onPage+'))return false;const cc=await import('+JSON.stringify(config.entry)+');return ('+installDebugPage.toString()+')(cc,'+JSON.stringify(ids)+');})()';
                assert.equal(await evaluate(install,true),true,'Game Debug native observer unavailable');
            }
            let capture,debugDimensions,stepImage;
            const transport = {
                bounds,
                ...(sceneMetadata.systemsV1?{captureActions:async()=>{await evaluate('(async()=>{if(!('+onPage+'))return false;const cc=await import('+JSON.stringify(config.entry)+');cc.director.getSystem("managed-editor-systems-v1")?.capture();return true;})()',true);},resetActions:async()=>{await evaluate('(async()=>{if(!('+onPage+'))return false;const cc=await import('+JSON.stringify(config.entry)+');cc.director.getSystem("managed-editor-systems-v1")?.reset();return true;})()',true);}}:{}),
                ...(sceneMetadata.uiV1?.controls?.length?{cancelControls:async()=>{await evaluate('(async()=>{if(!('+onPage+'))return false;const cc=await import('+JSON.stringify(config.entry)+');cc.director.getSystem("managed-editor-controls-v1")?.cancel();return true;})()',true);}}:{}),
                ...(sceneMetadata.uiV1?.texts?.some(r=>r.text.kind==='input')?{text:async event=>{
                    const allowed=await evaluate('(async()=>{if(!('+onPage+'))return false;const cc=await import('+JSON.stringify(config.entry)+');return cc.director.getSystem("managed-editor-text-v1")?.canReceive()===true;})()',true);
                    if(!allowed)return;
                    if(event.composing||!event.text)await pipe.command('Input.imeSetComposition',{text:event.text,selectionStart:event.selection_start,selectionEnd:event.selection_end},sessionId,1000);
                    else await pipe.command('Input.insertText',{text:event.text},sessionId,1000);
                }}:{}),
                mouse: params => pipe.command('Input.dispatchMouseEvent', params, sessionId, 1000),
                key: params => pipe.command('Input.dispatchKeyEvent', params, sessionId, 1000),
                pilot: async enabled => {
                    const toggle = '(async()=>{if(!(' + onPage + '))return false;'
                        + 'const module=await import("/camera-pilot.mjs");'
                        + 'const cc=await import(' + JSON.stringify(config.entry) + ');'
                        + 'module.setPilotDemo(cc,' + (enabled ? 'true' : 'false') + ');return true;})()';
                    assert.equal(await evaluate(toggle, true), true, 'Camera pilot target mismatch');
                },
                scenePose: async pose=>{
                    assert.ok(sceneCamera,'Scene pose forbidden on Game target');
                    // Only allowlisted finite numbers from the validated private
                    // scene-only input packet enter this fixed expression.
                    const command='(async()=>{if(!('+onPage+'))return false;const cc=await import('+
                        JSON.stringify(config.entry)+');const scene=cc.director.getScene();'+cameraLocate+
                        'if(!camera?.enabledInHierarchy||camera.node.name!=="__EditorSceneCamera"||camera.node.parent!==scene)return false;'+
                        'const p='+JSON.stringify(pose)+';camera.node.setPosition(...p.position);camera.node.setRotationFromEuler(...p.euler);'+
                        'camera.projection=p.projection;camera.orthoHeight=p.ortho_height;camera.near=p.near;camera.far=p.far;'+
                        'await new Promise(resolve=>cc.director.once(cc.Director.EVENT_AFTER_RENDER,resolve));'+
                        'const q=cc.Quat.fromEuler(new cc.Quat(),...p.euler),actual=camera.node.rotation;'+
                        'const close=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<=1e-5*Math.max(1,Math.abs(b));'+
                        'const pos=camera.node.position;return close(pos.x,p.position[0])&&close(pos.y,p.position[1])&&close(pos.z,p.position[2])&&'+
                        'Math.abs(actual.x*q.x+actual.y*q.y+actual.z*q.z+actual.w*q.w)>0.99999&&camera.projection===p.projection&&'+
                        'close(camera.orthoHeight,p.ortho_height)&&close(camera.near,p.near)&&close(camera.far,p.far);})()';
                    assert.equal(await evaluate(command,true),true,'Scene Editor camera pose mismatch');
                    scenePosition=pose.position.slice();
                },
                sceneTransform: async tr=> {
                    assert.ok(sceneCamera,'Scene transform forbidden on Game target');
                    const owner=tr.type==='scenebindingtransform'?sceneBindings[tr.binding]:sceneOwners.get(tr.child);
                    assert.ok(owner&&!(owner.path.length===1&&owner.path[0]===expected.path[0]),'Scene transform target is not an allowlisted mesh owner');
                    // Derive bounds from the exact staged indexed vertices.
                    const m=owner.mesh;
                    for(const index of m.indices){
                        const p=index*3;
                        assert.ok(Math.hypot(m.positions[p]*tr.scale[0],m.positions[p+1]*tr.scale[1],m.positions[p+2]*tr.scale[2])<=1e5,'Scene transform geometry budget');
                    }
                    const affected=sceneBindings.filter(b=>owner.path.every((v,i)=>b.path[i]===v)).map(b=>({path:b.path,extent:b.extent}));
                    const command='(async()=>{if(!('+onPage+'))return false;const cc=await import('+
                        JSON.stringify(config.entry)+');const scene=cc.director.getScene();const t='+JSON.stringify(tr)+';'+
                        'const path='+JSON.stringify(owner.path)+';let node=scene;for(const index of path){const child=node?.children[index];if(!child||child.parent!==node||!child.activeInHierarchy)return false;node=child;}if(!node||node.name!=='+JSON.stringify(owner.name)+
                        '||!node.activeInHierarchy||node.getComponent(cc.Camera)||!node.getComponent(cc.MeshRenderer)?.enabledInHierarchy)return false;'+
                        'node.setPosition(...t.position);node.setRotationFromEuler(...t.euler);node.setScale(...t.scale);'+
                        'await new Promise(resolve=>cc.director.once(cc.Director.EVENT_AFTER_RENDER,resolve));'+
                        'for(const b of '+JSON.stringify(affected)+'){const n=b.path.reduce((p,i)=>p?.children[i],scene);if(!n)return false;'+
                        'const m=n.worldMatrix,o=cc.Vec3.transformMat4(new cc.Vec3(),new cc.Vec3(),m);'+
                        'for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){const v=cc.Vec3.transformMat4(new cc.Vec3(),new cc.Vec3(x*b.extent[0],y*b.extent[1],z*b.extent[2]),m);'+
                        'if(![v.x,v.y,v.z].every(Number.isFinite)||Math.max(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z))>2e5||Math.hypot(v.x-o.x,v.y-o.y,v.z-o.z)>2e5)return false;}}'+
                        'const q=cc.Quat.fromEuler(new cc.Quat(),...t.euler),actual=node.rotation;'+
                        'const close=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<=1e-5*Math.max(1,Math.abs(b));'+
                        'const p=node.position,s=node.scale;return [p.x,p.y,p.z].every((v,i)=>close(v,t.position[i]))&&'+
                        '[s.x,s.y,s.z].every((v,i)=>close(v,t.scale[i]))&&Math.abs(actual.x*q.x+actual.y*q.y+actual.z*q.z+actual.w*q.w)>0.99999;})()';
                    assert.equal(await evaluate(command,true),true,'Scene native mesh transform mismatch');
                },
                debugApply:async op=>{
                    assert.ok(gameDebug,'Game Debug disabled');
                    if(op.type!=='step')return evaluate('(()=>{if(!('+onPage+'))return null;return globalThis.__managedDebug.apply('+JSON.stringify(op)+');})()');
                    // Arm native after-render readback before the exact paused
                    // tick. No dependency on compositor timing for the stepped image.
                    const result=await evaluate('(async()=>{if(!('+onPage+'))return null;const cc=await import('+JSON.stringify(config.entry)+');'
                        +'if(!cc.game.isPaused()||cc.director.isPaused())return {result:{ok:false,message:"step requires paused Game"}};'
                        +'const {readCamera}=await import("/camera-readback.mjs");const image=readCamera(cc,'+debugDimensions[0]+','+debugDimensions[1]+');'
                        +'const result=globalThis.__managedDebug.apply({type:"step"});if(!result.ok)throw Error("Native step rejected");'
                        +'return {result,png:await image,frame:cc.director.getTotalFrames()};})()',true);
                    assert.ok(result?.result&&typeof result.result.ok==='boolean');
                    if(result.result.ok){assert.ok(Number.isSafeInteger(result.frame));stepImage={frame:result.frame,png:validateCameraPng(result.png)};}
                    return result.result;
                },
                debugStatus:async ()=>{
                    assert.ok(gameDebug);return evaluate('(async()=>{if(!('+onPage+'))return null;const cc=await import('+JSON.stringify(config.entry)+');return {paused:cc.game.isPaused(),frame:cc.director.getTotalFrames()};})()',true);
                },
                debugSnapshot:async ()=>{
                    assert.ok(gameDebug);return evaluate('('+onPage+')?globalThis.__managedDebug.snapshot():null');
                },
                verify: async () => {
                    const observed = await evaluate('globalThis.__cameraInputTest');
                    assert.ok(observed?.press && observed.release && observed.wDown && observed.wUp,
                        'Missing Cocos input or blur release: ' + JSON.stringify(observed));
                },
            };
            if (editorFrame) {
                // The web keyboard source listens on GameCanvas. Make its
                // existing mousedown focus() effective without changing the project.
                assert.equal(await evaluate('(()=>{if(!(' + onPage + '))return false;'
                    + 'document.getElementById("GameCanvas").tabIndex=0;return true;})()'), true);
                if (inputCI) {
                    const observe = '(async()=>{const cc=await import(' + JSON.stringify(config.entry) + ');'
                        + 'const r=globalThis.__cameraInputTest={},t=cc.Input.EventType;'
                        + 'cc.input.on(t.MOUSE_DOWN,()=>{r.press=true;});'
                        + 'cc.input.on(t.MOUSE_UP,()=>{if(r.press)r.release=true;});'
                        + 'cc.input.on(t.KEY_DOWN,e=>{if(e.keyCode===87)r.wDown=true;});'
                        + 'cc.input.on(t.KEY_UP,e=>{if(r.wDown&&e.keyCode===87)r.wUp=true;});return true;})()';
                    assert.equal(await evaluate(observe, true), true);
                }
                const sampleProjection = () => evaluate('(async()=>{if(!(' + onPage + '))return null;'
                    + 'const {cameraProjection}=await import("/camera-readback.mjs");'
                    + 'const cc=await import(' + JSON.stringify(config.entry) + ');'
                    + 'return cameraProjection(cc);})()', true);
                const clip = await bounds();
                const initial = measureProjection ? await sampleProjection() : undefined;
                // Picking requires the native complete surface, not the cropped DOM
                // screenshot used by Game View. Bootstrap and live use identical geometry.
                const sceneSurface = sceneCamera ? await sampleProjection() : undefined;
                const fullSceneRead = sceneCamera ? '(async()=>{if(!(' + onPage + '))return null;'
                    + 'const {readCamera}=await import("/camera-readback.mjs");'
                    + 'const cc=await import(' + JSON.stringify(config.entry) + ');'
                    + 'return readCamera(cc,' + sceneSurface.buffer[0] + ',' + sceneSurface.buffer[1] + ',false,true);})()' : undefined;
                const frame = sceneCamera ? validateCameraPng(await evaluate(fullSceneRead,true))
                    : await captureEditorFrame(pipe, sessionId, clip);
                const width = frame.readUInt32BE(16), height = frame.readUInt32BE(20);
                debugDimensions=[width,height];
                let initialEvidence;
                if (initial) {
                    // Static geometry; reject a resize between measurement and
                    // screenshot rather than calibrating against mesh pixels.
                    const after = await sampleProjection();
                    const stable = ({director,...rest}) => rest;
                    assert.deepEqual(stable(initial),stable(after),'Camera projection changed during initial capture');
                    assert.deepEqual(initial.clip,[clip.x,clip.y,clip.width,clip.height]);
                    initialEvidence={source:'cdp',output:[width,height],...initial,
                        scale:Math.min(1,960/Math.max(clip.width,clip.height)),directorAfter:after.director};
                }
                const readback = '(async()=>{if(!(' + onPage + '))return null;'
                    + 'const {readCamera}=await import("/camera-readback.mjs");'
                    + 'const cc=await import(' + JSON.stringify(config.entry) + ');'
                    + 'return readCamera(cc,' + width + ',' + height + ',' + measureProjection + ');})()';
                capture = async (number) => {
                    if(gameDebug&&stepImage?.frame===number){const png=stepImage.png;stepImage=undefined;return png;}
                    if(stepImage&&number>stepImage.frame)stepImage=undefined;
                    // Game Debug may pause between polling and capture; never
                    // await another after-render from a paused pacer. CDP
                    // captures the real visible canvas, including a stepped frame.
                    if(gameDebug)return captureEditorFrame(pipe,sessionId,await bounds());
                    const reply=await evaluate(fullSceneRead ?? readback,true);
                    if (!measureProjection) return validateCameraPng(reply);
                    return {png:validateCameraPng(reply.png),projection:{source:'readback',output:[width,height],...reply.projection}};
                };
                if (await stopRequested()) return;
                await editorFrame(frame,initialEvidence);
            }
            await whileLive(async (allowPaused=false) => {
                assert.ok(!pipe.closed && child.exitCode === null && child.signalCode === null, 'Browser not live');
                const state = await evaluate(probe, true);
                check(state,allowPaused);
                return state.frames;
            }, async () => {
                phase = 'stop-pause-evaluate';
                // Invoke actual Engine pause, not a page readiness marker.
                const pause = '(async()=>{if(!(' + onPage + '))return null;const cc=await import('
                    + JSON.stringify(config.entry) + ');(await import("/camera-pipeline.mjs")).stopCameraPasses();'
                    + 'await cc.director.getSystem("managed-editor-audio-v1")?.dispose();cc.director.getSystem("managed-editor-systems-v1")?.dispose();globalThis.__managedDebug?.dispose();cc.game.pause();return {paused:cc.game.isPaused(),frames:cc.director.getTotalFrames()};})()';
                const paused = await evaluate(pause, true);
                phase = 'stop-pause-state';
                assert.ok(paused?.paused && Number.isSafeInteger(paused.frames), 'Engine pause failed');
                await delay(250);
                phase = 'stop-pause-probe';
                const after = await evaluate(probe, true);
                phase = 'stop-paused-frame';
                assert.ok(after?.inited && after.paused && !after.failed && after.frames === paused.frames,
                    'Director continued after Engine pause');
                phase = 'stop-paused-scene';
                assert.equal(after.scene, generic ? expected.scene : 'ManagedBoot');
            }, async () => {
                // Qualification-only fault injection on the owned child handle.
                // No PID input, arbitrary signal selection or external process.
                assert.ok(child.exitCode === null && child.signalCode === null, 'Browser already exited');
                assert.ok(child.kill('SIGKILL'), 'Cannot inject browser termination');
                let timer;
                try {
                    const status = await Promise.race([exited, new Promise((_, reject) => {
                        timer = setTimeout(() => reject(new Error('Injected browser exit deadline')), 4000);
                    })]);
                    assert.equal(status.signal, 'SIGKILL', 'Expected actual abrupt Chromium exit');
                    assert.equal(status.code, null);
                } finally { clearTimeout(timer); }
            }, editorFrame ? capture : undefined, editorFrame ? transport : undefined,
                current => { phase = current; });
        }
    } catch (error) {
        failureState = {
            phase,
            pipe: pipe?.closeReason ?? 'none',
            child: childState(child),
        };
        const diagnostic = {
            phase,
            launchElapsedMs: launchAt === undefined ? null : Math.round(performance.now() - launchAt),
            spawnErrorCode,
            directExitCode: child?.exitCode ?? null,
            directExitSignal: child?.signalCode ?? null,
            pipeCloseReason: pipe?.closeReason ?? null,
        };
        bootFailure = new Error('Managed game boot phase ' + phase + ': ' + error.message
            + '; startup diagnostic: ' + JSON.stringify(diagnostic)
            + '; bounded Chromium stderr: ' + stderr, { cause: error });
        throw bootFailure;
    } finally {
        const cleanupFailures = [];
        try {
            if (child) {
                chromiumShutdown = await stopChromiumChild(child, exited, pipe);
                if (chromiumShutdown !== 'graceful') console.warn('Managed game Chromium teardown required ' + chromiumShutdown);
            }
        } catch (error) {
            cleanupFailures.push(error);
        }
        try {
            // Always verify the owned subtree, even if direct child shutdown
            // failed. Never emit evidence when another cleanup step failed.
            if (scope) scopeCleanup = await scope.close();
        } catch (error) {
            cleanupFailures.push(error);
        }
        try {
            if (server) {
                server.closeAllConnections();
                await new Promise(resolve => server.close(resolve));
            }
        } catch (error) {
            cleanupFailures.push(error);
        }
        try {
            await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
        } catch (error) {
            cleanupFailures.push(error);
        }
        report(cleanupFailures.length > 0);
        if (cleanupFailures.length) {
            const failures = bootFailure ? [bootFailure, ...cleanupFailures] : cleanupFailures;
            throw new AggregateError(failures, failures.map(error => error.message).join('; '));
        }
        if (bootFailure && scopeWasPopulated && scopeCleanup) {
            // Only the original error after ALL cleanup succeeds carries proof.
            // Aggregate failures never reach this assignment.
            bootFailure.scopeCleanup = scopeCleanup;
        }
    }
    // Only a normal completed qualification returns cleanup evidence.
    // Early cancellation returns undefined; no pause/close ACK is implied.
    return { chromiumShutdown, child: childState(child), cleanExit: child?.exitCode === 0 && child?.signalCode === null,
        ...(scopeWasPopulated && scopeCleanup ? { scopeCleanup } : {}) };
}


