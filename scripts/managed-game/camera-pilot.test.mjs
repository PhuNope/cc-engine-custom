import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, visibleArea, pointer, setPilotDemo, paintPilot } from './camera-pilot.mjs';

const rect = { left: -40, bottom: 430, top: -20, right: 760, width: 800, height: 450 };
const area = visibleArea(rect, 640, 360);

test('mouse coordinates account for crop, device pixels and the lower-left origin', () => {
    assert.deepEqual(pointer({ x: 720, y: 500 }, 2, area), { x: 320, y: 180 });
    assert.deepEqual(pointer({ x: 80, y: 140 }, 2, area), { x: 0, y: 0 });
    assert.equal(visibleArea(rect, 0, 0), null);
});

test('movement normalizes diagonals, caps slow ticks, clamps to the image and resets', () => {
    const start = { x: 320, y: 180 };
    const move = (codes, dt) => advance(start, new Set(codes), dt, area);
    const straight = move([87], 0.04);
    const diagonal = move([87, 39], 0.04);
    assert.ok(straight.y > 180 && diagonal.x > 320 && diagonal.y > 180);
    assert.ok(Math.abs(Math.hypot(diagonal.x - 320, diagonal.y - 180) - (straight.y - 180)) < 0.001);
    assert.deepEqual(move([87, 83], 0.05), start);
    assert.deepEqual(move([87], 5), move([38], 0.05));
    assert.deepEqual(advance({ x: 0, y: 0 }, new Set([32]), 0.01, area), start);
    const edge = advance({ x: 0, y: 999 }, new Set(), 0, area);
    assert.ok(edge.x > 0 && edge.y < 360);
});

test('WebGL paint restores the original scissor, mask and clear color even on error', () => {
    const state = { scissor: [2,3,4,5], color: [0,0,1,1], mask: [true,false,true,true], enabled: false };
    const before = structuredClone(state);
    const gl = {
        drawingBufferWidth: 800, drawingBufferHeight: 450,
        SCISSOR_BOX: 'scissor', COLOR_CLEAR_VALUE: 'color', COLOR_WRITEMASK: 'mask',
        getParameter: key => state[key], isEnabled: () => state.enabled,
        enable: () => { state.enabled = true; }, disable: () => { state.enabled = false; },
        scissor: (...v) => { state.scissor = v; }, clearColor: (...v) => { state.color = v; },
        colorMask: (...v) => { state.mask = v; }, clear: () => { throw new Error('lost'); },
    };
    assert.throws(() => paintPilot(gl, area, { x: 320, y: 180 }), /lost/);
    assert.deepEqual(state, before);
});

test('duplicate toggles keep one temporary node and remove every listener on disable', () => {
    const listeners = new Map();
    const events = {
        on: (key, fn) => { assert.ok(!listeners.has(key)); listeners.set(key, fn); },
        off: (key, fn) => { assert.equal(listeners.get(key), fn); listeners.delete(key); },
    };
    let children = 0;
    const cc = {
        Node: class { destroy() { children--; } },
        director: { ...events, getScene: () => ({ addChild: () => { children++; } }), root: { device: { gl: {} } } },
        Director: { EVENT_AFTER_RENDER: 'render', EVENT_BEFORE_UPDATE: 'update' },
        input: events, Input: { EventType: { KEY_DOWN: 'kd', KEY_UP: 'ku', MOUSE_DOWN: 'md', MOUSE_MOVE: 'mm', MOUSE_UP: 'mu' } },
    };
    setPilotDemo(cc, true);
    setPilotDemo(cc, true);
    assert.equal(children, 1);
    assert.equal(listeners.size, 7);
    setPilotDemo(cc, false);
    setPilotDemo(cc, false);
    assert.equal(children, 0);
    assert.equal(listeners.size, 0);
});
