import assert from 'node:assert/strict';

export function numericControls(send, evaluate) {
    const click = selector => evaluate('document.querySelector("' + selector + '").click()');
    const choose = (name, value) => evaluate('(() => { const field = document.querySelector("[name=' + name +
        ']"); field.value = "' + value + '"; field.dispatchEvent(new Event("change")); })()');
    const submit = () => click('#offsetForm button');
    const fields = () => evaluate('Array.from(document.querySelectorAll("#offsetForm label input"), e => [e.value, e.disabled])');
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
    return { click, choose, submit, fields, status, type, key };
}

export async function checkNumericMove({ send, evaluate, next, mouse, resize, fit, selection }) {
    const { click, submit, fields, status, type, key } = numericControls(send, evaluate);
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

export async function checkWorldPosition({ send, evaluate, next, mouse, resize, fit, selection }) {
    const { click, submit, fields, status, type, key } = numericControls(send, evaluate);
    const readout = () => evaluate('document.querySelector("#worldPosition").textContent');
    const mode = () => evaluate('document.querySelector("#coordinates").value');
    let camera;
    async function verify(x, y, text) {
        await next('move', 1520);
        const frame = await evaluate('frustumCheck.frames.at(-1)');
        camera ??= frame.view;
        assert.deepEqual(frame.view, camera);
        assert.deepEqual(frame.positions, [[-7, 0], [x, y], [7, 0]]);
        assert.equal(await selection(), 'Center');
        assert.equal(await readout(), 'Thế giới · ' + text + ' · Z 0');
    }
    await resize(480, 760, 2);
    await next('reset', 1520);
    await mouse('mousePressed', 240, 380);
    await mouse('mouseReleased', 240, 380);
    assert.equal(await readout(), 'Thế giới · X 0 · Y 0 · Z 0');
    await click('#move');
    await type('dx', '2');
    await submit();
    await verify(2, 0, 'X 2 · Y 0');
    await type('dx', '4');
    await evaluate('document.querySelector("#coordinates").focus()');
    await key('ArrowDown', 40);
    assert.equal(await mode(), 'world');
    assert.deepEqual(await fields(), [['', false], ['', false]]);
    await evaluate('document.querySelector("#snapStep").value = "2"');
    await type('dx', '-1,25');
    await type('dy', '0.5');
    await key('Enter', 13);
    await verify(-1.25, 0.5, 'X -1,25 · Y 0,5');
    await click('#undo');
    await verify(2, 0, 'X 2 · Y 0');
    const before = await status();
    await type('dx', '2');
    await submit();
    assert.deepEqual(await status(), before);
    await click('#redo');
    await verify(-1.25, 0.5, 'X -1,25 · Y 0,5');

    await type('dx', '0');
    await submit();
    await verify(0, 0.5, 'X 0 · Y 0,5');
    await click('#axisControls [value=y]');
    await type('dy', '-1');
    await submit();
    await verify(0, -1, 'X 0 · Y -1');
    await key('ArrowUp', 38);
    await verify(0, 1, 'X 0 · Y 1');

    // A new group must never inherit an absolute target.
    await type('dy', '8');
    await mouse('mousePressed', 10, 350, true);
    await mouse('mouseMoved', 250, 400, true);
    await mouse('mouseReleased', 250, 400, true);
    assert.equal(await selection(), 'Left,Center');
    assert.equal(await mode(), 'offset');
    assert.equal(await evaluate('document.querySelector("#coordinates").hidden'), false);
    assert.equal(await readout(), 'Tâm nhóm · X -2,996 · Y 1 · Z 0,5');
    assert.deepEqual(await fields(), [['', true], ['', false]]);
    await type('dy', '0.5');
    await submit();
    await next('move', 1520);
    assert.deepEqual(await evaluate('frustumCheck.frames.at(-1).positions'), [[-7, 0.5], [0, 1.5], [7, 0]]);
    await click('[data-mode=reset]');
    await next('reset', 1520);
    await send('Emulation.clearDeviceMetricsOverride', {});
    assert.deepEqual(await next('reset', fit.bufferHeight), fit);
}

export async function checkGroupCenter({ send, evaluate, next, mouse, resize, fit, selection }) {
    const { click, submit, status, type, key } = numericControls(send, evaluate);
    const readout = () => evaluate('document.querySelector("#worldPosition").textContent');
    const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-5, actual + ' vs ' + expected);
    async function verify(x, y, mode = 'move') {
        await next(mode, 1520);
        const frame = await evaluate('frustumCheck.frames.at(-1)');
        assert.equal(await selection(), 'Left,Center');
        const [left, center, right] = frame.positions;
        near(left[0], x - 4.004);
        near(center[0], x + 2.996);
        near(left[1], y);
        near(center[1], y);
        assert.deepEqual(right, [7, 0]);
        const marker = await evaluate('document.querySelector("#groupCenter").getBoundingClientRect().toJSON()');
        const { view } = frame;
        const scale = 240 / view.limit;
        assert.ok(Math.abs(marker.x + marker.width / 2 - (240 + (x - view.x) * scale)) < 0.2);
        assert.ok(Math.abs(marker.y + marker.height / 2 - (380 - (y - view.y) * scale)) < 0.2);
        return frame;
    }

    await resize(480, 760, 2);
    await next('reset', 1520);
    await mouse('mousePressed', 10, 350, true);
    await mouse('mouseMoved', 250, 400, true);
    await mouse('mouseReleased', 250, 400, true);
    assert.equal(await readout(), 'Tâm nhóm · X -2,996 · Y 0 · Z 0,5');
    await click('#move');
    await evaluate('document.querySelector("#snapStep").value = "2"');
    await evaluate('document.querySelector("#coordinates").focus()');
    await key('ArrowDown', 40);
    assert.equal(await evaluate('document.querySelector("#coordinates").selectedOptions[0].textContent'), 'Tâm');
    await type('dx', '1,25');
    await type('dy', '-0.5');
    await key('Enter', 13);
    const first = await verify(1.25, -0.5);
    assert.equal(await readout(), 'Tâm nhóm · X 1,25 · Y -0,5 · Z 0,5');
    await click('#undo');
    await next('move', 1520);
    assert.equal(await evaluate('frustumCheck.frames.at(-1).positions'), undefined);
    assert.equal(await evaluate('document.querySelector("#undo").disabled'), true);
    await click('#redo');
    await verify(1.25, -0.5);
    const before = await status();
    await type('dx', '1.25');
    await submit();
    assert.deepEqual(await status(), before);

    await click('#axisControls [value=x]');
    await type('dx', '0');
    await submit();
    await verify(0, -0.5);
    await click('#axisControls [value=y]');
    await type('dy', '120');
    await submit();
    const outside = await verify(0, 120);
    assert.deepEqual(outside.view, first.view);
    assert.deepEqual(outside.submitted, ['Right']);
    // Both selected owners are culled. Their real extents must still determine the delta.
    await type('dy', '2');
    await submit();
    await verify(0, 2);
    await click('#undo');
    await verify(0, 120);
    await click('#focus');
    const focused = await verify(0, 120, 'focus');
    near(focused.view.x, 0);
    near(focused.view.y, 120);
    assert.deepEqual(focused.submitted, ['Center', 'Left']);
    await click('[data-mode=reset]');
    await next('reset', 1520);
    assert.equal(await readout(), '');
    assert.equal(await evaluate('document.querySelector("#groupCenter").style.display'), 'none');
    await send('Emulation.clearDeviceMetricsOverride', {});
    assert.deepEqual(await next('reset', fit.bufferHeight), fit);
}

export async function checkCustomGap({ send, evaluate, next, mouse, resize, fit, selection }) {
    const { click, choose, type, key, status } = numericControls(send, evaluate);
    const initial = [[-7, 0], [0, 0], [7, 0]];
    let camera;
    async function verify(points) {
        await next('move', 1520);
        const frame = await evaluate('frustumCheck.frames.at(-1)');
        camera ??= frame.view;
        assert.deepEqual(frame.view, camera);
        const positions = frame.positions ?? initial;
        assert.deepEqual(positions.map(pair => pair.map(v => Number(v.toFixed(4)))), points);
    }
    async function enter(text) {
        await type('gap', text);
        await key('Enter', 13);
    }
    async function pick(x, shift) {
        await mouse('mousePressed', x, 380, shift);
        await mouse('mouseReleased', x, 380, shift);
    }
    await resize(480, 760, 2);
    await next('reset', 1520);
    await pick(240, false);
    await click('#move');
    assert.ok(await evaluate('document.querySelector("[value=gap]").disabled'));
    const scale = await evaluate('380 / frustumCheck.frames.at(-1).zoom.height');
    await pick(240 - 7 * scale, true);
    assert.equal(await selection(), 'Left,Center');
    await choose('coordinates', 'gap');
    await choose('anchor', 'start');
    await choose('snapStep', '2');
    await enter('1,25');
    await verify([[-7, 0], [0.442, 0], [7, 0]]);
    await click('#undo');
    await verify(initial);
    const before = await status();
    assert.equal(before[1], false);
    await enter('-1');
    assert.equal(await evaluate('document.querySelector("[name=gap]").getAttribute("aria-invalid")'), 'true');
    assert.deepEqual(await status(), before);
    await click('#redo');
    await verify([[-7, 0], [0.442, 0], [7, 0]]);
    await click('#undo');
    await verify(initial);
    await pick(240 + 7 * scale, true);
    assert.equal(await selection(), 'Left,Center,Right');
    assert.equal(await evaluate('document.querySelector("#coordinates").value'), 'offset');
    await choose('coordinates', 'gap');
    await choose('anchor', 'end');
    await enter('2');
    const right = [[-9.384, 0], [-1.192, 0], [7, 0]];
    await verify(right);
    await enter('2');
    assert.match(await evaluate('document.querySelector("#spacingStatus").textContent'), /Đã đều sẵn/);
    await click('#undo');
    await verify(initial);
    await click('#redo');
    await verify(right);
    await click('#axisControls [value=y]');
    assert.ok(await evaluate('document.querySelector("[name=gapAxis]:disabled").value === "y"'));
    assert.equal(await evaluate('document.querySelector("[name=anchor]").selectedOptions[0].textContent'), 'Neo trên');
    await choose('anchor', 'center');
    await enter('0');
    await verify([[-9.384, -10.32], [-1.192, 0], [7, 10.32]]);
    await click('#undo');
    await verify(right);
    await click('[data-mode=reset]');
    await next('reset', 1520);
    assert.equal(await evaluate('document.querySelector("#offsetForm").hasAttribute("data-gap")'), false);
    await send('Emulation.clearDeviceMetricsOverride', {});
    assert.deepEqual(await next('reset', fit.bufferHeight), fit);
}

export async function checkGapPreview({ send, evaluate, next, mouse, resize, fit, selection }) {
    const { click, choose, type, key, status } = numericControls(send, evaluate);
    const shapes = group => evaluate('Array.from(document.querySelectorAll("#' + group +
        ' polygon"), p => { const b = p.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; })');
    const anchor = () => evaluate('(() => { const b = document.querySelector("#gapGuide circle")' +
        '.getBoundingClientRect(); return [b.x + b.width/2, b.y + b.height/2]; })()');
    const close = (a, b) => assert.ok(Math.abs(a - b) < 0.1, a + ' != ' + b);
    async function cleared() {
        assert.deepEqual(await shapes('gapGhosts'), []);
        assert.ok(await evaluate('document.querySelector("#previewHint").hidden'));
        assert.ok(await evaluate('!document.querySelector("#gapGuide").getClientRects().length'));
    }
    async function matchesPreview(expected) {
        await next('move', 800);
        const actual = await shapes('outline');
        assert.equal(actual.length, 3);
        actual.forEach((box, i) => box.forEach((v, j) => close(v, expected[i][j])));
        await cleared();
    }

    await resize(480, 760, 2);
    await next('reset', 1520);
    await mouse('mousePressed', 10, 350, true);
    await mouse('mouseMoved', 470, 400, true);
    await mouse('mouseReleased', 470, 400, true);
    assert.equal(await selection(), 'Left,Center,Right');
    await click('#move');
    await choose('coordinates', 'gap');
    const original = await shapes('outline');
    const before = await status();
    await type('gap', '1,25');
    const proposed = await shapes('gapGhosts');
    assert.equal(proposed.length, 3);
    assert.ok(proposed[0][0] < original[0][0]);
    close((await anchor())[0], 240);
    await choose('anchor', 'start');
    close((await anchor())[0], original[0][0]);
    close((await shapes('gapGhosts'))[0][0], original[0][0]);
    await choose('anchor', 'end');
    close((await anchor())[0], original[2][0] + original[2][2]);
    assert.deepEqual(await shapes('outline'), original);
    assert.deepEqual(await status(), before);
    assert.ok(await evaluate('document.querySelector("#undo").disabled'));
    await key('Escape', 27);
    await cleared();
    assert.deepEqual(await status(), before);

    await type('gap', '1.25');
    await resize(520, 800);
    await next('reset', 800);
    const resized = await shapes('gapGhosts');
    const right = (await shapes('outline'))[2];
    close((await anchor())[0], right[0] + right[2]);
    await key('Enter', 13);
    await matchesPreview(resized);
    await click('#undo');
    await next('move', 800);
    const undone = await status();
    assert.equal(undone[1], false);
    await type('gap', '4');
    await click('#cancelGap');
    await cleared();
    assert.deepEqual(await status(), undone);
    await type('gap', '1');
    await type('gap', '-1');
    await cleared();
    assert.deepEqual(await status(), undone);
    await click('#redo');
    await matchesPreview(resized);
    await choose('anchor', 'center');
    await type('gap', '0');
    await click('#axisControls [value=y]');
    const vertical = await shapes('gapGhosts');
    assert.ok(vertical[0][1] > vertical[2][1]);
    close((await anchor())[1], 400);
    await click('#offsetForm button');
    await matchesPreview(vertical);
    await type('gap', '100');
    assert.match(await evaluate('document.querySelector("#previewHint").textContent'), /vượt khung/);
    await click('[data-mode=reset]');
    await next('reset', 800);
    await cleared();
    await send('Emulation.clearDeviceMetricsOverride', {});
    assert.deepEqual(await next('reset', fit.bufferHeight), fit);
}

export async function checkPreviewFrame({ send, evaluate, next, mouse, resize, fit, selection }) {
    const { click, choose, type, key } = numericControls(send, evaluate);
    const owners = 'Left,Center,Right';
    const frame = () => evaluate('frustumCheck.frames.at(-1)');
    const canRedo = () => evaluate('!document.querySelector("#redo").disabled');
    async function verify(height, gap) {
        await next('focus', height);
        assert.equal(await selection(), owners);
        assert.equal(await evaluate('document.querySelector("[name=gap]").value'), gap);
        const { left, right, top, bottom, width, height: h, above, below, count } = await evaluate(`(() => {
            const rect = selector => document.querySelector(selector).getBoundingClientRect();
            const boxes = Array.from(document.querySelectorAll('#outline polygon, #gapGhosts polygon'),
                e => e.getBoundingClientRect());
            return {
                left: Math.min(...boxes.map(b => b.left)), right: Math.max(...boxes.map(b => b.right)),
                top: Math.min(...boxes.map(b => b.top)), bottom: Math.max(...boxes.map(b => b.bottom)),
                width: innerWidth, height: innerHeight, count: boxes.length,
                above: Math.max(rect('header').bottom, rect('dl').bottom), below: rect('footer').top,
            };
        })()`);
        assert.equal(count, 6);
        assert.ok(left > 0 && right < width && top > above && bottom < below);
        assert.ok(Math.abs((left + right - width) / 2) < 1);
        assert.ok(Math.abs((top + bottom - h) / 2) < 1);
        assert.equal((await frame()).positions, undefined);
        assert.ok(await canRedo());
    }

    await resize(480, 760, 2);
    await next('reset', 1520);
    await mouse('mousePressed', 10, 350, true);
    await mouse('mouseMoved', 470, 400, true);
    await mouse('mouseReleased', 470, 400, true);
    await click('#move');
    await choose('coordinates', 'gap');
    await type('gap', '1,25');
    await key('Enter', 13);
    await next('move', 1520);
    await click('#undo');
    await next('move', 1520);
    const original = (await frame()).view;
    await type('gap', '30');
    await verify(1520, '30');
    await choose('anchor', 'end');
    await verify(1520, '30');
    assert.ok((await frame()).view.x < -25);
    await click('#axisControls [value=y]');
    await verify(1520, '30');
    assert.ok((await frame()).view.y < -30);
    await click('#cancelGap');
    await next('move', 1520);
    assert.deepEqual((await frame()).view, original);
    assert.ok(await canRedo());

    await type('gap', '10000');
    await verify(1520, '10000');
    await resize(520, 800);
    await verify(800, '10000');
    await key('Escape', 27);
    await next('move', 800);
    assert.ok(await canRedo());
    await click('#axisControls [value=x]');
    await choose('anchor', 'center');
    await type('gap', '1');
    await click('[data-mode=center]');
    await next('center', 800);
    assert.equal(await evaluate('document.querySelectorAll("#outline polygon").length'), 1);
    await click('#focus');
    await verify(800, '1');
    await click('#offsetForm button');
    await next('move', 800);
    assert.equal(await canRedo(), false);
    assert.equal(await evaluate('document.querySelectorAll("#gapGhosts polygon").length'), 0);
    await click('#undo');
    await next('move', 800);
    assert.equal((await frame()).positions, undefined);
    await click('[data-mode=reset]');
    await next('reset', 800);
    await send('Emulation.clearDeviceMetricsOverride', {});
    assert.deepEqual(await next('reset', fit.bufferHeight), fit);
}

export async function checkFramePreference({ send, evaluate, next, mouse, resize, fit, selection }) {
    const { click, choose, type, key, status } = numericControls(send, evaluate);
    const automatic = () => evaluate('document.querySelector("#autoFrame").getAttribute("aria-checked")');
    const view = () => evaluate('frustumCheck.frames.at(-1).view');
    async function verifyDraft(gap) {
        assert.equal(await selection(), 'Left,Center,Right');
        assert.equal(await evaluate('document.querySelector("[name=gap]").value'), gap);
        assert.equal(await evaluate('document.querySelectorAll("#gapGhosts polygon").length'), 3);
        assert.equal(await evaluate('document.querySelector("#redo").disabled'), false);
    }
    async function unchanged(before) {
        // Wait beyond the automatic framing delay, including when a timer was pending.
        await evaluate('new Promise(resolve => setTimeout(resolve, 300))');
        assert.deepEqual(await status(), before);
    }

    await resize(480, 760, 2);
    await next('reset', 1520);
    await mouse('mousePressed', 10, 350, true);
    await mouse('mouseMoved', 470, 400, true);
    await mouse('mouseReleased', 470, 400, true);
    await click('#move');
    assert.equal(await evaluate('document.querySelector("#autoFrame").getClientRects().length'), 0);
    await choose('coordinates', 'gap');
    assert.equal(await automatic(), 'true');
    await type('gap', '1');
    await key('Enter', 13);
    await next('move', 1520);
    await click('#undo');
    await next('move', 1520);
    const original = await view();
    const before = await status();
    await type('gap', '35');
    await click('#autoFrame');
    assert.equal(await automatic(), 'false');
    await unchanged(before);
    await verifyDraft('35');
    await click('#focus');
    await next('focus', 1520);
    assert.ok((await view()).limit > 35);
    const manual = await status();
    await choose('anchor', 'start');
    await type('gap', '60');
    await unchanged(manual);
    await verifyDraft('60');
    const frozen = await view();
    await resize(820, 440);
    await next('move', 440);
    assert.deepEqual(await view(), { ...frozen, bufferHeight: 440 });
    await verifyDraft('60');
    await resize(480, 760, 2);
    await next('move', 1520);
    assert.deepEqual(await view(), frozen);
    await evaluate('document.querySelector("main").focus()');
    await key('f', 70);
    await next('focus', 1520);
    assert.ok((await view()).x > 50);
    await verifyDraft('60');
    await choose('gapAxis', 'y');
    await click('#autoFrame');
    assert.equal(await automatic(), 'true');
    await next('focus', 1520);
    assert.ok((await view()).y > 60);
    await verifyDraft('60');
    await click('#autoFrame');
    await click('#cancelGap');
    await next('move', 1520);
    assert.deepEqual(await view(), original);
    assert.equal(await automatic(), 'false');
    await click('#redo');
    await next('move', 1520);
    assert.ok(await evaluate('document.querySelector("#undo").disabled === false'));
    await click('[data-mode=reset]');
    await next('reset', 1520);
    assert.equal(await automatic(), 'false');
    await send('Emulation.clearDeviceMetricsOverride', {});
    assert.deepEqual(await next('reset', fit.bufferHeight), fit);
}
