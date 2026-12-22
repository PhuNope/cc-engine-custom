import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

// Exercise the interactive page with Chromium input, including a real viewport
// change. The 19 fixed poses run separately without interactive listeners.
export async function checkWheel(send, initial, deadline) {
    let last = initial.frames.at(-1);
    assert.equal(last.mode, 'fit');
    const fit = last.zoom;
    const { result } = await send('Runtime.evaluate', {
        expression: '[innerWidth / 2, innerHeight / 2]', returnByValue: true,
    });
    const [cx, cy] = result.value;
    const draws = [last.draws];
    async function next(mode, height) {
        while (performance.now() < deadline) {
            const { result } = await send('Runtime.evaluate', {
                expression: 'globalThis.frustumCheck', returnByValue: true,
            });
            const state = result.value;
            assert.ok(!state.error, state.error);
            const frame = state.frames.at(-1);
            if (state.phase === 'verified' && frame.frame > last.frame && frame.mode === mode &&
                (!height || frame.zoom.bufferHeight === height)) {
                last = frame;
                draws.push(frame.draws);
                return frame.zoom;
            }
            await delay(30);
        }
        throw Error('Missing frame for ' + mode + ' after ' + last.mode);
    }
    async function wheel(deltaY, x = cx, y = cy) {
        await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY });
        return next('wheel');
    }
    const step = await wheel(-120);
    assert.ok(step.span > fit.span);
    const close = await wheel(-8000);
    assert.deepEqual(last.submitted, ['Center']);
    const resize = (width, height) => send('Emulation.setDeviceMetricsOverride',
        { width, height, deviceScaleFactor: 1, mobile: false });
    await resize(480, 760);
    const portrait = await next('wheel', 760);
    assert.ok(Math.abs(portrait.span - 480 * 0.9) <= 2);
    assert.deepEqual(last.submitted, ['Center']);
    await wheel(180, 240, 380);
    assert.deepEqual(last.submitted, ['Center', 'Left', 'Right']);
    await send('Emulation.clearDeviceMetricsOverride', {});
    await next('wheel', fit.bufferHeight);
    const wide = await wheel(8000);
    assert.ok(Math.abs(wide.height - fit.height * 1.5) < 1e-4);
    await send('Runtime.evaluate', { expression: 'document.querySelector("[data-mode=reset]").click()' });
    assert.deepEqual(await next('reset'), fit);
    assert.ok(close.span > step.span);
    const mouse = (type, x, y) => send('Input.dispatchMouseEvent', {
        type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1,
    });
    const evaluate = async expression => (await send('Runtime.evaluate', {
        expression, returnByValue: true, awaitPromise: true,
    })).result.value;
    await evaluate('document.querySelector("[data-mode=center]").click()');
    await next('center');
    await mouse('mousePressed', cx, cy);
    await mouse('mouseMoved', cx * 0.5, cy + 20);
    await next('drag');
    const moved = last.view;
    assert.ok(Math.abs(moved.x - 2) < 0.02 && Math.abs(moved.y - 80 / cx) < 0.02);
    assert.deepEqual(last.submitted, ['Center', 'Right']);
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cx, y: cy, deltaX: 0, deltaY: 600 });
    await next('drag');
    assert.equal(last.view.x, moved.x);
    assert.equal(last.view.y, moved.y);
    assert.ok(Math.abs(last.view.limit - 4 * Math.E) < 0.001);
    assert.deepEqual(last.submitted, ['Center', 'Left', 'Right']);
    await mouse('mouseMoved', cx * 0.75, cy + 20);
    await next('drag');
    assert.ok(Math.abs(last.view.x - (2 - Math.E)) < 0.03);
    const stopped = last.frame;
    await evaluate('window.dispatchEvent(new Event("blur"))');
    await mouse('mouseMoved', cx, cy);
    await mouse('mouseReleased', cx, cy);
    await evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
    assert.equal(await evaluate('globalThis.frustumCheck.frames.at(-1).frame'), stopped);
    assert.equal(await evaluate('document.querySelector("#GameCanvas").hasAttribute("data-dragging")'), false);
    await evaluate('document.querySelector("[data-mode=reset]").click()');
    assert.deepEqual(await next('reset'), fit);
    return { phase: 'verified', draws, close, portrait, wide };
}
