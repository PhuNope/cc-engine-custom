import assert from 'node:assert/strict';
import test from 'node:test';
import { alignSelection, distributeSelection } from './move-selection.mjs';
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

test('X spacing uses actual widths, including a shifted pivot, and preserves unselected owners', () => {
    const layout = start.map((p, i) => i === 2 ? { ...p, x: 14 } : p);
    // Outer edges -8 and 18, occupied widths 4 + 6 + 8. Both gaps must be 4.
    const result = distributeSelection(layout, [2, 0, 1], bounds, 'x');
    assert.equal(result.gap, 4);
    assert.deepEqual(result.layout, [layout[0], { x: 3, y: -3, z: -2 }, layout[2], layout[3]]);
    for (const i of [0, 2, 3]) assert.equal(result.layout[i], layout[i]);
    assert.equal(layout[1].x, 1);
    assert.equal(distributeSelection(result.layout, indices, bounds, 'x').layout, result.layout);
});

test('Y spacing works in world order with four owners, different heights and fractional gaps', () => {
    const layout = start.map((p, i) => ({ ...p, y: [24.5, -11, 20, 2][i] }));
    const placed = distributeSelection(layout, [3, 1, 0, 2], bounds, 'y', 'y');
    // Outer edges -15 and 26.5. Heights in bottom-up order are 6, 10, 8, 4.
    assert.equal(placed.gap, 4.5);
    assert.deepEqual(placed.layout.map(p => p.y), [24.5, -11, 14, 0.5]);
    assert.deepEqual(placed.layout.map(p => [p.x, p.z]), layout.map(p => [p.x, p.z]));
    assert.deepEqual(bounds(placed.layout, [0, 1, 2, 3]), bounds(layout, [0, 1, 2, 3]));
});

test('center ties use renderer order, even when another owner defines the outside edge', () => {
    const layout = start.map((p, i) => ({ ...p, x: [-1, 0, 20, 90][i] }));
    const forward = distributeSelection(layout, indices, bounds, 'x');
    const reverse = distributeSelection(layout, [2, 1, 0], bounds, 'x');
    assert.deepEqual(reverse, forward);
    assert.equal(forward.gap, 4.5);
    assert.deepEqual(forward.layout.map(p => p.x), [-2, 8.5, 20, 90]);
    assert.deepEqual(bounds(reverse.layout, indices), bounds(layout, indices));
});

test('insufficient space, locked axes and small selections do not change history', () => {
    const result = distributeSelection(start, indices, bounds, 'x');
    assert.equal(result.layout, start);
    assert.ok(result.gap < 0);
    for (const owners of [[], [0], [1, 2]]) {
        assert.equal(distributeSelection(start, owners, bounds, 'x').layout, start);
    }
    const layout = start.map((p, i) => i === 2 ? { ...p, x: 14 } : p);
    assert.equal(distributeSelection(layout, indices, bounds, 'x', 'y').layout, layout);
    assert.equal(distributeSelection(layout, indices, bounds, 'z').layout, layout);
});

test('zero gaps are valid and decimal spacing stays idempotent far from the origin', () => {
    const touching = start.map((p, i) => i === 2 ? { ...p, x: 6 } : p);
    const packed = distributeSelection(touching, indices, bounds, 'x');
    assert.equal(packed.gap, 0);
    assert.equal(packed.layout[1].x, -1);
    const far = start.map((p, i) => ({ ...p, x: 9000 + [0.01, 5.1, 22.49, 31.99][i] }));
    const { layout } = distributeSelection(far, [0, 1, 2, 3], bounds, 'x');
    assert.equal(distributeSelection(layout, [2, 3, 1, 0], bounds, 'x').layout, layout);
});

for (const [anchor, left] of [['start', -8], ['center', -9.75], ['end', -11.5]]) {
    test('custom gap expands overlapping objects around the ' + anchor + ' anchor', () => {
        const options = { anchor, gap: 1.25 };
        const result = distributeSelection(start, [2, 1, 0], bounds, 'x', 'xy', options);
        assert.equal(result.gap, 1.25);
        assert.deepEqual(result.layout.map(p => p.x), [left + 1, left + 8.25, left + 16.5, 90]);
        assert.equal(result.layout[3], start[3]);
        assert.deepEqual(result.layout.map(p => [p.y, p.z]), start.map(p => [p.y, p.z]));
        assert.equal(distributeSelection(result.layout, indices, bounds, 'x', 'x', options).layout, result.layout);
    });
}

test('custom gap can shrink a pair to touching edges along Y and preserve its top', () => {
    const pair = [0, 1];
    const result = distributeSelection(start, pair, bounds, 'y', 'y', { gap: 0, anchor: 'end' });
    assert.equal(result.gap, 0);
    assert.deepEqual(result.layout, [start[0], { ...start[1], y: 0 }, start[2], start[3]]);
});

test('invalid spacing, locks and single selections preserve the input reference', () => {
    const options = { gap: 2, anchor: 'start' };
    for (const invalid of [-1, Infinity, NaN, null, '1', undefined]) {
        assert.equal(distributeSelection(start, indices, bounds, 'x', 'xy', { ...options, gap: invalid }).layout, start);
    }
    for (const [owners, axis, lock, anchor] of [[indices, 'x', 'y', 'start'], [[0], 'x', 'xy', 'end'],
        [indices, 'z', 'xy', 'start'], [indices, 'x', 'xy', 'unknown']]) {
        assert.equal(distributeSelection(start, owners, bounds, axis, lock, { ...options, anchor }).layout, start);
    }
});

for (const [axis, fixed] of [['x', [-8, 0.5, 9]], ['y', [-7, -0.5, 6]]]) {
    test('preview on ' + axis + ' fixes the original anchor through expansion and contraction', () => {
        const other = axis === 'x' ? 'y' : 'x';
        const original = bounds(start, indices);
        const snapshot = structuredClone(start);
        for (const [i, anchor] of ['start', 'center', 'end'].entries()) {
            const expanded = distributeSelection(start, indices, bounds, axis, 'xy', { anchor, gap: 25 });
            const packed = distributeSelection(expanded.layout, indices, bounds, axis, 'xy', { anchor, gap: 0 });
            for (const { guide, layout } of [expanded, packed]) {
                assert.equal(guide.axis, axis);
                assert.equal(guide.point[axis], fixed[i]);
                assert.equal(guide.point[other], original.center[other]);
                assert.equal(guide.point.z, original.center.z);
                const next = bounds(layout, indices);
                assert.equal(guide.point[axis], next.center[axis] + (i - 1) * next.halfExtents[axis]);
            }
        }
        assert.deepEqual(start, snapshot);
    });
}

test('only valid custom spacing exposes an anchor, including a repeated layout', () => {
    const spacing = { anchor: 'end', gap: 1 };
    const { layout, guide } = distributeSelection(start, [0, 1], bounds, 'x', 'x', spacing);
    assert.ok(guide);
    const repeated = distributeSelection(layout, [1, 0], bounds, 'x', 'x', spacing);
    assert.equal(repeated.layout, layout);
    assert.deepEqual(repeated.guide, guide);
    assert.equal(distributeSelection(start, indices, bounds, 'x', 'y', spacing).guide, undefined);
    assert.equal(distributeSelection(start, indices, bounds, 'x', 'x', { ...spacing, gap: -2 }).guide, undefined);
    assert.equal(distributeSelection(layout, indices, bounds, 'x').guide, undefined);
});
