import assert from 'node:assert/strict';

export async function checkMarquee({ send, evaluate, next, mouse, resize, selection, fit }) {
    const outlined = () => evaluate('Array.from(document.querySelectorAll("#outline polygon"), p => p.dataset.owner).sort()');
    const visible = () => evaluate('document.querySelector("#marquee").getBoundingClientRect().width > 0');
    const frame = () => evaluate('globalThis.frustumCheck.frames.at(-1).frame');
    const boxes = [];
    async function drag(x, y, endX, endY, expected, cancel = false) {
        const before = await selection();
        const rendered = await frame();
        await mouse('mousePressed', x, y, true);
        await mouse('mouseMoved', endX, endY, true);
        assert.equal(await visible(), true);
        assert.equal(await selection(), before);
        assert.deepEqual(await outlined(), expected ? expected.split(',').sort() : []);
        if (cancel) {
            for (const type of ['keyDown', 'keyUp']) {
                await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
            }
        }
        await mouse('mouseReleased', endX, endY, true);
        assert.equal(await visible(), false);
        assert.equal(await frame(), rendered);
        const committed = cancel ? before : expected;
        assert.equal(await selection(), committed);
        assert.deepEqual(await outlined(), committed ? committed.split(',').sort() : []);
        boxes.push(committed);
    }

    // Footer height varies across fonts. Derive the CSS scale from the fitted view.
    await resize(480, 760, 2);
    const portrait = await next('reset', 1520);
    const unit = 380 / portrait.height;
    await drag(10, 350, 250, 400, 'Left,Center');
    await drag(240 + 8 * unit, 420, 240 + 6 * unit, 350, 'Right', true);
    // Inside Center's bounding box but outside its triangular tip.
    await drag(240 + 2.8 * unit, 380 - 5 * unit, 240 + 3.4 * unit, 380 - 4.3 * unit, '');
    await drag(460, 395, 210, 365, 'Center,Right');
    await mouse('mousePressed', 240, 380);
    const dx = Math.round(2.4 * unit);
    await mouse('mouseMoved', 240 + dx, 400);
    await mouse('mouseReleased', 240 + dx, 400);
    await next('drag');
    assert.equal(await selection(), 'Center,Right');
    const deltaY = Math.round(1200 * Math.log(8.5 * unit / 240));
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 240, y: 380, deltaX: 0, deltaY });
    await next('anchor');
    // Check the gap at world x = -4. Right's origin is outside the
    // viewport but a sliver remains visible at the right edge.
    const gap = 240 + (dx - 4 * unit) * Math.exp(-deltaY / 1200);
    await drag(gap - 5, 399, gap + 5, 415, '');
    await drag(478, 425, 463, 395, 'Right');
    await drag(320, 435, 30, 380, 'Left,Center');
    await evaluate('document.querySelector("#focus").click()');
    await next('focus', 1520);
    assert.deepEqual(await outlined(), ['Center', 'Left']);
    await evaluate('document.querySelector("[data-mode=reset]").click()');
    await next('reset', 1520);
    assert.equal(await selection(), '');
    await send('Emulation.clearDeviceMetricsOverride', {});
    assert.deepEqual(await next('reset', fit.bufferHeight), fit);
    return boxes;
}
