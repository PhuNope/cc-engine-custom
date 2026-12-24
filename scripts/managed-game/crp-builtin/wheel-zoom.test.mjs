import assert from 'node:assert/strict';
import test from 'node:test';
import { anchoredPosition, boundedExtent, sideVisibility, wheelExtent } from './wheel-zoom.mjs';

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

const rect = { left: 12, top: 30, width: 800, height: 600 };

test('off-center zoom uses the bounded extent and canvas-local pointer coordinates', () => {
    const start = { x: 3, y: -2 };
    const pointer = { clientX: 612, clientY: 180 };
    const close = anchoredPosition(start, 12, step(12, -1e6), pointer, rect, 4 / 3);
    assert.deepEqual(close, { x: 7, y: 1 });
    assert.deepEqual(anchoredPosition(close, 4, 12, pointer, rect, 4 / 3), start);
    assert.deepEqual(anchoredPosition(start, 12, 4, { clientX: 412, clientY: 330 }, rect, 4 / 3), start);
});

test('successive zooms preserve the requested point in portrait and landscape', () => {
    for (const [width, height] of [[375, 810], [1440, 720]]) {
        const box = { ...rect, width, height };
        let center = { x: -4.25, y: 1.625 }, extent = 12;
        for (const [u, v, next] of [[0.1, 0.9, 4], [0.8, 0.3, 18], [0.6, 0.7, 9]]) {
            const cursor = { clientX: box.left + width * u, clientY: box.top + height * v };
            const point = (p, e) => [p.x - e + 2 * u * e, p.y + (1 - 2 * v) * height * e / width];
            const before = point(center, extent);
            center = anchoredPosition(center, extent, next, cursor, box, width / height);
            extent = next;
            point(center, extent).forEach((value, i) => assert.ok(Math.abs(value - before[i]) < 1e-10));
        }
    }
});

test('a focus wider than the usual cap stays stable on pan and zooms in gradually', () => {
    assert.equal(boundedExtent(150, 12, 150), 150);
    assert.equal(step(150, 120), 150);
    assert.ok(step(150, -60) > 130 && step(150, -60) < 150);
});
