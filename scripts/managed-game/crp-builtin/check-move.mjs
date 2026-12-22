import assert from 'node:assert/strict';

export async function checkMove({ send, evaluate, next, mouse, resize, selection, fit }) {
    const frame = () => evaluate('frustumCheck.frames.at(-1)');
    const tool = () => evaluate('document.querySelector("#move").getAttribute("aria-pressed")');
    const button = selector => evaluate('document.querySelector("' + selector + '").click()');
    const assertNear = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.001, actual + ' vs ' + expected);
    const outlines = () => evaluate('document.querySelector("#outline").childElementCount');
    assert.equal(await evaluate('document.querySelector("#move").disabled'), true);
    await resize(480, 760, 2);
    await next('reset', 1520);
    await mouse('mousePressed', 10, 350, true);
    await mouse('mouseMoved', 250, 400, true);
    await mouse('mouseReleased', 250, 400, true);
    assert.equal(await selection(), 'Left,Center');
    await button('#move');
    assert.equal(await tool(), 'true');

    // Empty space still pans with Move enabled. Zoom at the viewport center.
    await mouse('mousePressed', 240, 190);
    await mouse('mouseMoved', 220, 200);
    await mouse('mouseReleased', 220, 200);
    await next('drag');
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 240, y: 380, deltaX: 0, deltaY: -240 });
    await next('anchor');
    const camera = (await frame()).view;
    const unit = 240 / camera.limit;
    const x = Math.round(240 - camera.x * unit), y = Math.round(380 + camera.y * unit);
    const dx = 30, dy = -60;
    await mouse('mousePressed', x, y);
    await mouse('mouseMoved', x + dx, y + dy);
    await next('move');
    const moved = await frame();
    assert.deepEqual(moved.view, camera);
    assert.deepEqual(moved.positions[2], [7, 0]);
    for (const i of [0, 1]) {
        assertNear(moved.positions[i][0], (i - 1) * 7 + dx / unit);
        assertNear(moved.positions[i][1], -dy / unit);
    }
    assert.equal(await outlines(), 2);
    assert.ok(moved.pixels.length >= 2);
    await mouse('mouseReleased', x + dx, y + dy);

    // Start from the new location. Escape restores the last committed layout.
    await mouse('mousePressed', x + dx, y + dy);
    await mouse('mouseMoved', x + dx, y + 40);
    await next('move');
    assertNear((await frame()).positions[1][1], -40 / unit);
    for (const type of ['keyDown', 'keyUp']) {
        await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    }
    await next('move');
    await mouse('mouseReleased', x + dx, y + 40);
    assert.deepEqual((await frame()).positions, moved.positions);
    assert.equal(await selection(), 'Left,Center');
    await button('#focus');
    await next('focus');
    const focused = await frame();
    assert.deepEqual(focused.positions, moved.positions);
    assertNear(focused.view.x, dx / unit + (-7 - 3.6 * 0.72 + 3.6) / 2);
    assertNear(focused.view.y, -dy / unit);
    // Cancel a move from an already focused view. The restored frame must use
    // the original selection bounds even before the next transform update.
    const center = 240 + (moved.positions[1][0] - focused.view.x) * 240 / focused.view.limit;
    await mouse('mousePressed', center, 380);
    await mouse('mouseMoved', center + 27, 350);
    await next('move');
    assert.deepEqual((await frame()).view, focused.view);
    await evaluate('window.dispatchEvent(new Event("blur"))');
    await next('focus');
    await mouse('mouseReleased', center + 27, 350);
    assert.deepEqual((await frame()).positions, moved.positions);
    assert.deepEqual((await frame()).view, focused.view);
    await button('[data-mode=reset]');
    await next('reset', 1520);
    assert.equal(await tool(), 'false');
    assert.equal(await selection(), '');
    await send('Emulation.clearDeviceMetricsOverride', {});
    assert.deepEqual(await next('reset', fit.bufferHeight), fit);
}
