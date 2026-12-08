'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { stripTypeScriptTypes } = require('node:module');
const url = source => 'data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source, { mode: 'transform' })).toString('base64');
const lifecycle = url(fs.readFileSync(path.join(__dirname, '../../cocos/physics-shared/world-lifecycle.ts'), 'utf8'));
const runtime = import(url(fs.readFileSync(path.join(__dirname, '../../cocos/physics-2d/box2d-v3/host-world.ts'), 'utf8')
    .replace("'../../physics-shared/world-lifecycle'", JSON.stringify(lifecycle))));

function fixture() {
    const calls = [];
    let next = 0;
    const context = {};
    const handle = () => ({ status: 0, value: { worldHi: 0xfedcba98, worldLo: 0x87654321, slot: next++, generation: 1 } });
    const host = {
        abiVersion: () => 1,
        createWorld: (gravity, capacity) => { calls.push(['world', gravity, capacity]); return { status: 0, value: context }; },
        destroyWorld: world => { assert.equal(world, context); calls.push(['close']); },
        createBody: (world, ...args) => { assert.equal(world, context); calls.push(['body', ...args]); return handle(); },
        createCircle: (_, ...args) => { calls.push(['circle', ...args]); return handle(); },
        createBox: (_, ...args) => { calls.push(['box', ...args]); return handle(); },
        destroyBody: (_, native) => { calls.push(['destroyBody', native.slot]); return 0; },
        destroyShape: (_, native) => { calls.push(['destroyShape', native.slot]); return 0; },
        setVelocity: (_, native, velocity) => { calls.push(['velocity', native.slot, velocity]); return 0; },
        step: (_, dt, substeps) => { calls.push(['step', dt, substeps]); return 0; },
        readBodies: (_, handles) => { calls.push(['read', handles.map(h => h.slot)]); return { status: 0, value: handles.map(h => ({
            position: { x: h.slot, y: 2 }, velocity: { x: 1, y: -1 }, cosine: 0, sine: 1,
        })) }; },
    };
    return { host, calls, config: { gravity: { x: 0, y: -320 }, unitsPerMeter: 32, capacity: 8, solverSubsteps: 4 } };
}

test('ABI and settings fail before native world allocation', async () => {
    const { Box2DHostWorld } = await runtime;
    const { host, config, calls } = fixture();
    assert.throws(() => new Box2DHostWorld({ ...host, abiVersion: () => 2 }, config), /ABI/);
    assert.throws(() => new Box2DHostWorld(host, { ...config, unitsPerMeter: 0 }), /unitsPerMeter/);
    assert.throws(() => new Box2DHostWorld(host, { ...config, solverSubsteps: 17 }), /substeps/);
    assert.deepEqual(calls, []);
});

test('unit conversion, exact uint64 cookie words, one tick and batched readback', async () => {
    const { Box2DHostWorld } = await runtime;
    const { host, config, calls } = fixture();
    const world = new Box2DHostWorld(host, config);
    const body = world.createBody('dynamic', { x: 64, y: 96 }, 0);
    const circle = world.createCircle(body, 16, 2);
    const second = world.createBody('kinematic', { x: 0, y: 0 }, 0);
    world.createBox(second, 32, 64, 1);
    world.setVelocity(body, { x: 32, y: -64 });
    world.stepFixed(1 / 60);
    const states = world.readBodies([second, body]);
    assert.deepEqual(calls[0], ['world', { x: 0, y: -10 }, 8]);
    assert.deepEqual(calls[1], ['body', 2, { x: 2, y: 3 }, 0]);
    assert.deepEqual(calls[2], ['circle', { worldHi: 0xfedcba98, worldLo: 0x87654321, slot: 0, generation: 1 }, 0.5, 2]);
    assert.deepEqual(calls[4].slice(2), [1, 2, 1]);
    assert.deepEqual(calls[5], ['velocity', 0, { x: 1, y: -2 }]);
    assert.deepEqual(calls[6], ['step', Math.fround(1 / 60), 4]);
    assert.deepEqual(calls[7], ['read', [2, 0]]);
    assert.deepEqual(states[0], { position: { x: 64, y: 64 }, velocity: { x: 32, y: -32 }, angle: Math.PI / 2 });
    assert.ok(Object.isFrozen(states) && Object.isFrozen(states[0].position));
    world.destroyShape(circle);
    world.destroyBody(body);
    world.close();
    world.close();
    assert.deepEqual(calls.slice(-5), [['destroyShape', 1], ['destroyBody', 0], ['destroyShape', 3], ['destroyBody', 2], ['close']]);
});

test('rejects foreign, copied, stale, wrong-kind and dependent handles before host call', async () => {
    const { Box2DHostWorld } = await runtime;
    const a = fixture(), b = fixture(), world = new Box2DHostWorld(a.host, a.config), other = new Box2DHostWorld(b.host, b.config);
    const body = world.createBody('static', { x: 0, y: 0 }, 0);
    const shape = world.createCircle(body, 16, 1);
    const foreign = other.createBody('dynamic', { x: 0, y: 0 }, 0);
    const count = a.calls.length;
    assert.throws(() => world.destroyBody(body), /owns shapes/);
    assert.throws(() => world.destroyShape(body), /shape handle/);
    assert.throws(() => world.readBodies([body, shape]), /body handle/);
    assert.throws(() => world.readBodies([body, foreign]), /foreign/);
    assert.throws(() => world.setVelocity({ ...body }, { x: 0, y: 0 }), /foreign/);
    assert.throws(() => world.createCircle(body, NaN, 1), /radius/);
    assert.equal(a.calls.length, count);
    world.destroyShape(shape);
    assert.throws(() => world.destroyShape(shape), /Stale/);
    world.close();
    other.close();
});

test('native failure faults the world, structured status and cleanup retained', async () => {
    const { Box2DHostWorld, Box2DHostError } = await runtime;
    const { host, config, calls } = fixture();
    host.step = () => 5;
    const world = new Box2DHostWorld(host, config);
    world.createBody('dynamic', { x: 0, y: 0 }, 0);
    assert.throws(() => world.stepFixed(0.02), error => error instanceof Box2DHostError && error.status === 5);
    assert.throws(() => world.readBodies([]), /faulted/);
    world.close();
    assert.deepEqual(calls.slice(-2), [['destroyBody', 0], ['close']]);
});

test('malformed readback faults without exposing a partial result', async () => {
    const { Box2DHostWorld } = await runtime;
    const { host, config } = fixture();
    host.readBodies = () => ({ status: 0, value: [{ position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 }, cosine: 2, sine: 0 }] });
    const world = new Box2DHostWorld(host, config);
    const body = world.createBody('dynamic', { x: 0, y: 0 }, 0);
    assert.throws(() => world.readBodies([body]), /rotation/);
    assert.throws(() => world.stepFixed(0.02), /faulted/);
    world.close();
});

test('rejects mismatched native world cookie and closes remaining native world', async () => {
    const { Box2DHostWorld } = await runtime;
    const { host, config, calls } = fixture();
    host.createCircle = () => ({ status: 0, value: { worldHi: 1, worldLo: 2, slot: 1, generation: 1 } });
    const world = new Box2DHostWorld(host, config);
    const body = world.createBody('static', { x: 0, y: 0 }, 0);
    assert.throws(() => world.createCircle(body, 16, 1), /world cookie/);
    assert.throws(() => world.stepFixed(0.02), /faulted/);
    world.close();
    assert.deepEqual(calls.at(-1), ['close']);
});

test('physics contracts and adapter APIs do not include a solver version in their names', () => {
    const root = path.join(__dirname, '../../cocos/physics-2d');
    const folder = path.join(root, 'box2d-v3');
    const files = fs.readdirSync(folder).filter(name => name.endsWith('.ts')).map(name => path.join(folder, name));
    files.push(path.join(root, 'framework/index.ts'), path.join(root, 'spec/physics2d-host.ts'));
    for (const file of files) {
        assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /\b\w*Box2DV\d+\w*\b/, file);
    }
    const contract = fs.readFileSync(path.join(root, 'spec/physics2d-host.ts'), 'utf8');
    for (const name of ['Physics2DWheelState','Physics2DWheelSettings','Physics2DWheelJointDesc','Physics2DHost']) {
        assert.ok(contract.includes('export interface ' + name), 'Missing shared contract: ' + name);
    }
    const framework = fs.readFileSync(path.join(root, 'framework/index.ts'), 'utf8');
    assert.match(framework, /export type \{ Physics2DWheelJointDesc, Physics2DWheelSettings, Physics2DWheelState \} from '\.\.\/spec\/physics2d-host';/);
});
