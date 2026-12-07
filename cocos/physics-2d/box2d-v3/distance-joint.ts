import type { IDistanceJoint } from '../spec/i-physics-joint';
import type { DistanceJoint2D } from '../framework/components/joints/distance-joint-2d';
import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';
import type { Box2DV3PhysicsWorld } from './physics-world';
import type { Box2DV3DistanceJointDesc } from './host-world';
import { Box2DV3Joint, checkJoint, jointLength } from './joint';
import type { Box2DV3JointResolver } from './joint';
export type { Box2DV3JointResolver } from './joint';

/** Legacy Cocos DistanceJoint2D is a max-length rope. */
export class Box2DV3DistanceJoint<W extends object> extends Box2DV3Joint<W, DistanceJoint2D, Box2DV3DistanceJointDesc> implements IDistanceJoint {
    private pendingLength: number | undefined;
    private appliedLength: number | undefined;

    constructor (world: Box2DV3PhysicsWorld<W>, afterStep: (task: () => void) => void, resolve: Box2DV3JointResolver<W>) {
        super(world, afterStep, resolve);
        checkJoint(world.supportsRopeJoints, 'Box2D V3 rope joint capability required');
    }

    setMaxLength (value: number): void {
        this.pendingLength = jointLength(value);
        this.requestUpdate();
    }

    protected resetOverrides (): void { this.pendingLength = undefined; }
    protected describe (): Box2DV3DistanceJointDesc { return this.descriptor(this.pendingLength ?? this.component!.maxLength); }
    protected create (a: PhysicsHandle, b: PhysicsHandle, desc: Box2DV3DistanceJointDesc): PhysicsHandle {
        return this.world.createRopeJoint(a, b, desc);
    }
    protected onCreated (desc: Box2DV3DistanceJointDesc): void { this.appliedLength = desc.length; }
    protected update (handle: PhysicsHandle): void {
        if (this.pendingLength !== undefined && this.appliedLength !== this.pendingLength) {
            this.world.setDistanceJointLength(handle, this.pendingLength);
            this.appliedLength = this.pendingLength;
        }
    }
}
