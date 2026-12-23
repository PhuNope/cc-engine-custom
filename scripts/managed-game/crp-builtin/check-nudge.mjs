import assert from 'node:assert/strict';

export async function checkNudge({ send, evaluate, next, mouse, resize, fit, selection }) {
    const frame = () => evaluate('frustumCheck.frames.at(-1)');
    const click = selector => evaluate('document.querySelector("' + selector + '").click()');
    const codes = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Escape: 27 };
    async function press(key, options = {}) {
        const params = { key, code: key, windowsVirtualKeyCode: codes[key] };
        await send('Input.dispatchKeyEvent', { type: 'keyDown', ...params, ...options });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', ...params });
    }
    async function unchanged(key, options) {
        const before = await frame();
        await press(key, options);
        await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
        assert.equal((await frame()).frame, before.frame);
    }
    async function verify(x, y) {
        await next('move', 1520);
        const state = await frame();
        assert.deepEqual(state.positions, [[x - 7, y], [x, y], [7, 0]]);
        assert.equal(await selection(), 'Left,Center');
        return state;
    }

    await resize(480, 760, 2);
    await next('reset', 1520);
    await mouse('mousePressed', 10, 350, true);
    await mouse('mouseMoved', 250, 400, true);
    await mouse('mouseReleased', 250, 400, true);
    await unchanged('ArrowRight');
    await click('#move');
    await unchanged('ArrowRight', { modifiers: 8 });
    await press('ArrowLeft');
    const first = await verify(-0.25, 0);
    await press('ArrowUp');
    assert.deepEqual((await verify(-0.25, 0.25)).view, first.view);

    // An arrow in the native selector changes the step without moving owners.
    await evaluate('document.querySelector("#snapStep").focus()');
    await unchanged('ArrowDown');
    assert.equal(await evaluate('document.querySelector("#snapStep").value'), '0.5');
    await evaluate('document.querySelector("#snapStep").blur()');
    await click('#axisControls [value=x]');
    await unchanged('ArrowDown');
    await press('ArrowRight');
    await verify(0.25, 0.25);
    await click('#focus');
    await next('focus', 1520);
    const focused = await frame();
    await click('#axisControls [value=y]');
    await unchanged('ArrowLeft');
    await press('ArrowDown');
    assert.deepEqual((await verify(0.25, -0.25)).view, focused.view);

    // Suppress keys both before the threshold and during a captured drag.
    const scale = 240 / focused.view.limit;
    const x = Math.round(240 + (0.25 - focused.view.x) * scale);
    const y = Math.round(380 + 0.5 * scale);
    await mouse('mousePressed', x, y);
    await unchanged('ArrowUp');
    const end = y - Math.round(1.5 * scale);
    await mouse('mouseMoved', x, end);
    await verify(0.25, 1.25);
    await unchanged('ArrowDown');
    await press('Escape');
    await verify(0.25, -0.25);
    await mouse('mouseReleased', x, end);
    await press('ArrowUp', { autoRepeat: true });
    await verify(0.25, 0.25);
    await click('[data-mode=reset]');
    await next('reset', 1520);
    assert.equal(await selection(), '');
    await send('Emulation.clearDeviceMetricsOverride', {});
    assert.deepEqual(await next('reset', fit.bufferHeight), fit);
}
