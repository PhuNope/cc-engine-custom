import assert from 'node:assert/strict';

// Keep the original 12 + 45 second window. Navigation may borrow up
// to one command from the scene wait when target creation runs cold.
const TARGET_MS = 12000;
const SCENE_MS = 45000;
const COMMAND_MS = 8000;

export async function openGamePage(pipe, page, { stopRequested, onPhase, now = () => performance.now() }) {
    const targetDeadline = now() + TARGET_MS;
    async function command(method, params, session, deadline = targetDeadline) {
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
    const navigation = await command('Page.navigate', { url: page }, sessionId, targetDeadline + COMMAND_MS);
    assert.ok(!navigation.errorText, 'Navigation failed');
    if (await stopRequested()) return;
    return { sessionId, deadline: Math.min(now(), targetDeadline) + SCENE_MS };
}
