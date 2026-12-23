import test from 'node:test';
import assert from 'node:assert/strict';
import { bindDrag, panBy } from './drag-pan.mjs';

test('pan uses the current CSS width and the latest wheel extent for both axes', () => {
    const a = panBy({ x: 0, y: 0 }, 50, -25, 4, 400);
    assert.deepEqual(a, { x: -1, y: -0.5 });
    assert.deepEqual(panBy(a, -50, 25, 8, 800), { x: 0, y: 0 });
    assert.deepEqual(panBy(a, -50, 25, 8, 400), { x: 1, y: 0.5 });
});

test('drag owns one pointer and clears capture on interruption', () => {
    const canvas = new EventTarget();
    let owner;
    canvas.dataset = {};
    canvas.setPointerCapture = id => { owner = id; };
    canvas.hasPointerCapture = id => owner === id;
    canvas.releasePointerCapture = () => { owner = undefined; };
    const dispatch = (type, pointerId, clientX, buttons = 1) =>
        canvas.dispatchEvent(Object.assign(new Event(type), {
            pointerId, isPrimary: true, button: 0, buttons, clientX, clientY: 1,
        }));
    const moves = [];
    bindDrag(canvas, () => true, (dx, dy) => moves.push([dx, dy]), { viewport: canvas, page: canvas });
    for (const reason of ['pointercancel', 'lostpointercapture', 'pointerup', 'blur', 'resize', 'visibilitychange', 'pointermove']) {
        dispatch('pointerdown', 1, 10);
        dispatch('pointermove', 2, 20);
        dispatch('pointerup', 2, 20);
        dispatch('pointermove', 1, 15);
        assert.equal(owner, 1);
        dispatch(reason, 1, 13, 0);
        assert.equal(owner, undefined);
        dispatch('pointermove', 1, 20);
        assert.deepEqual(moves.splice(0), [[5, 0]]);
    }
});

test('minor jitter still picks, but drag-return, wheel and cancellation never pick', () => {
    const canvas = new EventTarget();
    Object.assign(canvas, { dataset: {}, setPointerCapture() {}, hasPointerCapture: () => false });
    const moves = [], picks = [];
    bindDrag(canvas, () => true, dx => moves.push(dx), {
        viewport: canvas, page: canvas, pick: event => picks.push(event.clientX),
    });
    const emit = (type, x = 10) => canvas.dispatchEvent(Object.assign(new Event(type), {
        pointerId: 1, isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: 10,
    }));
    emit('pointerdown');
    emit('pointermove', 12);
    emit('pointerup', 12);
    emit('pointerdown');
    emit('pointermove', 13);
    emit('pointermove', 14);
    emit('pointermove', 10);
    emit('pointerup');
    for (const event of ['wheel', 'pointercancel', 'lostpointercapture', 'blur']) {
        emit('pointerdown');
        emit(event);
        emit('pointerup');
    }
    assert.deepEqual(picks, [12]);
    assert.deepEqual(moves, [4, -4]);
});

test('Shift drag captures the original corner, never pans, and cancels without committing', () => {
    const canvas = new EventTarget();
    Object.assign(canvas, { dataset: {}, setPointerCapture() {}, hasPointerCapture: () => false });
    const previews = [], commits = [], moves = [], picks = [];
    bindDrag(canvas, () => true, dx => moves.push(dx), {
        viewport: canvas, page: canvas, pick: e => picks.push(e.clientX),
        preview: box => previews.push(box), selectBox: box => commits.push(box),
    });
    const emit = (type, x = 30) => canvas.dispatchEvent(Object.assign(new Event(type), {
        pointerId: 1, isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: x + 1,
        shiftKey: type === 'pointerdown', key: 'Escape',
    }));
    for (const cancel of ['keydown', 'wheel', 'pointercancel', 'lostpointercapture', 'blur', 'resize']) {
        emit('pointerdown');
        emit('pointermove', 8);
        assert.deepEqual(previews.at(-1), { x: 30, y: 31, endX: 8, endY: 9 });
        emit(cancel);
        assert.equal(previews.at(-1), null);
        emit('pointerup', 8);
    }
    emit('pointerdown');
    emit('pointermove', 20);
    emit('pointermove', 12);
    emit('pointerup', 10);
    assert.deepEqual(commits, [{ x: 30, y: 31, endX: 10, endY: 11 }]);
    assert.deepEqual(moves, []);
    assert.deepEqual(picks, []);
    assert.equal(previews.at(-1), null);
});

test('a move gesture commits at release, restores on interruption and never steals Shift drag', () => {
    const canvas = new EventTarget();
    Object.assign(canvas, { dataset: {}, setPointerCapture() {}, hasPointerCapture: () => false });
    const events = [];
    bindDrag(canvas, () => true, () => events.push('pan'), {
        viewport: canvas, page: canvas, pick: () => events.push('pick'),
        beginMove: () => ({
            update: (dx, dy) => events.push([dx, dy]), cancel: () => events.push('restore'), commit: () => events.push('commit'),
        }),
        preview() {}, selectBox: () => events.push('box'),
    });
    const emit = (type, x = 10, shiftKey = false) => canvas.dispatchEvent(Object.assign(new Event(type), {
        pointerId: 1, isPrimary: true, button: 0, buttons: 1, clientX: x, clientY: x, shiftKey, key: 'Escape',
    }));
    emit('pointerdown');
    emit('pointermove', 20);
    emit('pointerup', 30);
    assert.deepEqual(events.splice(0), [[10, 10], [20, 20], 'commit']);
    for (const type of ['keydown', 'blur', 'wheel', 'pointercancel', 'lostpointercapture', 'resize', 'visibilitychange']) {
        emit('pointerdown');
        emit('pointermove', 30);
        emit(type);
        emit('pointerup', 40);
        assert.deepEqual(events.splice(0), [[20, 20], 'restore']);
    }
    emit('pointerdown');
    emit('pointerup', 11);
    emit('pointerdown', 10, true);
    emit('pointermove', 40);
    emit('pointerup', 40);
    assert.deepEqual(events, ['pick', 'box']);
});
