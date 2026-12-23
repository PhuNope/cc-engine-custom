import test from 'node:test';
import assert from 'node:assert/strict';
import { beginTranslation, editedPose, nudgeSelection } from './move-selection.mjs';

test('move uses press-time CSS scale and positions, preserves depth and leaves other owners untouched', () => {
    const start = [{ x: -7, y: 2, z: 1 }, { x: 0, y: -2, z: 0 }, { x: 7, y: 0, z: 3 }];
    let layout;
    const drag = beginTranslation(start, [0, 2], 10, 400, next => { layout = next; });
    drag.update(15, 90);
    drag.update(20, -30);
    assert.deepEqual(layout, [{ x: -6, y: 3.5, z: 1 }, start[1], { x: 8, y: 1.5, z: 3 }]);
    assert.equal(layout[1], start[1]);
    assert.equal(layout[2].x - layout[0].x, 14);
    assert.equal(start[0].x, -7);
    drag.cancel();
    assert.equal(layout, start);
});

test('a second drag rolls back to the first committed move and ignores duplicate samples', () => {
    const frames = [];
    const draw = layout => frames.push(layout);
    const first = beginTranslation([{ x: 0, y: 0, z: 0 }], [0], 4, 800, draw);
    first.update(50, 20);
    first.update(50, 20);
    const second = beginTranslation(frames[0], [0], 4, 800, draw);
    second.update(50, 20);
    assert.deepEqual(frames[1][0], { x: 1, y: -0.4, z: 0 });
    second.cancel();
    assert.equal(frames[2], frames[0]);
});

test('edited culling retains clipped owners and avoids ambiguous readback at overlapping centers', () => {
    const names = ['Left', 'Center', 'Right'];
    const view = layout => editedPose(layout, names, { x: 2, y: 1 }, 5, 1, ['blue', 'jade', 'blue']);
    const clipped = view([{ x: -5, y: 1 }, { x: 2, y: 2 }, { x: 7.6, y: 14 }]);
    assert.deepEqual(clipped.visible, ['Left', 'Center']);
    assert.deepEqual(clipped.offsets, [0]);
    assert.deepEqual(clipped.rows, [0.6]);
    assert.deepEqual(clipped.expected, ['jade']);
    const overlap = view([{ x: 1, y: 2 }, { x: 2, y: 2 }, { x: 14, y: 1 }]);
    assert.deepEqual(overlap.visible, ['Left', 'Center']);
    assert.deepEqual(overlap.expected, []);
});

test('grid snaps the shared displacement symmetrically from off-grid positions', () => {
    const start = [{ x: -7.25, y: 0.125, z: 1 }, { x: 0.125, y: -1.75, z: 2 }, { x: 7, y: 0, z: 0 }];
    const frames = [];
    const drag = beginTranslation(start, [0, 1], 10, 400, next => frames.push(next), { step: 1 });
    drag.update(9, -9);
    assert.equal(frames.length, 0);
    drag.update(-10, -30);
    assert.deepEqual(frames[0], [{ x: -8.25, y: 2.125, z: 1 }, { x: -0.875, y: 0.25, z: 2 }, start[2]]);
    assert.equal(frames[0][2], start[2]);
    drag.update(-27, -42);
    assert.equal(frames.length, 1);
    drag.update(10, 30);
    assert.deepEqual(frames[1][0], { x: -6.25, y: -1.875, z: 1 });
    drag.update(4, 4);
    assert.equal(frames[2], start);
    drag.cancel();
    assert.equal(frames.length, 3);
});

test('fractional steps use world units at different zoom levels and cancellation restores the snapshot', () => {
    const start = [{ x: 0.25, y: -0.125, z: 3 }];
    for (const [extent, width, pixels] of [[5, 400, 14], [10, 400, 7], [10, 800, 14]]) {
        const frames = [];
        const drag = beginTranslation(start, [0], extent, width, next => frames.push(next), { step: 0.5 });
        drag.update(pixels, -pixels);
        assert.deepEqual(frames[0][0], { x: 0.75, y: 0.375, z: 3 });
        drag.cancel();
        assert.equal(frames[1], start);
    }
});

test('a two-unit grid preserves odd spacing and does not accumulate sub-step motion', () => {
    const start = [{ x: -7, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }];
    const frames = [];
    const drag = beginTranslation(start, [0, 1], 10, 400, next => frames.push(next), { step: 2 });
    for (let dx = 1; dx < 60; dx++) drag.update(dx, 0);
    assert.deepEqual(frames, [[{ x: -5, y: 0, z: 0 }, { x: 2, y: 0, z: 0 }]]);
});

test('X and Y isolate the shared world displacement before snapping at either zoom', () => {
    const start = [{ x: -6.75, y: 0.125, z: 2 }, { x: 0.25, y: -1, z: 1 }, { x: 7, y: 0, z: 0 }];
    for (const extent of [5, 10]) {
        for (const axis of ['x', 'y']) {
            for (const step of [0, 0.5, 2]) {
                const frames = [];
                const drag = beginTranslation(start, [0, 1], extent, 400, next => frames.push(next), { step, axis });
                const pixels = 250 / extent;
                const distance = step === 0 ? 1.25 : step === 0.5 ? 1.5 : 2;
                const dx = axis === 'x' ? -distance : 0;
                const dy = axis === 'y' ? distance : 0;
                assert.deepEqual(drag.update(-pixels, -pixels), { x: dx, y: dy });
                assert.deepEqual(frames[0][0], { x: -6.75 + dx, y: 0.125 + dy, z: 2 });
                assert.equal(frames[0][1].x - frames[0][0].x, 7);
                assert.equal(frames[0][1].y - frames[0][0].y, -1.125);
                assert.equal(frames[0][2], start[2]);
                drag.cancel();
                assert.equal(frames[1], start);
            }
        }
    }
});

test('perpendicular motion alone does not move the group or schedule redundant draws', () => {
    for (const axis of ['x', 'y']) {
        const start = [{ x: 1, y: -2, z: 3 }];
        const frames = [];
        const drag = beginTranslation(start, [0], 10, 400, value => frames.push(value), { axis });
        const move = (along, across) => axis === 'x' ? drag.update(along, across) : drag.update(across, along);
        move(0, 50);
        assert.equal(frames.length, 0);
        move(20, 50);
        move(20, -100);
        assert.equal(frames.length, 1);
        move(0, 40);
        assert.equal(frames[1], start);
        drag.cancel();
        assert.equal(frames.length, 2);
    }
});

test('arrows translate the whole selection in scene units and undo each other without drift', () => {
    const start = [{ x: -7.125, y: 0.125, z: 3 }, { x: 0.25, y: -1, z: 2 }, { x: 7, y: 0, z: 0 }];
    for (const step of [0, 0.5, 1, 2]) {
        const move = (layout, key) => nudgeSelection(layout, [0, 1], key, { step, axis: 'xy' });
        const distance = step || 0.25;
        const left = move(start, 'ArrowLeft');
        const up = move(left, 'ArrowUp');
        assert.deepEqual(up[0], { x: -7.125 - distance, y: 0.125 + distance, z: 3 });
        assert.deepEqual(up[1], { x: 0.25 - distance, y: -1 + distance, z: 2 });
        assert.equal(up[2], start[2]);
        assert.deepEqual(move(move(up, 'ArrowDown'), 'ArrowRight'), start);
        assert.equal(start[0].x, -7.125);
    }
});

test('locked arrows and empty selections preserve layout identity', () => {
    const start = [{ x: -1, y: 3, z: 0 }];
    const move = (axis, key) => nudgeSelection(start, [0], key, { axis, step: 2 });
    assert.equal(move('x', 'ArrowUp'), start);
    assert.equal(move('y', 'ArrowLeft'), start);
    assert.equal(move('xy', 'Home'), start);
    assert.equal(nudgeSelection(start, [], 'ArrowRight'), start);
    assert.deepEqual(move('x', 'ArrowRight'), [{ x: 1, y: 3, z: 0 }]);
    assert.deepEqual(move('y', 'ArrowDown'), [{ x: -1, y: 1, z: 0 }]);
});
