import assert from 'node:assert/strict';
import test from 'node:test';
import { cameraBox, intersectsHull } from './marquee.mjs';

test('reverse drag clips to an offset canvas and maps to camera pixels', () => {
    const rect = { left: 10, top: 30, width: 400, height: 300 };
    const camera = { width: 800, height: 600 };
    assert.deepEqual(cameraBox({ x: 210, y: 380, endX: -30, endY: 50 }, rect, camera),
        { left: 0, top: 40, right: 400, bottom: 600 });
    assert.equal(cameraBox({ x: 41, y: 32, endX: 41, endY: 50 }, rect, camera), null);
});

test('convex selection accepts containment, crossing and contact but rejects empty corners', () => {
    const diamond = [{ x: -5, y: 0 }, { x: 0, y: -5 }, { x: 5, y: 0 }, { x: 0, y: 5 }];
    const hit = (left, top, right, bottom) => intersectsHull({ left, top, right, bottom }, diamond);
    assert.ok(hit(-1, -1, 1, 1));
    assert.ok(hit(-8, -8, 8, 8));
    assert.ok(hit(-6, 1, 6, 2));
    assert.ok(hit(2, 3, 4, 5));
    assert.ok(!hit(3, 3, 5, 5));
    assert.ok(!hit(-2, -7, 2, -6));
    assert.ok(!hit(6, -2, 7, 2));
});
