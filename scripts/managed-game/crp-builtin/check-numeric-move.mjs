import assert from 'node:assert/strict';

export async function checkNumericMove({ send, evaluate, next, mouse, resize, fit, selection }) {
    const click = selector => evaluate('document.querySelector("' + selector + '").click()');
    const submit = () => click('#offsetForm button');
    const fields = () => evaluate('Array.from(document.querySelectorAll("#offsetForm input"), e => [e.value, e.disabled])');
    const status = () => evaluate('[frustumCheck.frames.at(-1).frame, document.querySelector("#redo").disabled]');
    async function type(name, text) {
        await evaluate('document.querySelector("[name=' + name + ']").select()');
        await send('Input.insertText', { text });
    }
    async function key(key, code) {
        for (const type of ['keyDown', 'keyUp']) {
            await send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code,
                ...(key === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) });
        }
    }
    let camera;
    async function verify(x, y) {
        await next('move', 1520);
        const frame = await evaluate('frustumCheck.frames.at(-1)');
        camera ??= frame.view;
        assert.deepEqual(frame.view, camera);
        assert.deepEqual(frame.positions, x || y ? [[x - 7, y], [x, y], [7, 0]] : undefined);
        assert.equal(await selection(), 'Left,Center');
    }

    await resize(480, 760, 2);
    await next('reset', 1520);
    await mouse('mousePressed', 10, 350, true);
    await mouse('mouseMoved', 250, 400, true);
    await mouse('mouseReleased', 250, 400, true);
    await click('#move');
    await evaluate('document.querySelector("#snapStep").value = "2"');
    await type('dx', '1,25');
    await type('dy', '-0.5');
    await key('ArrowLeft', 37);
    await key('Enter', 13);
    await verify(1.25, -0.5);
    assert.deepEqual(await fields(), [['', false], ['', false]]);
    await click('#undo');
    await verify(0, 0);

    // Invalid or empty submissions cannot overwrite the redo branch.
    const before = await status();
    assert.equal(before[1], false);
    await type('dx', '3');
    await type('dy', '2,5.6');
    await submit();
    assert.equal(await evaluate('document.activeElement.getAttribute("aria-invalid")'), 'true');
    await key('Escape', 27);
    assert.deepEqual(await fields(), [['', false], ['', false]]);
    await submit();
    assert.deepEqual(await status(), before);
    await click('#redo');
    await verify(1.25, -0.5);

    await type('dy', '4');
    await click('#axisControls [value=x]');
    assert.deepEqual(await fields(), [['', false], ['', true]]);
    await type('dx', '-.5');
    await submit();
    await verify(0.75, -0.5);
    await click('#axisControls [value=y]');
    assert.deepEqual(await fields(), [['', true], ['', false]]);
    await type('dy', ',25');
    await submit();
    await verify(0.75, -0.25);
    await click('#undo');
    await verify(0.75, -0.5);
    await type('dy', '3');
    await click('[data-mode=reset]');
    await next('reset', 1520);
    assert.deepEqual(await fields(), [['', false], ['', false]]);
    await send('Emulation.clearDeviceMetricsOverride', {});
    assert.deepEqual(await next('reset', fit.bufferHeight), fit);
}
