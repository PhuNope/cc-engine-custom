// Credential-free cold-start qualification. No project, HTTP server or
// externally selected page. The browser profile is discarded after exit.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { ChromiumDebugPipe, COLD_START_LIMIT_MS as LIMIT_MS } from '../physics/physics-debug-chromium-pipe.cjs';
import { stopChromiumChild } from './child-shutdown.mjs';

export async function verifyStartupDom(pipe, phase = () => {}) {
    phase('version');
    const { product } = await pipe.firstBrowserVersion();
    assert.ok(typeof product === 'string' && product, 'Missing browser identity');
    phase('target');
    const { targetId } = await pipe.command('Target.createTarget', { url: 'about:blank' }, undefined, 8000);
    assert.ok(typeof targetId === 'string' && targetId, 'Missing startup target');
    phase('attach');
    const { sessionId } = await pipe.command('Target.attachToTarget', { targetId, flatten: true }, undefined, 8000);
    assert.ok(typeof sessionId === 'string' && sessionId, 'Missing startup session');
    async function evaluate(expression) {
        const reply = await pipe.command('Runtime.evaluate', {
            expression, returnByValue: true, silent: true,
        }, sessionId, 4000);
        assert.ok(reply.result && !reply.exceptionDetails, 'Startup script failed');
        return reply.result.value;
    }
    phase('write-dom');
    await evaluate('document.body.textContent = "COCOS_HEADLESS_READY"; void 0');
    phase('read-dom');
    const actual = await evaluate('location.href === "about:blank" && document.body.outerHTML');
    assert.ok(actual === '<body>COCOS_HEADLESS_READY</body>', 'Startup DOM mismatch');
}

export async function checkChromiumStartup(chrome) {
    assert.ok(chrome && isAbsolute(chrome) && (await stat(chrome)).isFile(), 'Absolute Chromium path required');
    const root = await mkdtemp(join(tmpdir(), 'cocos-chrome-'));
    const start = performance.now();
    let phase = 'launch', timer;
    try {
        const child = spawn(chrome, [
            '--headless', '--remote-debugging-pipe', '--user-data-dir=' + join(root, 'profile'),
            '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
            '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
            ...(process.env.COCOS_CHROMIUM_NO_SANDBOX === '1' ? ['--no-sandbox'] : []), 'about:blank',
        ], { windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
        const exited = new Promise(resolve => {
            child.once('exit', (code, signal) => resolve({ code, signal }));
            child.once('error', () => resolve({ code: 1, signal: null }));
        });
        const pipe = new ChromiumDebugPipe(child.stdio[3], child.stdio[4]);
        timer = setTimeout(() => {
            pipe.close('command-deadline');
            if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
        }, Math.max(1, LIMIT_MS - (performance.now() - start)));
        let shutdown;
        try {
            await verifyStartupDom(pipe, step => {
                if (step === 'target') {
                    console.log('Chromium version acknowledged after %dms', Math.round(performance.now() - start));
                }
                phase = step;
            });
            phase = 'close';
        } finally {
            // A cold profile may take longer to flush than a running game.
            // Keep the original launch timer armed throughout this wait.
            const closing = performance.now();
            const remaining = Math.max(1, Math.floor(LIMIT_MS - (closing - start)));
            shutdown = await stopChromiumChild(child, exited, pipe, 2000,
                phase === 'close' ? { gracefulMs: remaining } : undefined);
            console.log('Chromium shutdown method=%s code=%s signal=%s pipe=%s elapsed=%dms',
                shutdown, child.exitCode, child.signalCode, pipe.closeReason,
                Math.round(performance.now() - closing));
        }
        assert.ok(shutdown === 'graceful' && child.exitCode === 0 && child.signalCode === null,
            'Startup browser did not close cleanly');
        assert.ok(performance.now() - start < LIMIT_MS, 'Chromium startup deadline');
        phase = 'complete';
    } finally {
        clearTimeout(timer);
        console.log('Chromium first launch phase=%s elapsed=%dms', phase, Math.round(performance.now() - start));
        await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
}
