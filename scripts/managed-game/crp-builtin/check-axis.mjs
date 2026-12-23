import assert from 'node:assert/strict';

export async function checkAxis({ send, evaluate, next, mouse, resize, fit, selection }) {
    const frame = () => evaluate('frustumCheck.frames.at(-1)');
    const axis = () => evaluate('document.querySelector("#axisControls [aria-pressed=true]").value');
    const click = selector => evaluate('document.querySelector("' + selector + '").click()');
    const visible = selector => evaluate('getComputedStyle(document.querySelector("' + selector + '")).display !== "none"');
    async function press(key, modifiers = 0) {
        const code = key === 'Escape' ? 'Escape' : 'Key' + key.toUpperCase();
        for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code, modifiers });
    }
    await resize(480, 760, 2);
    const portrait = await next('reset', 1520);
    await press('x');
    assert.equal(await axis(), 'xy');
    await mouse('mousePressed', 10, 350, true);
    await mouse('mouseMoved', 250, 400, true);
    await mouse('mouseReleased', 250, 400, true);
    assert.equal(await selection(), 'Left,Center');
    await click('#move');
    await click('#axisControls [value=x]');
    assert.equal(await axis(), 'x');

    await evaluate('document.querySelector("#snapStep").focus()');
    await press('y');
    assert.equal(await axis(), 'x');
    // Purely perpendicular motion must leave both the layout and camera untouched.
    const before = await frame();
    await mouse('mousePressed', 240, 380);
    assert.equal(await evaluate('document.activeElement.tagName'), 'MAIN');
    await mouse('mouseMoved', 240, 420);
    assert.equal((await frame()).frame, before.frame);
    assert.equal(await visible('#snapGuide'), true);
    assert.equal(await visible('#snapGrid'), false);
    await press('y');
    assert.equal(await axis(), 'x');
    await mouse('mouseMoved', 210, 420);
    await next('move', 1520);
    const moved = await frame();
    assert.equal(await evaluate('document.querySelector("#snapVector").getAttribute("y2")'), '380');
    assert.equal(moved.view.x, 0);
    assert.equal(moved.view.y, 0);
    for (const i of [0, 1]) {
        const [x, y] = moved.positions[i];
        assert.ok(Math.abs(x - ((i - 1) * 7 - 30 * portrait.height / 380)) < 0.001);
        assert.equal(y, 0);
    }
    assert.deepEqual(moved.positions[2], [7, 0]);
    await mouse('mouseReleased', 210, 420);
    assert.equal(await visible('#snapGuide'), false);

    // Focus changes scale. Y snapping must preserve the off-grid X coordinates.
    await click('#focus');
    await next('focus', 1520);
    const focused = await frame();
    await press('y', 8);
    assert.equal(await axis(), 'x');
    await press('y');
    assert.equal(await axis(), 'y');
    await evaluate('document.querySelector("#snapStep").value = "2"');
    const scale = 240 / focused.view.limit;
    const x = Math.round(240 + (moved.positions[1][0] - focused.view.x) * scale);
    const y = 380 - Math.round(1.6 * scale);
    await mouse('mousePressed', x, 380);
    await mouse('mouseMoved', x - 45, y);
    await next('move', 1520);
    assert.equal(await visible('#snapGrid'), true);
    assert.equal(await evaluate('document.querySelector("#snapVector").getAttribute("x2")'), String(x));
    const preview = await frame();
    assert.deepEqual(preview.positions.map(p => p[0]), moved.positions.map(p => p[0]));
    assert.deepEqual(preview.positions.map(p => p[1]), [2, 2, 0]);
    await press('Escape');
    await next('focus', 1520);
    await mouse('mouseReleased', x - 45, y);
    assert.deepEqual((await frame()).positions, moved.positions);
    assert.deepEqual((await frame()).view, focused.view);
    assert.equal(await axis(), 'y');
    await press('y');
    assert.equal(await axis(), 'xy');
    await press('x');
    assert.equal(await axis(), 'x');
    await click('[data-mode=reset]');
    await next('reset', 1520);
    assert.equal(await axis(), 'xy');
    await send('Emulation.clearDeviceMetricsOverride', {});
    assert.deepEqual(await next('reset', fit.bufferHeight), fit);
}
