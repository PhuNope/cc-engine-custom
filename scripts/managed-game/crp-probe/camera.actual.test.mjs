import assert from 'node:assert/strict';
import test from 'node:test';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import pipeModule from '../../physics/physics-debug-chromium-pipe.cjs';
import { openGamePage } from '../open-game-page.mjs';
import { stopChromiumChild } from '../child-shutdown.mjs';
import { stageCrpCameraProbe } from './stage.mjs';
import { clearProbeLayout } from './layout.mjs';

const { ChromiumDebugPipe } = pipeModule;

async function inspect(assets, profile) {
    const chrome = process.env.COCOS_TEST_CHROME;
    assert.ok(chrome && isAbsolute(chrome), 'Explicit absolute COCOS_TEST_CHROME is required');
    const server = createServer((request, response) => {
        const origin = '127.0.0.1:' + server.address().port;
        const asset = request.method === 'GET' && request.headers.host === origin ? assets.get(request.url) : null;
        if (!asset) { response.writeHead(404).end(); return; }
        response.writeHead(200, { 'content-type': asset.mime, 'content-length': asset.bytes.length,
            'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
        response.end(asset.bytes);
    });
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    let child, pipe, exited;
    try {
        const url = 'http://127.0.0.1:' + server.address().port + '/';
        child = spawn(chrome, ['--headless', '--remote-debugging-pipe', '--user-data-dir=' + profile,
            '--no-first-run', '--disable-background-networking', '--disable-dev-shm-usage',
            '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
            ...(process.env.COCOS_CHROMIUM_NO_SANDBOX === '1' ? ['--no-sandbox'] : []), 'about:blank'],
        { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
        exited = new Promise(resolve => {
            child.once('exit', (code, signal) => resolve({ code, signal }));
            child.once('error', () => resolve({ code: 1 }));
        });
        pipe = new ChromiumDebugPipe(child.stdio[3], child.stdio[4]);
        const { sessionId, deadline } = await openGamePage(pipe, url, {
            stopRequested: async () => false, onPhase: () => {},
        });
        while (performance.now() < deadline) {
            const result = await pipe.command('Runtime.evaluate', {
                expression: 'globalThis.crpCameraProbe ?? null', returnByValue: true, silent: true,
            }, sessionId, 4000);
            const value = result.result?.value;
            if (value?.phase === 'verified' || value?.error) return value;
            await delay(40);
        }
        throw Error('CRP probe did not verify two Camera frames before the deadline');
    } finally {
        try {
            if (child) await stopChromiumChild(child, exited, pipe);
        } finally {
            server.closeAllConnections();
            await new Promise(resolve => server.close(resolve));
        }
    }
}

test('real Chromium WebGL2 executes a CRP Camera clear graph with no Legacy pipeline', { timeout: 240000 }, async t => {
    const root = await mkdtemp(join(tmpdir(), 'cocos-crp-probe-'));
    t.after(() => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
    const output = join(root, 'assets');
    await mkdir(output);
    await stageCrpCameraProbe(output);
    const routes = [
        ['/', 'index.html', 'text/html'], ['/engine/cc.js', 'engine/cc.js', 'text/javascript'],
        ['/probe.mjs', 'probe.mjs', 'text/javascript'], ['/scene.json', 'scene.json', 'application/json'],
        ['/effect-settings.bin', 'effect-settings.bin', 'application/octet-stream'],
    ];
    const assets = new Map(await Promise.all(routes.map(async ([url, file, mime]) => [
        url, { mime, bytes: await readFile(join(output, file)) },
    ])));
    const result = await inspect(assets, join(root, 'chrome'));
    assert.ok(!result.error, result.error);
    assert.equal(result.phase, 'verified');
    assert.equal(result.pipeline, 'ManagedCameraClearProbe');
    assert.ok(result.frames[0] < result.frames[1] && result.scheduled >= 2);
    const expected = [[51, 102, 153, 255], [200, 32, 16, 255]];
    assert.equal(result.observations.length, expected.length);
    for (const [i, pixel] of result.observations.entries()) {
        assert.ok(pixel.length === 4 && pixel.every((value, j) => Math.abs(value - expected[i][j]) <= 1),
            `Unexpected WebGL2 readback: ${pixel}`);
    }
    console.log('CRP Camera pixels:', JSON.stringify(result.observations));
    // Removing one required layout resource must not fall back to legacy or
    // claim verified pixels. Original staged files are not mutated.
    const invalid = new Map(assets);
    invalid.set('/effect-settings.bin', { mime: 'application/octet-stream', bytes: clearProbeLayout({ withPassSet: false }) });
    const failed = await inspect(invalid, join(root, 'chrome-missing-pass-set'));
    assert.notEqual(failed.phase, 'verified');
    assert.match(failed.error, /descriptorSet/);
});
