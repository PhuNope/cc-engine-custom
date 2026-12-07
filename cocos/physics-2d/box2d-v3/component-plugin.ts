import { PhysicsSystem2D } from '../framework/physics-system';
import type { Physics2DBackendPlugin } from '../framework/physics-selector';
import { Box2DV3PhysicsWorld } from './physics-world';
import type { Box2DV3PhysicsWorldOptions } from './physics-world';
import type { Box2DV3Host } from './host-world';
import { Box2DV3RigidBody } from './rigid-body';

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
