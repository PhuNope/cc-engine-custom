import assert from 'node:assert/strict';
import { numericControls } from './check-numeric-move.mjs';

export async function checkLayoutExport({ send, evaluate, next, mouse, resize, fit, selection }) {
    const { click, choose, submit, type, status } = numericControls(send, evaluate);

    // Read the browser's actual download payload without writing to the CI user's Downloads.
    async function snapshot() {
        const before = await status();
        const file = await evaluate(`(async () => {
            let link;
            function capture(event) {
                if (!event.target.matches('a[download]')) return;
                event.preventDefault();
                link = event.target;
            }
            document.addEventListener('click', capture, true);
            document.querySelector('#exportLayout').click();
            document.removeEventListener('click', capture, true);
            const response = await fetch(link.href);
            return [link.download, response.headers.get('content-type'), await response.text()];
        })()`);
        assert.equal(file[0], 'runtime-shared-mesh.layout.json');
        assert.match(file[1], /^application\/json/);
        assert.deepEqual(await status(), before);
        return JSON.parse(file[2]);
    }

    await resize(480, 760, 2);
    const portrait = await next('reset', 1520);
    const home = await snapshot();
    assert.equal(home.scene.name, 'Shared Crystals');
    assert.deepEqual(home.nodes.map(n => [n.name, n.position.x]), [['Left', -7], ['Center', 0], ['Right', 7]]);
    await click('[data-mode=center]');
    await next('center', 1520);
    assert.deepEqual(await snapshot(), home);
    await click('[data-mode=reset]');
    await next('reset', 1520);
    await mouse('mousePressed', 240, 380);
    await mouse('mouseReleased', 240, 380);
    assert.equal(await selection(), 'Center');
    await click('#move');
    await type('dx', '1,25');
    await submit();
    await next('move', 1520);
    const edited = structuredClone(home);
    edited.nodes[1].position.x = 1.25;
    assert.deepEqual(await snapshot(), edited);
    await click('#undo');
    await next('move', 1520);
    assert.deepEqual(await snapshot(), home);
    await click('#redo');
    await next('move', 1520);
    const x = 240 + 1.25 * 380 / portrait.height;
    await mouse('mousePressed', x, 380);
    await mouse('mouseMoved', x + 30, 380);
    await next('move', 1520);
    const dragged = await evaluate('frustumCheck.frames.at(-1).positions[1][0]');
    assert.ok(dragged > 1.25);
    assert.deepEqual(await snapshot(), edited);
    await mouse('mouseReleased', x + 30, 380);
    const applied = await snapshot();
    assert.equal(applied.nodes[1].position.x, dragged);
    await click('[data-mode=reset]');
    await next('reset', 1520);
    assert.deepEqual(await snapshot(), home);

    await mouse('mousePressed', 10, 350, true);
    await mouse('mouseMoved', 470, 400, true);
    await mouse('mouseReleased', 470, 400, true);
    assert.equal(await selection(), 'Left,Center,Right');
    await click('#move');
    await choose('coordinates', 'gap');
    await type('gap', '4');
    assert.deepEqual(await snapshot(), home);
    assert.ok(await evaluate('document.querySelector("#gapGhosts").childElementCount > 0'));
    await submit();
    await next('move', 1520);
    const spaced = await snapshot();
    assert.deepEqual(spaced.nodes.map(({ position }) => [position.x, position.y]),
        await evaluate('frustumCheck.frames.at(-1).positions'));
    await click('[data-mode=reset]');
    await next('reset', 1520);
    await send('Emulation.clearDeviceMetricsOverride', {});
    assert.deepEqual(await next('reset', fit.bufferHeight), fit);
}
