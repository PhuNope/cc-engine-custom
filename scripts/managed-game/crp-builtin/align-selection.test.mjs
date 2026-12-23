import assert from 'node:assert/strict';
import test from 'node:test';
import { alignSelection } from './move-selection.mjs';
import { createBoundsResolver } from './picking.mjs';

const start = [
    { x: -7, y: 4, z: 1 }, { x: 1, y: -3, z: -2 }, { x: 5, y: 2, z: 3 }, { x: 90, y: 0, z: 4 },
];
const indices = [0, 1, 2];
// Different scales and non-central pivots. The combined box is [-8, 9] × [-7, 6].
const bounds = createBoundsResolver(start.map((point, i) => ({
    node: { worldPosition: point },
    model: { worldBounds: {
        center: { x: point.x + (i === 0 ? 1 : 0), y: point.y - (i === 1 ? 1 : 0), z: point.z },
        halfExtents: { x: 2 + i, y: 2 + i, z: 1 },
    } },
})));

for (const [command, axis, expected] of [
    ['left', 'x', [-7, -5, -4]], ['center-x', 'x', [-0.5, 0.5, 0.5]], ['right', 'x', [6, 6, 5]],
    ['top', 'y', [4, 4, 2]], ['center-y', 'y', [-0.5, 0.5, -0.5]], ['bottom', 'y', [-5, -3, -3]],
]) {
    test(command + ' aligns bounds from one snapshot without changing depth or unrelated owners', () => {
        const moved = alignSelection(start, indices, bounds, command, 'xy');
        assert.deepEqual(moved, [...indices.map(i => ({ ...start[i], [axis]: expected[i] })), start[3]]);
        assert.equal(moved[3], start[3]);
        assert.deepEqual(alignSelection(start, [...indices].reverse(), bounds, command, axis), moved);
        assert.equal(alignSelection(moved, indices, bounds, command, axis), moved);
        assert.equal(alignSelection(start, indices, bounds, command, axis === 'x' ? 'y' : 'x'), start);
    });
}

test('empty or single selection and invalid commands do not create an edit', () => {
    for (const selected of [[], [1]]) assert.equal(alignSelection(start, selected, bounds, 'left'), start);
    assert.equal(alignSelection(start, indices, bounds, 'unknown'), start);
});
