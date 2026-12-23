import assert from 'node:assert/strict';
import test from 'node:test';
import { createMoveHistory } from './move-history.mjs';

const home = [{ x: 0 }], a = [{ x: 1 }], b = [{ x: 2 }], c = [{ x: 3 }];
const arrow = { key: 'ArrowUp' };
const repeated = { ...arrow, repeat: true };

test('one held arrow is one edit, subsequent presses are separate', () => {
    const history = createMoveHistory(home);
    history.record(a, arrow);
    history.record(b, repeated);
    history.record(c, repeated);
    assert.equal(history.undo(), home);
    assert.equal(history.undo(), undefined);
    assert.equal(history.redo(), c);
    assert.equal(history.redo(), undefined);
    history.record(b, arrow);
    history.record(a, arrow);
    assert.equal(history.undo(), b);
    assert.equal(history.undo(), c);
});

test('ending a gesture or changing direction splits repeated input', () => {
    const history = createMoveHistory(home);
    history.record(a, arrow);
    history.endGroup();
    history.record(b, repeated);
    history.record(c, { key: 'ArrowLeft', repeat: true });
    assert.equal(history.undo(), b);
    assert.equal(history.undo(), a);
    assert.equal(history.undo(), home);
});

test('no-op drags preserve redo, a new edit replaces it, reset clears both directions', () => {
    const history = createMoveHistory(home);
    history.record(a);
    history.record(b);
    assert.equal(history.undo(), a);
    history.record(a);
    assert.equal(history.canRedo, true);
    assert.equal(history.redo(), b);
    history.undo();
    history.record(c);
    assert.equal(history.canRedo, false);
    assert.equal(history.undo(), a);
    history.reset();
    assert.equal(history.canUndo, false);
    assert.equal(history.canRedo, false);
    history.record(c, repeated);
    assert.equal(history.undo(), home);
});

test('a full history drops only the oldest edits', () => {
    const history = createMoveHistory(home, 2);
    history.record(a);
    history.record(b);
    history.record(c);
    assert.equal(history.undo(), b);
    assert.equal(history.undo(), a);
    assert.equal(history.canUndo, false);
    assert.equal(history.redo(), b);
    assert.equal(history.redo(), c);
});
