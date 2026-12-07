import type { IDistanceJoint } from '../spec/i-physics-joint';
import type { Joint2D } from '../framework/components/joints/joint-2d';
import type { DistanceJoint2D } from '../framework/components/joints/distance-joint-2d';
import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';
import type { Box2DV3RigidBody } from './rigid-body';
import type { Box2DV3PhysicsWorld } from './physics-world';
import { PHYSICS_2D_PTM_RATIO, ERigidBody2DType } from '../framework/physics-types';
import type { Box2DV3DistanceJointDesc } from './host-world';

type Endpoint<W extends object> = Box2DV3RigidBody<W>;
/** Undefined means an endpoint is not ready. Null B means world-origin anchor. */
export type Box2DV3JointResolver<W extends object> = (joint: Joint2D) =>
    readonly [Endpoint<W> | undefined, Endpoint<W> | null | undefined];

function check (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}
function length (value: number): number {
    const meters = Math.fround(value / PHYSICS_2D_PTM_RATIO);
    check(Number.isFinite(meters) && meters >= Math.fround(0.01) && meters <= 1000, 'Invalid Box2D joint maxLength');
    return value;
}

/** Cocos DistanceJoint2D is a max-length rope, not a rigid rod.
 * All native resources remain owned by the selected world. */
export class Box2DV3DistanceJoint<W extends object> implements IDistanceJoint {
    private component: DistanceJoint2D | undefined;
    private handle: PhysicsHandle | null = null;
    private origin: PhysicsHandle | null = null;
    private parentA: Endpoint<W> | undefined;
    private parentB: Endpoint<W> | null = null;
    private unsubscribeA: (() => void) | undefined;
    private unsubscribeB: (() => void) | undefined;
    private preparation: (() => void) | undefined;
    private enabled = false;
    private destroyed = false;
    private scheduled = false;
    private dirty = true;
    private pendingLength: number | undefined;
    private appliedLength: number | undefined;

    constructor (private readonly world: Box2DV3PhysicsWorld<W>,
        private readonly afterStep: (task: () => void) => void, private readonly resolve: Box2DV3JointResolver<W>) {
        check(world.supportsRopeJoints, 'Box2D V3 rope joint capability required');
    }

    get impl (): PhysicsHandle | null { return this.handle; }

    initialize (component: Joint2D): void {
        check(!this.component && !this.destroyed, 'Box2D joint already initialized or destroyed');
        this.component = component as DistanceJoint2D;
    }
    onEnable (): void { check(!this.destroyed, 'Box2D joint destroyed'); this.enabled = true; this.schedule(); }
    start (): void { if (this.enabled && !this.destroyed) this.schedule(); }
    onDisable (): void { this.enabled = false; this.schedule(); }
    onDestroy (): void { this.enabled = false; this.destroyed = true; this.schedule(); }
    apply (): void {
        check(!this.destroyed, 'Box2D joint destroyed');
        this.dirty = true;
        this.pendingLength = undefined;
        this.schedule();
    }
    setMaxLength (value: number): void {
        check(!this.destroyed, 'Box2D joint destroyed');
        this.pendingLength = length(value);
        if (this.enabled) this.schedule();
    }

    private schedule (): void {
        if (this.scheduled) return;
        this.scheduled = true;
        this.afterStep(() => { this.scheduled = false; this.reconcile(); });
    }

    private release (): void {
        if (this.handle) {
            this.world.destroyJoint(this.handle);
            this.handle = null;
        }
        if (this.origin) {
            this.world.destroyBody(this.origin);
            this.origin = null;
        }
        this.unsubscribeA?.();
        this.unsubscribeB?.();
        this.unsubscribeA = undefined;
        this.unsubscribeB = undefined;
        this.parentA = undefined;
        this.parentB = null;
        this.appliedLength = undefined;
        this.dirty = true;
    }

    private descriptor (): Box2DV3DistanceJointDesc {
        const c = this.component!;
        const anchor = (v: { x: number; y: number }): { x: number; y: number } => {
            check(Number.isFinite(v.x) && Number.isFinite(v.y)
                && Math.abs(v.x / PHYSICS_2D_PTM_RATIO) <= 100 && Math.abs(v.y / PHYSICS_2D_PTM_RATIO) <= 100,
            'Invalid Box2D joint anchor');
            return { x: v.x, y: v.y };
        };
        check(typeof c.collideConnected === 'boolean', 'Invalid Box2D joint collideConnected');
        return { localAnchorA: anchor(c.anchor), localAnchorB: anchor(c.connectedAnchor),
            length: length(this.pendingLength ?? c.maxLength), collideConnected: c.collideConnected };
    }

    private reconcile (): void {
        if (!this.enabled || this.destroyed) {
            this.release();
            this.preparation?.();
            this.preparation = undefined;
            return;
        }
        check(this.component, 'Box2D joint not initialized');
        if (!this.preparation) this.preparation = this.world.registerScenePreparation(() => this.reconcile());
        const [a, b] = this.resolve(this.component);
        if (!a || b === undefined || !a.impl || !a.isContactActive() || (b && (!b.impl || !b.isContactActive()))) {
            this.release();
            return;
        }
        check(a !== b, 'Box2D joint requires distinct bodies');
        check(a.rigidBody.type === ERigidBody2DType.Dynamic || b?.rigidBody.type === ERigidBody2DType.Dynamic,
            'Box2D joint requires a dynamic body');
        if (this.handle && this.parentA === a && this.parentB === b && !this.dirty) {
            if (this.pendingLength !== undefined && this.appliedLength !== this.pendingLength) {
                this.world.setDistanceJointLength(this.handle, this.pendingLength);
                this.appliedLength = this.pendingLength;
            }
            return;
        }
        const desc = this.descriptor(); // validate before releasing old joint
        this.release();
        const release = (): void => this.release();
        try {
            this.unsubscribeA = a.registerJointRelease(this.world, release);
            if (b) this.unsubscribeB = b.registerJointRelease(this.world, release);
            else this.origin = this.world.createBody('static', {
                readPose: () => ({ position: { x: 0, y: 0 }, angle: 0 }), writePose: () => {},
            });
            this.parentA = a;
            this.parentB = b;
            this.handle = this.world.createRopeJoint(a.impl, b?.impl ?? this.origin!, desc);
            this.appliedLength = desc.length;
            this.dirty = false;
        } catch (error) {
            try { this.release(); }
            catch (cleanup) { throw new Error('Box2D joint creation failed: ' + String(error) + '; cleanup failed: ' + String(cleanup)); }
            throw error;
        }
    }
}
