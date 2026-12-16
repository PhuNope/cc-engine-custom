import assert from 'node:assert/strict';
import test from 'node:test';
import { PassThrough } from 'node:stream';
import { ChromiumDebugPipe } from '../physics/physics-debug-chromium-pipe.cjs';
import { verifyStartupDom } from './chromium-startup.mjs';

test('cold-start handshake is fixed, first-only and leaves ordinary deadlines unchanged', async () => {
    const input = new PassThrough(), output = new PassThrough();
    const pipe = new ChromiumDebugPipe(input, output);
    try {
        await assert.rejects(pipe.command('Target.createTarget', {}, undefined, 8001), /Invalid Chromium deadline/);
        const reply = pipe.firstBrowserVersion();
        const written = JSON.parse(input.read().toString().slice(0, -1));
        assert.deepEqual(written, { id: 1, method: 'Browser.getVersion', params: {} });
        output.write(JSON.stringify({ id: 1, result: { product: 'Chrome' } }) + '\0');
        assert.equal((await reply).product, 'Chrome');
        await assert.rejects(pipe.firstBrowserVersion(), /first command/);
    } finally { pipe.close(); }
});

function probe(overrides = {}) {
    const calls = [];
    const replies = [
        { product: 'Chrome' }, { targetId: 'tab' }, { sessionId: 'session' },
        { result: { type: 'undefined' } },
        { result: { value: '<body>COCOS_HEADLESS_READY</body>' } },
    ];
    const send = async (method, params, session) => {
        const index = calls.length;
        calls.push({ method, params, session });
        return overrides[index] ?? replies[index];
    };
    const pipe = { firstBrowserVersion: () => send('Browser.getVersion'), command: send };
    return { calls, run: () => verifyStartupDom(pipe) };
}

test('startup writes to a fresh document and reads its DOM independently', async () => {
    const f = probe();
    await f.run();
    assert.deepEqual(f.calls.map(c => c.method), ['Browser.getVersion', 'Target.createTarget',
        'Target.attachToTarget', 'Runtime.evaluate', 'Runtime.evaluate']);
    assert.equal(f.calls[1].params.url, 'about:blank');
    assert.equal(f.calls[2].params.targetId, 'tab');
    assert.deepEqual(f.calls.slice(3).map(c => c.session), ['session', 'session']);
    assert.doesNotMatch(f.calls[4].params.expression, /COCOS_HEADLESS_READY/);
});

test('missing startup identities, script exceptions and unexecuted DOM all fail closed', async () => {
    for (const [index, bad] of [[0, {}], [1, {}], [2, {}], [3, { exceptionDetails: {} }],
        [4, { result: { value: '<script>COCOS_HEADLESS_READY</script>' } }]]) {
        const f = probe({ [index]: bad });
        await assert.rejects(f.run());
        assert.equal(f.calls.length, index + 1);
    }
});

test('only the initial version probe can use the entire cold-start budget', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const first = new ChromiumDebugPipe(new PassThrough(), new PassThrough());
    const stalled = new ChromiumDebugPipe(new PassThrough(), new PassThrough());
    try {
        const version = first.firstBrowserVersion();
        const timedOut = assert.rejects(stalled.firstBrowserVersion(), /command-deadline/);
        t.mock.timers.tick(19000);
        first.output.write(JSON.stringify({ id: 1, result: { product: 'Chrome' } }) + '\0');
        assert.equal((await version).product, 'Chrome');
        t.mock.timers.tick(5999);
        assert.equal(stalled.closed, false);
        t.mock.timers.tick(1);
        await timedOut;
        assert.equal(stalled.closed, true);
    } finally {
        first.close();
        stalled.close();
    }
});
