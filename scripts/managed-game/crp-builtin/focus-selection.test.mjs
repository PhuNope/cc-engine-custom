import assert from 'node:assert/strict';
import test from 'node:test';
import { focusView, isFocusKey, isNudgeKey, historyCommand } from './focus-selection.mjs';

test('frame a scaled owner at its world center inside symmetric UI clearance', () => {
    const bounds = { center: { x: -7, y: 1, z: 5 }, halfExtents: { x: 2.592, y: 4.32 } };
    const view = focusView(bounds, 1000, 660, 100, 500);
    assert.deepEqual(view.position, { x: -7, y: 1 });
    assert.ok(Math.abs(4.32 * 500 / view.limit - 153) < 1e-6);
    assert.equal(focusView(bounds, 390, 800, 150, 650).limit, 4);
});

test('fit wide bounds horizontally, even with excess vertical space', () => {
    const bounds = { center: { x: 0, y: 0 }, halfExtents: { x: 9, y: 2 } };
    assert.equal(focusView(bounds, 400, 800, 50, 720).limit, 10);
});

test('F ignores repeat, modified keys, text entry and selector focus', () => {
    const key = { key: 'f', target: { tagName: 'BODY' } };
    assert.ok(isFocusKey(key));
    assert.ok(isFocusKey({ ...key, key: 'F' }));
    for (const flag of ['repeat', 'ctrlKey', 'metaKey', 'altKey', 'shiftKey', 'defaultPrevented', 'isComposing']) {
        assert.ok(!isFocusKey({ ...key, [flag]: true }));
    }
    for (const tagName of ['SELECT', 'INPUT', 'TEXTAREA']) {
        assert.ok(!isFocusKey({ ...key, target: { tagName } }));
    }
    assert.ok(!isFocusKey({ ...key, target: { isContentEditable: true } }));
});

test('arrow repeat works in Move but typing, modifiers and focused selectors retain their keys', () => {
    const arrow = { key: 'ArrowLeft', target: { tagName: 'MAIN' } };
    assert.ok(isNudgeKey(arrow));
    assert.ok(isNudgeKey({ ...arrow, repeat: true }));
    for (const flag of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey', 'defaultPrevented', 'isComposing']) {
        assert.ok(!isNudgeKey({ ...arrow, [flag]: true }));
    }
    for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT', 'OPTION']) {
        assert.ok(!isNudgeKey({ ...arrow, target: { tagName } }));
    }
    assert.ok(!isNudgeKey({ ...arrow, key: 'Home' }));
    assert.ok(!isNudgeKey({ ...arrow, target: { isContentEditable: true } }));
});

test('history shortcuts leave native editing and selector focus alone', () => {
    const undo = { key: 'z', ctrlKey: true, target: { tagName: 'BUTTON' } };
    assert.equal(historyCommand(undo), 'undo');
    assert.equal(historyCommand({ ...undo, key: 'y' }), 'redo');
    assert.equal(historyCommand({ ...undo, key: 'Z', shiftKey: true }), 'redo');
    assert.equal(historyCommand({ ...undo, ctrlKey: false, metaKey: true }), 'undo');
    for (const change of [{ repeat: true }, { ctrlKey: false }, { metaKey: true }, { altKey: true },
        { key: 'x' }, { isComposing: true }, { defaultPrevented: true }, { target: { isContentEditable: true } },
        ...['SELECT', 'OPTION', 'TEXTAREA', 'INPUT'].map(tagName => ({ target: { tagName } }))]) {
        assert.equal(historyCommand({ ...undo, ...change }), undefined);
    }
});
