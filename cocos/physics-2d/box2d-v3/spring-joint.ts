import type { ISpringJoint } from '../spec/i-physics-joint';
import type { SpringJoint2D } from '../framework/components/joints/spring-joint-2d';
import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';
import type { Box2DV3PhysicsWorld } from './physics-world';
import type { Box2DV3SpringJointDesc, Box2DV3SpringTuning } from './host-world';
import { Box2DV3Joint, checkJoint, jointLength } from './joint';
import type { Box2DV3JointResolver } from './joint';

function frequency (value: number): number {
    checkJoint(Number.isFinite(value) && value >= 0 && value <= 1000, 'Invalid Box2D spring frequency');
    return value;
}
function damping (value: number): number {
    checkJoint(Number.isFinite(value) && value >= 0 && value <= 10, 'Invalid Box2D spring damping ratio');
    return value;
}

export class Box2DV3SpringJoint<W extends object> extends Box2DV3Joint<W, SpringJoint2D, Box2DV3SpringJointDesc> implements ISpringJoint {
    private pendingLength: number | undefined;
    private pendingFrequency: number | undefined;
    private pendingDamping: number | undefined;
    private applied: Box2DV3SpringJointDesc | undefined;

    constructor (world: Box2DV3PhysicsWorld<W>, afterStep: (task: () => void) => void, resolve: Box2DV3JointResolver<W>) {
        super(world, afterStep, resolve);
        checkJoint(world.supportsSpringJoints, 'Box2D V3 spring joint capability required');
    }

    setDistance (value: number): void { this.pendingLength = jointLength(value); this.requestUpdate(); }
    setFrequency (value: number): void { this.pendingFrequency = frequency(value); this.requestUpdate(); }
    setDampingRatio (value: number): void { this.pendingDamping = damping(value); this.requestUpdate(); }

    protected resetOverrides (): void {
        this.pendingLength = this.pendingFrequency = this.pendingDamping = undefined;
    }

    protected describe (): Box2DV3SpringJointDesc {
        const c = this.component!;
        return { ...this.descriptor(this.pendingLength ?? c.distance),
            frequency: frequency(this.pendingFrequency ?? c.frequency), dampingRatio: damping(this.pendingDamping ?? c.dampingRatio) };
    }

    protected create (a: PhysicsHandle, b: PhysicsHandle, desc: Box2DV3SpringJointDesc): PhysicsHandle {
        return this.world.createSpringJoint(a, b, desc);
    }
    protected onCreated (desc: Box2DV3SpringJointDesc): void { this.applied = desc; }

    protected update (handle: PhysicsHandle): void {
        const old = this.applied!;
        const value: Box2DV3SpringTuning = {
            frequency: this.pendingFrequency ?? old.frequency, dampingRatio: this.pendingDamping ?? old.dampingRatio,
        };
        const length = this.pendingLength ?? old.length;
        if (length !== old.length) this.world.setDistanceJointLength(handle, length);
        if (value.frequency !== old.frequency || value.dampingRatio !== old.dampingRatio) this.world.setSpringTuning(handle, value);
        this.applied = { ...old, ...value, length };
    }
}
