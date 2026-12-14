import assert from 'node:assert/strict';

// The original target, attach and navigation limits totalled 8 + 2 + 2s.
// One monotonic deadline lets a slow renderer use time saved on startup.
const STARTUP_MS = 12000;
const COMMAND_MS = 8000;

export async function openGamePage(pipe, page, { stopRequested, onPhase, now = () => performance.now() }) {
    const deadline = now() + STARTUP_MS;
    async function command(method, params, session) {
        const started = now();
        const timeout = Math.min(COMMAND_MS, Math.floor(deadline - started));
        assert.ok(timeout > 0, 'Chromium startup deadline');
        const result = await pipe.command(method, params, session, timeout);
        // A delayed event loop can deliver a reply before the timeout callback.
        assert.ok(now() < started + timeout, 'Chromium startup command deadline');
        return result;
    }

    onPhase('create-target');
    const { targetId } = await command('Target.createTarget', { url: 'about:blank' });
    assert.ok(typeof targetId === 'string' && targetId, 'Missing Chromium target');
    if (await stopRequested()) return;
    const { sessionId } = await command('Target.attachToTarget', { targetId, flatten: true });
    assert.ok(typeof sessionId === 'string' && sessionId, 'Missing Chromium session');
    if (await stopRequested()) return;
    onPhase('navigate');
    const navigation = await command('Page.navigate', { url: page }, sessionId);
    assert.ok(!navigation.errorText, 'Navigation failed');
    if (await stopRequested()) return;
    return sessionId;
}
