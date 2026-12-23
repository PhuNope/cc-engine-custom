import assert from 'node:assert/strict';
import test from 'node:test';
import { pickRenderer, nextSelection, createBoundsResolver } from './picking.mjs';

test('picking converts CSS to camera pixels and keeps the closest drawn owner in the clip range', () => {
    const rect = { left: 50, top: 20, width: 480, height: 760 };
    const event = { clientX: 410, clientY: 210 };
    const calls = [];
    const camera = {
        width: 960, height: 1520, nearClip: 1, farClip: 1000,
        screenPointToRay(ray, x, y) {
            assert.deepEqual([x, y], [720, 1140]);
            return ray;
        },
    };
    const geometry = {
        Ray: class {}, ERaycastMode: { CLOSEST: 1 },
        intersect: { rayModel(ray, model, options) {
            calls.push([model.distance, options.distance]);
            return model.distance;
        } },
    };
    const renderer = (name, distance, enabledInHierarchy = true) =>
        ({ node: { name }, model: { distance }, enabledInHierarchy });
    const near = renderer('near', 8);
    const owners = [renderer('culled', 1), renderer('hidden', 2, false), renderer('miss', 0),
        renderer('beyond', 1100), renderer('far', 24), near, renderer('behind', 15)];
    const pick = point => pickRenderer({ geometry }, camera, owners,
        ['hidden', 'miss', 'beyond', 'far', 'near', 'behind'], rect, point);
    assert.equal(pick(event), near);
    assert.equal(pick({ clientX: 530, clientY: 210 }), null);
    assert.deepEqual(calls, [[0, 999], [1100, 999], [24, 999], [8, 24], [15, 8]]);
});

test('Shift toggles owners independently of shared geometry and leaves existing selection intact on a miss', () => {
    const mesh = {}, sharedMaterial = {};
    const left = { mesh, sharedMaterial }, right = { mesh, sharedMaterial };
    const single = nextSelection(new Set(), left, false);
    const both = nextSelection(single, right, true);
    assert.deepEqual([...single], [left]);
    assert.equal(both.size, 2);
    assert.equal(nextSelection(both, null, true), both);
    const remaining = nextSelection(both, left, true);
    assert.equal(remaining.size, 1);
    assert.ok(remaining.has(right));
    assert.equal(nextSelection(remaining, right, true).size, 0);
    assert.equal(nextSelection(both, null, false).size, 0);
    assert.equal(nextSelection(both, left, false).size, 1);
    assert.equal(nextSelection(single, left, false), single);
});

test('combined bounds use scaled, off-center geometry and the requested layout for all selected owners', () => {
    const owner = (x, y, z, shift, width) => ({
        node: { worldPosition: { x, y, z } },
        model: { worldBounds: { center: { x: x + shift, y, z }, halfExtents: { x: width, y: 2, z: 1 } } },
    });
    const owners = [owner(-7, 0, 1, 1, 2), owner(0, 0, 5, 0, 4), owner(50, 0, 0, 0, 3)];
    const resolve = createBoundsResolver(owners);
    const layout = owners.map(r => ({ ...r.node.worldPosition }));
    assert.deepEqual(resolve(layout, [0, 1]), {
        center: { x: -2, y: 0, z: 3 }, halfExtents: { x: 6, y: 2, z: 3 },
    });
    // New input can precede the renderer. The last frame's bounds cannot supply the target center.
    layout[0] = { x: -25, y: 10, z: 1 };
    owners[0].model.worldBounds.center.x = 99;
    assert.deepEqual(resolve(layout, [1, 0]), {
        center: { x: -11, y: 5, z: 3 }, halfExtents: { x: 15, y: 7, z: 3 },
    });
    assert.equal(resolve(layout, []), undefined);
});
