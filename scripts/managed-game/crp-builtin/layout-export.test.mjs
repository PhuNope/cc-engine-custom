import assert from 'node:assert/strict';
import test from 'node:test';
import { serializeLayout } from './layout-export.mjs';
import { createMoveHistory } from './move-history.mjs';

const scene = { uuid: 'scene', name: 'Shared Crystals', camera: {} };
const owners = [{ uuid: 'a', name: 'Left', selected: true }, { uuid: 'b', name: 'Center' }];
const home = [{ x: -7, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }];
const edited = [home[0], { x: 1 / 3, y: -2, z: 5, draft: true }];

test('v1 keeps stable identity, order and precision without serializing runtime state', () => {
    const file = serializeLayout(scene, owners, edited);
    assert.deepEqual(JSON.parse(file), {
        format: 'cocos-rust-layout', version: 1, space: 'world',
        scene: { uuid: 'scene', name: 'Shared Crystals' },
        nodes: [
            { uuid: 'a', name: 'Left', position: home[0] },
            { uuid: 'b', name: 'Center', position: { x: 1 / 3, y: -2, z: 5 } },
        ],
    });
    assert.equal(file, serializeLayout(scene, owners, edited));
});

test('invalid snapshots fail before creating a download', () => {
    for (const nodes of [[], [owners[0]], [owners[0], owners[0]], [owners[0], { name: 'Center' }]]) {
        assert.throws(() => serializeLayout(scene, nodes, home));
    }
    assert.throws(() => serializeLayout({}, owners, home));
    for (const x of [Infinity, NaN, '1', undefined]) {
        assert.throws(() => serializeLayout(scene, owners, [home[0], { x, y: 0, z: 0 }]));
    }
});

test('committed snapshot follows grouped edits, eviction, undo, redo and reset', () => {
    const history = createMoveHistory(home, 1);
    const step = [home[0], { x: 1, y: 0, z: 0 }];
    history.record(step, { key: 'ArrowRight' });
    history.record(edited, { key: 'ArrowRight', repeat: true });
    assert.equal(history.committed, edited);
    history.record(step);
    assert.equal(history.committed, step);
    history.undo();
    assert.equal(history.committed, edited);
    assert.equal(history.canUndo, false);
    history.redo();
    assert.equal(history.committed, step);
    history.reset();
    assert.equal(history.committed, home);
});
