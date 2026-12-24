import assert from 'node:assert/strict';
import test from 'node:test';
import { combinedBounds, createPreviewFrame, fitsView, focusView, isFocusKey, isNudgeKey, historyCommand } from './focus-selection.mjs';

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

test('frame the union of both layouts, including far or shrinking previews', () => {
    const left = { center: { x: -10, y: 5 }, halfExtents: { x: 5, y: 3 } };
    const right = { center: { x: 12, y: -7 }, halfExtents: { x: 3, y: 1 } };
    const union = combinedBounds(left, right);
    assert.deepEqual(union, { center: { x: 0, y: 0 }, halfExtents: { x: 15, y: 8 } });
    assert.deepEqual(combinedBounds(right, left), union);
    assert.deepEqual(combinedBounds(union, left), union);
    assert.deepEqual(combinedBounds(left, left), left);
    assert.equal(left.center.x, -10);
    assert.equal(right.halfExtents.y, 1);
});

test('overflow respects camera pan and asymmetric usable space around the toolbar', () => {
    const bounds = { center: { x: 7, y: 5 }, halfExtents: { x: 4, y: 2 } };
    const view = { position: { x: 1, y: 2 }, limit: 10 };
    const fits = (top, bottom) => fitsView(bounds, view, 400, 400, top, bottom);
    assert.ok(fits(99, 230));
    assert.ok(!fits(101, 230));
    view.position.x = 0;
    assert.ok(!fits(0, 400));
    view.position = { x: 7, y: 8 };
    assert.ok(!fits(0, 299));
    assert.ok(fits(0, 301));
});

test('framing both layouts keeps the old and the proposed bounds visible on resize', () => {
    const current = { center: { x: 80, y: 0 }, halfExtents: { x: 9, y: 6 } };
    const draft = { center: { x: 80, y: 5000 }, halfExtents: { x: 9, y: 5006 } };
    const union = combinedBounds(current, draft);
    for (const viewport of [[320, 740, 192, 468], [820, 440, 114, 308], [1280, 720, 210, 545]]) {
        const view = focusView(union, ...viewport);
        for (const bounds of [current, draft]) assert.ok(fitsView(bounds, view, ...viewport));
    }
});

test('preview framing debounces edits, restores once and respects manual navigation', context => {
    context.mock.timers.enable({ apis: ['setTimeout'] });
    const log = [];
    const camera = createPreviewFrame({
        fits: span => span <= 10, capture: () => log.push('capture'),
        focus: span => log.push(span), restore: view => log.push(['restore', view]),
    });
    camera.update(5);
    context.mock.timers.tick(250);
    camera.update(20);
    context.mock.timers.tick(100);
    camera.update(40);
    assert.deepEqual(log, []);
    context.mock.timers.tick(250);
    camera.update(6);
    camera.resize();
    camera.clear(true);
    assert.deepEqual(log, ['capture', 40, 6, ['restore', 1]]);
    log.length = 0;
    camera.update(100);
    camera.clear();
    context.mock.timers.tick(300);
    assert.deepEqual(log, []);
    camera.update(3);
    camera.frame();
    camera.interrupt();
    camera.clear(true);
    assert.deepEqual(log, ['capture', 3]);
});

test('manual framing cancels the pending timer but keeps the latest draft for explicit framing', context => {
    context.mock.timers.enable({ apis: ['setTimeout'] });
    const log = [];
    const camera = createPreviewFrame({
        fits: () => false, capture: () => 'initial',
        focus: span => log.push(span), restore: view => log.push(view),
    });
    assert.equal(camera.automatic, true);
    camera.update(25);
    context.mock.timers.tick(150);
    camera.setAutomatic(false);
    context.mock.timers.tick(250);
    assert.deepEqual(log, []);
    camera.frame();
    camera.update(45);
    assert.equal(camera.resize(), false);
    context.mock.timers.tick(250);
    assert.deepEqual(log, [25]);
    camera.frame();
    camera.clear(true);
    assert.deepEqual(log, [25, 45, 'initial']);
    camera.update(60);
    context.mock.timers.tick(250);
    assert.equal(camera.automatic, false);
    assert.equal(log.length, 3);
    camera.setAutomatic(true);
    context.mock.timers.tick(199);
    assert.equal(log.length, 3);
    context.mock.timers.tick(1);
    assert.deepEqual(log, [25, 45, 'initial', 60]);
});

test('disabling after auto-fit keeps the view, return snapshot and manual navigation independent', context => {
    context.mock.timers.enable({ apis: ['setTimeout'] });
    const log = [];
    const camera = createPreviewFrame({
        fits: span => span < 10, capture: () => 'saved',
        focus: span => log.push(span), restore: view => log.push(view),
    });
    camera.update(20);
    context.mock.timers.tick(200);
    camera.setAutomatic(false);
    camera.update(55);
    context.mock.timers.tick(250);
    assert.deepEqual(log, [20]);
    camera.clear(true);
    assert.deepEqual(log, [20, 'saved']);
    camera.update(3);
    camera.setAutomatic(true);
    context.mock.timers.tick(250);
    assert.deepEqual(log, [20, 'saved']);
    camera.setAutomatic(false);
    camera.frame();
    camera.interrupt();
    camera.clear(true);
    assert.deepEqual(log, [20, 'saved', 3]);
});
