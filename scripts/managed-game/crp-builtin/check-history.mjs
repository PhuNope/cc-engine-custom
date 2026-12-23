import assert from 'node:assert/strict';

export async function checkHistory({ send, evaluate, next, mouse, resize, fit, selection }) {
    const click = selector => evaluate('document.querySelector("' + selector + '").click()');
    const controls = () => evaluate('[...document.querySelectorAll("#history button")].map(b => !b.disabled)');
    async function key(key, modifiers = 0, repeats = 0) {
        const code = { ArrowRight: 39, ArrowUp: 38, z: 90, Z: 90, y: 89, Escape: 27 }[key];
        const params = { key, modifiers, windowsVirtualKeyCode: code };
        for (let i = 0; i <= repeats; i++) {
            await send('Input.dispatchKeyEvent', { type: 'keyDown', ...params, autoRepeat: i > 0 });
        }
        await send('Input.dispatchKeyEvent', { type: 'keyUp', ...params });
    }
    let camera;
    async function verify(x, y, owners = 'Left,Center') {
        await next('move', 1520);
        const frame = await evaluate('frustumCheck.frames.at(-1)');
        camera ??= frame.view;
        assert.deepEqual(frame.view, camera);
        assert.deepEqual(frame.positions, x || y ? [[x - 7, y], [x, y], [7, 0]] : undefined);
        assert.equal(await selection(), owners);
    }

    await resize(480, 760, 2);
    await next('reset', 1520);
    assert.deepEqual(await controls(), [false, false]);
    await mouse('mousePressed', 10, 350, true);
    await mouse('mouseMoved', 250, 400, true);
    await mouse('mouseReleased', 250, 400, true);
    await click('#move');
    await key('ArrowRight', 0, 3);
    await verify(1, 0);
    await key('z', 2);
    await verify(0, 0);
    assert.deepEqual(await controls(), [false, true]);
    await key('y', 2);
    await verify(1, 0);

    // Commit a snapped drag after two previews. Its undo preserves the held key edit.
    const unit = Math.round(240 / camera.limit);
    const x = 240 + unit;
    await evaluate('document.querySelector("#snapStep").value = "1"');
    await click('#axisControls [value=y]');
    await mouse('mousePressed', x, 380);
    await mouse('mouseMoved', x, 380 - unit);
    await verify(1, 1);
    await mouse('mouseMoved', x + 10, 380 - 2 * unit);
    await verify(1, 2);
    await mouse('mouseReleased', x + 10, 380 - 2 * unit);
    await click('#undo');
    await verify(1, 0);
    assert.deepEqual(await controls(), [true, true]);

    // A blocked arrow and an abandoned drag must preserve the redo branch.
    await key('ArrowRight');
    await mouse('mousePressed', x, 380);
    await mouse('mouseMoved', x, 380 + unit);
    await verify(1, -1);
    await key('Escape');
    await mouse('mouseReleased', x, 380 + unit);
    await verify(1, 0);
    await key('Z', 10);
    await verify(1, 2);
    await key('z', 2);
    await verify(1, 0);
    await key('ArrowUp');
    await verify(1, 1);
    assert.deepEqual(await controls(), [true, false]);

    // Selection is independent of the owners stored in each layout.
    await mouse('mousePressed', 240, 192);
    await mouse('mouseReleased', 240, 192);
    assert.equal(await selection(), '');
    await click('#undo');
    await verify(1, 0, '');
    await click('#redo');
    await verify(1, 1, '');
    await click('[data-mode=reset]');
    await next('reset', 1520);
    assert.deepEqual(await controls(), [false, false]);
    await send('Emulation.clearDeviceMetricsOverride', {});
    assert.deepEqual(await next('reset', fit.bufferHeight), fit);
}
