// Actual Chromium qualification of the unmodified staged game entry.
// No generic CDP bridge, production authentication or GPU pixel claim.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, lstat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, isAbsolute, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { stageGame } from './stage.mjs';
const require = createRequire(import.meta.url);
const { ChromiumDebugPipe } = require('../physics/physics-debug-chromium-pipe.cjs');

async function snapshot(root) {
    const assets = new Map();
    let total = 0;
    async function walk(dir, prefix) {
        for (const name of await readdir(dir)) {
            const path = join(dir, name), key = prefix + name;
            const info = await lstat(path);
            if (info.isDirectory()) { await walk(path, key + '/'); continue; }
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

test('actual game boot activates native scene and advances Director frames on WebGL', async () => {
    const chrome = process.env.COCOS_TEST_CHROME;
    assert.ok(chrome && isAbsolute(chrome), 'Explicit absolute Chromium path required');
    const root = await mkdtemp(join(tmpdir(), 'cocos-managed-boot-'));
    let server, child, pipe, exited, stderr = '', phase = 'stage';
    try {
        const assetsPath = join(root, 'assets');
        await mkdir(assetsPath);
        await stageGame({ scenePath: fileURLToPath(new URL('./fixtures/boot.scene.json', import.meta.url)),
            assets: assetsPath, width: 640, height: 480 });
        const assets = await snapshot(assetsPath);
        const config = JSON.parse(assets.get('/config.json').toString('utf8'));
        const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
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
        phase = 'chromium-launch';
        child = spawn(chrome, ['--headless', '--remote-debugging-pipe', '--user-data-dir=' + join(root, 'profile'),
            '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
            '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
            ...(process.env.COCOS_CHROMIUM_NO_SANDBOX === '1' ? ['--no-sandbox'] : []), 'about:blank'],
            { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
        exited = new Promise(resolve => {
            child.once('exit', (code, signal) => resolve({ code, signal }));
            child.once('error', () => resolve({ code: 1 }));
        });
        child.stderr.on('data', bytes => { if (stderr.length < 4096) stderr += bytes.toString().slice(0, 4096 - stderr.length); });
        pipe = new ChromiumDebugPipe(child.stdio[3], child.stdio[4]);
        phase = 'create-target';
        const { targetId } = await pipe.command('Target.createTarget', { url: 'about:blank' }, undefined, 8000);
        const { sessionId } = await pipe.command('Target.attachToTarget', { targetId, flatten: true });
        phase = 'navigate';
        const navigation = await pipe.command('Page.navigate', { url: page }, sessionId);
        assert.ok(!navigation.errorText, 'Navigation failed');
        async function evaluate(expression, awaitPromise = false) {
            const reply = await pipe.command('Runtime.evaluate', { expression, awaitPromise, returnByValue: true, silent: true }, sessionId, 4000);
            assert.ok(!reply.exceptionDetails, 'Game probe evaluation failed');
            return reply.result?.value;
        }
        const onPage = 'window.top===window&&location.href===' + JSON.stringify(page);
        const deadline = performance.now() + 45000;
        phase = 'await-scene';
        let state;
        while (performance.now() < deadline) {
            state = await evaluate('(' + onPage + ')?{phase:document.body?.dataset.gamePhase||"",failed:document.body?.dataset.gameFailed==="true"}:null');
            if (state?.failed) throw new Error('Game boot failed at ' + state.phase);
            if (state?.phase === 'scene-active') break;
            await delay(100);
        }
        assert.equal(state?.phase, 'scene-active', 'Game startup deadline');
        phase = 'director-oracle';
        // Independent read of the real Engine singleton from the same module.
        // The page phase alone is insufficient to satisfy the gate.
        const probe = '(async()=>{if(!(' + onPage + '))return null;const cc=await import('
            + JSON.stringify(config.entry) + ');const scene=cc.director.getScene(),node=scene?.getChildByName("BootProbe"),root=cc.director.root;'
            + 'return {inited:cc.game.inited,paused:cc.game.isPaused(),scene:scene?.name,nodeActive:node?.activeInHierarchy,'
            + 'position:node?[node.position.x,node.position.y,node.position.z]:null,frames:cc.director.getTotalFrames(),'
            + 'pipeline:!!root?.pipeline,swapchain:!!root?.mainWindow?.swapchain,'
            + 'webgl:[cc.gfx.API.WEBGL,cc.gfx.API.WEBGL2].includes(root?.device.gfxAPI),failed:document.body.dataset.gameFailed==="true"};})()';
        function check(value) {
            assert.ok(value?.inited && !value.paused && !value.failed);
            assert.equal(value.scene, 'ManagedBoot');
            assert.equal(value.nodeActive, true);
            assert.deepEqual(value.position, [42, 7, 0]);
            assert.ok(value.pipeline && value.swapchain && value.webgl);
            assert.ok(Number.isSafeInteger(value.frames));
        }
        const first = await evaluate(probe, true);
        check(first);
        let last = first;
        while (performance.now() < deadline && last.frames < first.frames + 3) {
            await delay(100);
            last = await evaluate(probe, true);
            check(last);
        }
        assert.ok(last.frames >= first.frames + 3, 'Director did not advance three frames');
        for (const path of ['/index.html', '/game-entry.mjs', '/config.json', '/scene.json', config.entry]) {
            assert.ok(requests.has(path), 'Missing actual browser request: ' + path);
        }
        assert.deepEqual([...missing].filter(path => path !== '/favicon.ico'), [], 'Unexpected missing game resources');
    } catch (error) {
        throw new Error('Managed game boot phase ' + phase + ': ' + error.message + '; bounded Chromium stderr: ' + stderr, { cause: error });
    } finally {
        try {
            if (child) {
                if (pipe && !pipe.closed) {
                    try { await pipe.command('Browser.close', {}, undefined, 500); } catch {}
                }
                pipe?.close();
                if (child.exitCode === null && child.signalCode === null) child.kill();
                const result = await Promise.race([exited, delay(2000).then(() => null)]);
                if (!result) throw new Error('Chromium direct child did not exit');
            }
        } finally {
            if (server) {
                server.closeAllConnections();
                await new Promise(resolve => server.close(resolve));
            }
            await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
        }
    }
});
