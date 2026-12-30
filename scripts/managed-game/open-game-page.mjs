import assert from 'node:assert/strict';

// Keep the original 12 + 45 second window. Navigation may borrow up
// to one command from the scene wait when target creation runs cold.
const TARGET_MS = 12000;
const SCENE_MS = 45000;
const COMMAND_MS = 8000;
const NAVIGATION_MS = 15000;

// A cold renderer can outlast the owner's 12 s Stop window. Poll only
// during navigation. A late Stop check cannot close an admitted pipe.
async function navigate(pipe, page, sessionId, deadline, stopRequested, now) {
    const start = now();
    const timeout = Math.min(NAVIGATION_MS, Math.floor(deadline - start));
    assert.ok(timeout > 0, 'Chromium navigation deadline');
    let timer, done = false;
    const stopped = new Promise((resolve, reject) => {
        const check = async () => {
            try {
                const stop = await stopRequested();
                if (done) return;
                if (stop) resolve(undefined);
                else timer = setTimeout(check, 100);
            } catch (error) { reject(error); }
        };
        timer = setTimeout(check, 100);
    });
    try {
        const result = await Promise.race([pipe.navigateGame(page, sessionId, timeout), stopped]);
        if (result === undefined) {
            pipe.close();
            return;
        }
        assert.ok(now() < start + timeout, 'Chromium navigation deadline');
        assert.ok(!result.errorText, 'Navigation failed');
        return result;
    } finally {
        done = true;
        clearTimeout(timer);
    }
}

export async function openGamePage(pipe, page, { stopRequested, onPhase, now = () => performance.now(), viewport }) {
    const targetDeadline = now() + TARGET_MS;
    async function command(method, params) {
        const started = now();
        const timeout = Math.min(COMMAND_MS, Math.floor(targetDeadline - started));
        assert.ok(timeout > 0, 'Chromium startup deadline');
        const result = await pipe.command(method, params, undefined, timeout);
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
    const navigation = await navigate(pipe, page, sessionId, targetDeadline + COMMAND_MS, stopRequested, now);
    if (!navigation || await stopRequested()) return;
    const deadline=Math.min(now(),targetDeadline)+SCENE_MS;
    // Resize the attached page after navigation, leaving the original cold
    // target/navigation budget intact; the command uses the scene wait budget.
    // Responsive authoring previews use the requested design-aspect surface,
    // rather than the headless browser's identical default viewport for every scene.
    if (viewport !== undefined) {
        onPhase('await-scene');
        const { width, height } = viewport;
        assert.ok([width,height].every(v => Number.isInteger(v) && v >= 1 && v <= 960), 'Invalid responsive preview viewport');
        const started = now(), timeout = Math.min(COMMAND_MS, Math.floor(deadline - started));
        assert.ok(timeout > 0, 'Chromium viewport deadline');
        await pipe.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, sessionId, timeout);
        assert.ok(now() < started + timeout, 'Chromium viewport deadline');
        if (await stopRequested()) return;
    }
    return { sessionId, deadline };
}
