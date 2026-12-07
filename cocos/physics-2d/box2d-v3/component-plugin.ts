import { PhysicsSystem2D } from '../framework/physics-system';
import type { Physics2DBackendPlugin } from '../framework/physics-selector';
import { Box2DV3PhysicsWorld } from './physics-world';
import type { Box2DV3PhysicsWorldOptions } from './physics-world';
import type { Box2DV3Host } from './host-world';
import { Box2DV3RigidBody } from './rigid-body';
import { Box2DV3BoxShape, Box2DV3CircleShape } from './collider';
import { RigidBody2D } from '../framework/components/rigid-body-2d';
import type { Collider2D } from '../framework/components/colliders/collider-2d';

/** Experimental opt-in world + rigid body plugin. Collider slots intentionally
 * remain absent until component lifecycle and shape settings are implemented. */
export function createBox2DV3RigidBodyPlugin<W extends object> (host: Box2DV3Host<W>,
    options: Box2DV3PhysicsWorldOptions): Physics2DBackendPlugin {
    if (typeof host.setBodyType !== 'function' || typeof host.setBodyProperty !== 'function'
        || typeof host.readBodyProperties !== 'function' || typeof host.applyBodyAction !== 'function'
        || typeof host.queryBodyVector !== 'function') {
        throw new Error('Box2D V3 rigid body host capabilities required');
    }
    const config = Object.freeze({ capacity: options.capacity, solverSubsteps: options.solverSubsteps });
    class World extends Box2DV3PhysicsWorld<W> {
        constructor () { super(host, config); }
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

/** Experimental component backend with Cocos collision matrix filtering.
 * Sensors and contact event delivery remain unsupported. */
export function createBox2DV3ComponentPlugin<W extends object> (host: Box2DV3Host<W>,
    options: Box2DV3PhysicsWorldOptions): Physics2DBackendPlugin {
    if (typeof host.createConfiguredShape !== 'function' || typeof host.readShapeMaterial !== 'function'
        || typeof host.setShapeFilter !== 'function' || typeof host.readShapeFilter !== 'function') {
        throw new Error('Box2D V3 configured shape and filter capabilities required');
    }
    const base = createBox2DV3RigidBodyPlugin(host, options);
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
    return { ...base, id: 'cocos.box2d-v3-components', adapters: { ...base.adapters, BoxShape: Box, CircleShape: Circle } };
}
