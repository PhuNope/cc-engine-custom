import assert from 'node:assert/strict';

export async function checkSnap({ send, evaluate, next, mouse, resize, fit, selection }) {
    const frame = () => evaluate('frustumCheck.frames.at(-1)');
    const visible = () => evaluate('getComputedStyle(document.querySelector("#snapGuide")).display !== "none"');
    const step = () => evaluate('document.querySelector("#snapStep").value');
    const pitch = () => evaluate('Number(document.querySelector("#snapDots").getAttribute("width"))');
    await resize(480, 760, 2);
    const portrait = await next('reset', 1520);
    const unit = 380 / portrait.height;
    assert.equal(await step(), '0');
    await mouse('mousePressed', 10, 350, true);
    await mouse('mouseMoved', 250, 400, true);
    await mouse('mouseReleased', 250, 400, true);
    assert.equal(await selection(), 'Left,Center');
    await evaluate('document.querySelector("#move").click()');
    await evaluate('document.querySelector("#snapStep").value = "2"');

    // A drag inside the starting cell previews the grid without changing the scene.
    const before = await frame();
    await mouse('mousePressed', 240, 380);
    await mouse('mouseMoved', 234, 374);
    assert.equal(await visible(), true);
    assert.ok(Math.abs(await pitch() - 2 * unit) < 0.001);
    assert.equal((await frame()).frame, before.frame);
    const distance = Math.round(1.6 * unit);
    await mouse('mouseMoved', 240 - distance, 380 - distance);
    await next('move', 1520);
    const committed = [[-9, 2], [-2, 2], [7, 0]];
    assert.deepEqual((await frame()).positions, committed);
    await mouse('mouseReleased', 240 - distance, 380 - distance);
    assert.equal(await visible(), false);

    // Recompute the scale after zoom and check the inverted Y axis and rollback.
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 240, y: 380, deltaX: 0, deltaY: -240 });
    await next('anchor', 1520);
    const camera = (await frame()).view;
    const scale = 240 / camera.limit;
    assert.ok(scale > unit);
    const x = Math.round(240 - 2 * scale), y = Math.round(380 - 2 * scale);
    await evaluate('document.querySelector("#snapStep").value = "0.5"');
    await mouse('mousePressed', x, y);
    await mouse('mouseMoved', x + Math.round(0.6 * scale), y + Math.round(1.4 * scale));
    await next('move', 1520);
    assert.deepEqual((await frame()).positions, [[-8.5, 0.5], [-1.5, 0.5], [7, 0]]);
    assert.ok(Math.abs(await pitch() - scale / 2) < 0.001);
    for (const type of ['keyDown', 'keyUp']) {
        await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    }
    await next('anchor', 1520);
    await mouse('mouseReleased', x, y);
    assert.deepEqual((await frame()).positions, committed);
    assert.deepEqual((await frame()).view, camera);
    assert.equal(await visible(), false);
    assert.equal(await step(), '0.5');
    await evaluate('document.querySelector("[data-mode=reset]").click()');
    await next('reset', 1520);
    assert.equal(await step(), '0');
    await send('Emulation.clearDeviceMetricsOverride', {});
    assert.deepEqual(await next('reset', fit.bufferHeight), fit);
}
