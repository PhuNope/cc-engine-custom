import assert from 'node:assert/strict';

// Check the SVG projected from the real mesh, independently of the framing math.
export async function checkFocus({ send, evaluate, next, clickAt, resize, cx, cy, fit }) {
    const button = id => evaluate('document.querySelector("' + id + '").click()');
    const key = async () => {
        for (const type of ['keyDown', 'keyUp']) {
            await send('Input.dispatchKeyEvent', { type, key: 'f', code: 'KeyF', windowsVirtualKeyCode: 70 });
        }
    };
    async function verify(owner) {
        const { box, top, bottom, width, height, name } = await evaluate(`(() => {
            const rect = selector => document.querySelector(selector).getBoundingClientRect();
            return {
                box: rect('#outline').toJSON(),
                top: Math.max(rect('header').bottom, rect('dl').bottom),
                bottom: rect('footer').top,
                width: innerWidth, height: innerHeight,
                name: document.querySelector('#selection').dataset.owner,
            };
        })()`);
        assert.equal(name, owner);
        assert.ok(box.width > 0 && box.height > 0);
        assert.ok(Math.abs(box.x + box.width / 2 - width / 2) < 1);
        assert.ok(Math.abs(box.y + box.height / 2 - height / 2) < 1);
        assert.ok(box.left > 0 && box.right < width && box.top > top && box.bottom < bottom);
        const usable = 2 * Math.min(height / 2 - top, bottom - height / 2);
        assert.ok(box.height > 0.65 * usable && box.height <= 0.91 * usable);
    }

    assert.equal(await evaluate('document.querySelector("#focus").disabled'), true);
    await clickAt(cx - 7 * cy / fit.height, cy, 'Left');
    await button('[data-mode=center]');
    await next('center');
    assert.equal(await evaluate('document.querySelector("#outline").points.length'), 0);
    await key();
    await next('focus');
    await verify('Left');
    await resize(480, 760, 2);
    await next('focus', 1520);
    await verify('Left');
    await button('[data-mode=reset]');
    await next('reset', 1520);
    await clickAt(240, 380, 'Center');
    await button('#focus');
    await next('focus', 1520);
    await verify('Center');
    await button('[data-mode=reset]');
    await next('reset', 1520);
    assert.equal(await evaluate('document.querySelector("#selection").dataset.owner'), '');
    assert.equal(await evaluate('document.querySelector("#focus").disabled'), true);
    await send('Emulation.clearDeviceMetricsOverride', {});
    assert.deepEqual(await next('reset', fit.bufferHeight), fit);
}
