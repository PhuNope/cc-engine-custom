import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cameraExpectation } from './camera-expectation.mjs';

const fixture = () => JSON.parse(readFileSync(new URL('./fixtures/camera.scene.json', import.meta.url)));
const bytes = table => Buffer.from(JSON.stringify(table));
const design = { width: 800, height: 600 };
test('derives nested camera path and authored values without fixture names', () => {
    const table = fixture();
    table[1]._name = 'Level 2';
    table[1]._children.pop();
    table[2]._children.push({ __id__: 10 });
    table[10]._parent = { __id__: 2 };
    table[10]._name = 'Camera B';
    table[10]._lpos.x = 17.25;
    table[11]._color.r = 90;
    assert.deepEqual(cameraExpectation(bytes(table), design), {
        scene: 'Level 2', owner: 'Camera B', path: [0, 0],
        position: [17.25, 0, 100], color: [90, 80, 120, 255], projection: 0,
    });
});
test('rejects inactive, missing, duplicate and cyclic ancestor links and invalid design', () => {
    for (const mutate of [
        t => { t[1]._active = false; },
        t => { t[1]._children.pop(); },
        t => { t[1]._children.push({ __id__: 10 }); },
        t => { t[10]._parent = { __id__: 10 }; t[10]._children = [{ __id__: 10 }]; },
        t => { t[10]._lpos.x = 'bad'; },
    ]) {
        const table = fixture(); mutate(table);
        assert.throws(() => cameraExpectation(bytes(table), design));
    }
    assert.throws(() => cameraExpectation(bytes(fixture()), { width: 0, height: 600 }));
});
