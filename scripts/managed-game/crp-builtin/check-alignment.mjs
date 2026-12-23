import assert from 'node:assert/strict';

export async function checkAlignment({ send, evaluate, next, mouse, resize, fit, selection }) {
    const click = selector => evaluate('document.querySelector("' + selector + '").click()');
    const visible = () => evaluate('document.querySelector("#alignment").getClientRects().length > 0');
    const enabled = () => evaluate('Array.from(document.querySelectorAll("[data-align]:enabled"), b => b.dataset.align)');
    const frame = () => evaluate('frustumCheck.frames.at(-1)');
    await resize(480, 760, 2);
    await next('reset', 1520);
    await mouse('mousePressed', 240, 380);
    await mouse('mouseReleased', 240, 380);
    await click('#move');
    assert.equal(await visible(), false);
    await evaluate('document.querySelector("[name=dy]").focus()');
    await send('Input.insertText', { text: '3' });
    await click('#offsetForm button');
    await next('move', 1520);
    const initial = await frame();
    assert.deepEqual(initial.positions, [[-7, 0], [0, 3], [7, 0]]);

    await mouse('mousePressed', 10, 350, true);
    await mouse('mouseMoved', 250, 400, true);
    await mouse('mouseReleased', 250, 400, true);
    assert.equal(await selection(), 'Left,Center');
    assert.equal(await visible(), true);
    await evaluate('document.querySelector("#snapStep").value = "2"');
    await click('#axisControls [value=x]');
    assert.deepEqual(await enabled(), ['left', 'center-x', 'right']);
    await click('#axisControls [value=y]');
    assert.deepEqual(await enabled(), ['top', 'center-y', 'bottom']);
    await click('#axisControls [value=xy]');

    // World bounds span [-9.592, 3.6] horizontally and [-4.32, 9] vertically.
    const cases = [
        ['left', [-7, 0], [-5.992, 3]],
        ['center-x', [-2.996, 0], [-2.996, 3]],
        ['right', [1.008, 0], [0, 3]],
        ['top', [-7, 4.68], [0, 3]],
        ['center-y', [-7, 2.34], [0, 2.34]],
        ['bottom', [-7, 0], [0, 1.68]],
    ];
    for (const [command, left, center] of cases) {
        const selector = '[data-align=' + command + ']';
        await click(selector);
        await next('move', 1520);
        const aligned = await frame();
        assert.deepEqual(aligned.view, initial.view);
        assert.equal(await selection(), 'Left,Center');
        const expected = [left, center, [7, 0]].flat();
        aligned.positions.flat().forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 1e-5, command + ' at ' + i));
        await click(selector);
        await click('#undo');
        await next('move', 1520);
        assert.deepEqual((await frame()).positions, initial.positions);
    }
    await click('#redo');
    await next('move', 1520);
    assert.ok(Math.abs((await frame()).positions[1][1] - 1.68) < 1e-5);
    await click('[data-mode=reset]');
    await next('reset', 1520);
    assert.equal(await visible(), false);
    await send('Emulation.clearDeviceMetricsOverride', {});
    assert.deepEqual(await next('reset', fit.bufferHeight), fit);
}
