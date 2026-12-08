'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { stripTypeScriptTypes } = require('node:module');
const url = source => 'data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source, { mode: 'transform' })).toString('base64');
const lifecycle = url(fs.readFileSync(path.join(__dirname, '../../cocos/physics-shared/world-lifecycle.ts'), 'utf8'));
const runtime = import(url(fs.readFileSync(path.join(__dirname, '../../cocos/physics-2d/box2d-v3/host-world.ts'), 'utf8')
    .replace("'../../physics-shared/world-lifecycle'", JSON.stringify(lifecycle))));
const binding = import(url(fs.readFileSync(path.join(__dirname, '../../cocos/physics-2d/box2d-v3/wasm-host.ts'), 'utf8')));
const modulePath = process.env.COCOS_BOX2D_WASM_MODULE;
assert.ok(modulePath && path.isAbsolute(modulePath), 'Explicit WASM module path required');
const binary = fs.readFileSync(modulePath.replace(/\.mjs$/, '.wasm'));
const factory = import(pathToFileURL(modulePath).href).then(m => m.default);
async function fixture() {
    const [{ Box2DWasmHost }, createModule] = await Promise.all([binding, factory]);
    const module = await createModule({ wasmBinary: binary });
    return { module, host: new Box2DWasmHost(module), Box2DWasmHost };
}
const config = { gravity: { x: 0, y: -320 }, unitsPerMeter: 32, capacity: 16, solverSubsteps: 4 };
const near = (actual, expected, tolerance) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    'Expected ' + actual + ' near ' + expected);

test('real wasm32 world, gravity/collision, batch snapshot and teardown', async () => {
    const { host } = await fixture();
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
        for (let i = 0; i < 180; i++) {
            world.stepFixed(1 / 60);
            if (i === 29) assert.ok(world.readBodies([body])[0].position.y < 112);
        }
        const [settled, ground] = world.readBodies([body, floor]);
        near(settled.position.y, 16, 4.8);
        near(settled.velocity.y, 0, 4.8);
        near(ground.position.y, -32, 0.01);
        near(initial[1].position.y, 128, 0.01);
        assert.throws(() => world.destroyBody(body), /owns shapes/);
        world.destroyShape(circle);
        world.destroyBody(body);
        assert.throws(() => world.readBodies([body]), /Stale/);
        console.log('real wasm32: y=' + settled.position.y + ', vy=' + settled.velocity.y);
    } finally { world.close(); }
    world.close();
    assert.throws(() => world.stepFixed(1 / 60), /closed/);
});

test('native ABI statuses, foreign/closed context and scratch cleanup', async () => {
    const { host, module, Box2DWasmHost } = await fixture();
    assert.throws(() => new Box2DWasmHost(module), /already has a host/);
    const live = new Set();
    const malloc = module._malloc, free = module._free;
    module._malloc = bytes => { const ptr = malloc(bytes); if (ptr) live.add(ptr >>> 0); return ptr; };
    module._free = ptr => { assert.ok(live.delete(ptr >>> 0)); free(ptr); };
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
        assert.throws(() => host.destroyBody({}, body), /Foreign or closed/);
        assert.equal(host.destroyShape(a, shape), 0);
        assert.equal(host.destroyBody(a, body), 0);
        const replacement = host.createBody(a, 2, { x: 0, y: 0 }, 0).value;
        assert.equal(replacement.slot, body.slot);
        assert.equal(replacement.generation, body.generation + 1);
        assert.equal(host.readBodies(a, [body]).status, 2);
        assert.equal(host.readBodies(a, [replacement]).status, 0);
        assert.equal(live.size, 0);
    } finally { host.destroyWorld(a); host.destroyWorld(b); }
    host.destroyWorld(a);
    assert.throws(() => host.step(a, 1 / 60, 4), /closed/);
    assert.equal(live.size, 0);
});

test('real WASM memory growth and independent worlds', async () => {
    const { module, host } = await fixture();
    const { Box2DHostWorld } = await runtime;
    const zero = { ...config, gravity: { x: 0, y: 0 } };
    const a = new Box2DHostWorld(host, zero);
    const b = new Box2DHostWorld(host, zero);
    try {
        const first = a.createBody('kinematic', { x: 0, y: 0 }, Math.PI / 4);
        a.createBox(first, 16, 16, 1);
        const other = b.createBody('kinematic', { x: 0, y: 0 }, 0);
        b.createCircle(other, 16, 1);
        a.setVelocity(first, { x: 32, y: 0 });
        const previous = module.HEAPU8.buffer;
        const allocation = module._malloc(module.HEAPU8.byteLength);
        assert.ok(allocation);
        try { assert.notEqual(module.HEAPU8.buffer, previous); }
        finally { module._free(allocation); }
        for (let i = 0; i < 60; i++) a.stepFixed(1 / 60);
        const state = a.readBodies([first])[0];
        near(state.position.x, 32, 0.5);
        near(state.angle, Math.PI / 4, 0.01);
        near(b.readBodies([other])[0].position.x, 0, 0.01);
        a.close();
        b.stepFixed(1 / 60);
    } finally { a.close(); b.close(); }
});

test('real scene controls: gravity, sleep, teleport and rotation', async () => {
    const { Box2DHostWorld } = await runtime;
    const world = new Box2DHostWorld((await fixture()).host, { ...config, gravity: { x: 0, y: 0 } });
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

require('./box2d-v3-world-roundtrip.cjs').registerWorldTests(async () => (await fixture()).host);

if (process.env.COCOS_PHYSICS_COMPONENT_INTEGRATION === '1') {
    require('./component-integration/component-roundtrip.cjs').registerComponentIntegrationTests(async () => (await fixture()).host);
}
