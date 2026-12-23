import assert from 'node:assert/strict';

export async function checkDistribution({ send, evaluate, next, mouse, resize, fit, selection }) {
    const click = selector => evaluate('document.querySelector("' + selector + '").click()');
    const distribute = axis => click('[data-distribute=' + axis + ']');
    const lock = axis => click('#axisControls [value=' + axis + ']');
    const status = () => evaluate('document.querySelector("#spacingStatus").textContent');
    const frame = () => evaluate('frustumCheck.frames.at(-1)');
    const enabled = () => evaluate('Array.from(document.querySelectorAll("[data-distribute]:enabled"), b => b.dataset.distribute)');
    async function pick(x, name) {
        await mouse('mousePressed', x, 380);
        await mouse('mouseReleased', x, 380);
        assert.equal(await selection(), name);
    }
    async function offset(name, text) {
        await evaluate('document.querySelector("[name=' + name + ']").focus()');
        await send('Input.insertText', { text });
        await click('#offsetForm button');
        await next('move', 1520);
    }
    async function selectAll() {
        await mouse('mousePressed', 5, 110, true);
        await mouse('mouseMoved', 475, 640, true);
        await mouse('mouseReleased', 475, 640, true);
        assert.equal(await selection(), 'Left,Center,Right');
    }
    async function verify(positions) {
        await next('move', 1520);
        const state = await frame();
        assert.equal(await selection(), 'Left,Center,Right');
        assert.deepEqual(state.view, camera);
        assert.deepEqual(state.positions, positions);
    }

    await resize(480, 760, 2);
    await next('reset', 1520);
    await pick(240, 'Center');
    await click('#move');
    assert.deepEqual(await enabled(), []);
    await offset('dx', '2');
    const camera = (await frame()).view;
    const initial = [[-7, 0], [2, 0], [7, 0]];
    const even = [[-7, 0], [0, 0], [7, 0]];
    await selectAll();
    await evaluate('document.querySelector("#snapStep").value = "2"');
    await lock('x');
    assert.deepEqual(await enabled(), ['x']);
    await distribute('x');
    await verify(even);
    assert.match(await status(), /0,808/);
    await distribute('x');
    await click('#undo');
    await verify(initial);
    await lock('y');
    assert.deepEqual(await enabled(), ['y']);
    await distribute('y');
    assert.match(await status(), /Thiếu chỗ/);
    await click('#redo');
    await verify(even);

    const scale = 240 / camera.limit;
    await pick(240 - 7 * scale, 'Left');
    await offset('dy', '-10');
    await pick(240 + 7 * scale, 'Right');
    await offset('dy', '12');
    await selectAll();
    await distribute('y');
    await verify([[-7, -10], [0, 1], [7, 12]]);
    assert.match(await status(), /0,68/);
    await click('#undo');
    await verify([[-7, -10], [0, 0], [7, 12]]);
    await click('#redo');
    await verify([[-7, -10], [0, 1], [7, 12]]);
    await click('[data-mode=reset]');
    await next('reset', 1520);
    assert.equal(await status(), '');
    await send('Emulation.clearDeviceMetricsOverride', {});
    assert.deepEqual(await next('reset', fit.bufferHeight), fit);
}
