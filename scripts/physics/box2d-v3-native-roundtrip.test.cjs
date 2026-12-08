'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { stripTypeScriptTypes } = require('node:module');
const { loadBox2DNodeHost } = require('./box2d-node-host.cjs');

const url = source => 'data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source, { mode: 'transform' })).toString('base64');
const lifecycle = url(fs.readFileSync(path.join(__dirname, '../../cocos/physics-shared/world-lifecycle.ts'), 'utf8'));
const runtime = import(url(fs.readFileSync(path.join(__dirname, '../../cocos/physics-2d/box2d-v3/host-world.ts'), 'utf8')
    .replace("'../../physics-shared/world-lifecycle'", JSON.stringify(lifecycle))));
const host = loadBox2DNodeHost(process.env.COCOS_BOX2D_NODE_ADDON);
const config = { gravity: { x: 0, y: -320 }, unitsPerMeter: 32, capacity: 16, solverSubsteps: 4 };
const near = (actual, expected, tolerance) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    'Expected ' + actual + ' near ' + expected);

test('real TypeScript host world: gravity, collision, rotation and batch game-unit readback', async () => {
    const { Box2DHostWorld } = await runtime;
    const world = new Box2DHostWorld(host, config);
    try {
        const floor = world.createBody('static', { x: 0, y: -32 }, 0);
        world.createBox(floor, 320, 32, 1);
        const body = world.createBody('dynamic', { x: 0, y: 128 }, 0);
        const circle = world.createCircle(body, 16, 1);
        world.setVelocity(body, { x: 0, y: -32 });
        const initial = world.readBodies([floor, body]);
        near(initial[1].position.y, 128, 0.01);
        near(initial[1].velocity.y, -32, 0.01);
        for (let i = 0; i < 180; i++) {
            world.stepFixed(1 / 60);
            if (i === 29) assert.ok(world.readBodies([body])[0].position.y < 112);
        }
        const [settled, ground] = world.readBodies([body, floor]);
        near(settled.position.y, 16, 4.8);
        near(settled.velocity.y, 0, 4.8);
        near(settled.angle, 0, 0.01);
        near(ground.position.y, -32, 0.01);
        near(initial[1].position.y, 128, 0.01);
        console.log('real TS -> Box2D -> TS: y=' + settled.position.y + ', vy=' + settled.velocity.y);
        assert.throws(() => world.destroyBody(body), /owns shapes/);
        world.destroyShape(circle);
        world.destroyBody(body);
        assert.throws(() => world.readBodies([body]), /Stale/);
        const replacement = world.createBody('dynamic', { x: 0, y: 64 }, 0);
        near(world.readBodies([replacement])[0].position.y, 64, 0.01);
    } finally {
        world.close();
    }
    world.close();
    assert.throws(() => world.stepFixed(1 / 60), /closed/);
});

test('real native worlds remain isolated; kinematic transform and explicit teardown', async () => {
    const { Box2DHostWorld } = await runtime;
    const a = new Box2DHostWorld(host, { ...config, gravity: { x: 0, y: 0 } });
    const b = new Box2DHostWorld(host, { ...config, gravity: { x: 0, y: 0 } });
    try {
        const first = a.createBody('kinematic', { x: 0, y: 0 }, Math.PI / 4);
        a.createBox(first, 16, 16, 1);
        const second = b.createBody('kinematic', { x: 0, y: 0 }, 0);
        b.createCircle(second, 16, 1);
        a.setVelocity(first, { x: 32, y: 0 });
        assert.throws(() => a.readBodies([second]), /foreign/);
        for (let i = 0; i < 60; i++) a.stepFixed(1 / 60);
        const state = a.readBodies([first])[0];
        near(state.position.x, 32, 0.5);
        near(state.angle, Math.PI / 4, 0.01);
        near(b.readBodies([second])[0].position.x, 0, 0.01);
        a.close();
        b.stepFixed(1 / 60);
        near(b.readBodies([second])[0].position.x, 0, 0.01);
    } finally {
        a.close();
        b.close();
    }
});

test('raw native host marshaling preserves statuses and rejects stale/wrong-world handles', () => {
    assert.equal(host.abiVersion(), 1);
    assert.equal(host.createWorld({ x: 0, y: 0 }, 0).status, 1);
    const a = host.createWorld({ x: 0, y: 0 }, 2).value;
    const b = host.createWorld({ x: 0, y: 0 }, 2).value;
    try {
        const body = host.createBody(a, 2, { x: 0, y: 0 }, 0).value;
        const shape = host.createCircle(a, body, 0.5, 1).value;
        assert.equal(host.destroyBody(a, body), 4);
        assert.equal(host.destroyBody(b, body), 2);
        assert.deepEqual(host.readBodies(a, [body, shape]), { status: 2 });
        assert.equal(host.createBody(a, 2, { x: 0, y: 0 }, 0).status, 3);
        assert.equal(host.destroyShape(a, shape), 0);
        assert.equal(host.destroyBody(a, body), 0);
        const next = host.createBody(a, 2, { x: 0, y: 0 }, 0).value;
        assert.equal(next.slot, body.slot);
        assert.equal(next.generation, body.generation + 1);
        assert.deepEqual(host.readBodies(a, [body]), { status: 2 });
        assert.equal(host.readBodies(a, [next]).status, 0);
        assert.throws(() => host.step({}, 1 / 60, 4));
    } finally {
        host.destroyWorld(a);
        host.destroyWorld(b);
    }
    host.destroyWorld(a);
    assert.throws(() => host.step(a, 1 / 60, 4), /closed/);
});

test('real scene controls: gravity, sleep, teleport and rotation', async () => {
    const { Box2DHostWorld } = await runtime;
    const world = new Box2DHostWorld(host, { ...config, gravity: { x: 0, y: 0 } });
    try {
        assert.equal(world.supportsSceneControls, true);
        const body = world.createBody('dynamic', { x: 0, y: 0 }, 0);
        world.createCircle(body, 16, 1);
        world.setAllowSleep(false);
        world.setTransform(body, { x: 64, y: 128 }, Math.PI / 3);
        const before = world.readBodies([body])[0];
        near(before.position.x, 64, .01);
        near(before.position.y, 128, .01);
        near(before.angle, Math.PI / 3, .01);
        world.setGravity({ x: 0, y: -320 });
        for (let i = 0; i < 30; i++) world.stepFixed(1 / 60);
        const after = world.readBodies([body])[0];
        assert.ok(after.position.y < 120 && after.velocity.y < 0);
        near(after.position.x, 64, .01);
        assert.throws(() => world.setTransform({ ...body }, { x: 0, y: 0 }, 0), /foreign/);
        world.setAllowSleep(true);
    } finally { world.close(); }
});

require('./box2d-v3-world-roundtrip.cjs').registerWorldTests(async () => host);

if (process.env.COCOS_PHYSICS_COMPONENT_INTEGRATION === '1') {
    require('./component-integration/component-roundtrip.cjs').registerComponentIntegrationTests(async () => host);
}
