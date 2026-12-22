import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { isAbsolute } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import pipeModule from '../../physics/physics-debug-chromium-pipe.cjs';
import { openGamePage } from '../open-game-page.mjs';
import { stopChromiumChild } from '../child-shutdown.mjs';

const { ChromiumDebugPipe } = pipeModule;

export async function inspect(assets, profile, expression = 'globalThis.crpCameraProbe ?? null', interact) {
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
                expression, returnByValue: true, silent: true,
            }, sessionId, 4000);
            const value = result.result?.value;
            if (value?.error) return value;
            if (value?.phase === 'verified') {
                if (!interact) return value;
                const send = (method, params) => pipe.command(method, params, sessionId, 4000);
                return await interact(send, value, deadline);
            }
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
