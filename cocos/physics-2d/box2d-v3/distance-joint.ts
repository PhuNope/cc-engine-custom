import type { IDistanceJoint } from '../spec/i-physics-joint';
import type { DistanceJoint2D } from '../framework/components/joints/distance-joint-2d';
import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';
import type { Box2DPhysicsWorld } from './physics-world';
import type { Physics2DDistanceJointDesc } from './host-world';
import { Box2DJoint, checkJoint, jointLength } from './joint';
import type { Physics2DJointResolver } from './joint';
export type { Physics2DJointResolver } from './joint';

/** Legacy Cocos DistanceJoint2D is a max-length rope. */
export class Box2DDistanceJoint<W extends object> extends Box2DJoint<W, DistanceJoint2D, Physics2DDistanceJointDesc> implements IDistanceJoint {
    private pendingLength: number | undefined;
    private appliedLength: number | undefined;

    constructor (world: Box2DPhysicsWorld<W>, afterStep: (task: () => void) => void, resolve: Physics2DJointResolver<W>) {
        super(world, afterStep, resolve);
        checkJoint(world.supportsRopeJoints, 'Box2D V3 rope joint capability required');
    }

    setMaxLength (value: number): void {
        this.pendingLength = jointLength(value);
        this.requestUpdate();
    }

    protected resetOverrides (): void { this.pendingLength = undefined; }
    protected describe (): Physics2DDistanceJointDesc { return this.descriptor(this.pendingLength ?? this.component!.maxLength); }
    protected create (a: PhysicsHandle, b: PhysicsHandle, desc: Physics2DDistanceJointDesc): PhysicsHandle {
        return this.world.createRopeJoint(a, b, desc);
    }
    protected onCreated (desc: Physics2DDistanceJointDesc): void { this.appliedLength = desc.length; }
    protected update (handle: PhysicsHandle): void {
        if (this.pendingLength !== undefined && this.appliedLength !== this.pendingLength) {
            this.world.setDistanceJointLength(handle, this.pendingLength);
            this.appliedLength = this.pendingLength;
        }
    }
}
