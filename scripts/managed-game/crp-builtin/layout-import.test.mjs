import assert from 'node:assert/strict';
import test from 'node:test';
import { serializeLayout, parseLayout, bindLayoutImport } from './layout-export.mjs';
import { createMoveHistory } from './move-history.mjs';

const scene = { uuid: 'scene', name: 'Shared Crystals' };
const owners = [{ uuid: 'a', name: 'Left' }, { uuid: 'b', name: 'Center' }, { uuid: 'c', name: 'Right' }];
const home = [{ x: -7, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 7, y: 0, z: 0 }];
const changed = [{ x: -8.25, y: 1, z: 0 }, { x: 2, y: -1, z: 0 }, { x: 50, y: 2, z: 0 }];
const snapshot = () => JSON.parse(serializeLayout(scene, owners, changed));
const parse = (json, current = home) => parseLayout(json, scene, owners, home, current);

test('round trips every committed owner by UUID in canonical order, including culled positions', () => {
    const file = snapshot();
    file.nodes.reverse();
    const next = parse(JSON.stringify(file));
    assert.deepEqual(next, changed);
    assert.equal(serializeLayout(scene, owners, next), serializeLayout(scene, owners, changed));
    assert.deepEqual(home[0], { x: -7, y: 0, z: 0 });
});
test('identical import retains identity; import home reuses original render path', () => {
    assert.equal(parse(serializeLayout(scene, owners, changed), changed), changed);
    assert.equal(parse(serializeLayout(scene, owners, home), changed), home);
});
test('invalid files are rejected atomically, including unsupported Z', () => {
    const cases = [
        obj => obj.format = 'other', obj => obj.version = 2, obj => obj.space = 'local',
        obj => obj.scene.uuid = 'wrong', obj => obj.scene.name = 'wrong',
        obj => obj.nodes.pop(), obj => obj.nodes.push(obj.nodes[0]),
        obj => obj.nodes[1] = obj.nodes[0], obj => obj.nodes[0].uuid = 'unknown',
        obj => obj.nodes[0].name = 'wrong', obj => obj.nodes[0].position.x = '1',
        obj => obj.nodes[0].position.y = null, obj => delete obj.nodes[0].position.z,
        obj => obj.nodes[0].position.z = 1, obj => obj.nodes[0].position.x = Number.MAX_VALUE,
        obj => obj.nodes[0].position = null, obj => obj.nodes = {},
    ];
    for (const alter of cases) {
        const invalid = snapshot();
        alter(invalid);
        assert.throws(() => parse(JSON.stringify(invalid)));
    }
    for (const invalid of ['{', 'null', '[]', '"x"', ' '.repeat(1048577)]) assert.throws(() => parse(invalid));
    assert.deepEqual(home, [{ x: -7, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 7, y: 0, z: 0 }]);
});
test('one undo/redo restores all positions; invalid and no-op preserve redo', () => {
    const history = createMoveHistory(home);
    history.record(parse(serializeLayout(scene, owners, changed)));
    assert.deepEqual(history.committed, changed);
    assert.equal(history.undo(), home);
    const before = history.committed;
    assert.throws(() => parse('bad', before));
    history.record(parse(serializeLayout(scene, owners, home), before));
    assert.ok(history.canRedo);
    assert.deepEqual(history.redo(), changed);
    assert.equal(history.canRedo, false);
});
function control() {
    return { disabled: true, value: '', files: [], listeners: {},
        addEventListener(name, fn) { this.listeners[name] = fn; }, click() { this.clicked = true; } };
}
test('file input reads once, validates before apply, supports same-file retry and blocks stale reads', async () => {
    const button = control(), input = control(), status = { textContent: '' };
    let current = home, canEdit = true, calls = 0;
    bindLayoutImport(button, input, status, () => canEdit ? current : null,
        (json, before) => {
            const next = parse(json, before);
            if (next === before) return false;
            current = next; calls++; return true;
        });
    button.listeners.click();
    assert.ok(input.clicked);
    const choose = file => { input.files = [file]; input.value = 'file'; return input.listeners.change(); };
    const valid = serializeLayout(scene, owners, changed);
    await choose({ size: valid.length, text: async () => valid });
    assert.equal(calls, 1);
    assert.equal(input.value, '');
    await choose({ size: valid.length, text: async () => valid });
    assert.equal(calls, 1);
    await choose({ size: 2, text: async () => '{}' });
    assert.equal(calls, 1);
    await choose({ size: 1048577, text: () => assert.fail('oversize read') });
    let resolve;
    const pending = choose({ size: valid.length, text: () => new Promise(r => resolve = r) });
    current = home;
    resolve(valid);
    await pending;
    assert.equal(calls, 1);
    canEdit = false;
    await choose({ size: valid.length, text: () => assert.fail('busy read') });
    assert.equal(button.disabled, false);
});
