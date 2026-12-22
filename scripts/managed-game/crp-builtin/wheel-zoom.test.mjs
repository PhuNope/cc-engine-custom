import assert from 'node:assert/strict';
import test from 'node:test';
import { boundedExtent, sideVisibility, wheelExtent } from './wheel-zoom.mjs';

const step = (x, deltaY, deltaMode = 0, extra = {}) =>
    wheelExtent(x, 12, { deltaY, deltaMode, ...extra }, 640);

test('wheel input normalizes pixel, line and page units and reverses in range', () => {
    const x = step(12, -160);
    assert.ok(x < 12);
    assert.equal(x, step(12, -10, 1));
    assert.equal(x, step(12, -0.25, 2));
    assert.ok(Math.abs(step(x, 160) - 12) < 1e-10);
    assert.ok(Math.abs(step(step(12, -80), -80) - x) < 1e-10);
});

test('wheel bounds survive a new fit and ignore browser zoom or invalid input', () => {
    assert.equal(step(12, -1e6), 4);
    assert.equal(step(4, 1e6), 18);
    assert.equal(boundedExtent(18, 11), 16.5);
    for (const key of ['ctrlKey', 'metaKey']) assert.equal(step(12, 100, 0, { [key]: true }), 12);
    for (const value of [0, NaN, Infinity]) assert.equal(step(12, value), 12);
});

test('side bounds intersect the viewport before their origins enter it', () => {
    assert.equal(sideVisibility(4.407), false);
    assert.equal(sideVisibility(4.409), true);
    assert.equal(sideVisibility(6.5), true);
});
