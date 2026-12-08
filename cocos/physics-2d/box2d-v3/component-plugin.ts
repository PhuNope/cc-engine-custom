import { PhysicsSystem2D } from '../framework/physics-system';
import type { Physics2DBackendPlugin } from '../framework/physics-selector';
import { Box2DV3PhysicsWorld } from './physics-world';
import type { Box2DV3PhysicsWorldOptions } from './physics-world';
import type { Box2DV3Host } from './host-world';
import { Box2DV3RigidBody } from './rigid-body';
import { Box2DV3BoxShape, Box2DV3CircleShape } from './collider';
import { Box2DV3DistanceJoint } from './distance-joint';
import { Box2DV3SpringJoint } from './spring-joint';
import { Box2DV3HingeJoint } from './hinge-joint';
import { Box2DV3SliderJoint } from './slider-joint';
import { Box2DV3FixedJoint } from './fixed-joint';
import type { Box2DV3JointResolver } from './joint';
import type { Joint2D } from '../framework/components/joints/joint-2d';
import { RigidBody2D } from '../framework/components/rigid-body-2d';
import type { Collider2D } from '../framework/components/colliders/collider-2d';
import type { Box2DV3ContactEmitter } from './contact-events';

/** Experimental opt-in world + rigid body plugin. Collider slots intentionally
 * remain absent until component lifecycle and shape settings are implemented. */
function createRigidBodyPlugin<W extends object> (host: Box2DV3Host<W>,
    options: Box2DV3PhysicsWorldOptions, emitContact?: Box2DV3ContactEmitter): Physics2DBackendPlugin {
    if (typeof host.setBodyType !== 'function' || typeof host.setBodyProperty !== 'function'
        || typeof host.readBodyProperties !== 'function' || typeof host.applyBodyAction !== 'function'
        || typeof host.queryBodyVector !== 'function') {
        throw new Error('Box2D V3 rigid body host capabilities required');
    }
    const config = Object.freeze({ capacity: options.capacity, solverSubsteps: options.solverSubsteps });
    class World extends Box2DV3PhysicsWorld<W> {
        constructor () {
            super(host, config);
            if (emitContact) {
                try { this.enableComponentEvents(emitContact); }
                catch (error) { this.close(); throw error; }
            }
        }
    }
    class RigidBody extends Box2DV3RigidBody<W> {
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
        operations: { raycast: false, testPoint: false, testAABB: false, softBody: false, cloth: false, rigidDeformableCoupling: false },
    };
}

export function createBox2DV3RigidBodyPlugin<W extends object> (host: Box2DV3Host<W>,
    options: Box2DV3PhysicsWorldOptions): Physics2DBackendPlugin {
    return createRigidBodyPlugin(host, options);
}

/** Experimental component backend with begin/end contact and sensor events.
 * Manifold and pre/post solve operations remain unsupported. */
export function createBox2DV3ComponentPlugin<W extends object> (host: Box2DV3Host<W>,
    options: Box2DV3PhysicsWorldOptions): Physics2DBackendPlugin {
    if (typeof host.createConfiguredShape !== 'function' || typeof host.readShapeMaterial !== 'function'
        || typeof host.setShapeFilter !== 'function' || typeof host.readShapeFilter !== 'function'
        || typeof host.createSensorShape !== 'function' || typeof host.enableStepEvents !== 'function'
        || typeof host.readStepEvents !== 'function') {
        throw new Error('Box2D V3 configured shape, filter and event capabilities required');
    }
    const base = createRigidBodyPlugin(host, options, (type, a, b, contact) => {
        PhysicsSystem2D.instance.emit(type, a, b, contact);
    });
    const selected = (): Box2DV3PhysicsWorld<W> => {
        const world = PhysicsSystem2D.instance.physicsWorld;
        if (!(world instanceof base.adapters.PhysicsWorld)) throw new Error('Box2D V3 collider requires its selected world');
        return world as Box2DV3PhysicsWorld<W>;
    };
    const resolve = (collider: Collider2D): Box2DV3RigidBody<W> | null | undefined => {
        const body = collider.getComponent(RigidBody2D);
        if (!body) return null;
        const adapter = body.impl;
        if (!adapter) return undefined;
        if (!(adapter instanceof Box2DV3RigidBody)) throw new Error('Foreign Box2D rigid body adapter');
        return adapter as Box2DV3RigidBody<W>;
    };
    const afterStep = (task: () => void): void => PhysicsSystem2D.instance._callAfterStep({}, task);
    const maskForGroup = (group: number): number => PhysicsSystem2D.instance.collisionMatrix[group];
    class Box extends Box2DV3BoxShape<W> {
        constructor () { super(selected(), afterStep, resolve, maskForGroup); }
    }
    class Circle extends Box2DV3CircleShape<W> {
        constructor () { super(selected(), afterStep, resolve, maskForGroup); }
    }
    const resolveJointBody = (body: RigidBody2D | null): Box2DV3RigidBody<W> | undefined => {
        const adapter = body?.impl;
        if (!adapter) return undefined;
        if (!(adapter instanceof Box2DV3RigidBody)) throw new Error('Foreign Box2D joint body adapter');
        return adapter as Box2DV3RigidBody<W>;
    };
    const resolveJoint: Box2DV3JointResolver<W> = (joint: Joint2D) => [
        resolveJointBody(joint.getComponent(RigidBody2D)),
        joint.connectedBody ? resolveJointBody(joint.connectedBody) : null,
    ];
    class Distance extends Box2DV3DistanceJoint<W> {
        constructor () { super(selected(), afterStep, resolveJoint); }
    }
    class Spring extends Box2DV3SpringJoint<W> {
        constructor () { super(selected(), afterStep, resolveJoint); }
    }
    const distance = typeof host.createDistanceJoint === 'function' && typeof host.destroyJoint === 'function'
        && typeof host.setDistanceJointLength === 'function' && typeof host.readDistanceJoint === 'function';
    const rope = distance && typeof host.createRopeJoint === 'function';
    const spring = distance && typeof host.createSpringJoint === 'function'
        && typeof host.setSpringTuning === 'function' && typeof host.readSpringTuning === 'function';
    class Hinge extends Box2DV3HingeJoint<W> {
        constructor () { super(selected(), afterStep, resolveJoint); }
    }
    const hinge = typeof host.destroyJoint === 'function' && typeof host.createRevoluteJoint === 'function'
        && typeof host.setRevoluteSettings === 'function' && typeof host.readRevoluteState === 'function';
    class Slider extends Box2DV3SliderJoint<W> {
        constructor () { super(selected(), afterStep, resolveJoint); }
    }
    const slider = typeof host.destroyJoint === 'function' && typeof host.createPrismaticJoint === 'function'
        && typeof host.setPrismaticSettings === 'function' && typeof host.readPrismaticState === 'function';
    class Fixed extends Box2DV3FixedJoint<W> {
        constructor () { super(selected(), afterStep, resolveJoint); }
    }
    const fixed = typeof host.destroyJoint === 'function' && typeof host.createWeldJoint === 'function'
        && typeof host.setWeldTuning === 'function' && typeof host.readWeldTuning === 'function';
    const queries = typeof host.queryShapes === 'function';
    return { ...base, id: 'cocos.box2d-v3-components', adapters: { ...base.adapters, BoxShape: Box, CircleShape: Circle,
        ...(rope ? { DistanceJoint: Distance } : {}), ...(spring ? { SpringJoint: Spring } : {}), ...(hinge ? { HingeJoint: Hinge } : {}),
        ...(slider ? { SliderJoint: Slider } : {}), ...(fixed ? { FixedJoint: Fixed } : {}) },
        operations: { ...base.operations, raycast: queries, testPoint: queries, testAABB: queries } };
}
