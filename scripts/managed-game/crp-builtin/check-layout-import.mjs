import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

// Exercise actual browser File/Blob handling through the same file input used by the viewer.
export async function checkLayoutImport(send, initial, deadline) {
    const evaluate = async expression => {
        const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        assert.ok(!result.exceptionDetails, JSON.stringify(result.exceptionDetails));
        return result.result.value;
    };
    const click = selector => evaluate('document.querySelector(' + JSON.stringify(selector) + ').click()');
    const state = () => evaluate('globalThis.frustumCheck');
    let frame = initial.frames.at(-1).frame;
    async function wait(predicate, label) {
        while (performance.now() < deadline) {
            const result = await state();
            assert.ok(!result.error, result.error);
            if (predicate(result)) return result;
            await delay(30);
        }
        throw Error('Layout import: ' + label);
    }
    async function next(mode) {
        const result = await wait(s => s.phase === 'verified' && s.frames.at(-1).frame > frame &&
            s.frames.at(-1).mode === mode, mode);
        frame = result.frames.at(-1).frame;
        return result.frames.at(-1);
    }
    async function snapshot() {
        return evaluate(`(async () => {
            let link;
            const capture = event => { if (event.target.matches('a[download]')) { event.preventDefault(); link = event.target; } };
            document.addEventListener('click', capture, true);
            document.querySelector('#exportLayout').click();
            document.removeEventListener('click', capture, true);
            return JSON.parse(await (await fetch(link.href)).text());
        })()`);
    }
    async function importFile(file, expected) {
        const message = await evaluate(`(async () => {
            const input = document.querySelector('#layoutFile');
            const button = document.querySelector('#importLayout');
            const status = document.querySelector('#exportStatus');
            status.textContent = '';
            const transfer = new DataTransfer();
            transfer.items.add(new File([${JSON.stringify(file)}], 'layout.json', { type: 'application/json' }));
            input.files = transfer.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
            while (button.disabled) await new Promise(resolve => setTimeout(resolve, 20));
            return status.textContent;
        })()`);
        assert.match(message, expected);
    }
    const home = await snapshot();
    const changed = structuredClone(home);
    changed.nodes[0].position.x = -8.25;
    changed.nodes[1].position.y = 1.25;
    changed.nodes[2].position.x = 100; // culled owner must still import
    const reversed = structuredClone(changed);
    reversed.nodes.reverse();
    const camera = initial.frames.at(-1);
    await importFile(JSON.stringify(reversed), /^Đã nhập/);
    const moved = await next('move');
    assert.deepEqual(moved.positions, changed.nodes.map(n => [n.position.x, n.position.y]));
    assert.ok(!moved.submitted.includes('Right'));
    assert.deepEqual(await snapshot(), changed);
    assert.equal(await evaluate('document.querySelector("#undo").disabled'), false);
    await click('#undo');
    await next('move');
    assert.deepEqual(await snapshot(), home);
    assert.equal(await evaluate('document.querySelector("#undo").disabled'), true);
    assert.equal(await evaluate('document.querySelector("#redo").disabled'), false);

    const invalid = structuredClone(changed);
    invalid.nodes[1] = invalid.nodes[0];
    await importFile(JSON.stringify(invalid), /^Không thể nhập/);
    await importFile(JSON.stringify(home), /^Bố cục đã giống/);
    await importFile('{', /^Không thể nhập/);
    assert.deepEqual(await snapshot(), home);
    assert.equal(await evaluate('document.querySelector("#redo").disabled'), false);
    assert.equal((await state()).frames.at(-1).frame, frame);

    await click('#redo');
    await next('move');
    assert.deepEqual(await snapshot(), changed);
    await importFile(JSON.stringify(home), /^Đã nhập/);
    await next('move');
    assert.deepEqual(await snapshot(), home);
    await click('#undo');
    await next('move');
    assert.deepEqual(await snapshot(), changed);
    await click('[data-mode=reset]');
    const reset = await next('reset');
    assert.deepEqual(await snapshot(), home);
    assert.equal(await evaluate('document.querySelector("#undo").disabled'), true);
    assert.equal(await evaluate('document.querySelector("#redo").disabled'), true);
    assert.deepEqual(reset.zoom, camera.zoom);
    return { phase: 'verified', moves: 5, invalid: 2, noOp: 1, draws: moved.draws };
}
