import test from 'node:test';
import assert from 'node:assert/strict';
import { readOffsets } from './numeric-move.mjs';
import { offsetSelection } from './move-selection.mjs';

test('decimal fields accept either separator, signed fractions and a missing component', () => {
    assert.deepEqual(readOffsets(' -1,25 ', '+.75'), { x: -1.25, y: 0.75 });
    assert.deepEqual(readOffsets('  ', ',5'), { x: 0, y: 0.5 });
    assert.deepEqual(readOffsets('-10000', '10000'), { x: -10000, y: 10000 });
    assert.deepEqual(readOffsets('', ''), { x: 0, y: 0 });
});

test('reject the entire entry on incomplete, ambiguous or out-of-range input', () => {
    for (const invalid of ['+', '-', '2,', '.', '1.2,3', '2 3', '2px', '0xff', '1e4', 'NaN', 'Infinity',
        '10000.1', '-10001', '9'.repeat(400)]) {
        assert.deepEqual(readOffsets('1', invalid), { invalid: 'y' });
        assert.deepEqual(readOffsets(invalid, '2'), { invalid: 'x' });
    }
});

test('typed offsets preserve depth and spacing, ignore the grid and honor axis locks', () => {
    const start = [{ x: -7, y: 0, z: 1 }, { x: 0, y: 0, z: 2 }, { x: 7, y: 0, z: 3 }];
    const delta = readOffsets('1,25', '-0.5');
    for (const axis of ['xy', 'x', 'y']) {
        const x = axis === 'y' ? 0 : 1.25;
        const y = axis === 'x' ? 0 : -0.5;
        const moved = offsetSelection(start, [0, 1], delta, axis);
        assert.deepEqual(moved, [{ x: x - 7, y, z: 1 }, { x, y, z: 2 }, start[2]]);
        assert.equal(moved[2], start[2]);
    }
    assert.equal(offsetSelection(start, [], delta, 'xy'), start);
    assert.equal(offsetSelection(start, [1], { x: 0, y: 2 }, 'x'), start);
    assert.equal(offsetSelection(start, [1], readOffsets('', '-0'), 'xy'), start);
});
