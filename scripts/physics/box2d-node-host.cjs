'use strict';
// Node-only test transport. Keep this outside the game's feature graph.
const path = require('node:path');
const { isMainThread } = require('node:worker_threads');
const assert = require('node:assert/strict');

const Op = Object.freeze({
    abi: 0, createWorld: 1, destroyWorld: 2, step: 3, createBody: 4,
    createCircle: 5, createBox: 6, destroyBody: 7, destroyShape: 8,
    setVelocity: 9, readBodies: 10, setGravity: 11, setAllowSleep: 12, setTransform: 13, setBodyProperty: 14, readBodyProperties: 15, applyBodyAction: 16, queryBodyVector: 17, setBodyType: 18, createConfiguredShape: 19, readShapeMaterial: 20, setShapeFilter: 21, readShapeFilter: 22, createSensorShape: 23, enableStepEvents: 24, readStepEvents: 25, readStepManifolds: 26, queryShapes: 27, createDistanceJoint: 28, destroyJoint: 29, setDistanceJointLength: 30, readDistanceJoint: 31, createRopeJoint: 32, createSpringJoint: 33, setSpringTuning: 34, readSpringTuning: 35, createRevoluteJoint: 36, setRevoluteSettings: 37, readRevoluteState: 38, createPrismaticJoint: 39, setPrismaticSettings: 40, readPrismaticState: 41, createWeldJoint: 42, setWeldTuning: 43, readWeldTuning: 44, createWheelJoint: 45, setWheelSettings: 46, readWheelState: 47, createMouseJoint: 48, setMouseSettings: 49, readMouseState: 50, createRelativeJoint: 51, setRelativeSettings: 52, readRelativeState: 53,
});

function words(h) {
    const result = [h.worldHi, h.worldLo, h.slot, h.generation];
    assert.ok(result.every(n => Number.isInteger(n) && n >= 0 && n <= 0xffffffff), 'Invalid native handle words');
    return result;
}
function handle(value) {
    const [worldHi, worldLo, slot, generation] = value;
    return { worldHi, worldLo, slot, generation };
}
function unpack(result, project = x => x) {
    const [status, value] = result;
    return status === 0 ? { status, value: project(value) } : { status };
}

function loadBox2DNodeHost(addonPath) {
    assert.ok(isMainThread, 'Box2D test host requires the Node main thread');
    assert.ok(typeof addonPath === 'string' && path.isAbsolute(addonPath), 'Explicit absolute addon path required');
    const { invoke } = require(addonPath);
    const call = (op, ...args) => invoke(op, ...args);
    return Object.freeze({
        abiVersion: () => call(Op.abi),
        createWorld: (gravity, capacity) => unpack(call(Op.createWorld, gravity.x, gravity.y, capacity)),
        destroyWorld: world => call(Op.destroyWorld, world),
        step: (world, dt, substeps) => call(Op.step, world, dt, substeps),
        createBody: (world, type, position, angle) => unpack(call(Op.createBody, world, type, position.x, position.y, angle), handle),
        createCircle: (world, body, radius, density) => unpack(call(Op.createCircle, world, ...words(body), radius, density), handle),
        createBox: (world, body, x, y, density) => unpack(call(Op.createBox, world, ...words(body), x, y, density), handle),
        destroyBody: (world, body) => call(Op.destroyBody, world, ...words(body)),
        destroyShape: (world, shape) => call(Op.destroyShape, world, ...words(shape)),
        setVelocity: (world, body, velocity) => call(Op.setVelocity, world, ...words(body), velocity.x, velocity.y),
        setGravity: (world, gravity) => call(Op.setGravity, world, gravity.x, gravity.y),
        setAllowSleep: (world, enabled) => call(Op.setAllowSleep, world, enabled ? 1 : 0),
        setTransform: (world, body, p, angle) => call(Op.setTransform, world, ...words(body), p.x, p.y, angle),
        setBodyProperty: (world, body, property, value) => call(Op.setBodyProperty, world, ...words(body), property, value),
        readBodyProperties: (world, body) => unpack(call(Op.readBodyProperties, world, ...words(body))),
        applyBodyAction: (world, body, action, value, point, wake) => call(Op.applyBodyAction, world,
            ...words(body), action, value.x, value.y, point.x, point.y, wake ? 1 : 0),
        queryBodyVector: (world, body, query, input) => unpack(call(Op.queryBodyVector, world,
            ...words(body), query, input.x, input.y), v => ({ x: v[0], y: v[1] })),
        setBodyType: (world, body, type) => call(Op.setBodyType, world, ...words(body), type),
        createConfiguredShape: (world, body, desc) => unpack(call(Op.createConfiguredShape, world, ...words(body),
            desc.kind, desc.halfExtent.x, desc.halfExtent.y, desc.center.x, desc.center.y,
            desc.density, desc.friction, desc.restitution), handle),
        readShapeMaterial: (world, shape) => unpack(call(Op.readShapeMaterial, world, ...words(shape)),
            v => ({ density: v[0], friction: v[1], restitution: v[2] })),
        setShapeFilter: (world, shape, filter) => call(Op.setShapeFilter, world, ...words(shape), filter.categoryBits, filter.maskBits),
        readShapeFilter: (world, shape) => unpack(call(Op.readShapeFilter, world, ...words(shape)),
            v => ({ categoryBits: v[0], maskBits: v[1] })),
        createSensorShape: (world, body, desc) => unpack(call(Op.createSensorShape, world, ...words(body),
            desc.kind, desc.halfExtent.x, desc.halfExtent.y, desc.center.x, desc.center.y,
            desc.density, desc.friction, desc.restitution), handle),
        enableStepEvents: (world, capacity) => call(Op.enableStepEvents, world, capacity),
        readStepEvents: world => unpack(call(Op.readStepEvents, world), data => {
            assert.ok(data.length % 9 === 0 && data.length <= 4096 * 9);
            return Array.from({length: data.length / 9}, (_, i) => {
                const j = i * 9;
                return { kind: data[j], a: handle(data.slice(j + 1, j + 5)), b: handle(data.slice(j + 5, j + 9)) };
            });
        }),
        readStepManifolds: world => unpack(call(Op.readStepManifolds, world), data => {
            assert.ok(data.length % 9 === 0 && data.length <= 4096 * 9);
            return Array.from({length: data.length / 9}, (_, i) => data.slice(i * 9, i * 9 + 9));
        }),
        queryShapes: (world, kind, a, b, mask, capacity) => unpack(call(Op.queryShapes, world, kind, a.x, a.y, b.x, b.y, mask, capacity), data => {
            assert.ok(data.length % 9 === 0 && data.length <= capacity * 9);
            return Array.from({length: data.length / 9}, (_, i) => {
                const j = i * 9;
                return { shape: handle(data.slice(j, j + 4)), point: {x:data[j+4],y:data[j+5]},
                    normal: {x:data[j+6],y:data[j+7]}, fraction:data[j+8] };
            });
        }),
        createDistanceJoint: (world, a, b, desc) => unpack(call(Op.createDistanceJoint, world, ...words(a), ...words(b),
            desc.localAnchorA.x, desc.localAnchorA.y, desc.localAnchorB.x, desc.localAnchorB.y,
            desc.length, desc.collideConnected ? 1 : 0), handle),
        createRopeJoint: (world, a, b, desc) => unpack(call(Op.createRopeJoint, world, ...words(a), ...words(b),
            desc.localAnchorA.x, desc.localAnchorA.y, desc.localAnchorB.x, desc.localAnchorB.y,
            desc.length, desc.collideConnected ? 1 : 0), handle),
        createSpringJoint: (world, a, b, desc) => unpack(call(Op.createSpringJoint, world, ...words(a), ...words(b),
            desc.localAnchorA.x, desc.localAnchorA.y, desc.localAnchorB.x, desc.localAnchorB.y,
            desc.length, desc.collideConnected ? 1 : 0, desc.frequency, desc.dampingRatio), handle),
        setSpringTuning: (world, joint, tuning) => call(Op.setSpringTuning, world, ...words(joint), tuning.frequency, tuning.dampingRatio),
        readSpringTuning: (world, joint) => unpack(call(Op.readSpringTuning, world, ...words(joint)),
            v => ({frequency:v[0], dampingRatio:v[1]})),
        createRevoluteJoint: (world, a, b, d) => unpack(call(Op.createRevoluteJoint, world, ...words(a), ...words(b),
            d.localAnchorA.x, d.localAnchorA.y, d.localAnchorB.x, d.localAnchorB.y, d.collideConnected ? 1 : 0,
            d.enableLimit ? 1 : 0, d.lowerAngle, d.upperAngle, d.enableMotor ? 1 : 0, d.motorSpeed, d.maxMotorTorque), handle),
        setRevoluteSettings: (world, joint, s) => call(Op.setRevoluteSettings, world, ...words(joint),
            s.enableLimit ? 1 : 0, s.lowerAngle, s.upperAngle, s.enableMotor ? 1 : 0, s.motorSpeed, s.maxMotorTorque),
        readRevoluteState: (world, joint) => unpack(call(Op.readRevoluteState, world, ...words(joint)), v => {
            assert.equal(v.length,9);
            assert.ok((v[0]===0||v[0]===1)&&(v[3]===0||v[3]===1));
            return {enableLimit:v[0]===1,lowerAngle:v[1],upperAngle:v[2],enableMotor:v[3]===1,
                motorSpeed:v[4],maxMotorTorque:v[5],currentAngle:v[6],currentSpeed:v[7],currentMotorTorque:v[8]};
        }),
        createPrismaticJoint: (world, a, b, d) => unpack(call(Op.createPrismaticJoint, world, ...words(a), ...words(b),
            d.localAnchorA.x, d.localAnchorA.y, d.localAnchorB.x, d.localAnchorB.y, d.localAxisAngle, d.collideConnected ? 1 : 0,
            d.enableLimit ? 1 : 0, d.lowerTranslation, d.upperTranslation, d.enableMotor ? 1 : 0, d.motorSpeed, d.maxMotorForce), handle),
        setPrismaticSettings: (world, joint, s) => call(Op.setPrismaticSettings, world, ...words(joint),
            s.enableLimit ? 1 : 0, s.lowerTranslation, s.upperTranslation, s.enableMotor ? 1 : 0, s.motorSpeed, s.maxMotorForce),
        readPrismaticState: (world, joint) => unpack(call(Op.readPrismaticState, world, ...words(joint)), v => {
            assert.equal(v.length,9);
            assert.ok((v[0]===0||v[0]===1)&&(v[3]===0||v[3]===1));
            return {enableLimit:v[0]===1,lowerTranslation:v[1],upperTranslation:v[2],enableMotor:v[3]===1,
                motorSpeed:v[4],maxMotorForce:v[5],currentTranslation:v[6],currentSpeed:v[7],currentMotorForce:v[8]};
        }),
        createWeldJoint: (world, a, b, d) => unpack(call(Op.createWeldJoint, world, ...words(a), ...words(b),
            d.localAnchorA.x, d.localAnchorA.y, d.localAnchorB.x, d.localAnchorB.y, d.collideConnected ? 1 : 0,
            d.linearFrequency, d.linearDampingRatio, d.angularFrequency, d.angularDampingRatio), handle),
        setWeldTuning: (world, joint, t) => call(Op.setWeldTuning, world, ...words(joint),
            t.linearFrequency, t.linearDampingRatio, t.angularFrequency, t.angularDampingRatio),
        readWeldTuning: (world, joint) => unpack(call(Op.readWeldTuning, world, ...words(joint)), v => {
            assert.equal(v.length,4);
            return {linearFrequency:v[0],linearDampingRatio:v[1],angularFrequency:v[2],angularDampingRatio:v[3]};
        }),
        createWheelJoint: (world, a, b, d) => unpack(call(Op.createWheelJoint, world, ...words(a), ...words(b),
            d.localAnchorA.x, d.localAnchorA.y, d.localAnchorB.x, d.localAnchorB.y, d.localAxisAngle, d.collideConnected ? 1 : 0,
            d.frequency, d.dampingRatio, d.enableLimit ? 1 : 0, d.lowerTranslation, d.upperTranslation,
            d.enableMotor ? 1 : 0, d.motorSpeed, d.maxMotorTorque), handle),
        setWheelSettings: (world, joint, s) => call(Op.setWheelSettings, world, ...words(joint),
            s.frequency, s.dampingRatio, s.enableLimit ? 1 : 0, s.lowerTranslation, s.upperTranslation,
            s.enableMotor ? 1 : 0, s.motorSpeed, s.maxMotorTorque),
        readWheelState: (world, joint) => unpack(call(Op.readWheelState, world, ...words(joint)), v => {
            assert.equal(v.length,11);
            for(const i of [2,5,8]) assert.ok(v[i]===0||v[i]===1);
            return {frequency:v[0],dampingRatio:v[1],enableLimit:v[2]===1,lowerTranslation:v[3],upperTranslation:v[4],
                enableMotor:v[5]===1,motorSpeed:v[6],maxMotorTorque:v[7],springEnabled:v[8]===1,
                currentAngularSpeed:v[9],currentMotorTorque:v[10]};
        }),
        createMouseJoint: (world, a, b, d) => unpack(call(Op.createMouseJoint, world, ...words(a), ...words(b),
            d.target.x, d.target.y, d.frequency, d.dampingRatio, d.maxForce, d.collideConnected ? 1 : 0), handle),
        setMouseSettings: (world, joint, s) => call(Op.setMouseSettings, world, ...words(joint),
            s.target.x, s.target.y, s.frequency, s.dampingRatio, s.maxForce),
        readMouseState: (world, joint) => unpack(call(Op.readMouseState, world, ...words(joint)), v => {
            assert.equal(v.length,9);
            return {target:{x:v[0],y:v[1]},frequency:v[2],dampingRatio:v[3],maxForce:v[4],
                localGrabPoint:{x:v[5],y:v[6]},currentForce:{x:v[7],y:v[8]}};
        }),
        createRelativeJoint: (world, a, b, d) => unpack(call(Op.createRelativeJoint, world, ...words(a), ...words(b),
            d.linearOffset.x, d.linearOffset.y, d.angularOffset, d.maxForce, d.maxTorque, d.correctionFactor,
            d.collideConnected ? 1 : 0), handle),
        setRelativeSettings: (world, joint, s) => call(Op.setRelativeSettings, world, ...words(joint),
            s.linearOffset.x, s.linearOffset.y, s.angularOffset, s.maxForce, s.maxTorque, s.correctionFactor),
        readRelativeState: (world, joint) => unpack(call(Op.readRelativeState, world, ...words(joint)), v => {
            assert.equal(v.length,12);
            return {linearOffset:{x:v[0],y:v[1]},angularOffset:v[2],maxForce:v[3],maxTorque:v[4],correctionFactor:v[5],
                currentLinearOffset:{x:v[6],y:v[7]},currentAngularOffset:v[8],currentForce:{x:v[9],y:v[10]},currentTorque:v[11]};
        }),
        destroyJoint: (world, joint) => call(Op.destroyJoint, world, ...words(joint)),
        setDistanceJointLength: (world, joint, length) => call(Op.setDistanceJointLength, world, ...words(joint), length),
        readDistanceJoint: (world, joint) => unpack(call(Op.readDistanceJoint, world, ...words(joint)),
            v => ({ restLength: v[0], currentLength: v[1] })),
        readBodies: (world, bodies) => {
            assert.ok(Array.isArray(bodies) && bodies.length <= 65536, 'Invalid native read batch');
            const packed = new Uint32Array(bodies.length * 4);
            for (let i = 0; i < bodies.length; i++) packed.set(words(bodies[i]), i * 4);
            return unpack(call(Op.readBodies, world, packed), data => {
                assert.equal(data.length, bodies.length * 6);
                return bodies.map((_, i) => {
                    const j = i * 6;
                    return { position: { x: data[j], y: data[j + 1] },
                        velocity: { x: data[j + 2], y: data[j + 3] }, cosine: data[j + 4], sine: data[j + 5] };
                });
            });
        },
    });
}
module.exports = { loadBox2DNodeHost };
