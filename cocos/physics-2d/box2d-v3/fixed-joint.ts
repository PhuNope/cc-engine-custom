import type { IFixedJoint } from '../spec/i-physics-joint';
import type { FixedJoint2D } from '../framework/components/joints/fixed-joint-2d';
import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';
import type { Box2DPhysicsWorld } from './physics-world';
import type { Physics2DWeldJointDesc, Physics2DWeldTuning } from './host-world';
import { Box2DJoint, checkJoint } from './joint';
import type { Physics2DJointResolver } from './joint';

function frequency (value: number): number {
    checkJoint(Number.isFinite(value) && value >= 0 && value <= 1000, 'Invalid Box2D fixed joint frequency');
    return value;
}

function damping (value: number): number {
    checkJoint(Number.isFinite(value) && value >= 0 && value <= 10, 'Invalid Box2D fixed joint damping ratio');
    return value;
}

/** Legacy FixedJoint2D softens only relative rotation, not translation.
 * Independent linear tuning is available through the typed world API. */
export class Box2DFixedJoint<W extends object> extends Box2DJoint<W, FixedJoint2D, Physics2DWeldJointDesc> implements IFixedJoint {
    private pendingFrequency: number | undefined;
    private pendingDamping: number | undefined;
    private applied: Physics2DWeldTuning | undefined;

    constructor (world: Box2DPhysicsWorld<W>, afterStep: (task: () => void) => void, resolve: Physics2DJointResolver<W>) {
        super(world, afterStep, resolve);
        checkJoint(world.supportsWeldJoints, 'Box2D V3 weld joint capability required');
    }

    setFrequency (value: number): void { this.pendingFrequency = frequency(value); this.requestUpdate(); }
    setDampingRatio (value: number): void { this.pendingDamping = damping(value); this.requestUpdate(); }

    protected resetOverrides (): void { this.pendingFrequency = this.pendingDamping = undefined; }

    protected describe (): Physics2DWeldJointDesc {
        const c = this.component!;
        return { ...this.anchors(), linearFrequency: 0, linearDampingRatio: 0,
            angularFrequency: frequency(this.pendingFrequency ?? c.frequency),
            angularDampingRatio: damping(this.pendingDamping ?? c.dampingRatio) };
    }

    protected create (a: PhysicsHandle, b: PhysicsHandle, desc: Physics2DWeldJointDesc): PhysicsHandle {
        return this.world.createWeldJoint(a, b, desc);
    }

    protected onCreated (desc: Physics2DWeldJointDesc): void {
        this.applied = { linearFrequency: desc.linearFrequency, linearDampingRatio: desc.linearDampingRatio,
            angularFrequency: desc.angularFrequency, angularDampingRatio: desc.angularDampingRatio };
    }

    protected update (handle: PhysicsHandle): void {
        const old = this.applied!;
        const next = { ...old, angularFrequency: this.pendingFrequency ?? old.angularFrequency,
            angularDampingRatio: this.pendingDamping ?? old.angularDampingRatio };
        if (next.angularFrequency !== old.angularFrequency || next.angularDampingRatio !== old.angularDampingRatio) {
            this.world.setWeldTuning(handle, next);
            this.applied = next;
        }
    }
}
