import test from 'node:test';
import assert from 'node:assert/strict';
import { readCoordinates, readGap } from './numeric-move.mjs';
import { offsetSelection, positionSelection } from './move-selection.mjs';

test('decimal fields accept either separator, signed fractions and a missing component', () => {
    assert.deepEqual(readCoordinates(' -1,25 ', '+.75'), { x: -1.25, y: 0.75 });
    assert.deepEqual(readCoordinates('  ', ',5'), { x: 0, y: 0.5 });
    assert.deepEqual(readCoordinates('-10000', '10000'), { x: -10000, y: 10000 });
    assert.deepEqual(readCoordinates('', ''), { x: 0, y: 0 });
});

test('reject the entire entry on incomplete, ambiguous or out-of-range input', () => {
    for (const invalid of ['+', '-', '2,', '.', '1.2,3', '2 3', '2px', '0xff', '1e4', 'NaN', 'Infinity',
        '10000.1', '-10001', '9'.repeat(400)]) {
        assert.deepEqual(readCoordinates('1', invalid), { invalid: 'y' });
        assert.deepEqual(readCoordinates(invalid, '2'), { invalid: 'x' });
    }
});

test('typed offsets preserve depth and spacing, ignore the grid and honor axis locks', () => {
    const start = [{ x: -7, y: 0, z: 1 }, { x: 0, y: 0, z: 2 }, { x: 7, y: 0, z: 3 }];
    const delta = readCoordinates('1,25', '-0.5');
    for (const axis of ['xy', 'x', 'y']) {
        const x = axis === 'y' ? 0 : 1.25;
        const y = axis === 'x' ? 0 : -0.5;
        const moved = offsetSelection(start, [0, 1], delta, axis);
        assert.deepEqual(moved, [{ x: x - 7, y, z: 1 }, { x, y, z: 2 }, start[2]]);
        assert.equal(moved[2], start[2]);
    }
    assert.equal(offsetSelection(start, [], delta, 'xy'), start);
    assert.equal(offsetSelection(start, [1], { x: 0, y: 2 }, 'x'), start);
    assert.equal(offsetSelection(start, [1], readCoordinates('', '-0'), 'xy'), start);
});

test('empty absolute coordinates preserve an axis while an explicit zero moves to the origin', () => {
    assert.deepEqual(readCoordinates('  ', '0', 'world'), { x: null, y: 0 });
    assert.deepEqual(readCoordinates('0', '', 'world'), { x: 0, y: null });
    assert.deepEqual(readCoordinates('', '2.3,4', 'world'), { invalid: 'y' });
    assert.deepEqual(readCoordinates('-10001', '', 'world'), { invalid: 'x' });
});

test('a world target is idempotent and preserves untouched coordinates without display rounding', () => {
    const start = [{ x: -7, y: 1 / 3, z: 5 }, { x: 7, y: 2, z: 1 }];
    const target = readCoordinates('0,1', '', 'world');
    const moved = positionSelection(start, [0], target, 'xy');
    assert.deepEqual(moved[0], { x: 0.1, y: 1 / 3, z: 5 });
    assert.equal(moved[1], start[1]);
    assert.equal(start[0].x, -7);
    assert.equal(positionSelection(moved, [0], target, 'xy'), moved);
    assert.equal(positionSelection(moved, [0], { x: null, y: null }, 'xy'), moved);
});

test('without group bounds only a single owner may be positioned and axis locks still apply', () => {
    const start = [{ x: -7, y: 3, z: 1 }, { x: 0, y: 2, z: 4 }];
    const target = { x: 5.125, y: 0 };
    for (const indices of [[], [0, 1]]) assert.equal(positionSelection(start, indices, target, 'xy'), start);
    assert.deepEqual(positionSelection(start, [0], target, 'x')[0], { x: 5.125, y: 3, z: 1 });
    assert.deepEqual(positionSelection(start, [0], target, 'y')[0], { x: -7, y: 0, z: 1 });
    assert.equal(positionSelection(start, [1], { x: 4, y: 2 }, 'y'), start);
});

test('place the entire group by its bounds center, including negative and blank targets', () => {
    const start = [{ x: -7, y: 1, z: 2 }, { x: 0, y: 3, z: 4 }, { x: 7, y: 0, z: 1 }];
    const bounds = { center: { x: -2.5, y: 2 }, halfExtents: { x: 6, y: 5 } };
    const target = { x: 0, y: -1.25 };
    const moved = positionSelection(start, [0, 1], target, 'xy', bounds);
    assert.deepEqual(moved, [{ x: -4.5, y: -2.25, z: 2 }, { x: 2.5, y: -0.25, z: 4 }, start[2]]);
    assert.equal(moved[2], start[2]);
    const horizontal = positionSelection(start, [0, 1], target, 'x', bounds);
    assert.deepEqual(horizontal.map(p => p.y), [1, 3, 0]);
    assert.deepEqual(positionSelection(start, [0, 1], { x: 0, y: null }, 'xy', bounds), horizontal);
    assert.equal(positionSelection(start, [0, 1], { x: -2.5, y: 3 }, 'x', bounds), start);
    assert.equal(positionSelection(start, [0, 1], { x: null, y: null }, 'y', bounds), start);
});

test('round-off in a recomputed center does not create a second history entry', () => {
    const start = [{ x: -3, y: 1, z: 2 }, { x: 4, y: 3, z: 4 }];
    const bounds = { center: { x: 0.1 + 0.2, y: 2 }, halfExtents: { x: 7, y: 6 } };
    assert.equal(positionSelection(start, [0, 1], { x: 0.3, y: 2 }, 'xy', bounds), start);
    assert.notEqual(positionSelection(start, [0, 1], { x: 0.30001, y: 2 }, 'xy', bounds), start);
});

test('custom spacing requires an explicit nonnegative decimal in the supported range', () => {
    assert.equal(readGap('0'), 0);
    assert.equal(readGap(' 1,25 '), 1.25);
    assert.equal(readGap('.75'), 0.75);
    assert.equal(readGap('10000'), 10000);
    for (const text of ['', ' ', '-0.1', '10000.01', '2,', '3px', '1e3', 'Infinity']) {
        assert.equal(readGap(text), undefined);
    }
});
