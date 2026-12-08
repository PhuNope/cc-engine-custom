import { PhysicsSystem2D } from '../framework/physics-system';
import type { Physics2DBackendPlugin } from '../framework/physics-selector';
import { Box2DPhysicsWorld } from './physics-world';
import type { Physics2DWorldOptions } from './physics-world';
import type { Physics2DHost } from './host-world';
import { Box2DRigidBody } from './rigid-body';
import { Box2DBoxShape, Box2DCircleShape } from './collider';
import { Box2DDistanceJoint } from './distance-joint';
import { Box2DSpringJoint } from './spring-joint';
import { Box2DHingeJoint } from './hinge-joint';
import { Box2DSliderJoint } from './slider-joint';
import { Box2DFixedJoint } from './fixed-joint';
import { Box2DWheelJoint } from './wheel-joint';
import { Box2DMouseJoint } from './mouse-joint';
import { Box2DRelativeJoint } from './relative-joint';
import { subscribeMouseInput } from './mouse-input';
import type { Physics2DPointerSource } from '../spec/physics2d-pointer';
import { Vec2 } from '../../core';
import type { Physics2DJointResolver } from './joint';
import type { Joint2D } from '../framework/components/joints/joint-2d';
import { RigidBody2D } from '../framework/components/rigid-body-2d';
import type { Collider2D } from '../framework/components/colliders/collider-2d';
import type { Physics2DContactEmitter } from './contact-events';

/** Experimental opt-in world + rigid body plugin. Collider slots intentionally
 * remain absent until component lifecycle and shape settings are implemented. */
function createRigidBodyPlugin<W extends object> (host: Physics2DHost<W>,
    options: Physics2DWorldOptions, emitContact?: Physics2DContactEmitter): Physics2DBackendPlugin {
    if (typeof host.setBodyType !== 'function' || typeof host.setBodyProperty !== 'function'
        || typeof host.readBodyProperties !== 'function' || typeof host.applyBodyAction !== 'function'
        || typeof host.queryBodyVector !== 'function') {
        throw new Error('Box2D V3 rigid body host capabilities required');
    }
    const config = Object.freeze({ capacity: options.capacity, solverSubsteps: options.solverSubsteps });
    class World extends Box2DPhysicsWorld<W> {
        constructor () {
            super(host, config);
            if (emitContact) {
                try { this.enableComponentEvents(emitContact); }
                catch (error) { this.close(); throw error; }
            }
        }
    }
    class RigidBody extends Box2DRigidBody<W> {
        constructor () {
            const system = PhysicsSystem2D.instance;
            const world = system.physicsWorld;
            if (!(world instanceof World)) throw new Error('Box2D V3 rigid body requires its selected world');
            super(world, task => system._callAfterStep(world, task));
        }
    }
    return {
        apiVersion: 1,
        id: 'cocos.box2d-v3-rigidbody',
        version: '0.1.0',
        adapters: { PhysicsWorld: World, RigidBody },
        operations: { raycast: false, testPoint: false, testAABB: false, debugSnapshot: true, softBody: false, cloth: false, rigidDeformableCoupling: false },
    };
}

export function createBox2DRigidBodyPlugin<W extends object> (host: Physics2DHost<W>,
    options: Physics2DWorldOptions): Physics2DBackendPlugin {
    return createRigidBodyPlugin(host, options);
}

/** Experimental component backend with begin/end contact and sensor events.
 * Manifold and pre/post solve operations remain unsupported. */
export function createBox2DComponentPlugin<W extends object> (host: Physics2DHost<W>,
    options: Physics2DWorldOptions, pointerSource: Physics2DPointerSource = subscribeMouseInput): Physics2DBackendPlugin {
    if (typeof host.createConfiguredShape !== 'function' || typeof host.readShapeMaterial !== 'function'
        || typeof host.setShapeFilter !== 'function' || typeof host.readShapeFilter !== 'function'
        || typeof host.createSensorShape !== 'function' || typeof host.enableStepEvents !== 'function'
        || typeof host.readStepEvents !== 'function') {
        throw new Error('Box2D V3 configured shape, filter and event capabilities required');
    }
    const base = createRigidBodyPlugin(host, options, (type, a, b, contact) => {
        PhysicsSystem2D.instance.emit(type, a, b, contact);
    });
    const selected = (): Box2DPhysicsWorld<W> => {
        const world = PhysicsSystem2D.instance.physicsWorld;
        if (!(world instanceof base.adapters.PhysicsWorld)) throw new Error('Box2D V3 collider requires its selected world');
        return world as Box2DPhysicsWorld<W>;
    };
    const resolve = (collider: Collider2D): Box2DRigidBody<W> | null | undefined => {
        const body = collider.getComponent(RigidBody2D);
        if (!body) return null;
        const adapter = body.impl;
        if (!adapter) return undefined;
        if (!(adapter instanceof Box2DRigidBody)) throw new Error('Foreign Box2D rigid body adapter');
        return adapter as Box2DRigidBody<W>;
    };
    const afterStep = (task: () => void): void => PhysicsSystem2D.instance._callAfterStep({}, task);
    const maskForGroup = (group: number): number => PhysicsSystem2D.instance.collisionMatrix[group];
    class Box extends Box2DBoxShape<W> {
        constructor () { super(selected(), afterStep, resolve, maskForGroup); }
    }
    class Circle extends Box2DCircleShape<W> {
        constructor () { super(selected(), afterStep, resolve, maskForGroup); }
    }
    const resolveJointBody = (body: RigidBody2D | null): Box2DRigidBody<W> | undefined => {
        const adapter = body?.impl;
        if (!adapter) return undefined;
        if (!(adapter instanceof Box2DRigidBody)) throw new Error('Foreign Box2D joint body adapter');
        return adapter as Box2DRigidBody<W>;
    };
    const resolveJoint: Physics2DJointResolver<W> = (joint: Joint2D) => [
        resolveJointBody(joint.getComponent(RigidBody2D)),
        joint.connectedBody ? resolveJointBody(joint.connectedBody) : null,
    ];
    class Distance extends Box2DDistanceJoint<W> {
        constructor () { super(selected(), afterStep, resolveJoint); }
    }
    class Spring extends Box2DSpringJoint<W> {
        constructor () { super(selected(), afterStep, resolveJoint); }
    }
    const distance = typeof host.createDistanceJoint === 'function' && typeof host.destroyJoint === 'function'
        && typeof host.setDistanceJointLength === 'function' && typeof host.readDistanceJoint === 'function';
    const rope = distance && typeof host.createRopeJoint === 'function';
    const spring = distance && typeof host.createSpringJoint === 'function'
        && typeof host.setSpringTuning === 'function' && typeof host.readSpringTuning === 'function';
    class Hinge extends Box2DHingeJoint<W> {
        constructor () { super(selected(), afterStep, resolveJoint); }
    }
    const hinge = typeof host.destroyJoint === 'function' && typeof host.createRevoluteJoint === 'function'
        && typeof host.setRevoluteSettings === 'function' && typeof host.readRevoluteState === 'function';
    class Slider extends Box2DSliderJoint<W> {
        constructor () { super(selected(), afterStep, resolveJoint); }
    }
    const slider = typeof host.destroyJoint === 'function' && typeof host.createPrismaticJoint === 'function'
        && typeof host.setPrismaticSettings === 'function' && typeof host.readPrismaticState === 'function';
    class Fixed extends Box2DFixedJoint<W> {
        constructor () { super(selected(), afterStep, resolveJoint); }
    }
    const fixed = typeof host.destroyJoint === 'function' && typeof host.createWeldJoint === 'function'
        && typeof host.setWeldTuning === 'function' && typeof host.readWeldTuning === 'function';
    class Wheel extends Box2DWheelJoint<W> {
        constructor () { super(selected(), afterStep, resolveJoint); }
    }
    const wheel = typeof host.destroyJoint === 'function' && typeof host.createWheelJoint === 'function'
        && typeof host.setWheelSettings === 'function' && typeof host.readWheelState === 'function';
    const queries = typeof host.queryShapes === 'function';
    class Mouse extends Box2DMouseJoint<W> {
        constructor () {
            const world = selected();
            super(world, afterStep, point => {
                const bodies: Box2DRigidBody<W>[] = [];
                for (const collider of world.testPoint(new Vec2(point.x, point.y))) {
                    if (collider.sensor) continue;
                    const body = resolveJointBody(collider.body);
                    if (body && !bodies.includes(body)) bodies.push(body);
                }
                return bodies;
            }, pointerSource);
        }
    }
    class Relative extends Box2DRelativeJoint<W> {
        constructor () { super(selected(), afterStep, resolveJoint); }
    }
    const relative = typeof host.destroyJoint === 'function' && typeof host.createRelativeJoint === 'function'
        && typeof host.setRelativeSettings === 'function' && typeof host.readRelativeState === 'function';
    const mouse = queries && typeof host.destroyJoint === 'function' && typeof host.createMouseJoint === 'function'
        && typeof host.setMouseSettings === 'function' && typeof host.readMouseState === 'function';
    return { ...base, id: 'cocos.box2d-v3-components', adapters: { ...base.adapters, BoxShape: Box, CircleShape: Circle,
        ...(rope ? { DistanceJoint: Distance } : {}), ...(spring ? { SpringJoint: Spring } : {}), ...(hinge ? { HingeJoint: Hinge } : {}),
        ...(slider ? { SliderJoint: Slider } : {}), ...(fixed ? { FixedJoint: Fixed } : {}), ...(wheel ? { WheelJoint: Wheel } : {}), ...(mouse ? { MouseJoint: Mouse } : {}), ...(relative ? { RelativeJoint: Relative } : {}) },
        operations: { ...base.operations, raycast: queries, testPoint: queries, testAABB: queries } };
}
