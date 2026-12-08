import type { IJoint2D } from '../spec/i-physics-joint';
import type { Joint2D } from '../framework/components/joints/joint-2d';
import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';
import type { Box2DRigidBody } from './rigid-body';
import type { Box2DPhysicsWorld } from './physics-world';
import { PHYSICS_2D_PTM_RATIO, ERigidBody2DType } from '../framework/physics-types';
import type { Physics2DDistanceJointDesc, Physics2DJointAnchors } from './host-world';

type Endpoint<W extends object> = Box2DRigidBody<W>;
/** Undefined means an endpoint is not ready. Null B means world-origin anchor. */
export type Physics2DJointResolver<W extends object> = (joint: Joint2D) =>
    readonly [Endpoint<W> | undefined, Endpoint<W> | null | undefined];

export function checkJoint (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}
export function jointLength (value: number): number {
    const meters = Math.fround(value / PHYSICS_2D_PTM_RATIO);
    checkJoint(Number.isFinite(meters) && meters >= Math.fround(0.01) && meters <= 1000, 'Invalid Box2D joint length');
    return value;
}

/** Shared ownership, scheduling, deferred endpoint resolution, and rebuild policy. */
export abstract class Box2DJoint<W extends object, C extends Joint2D, D extends { readonly collideConnected: boolean }> implements IJoint2D {
    protected component: C | undefined;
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

    constructor (protected readonly world: Box2DPhysicsWorld<W>,
        private readonly afterStep: (task: () => void) => void, private readonly resolve: Physics2DJointResolver<W>) {
    }

    get impl (): PhysicsHandle | null { return this.handle; }

    initialize (component: Joint2D): void {
        checkJoint(!this.component && !this.destroyed, 'Box2D joint already initialized or destroyed');
        this.component = component as C;
    }
    onEnable (): void { checkJoint(!this.destroyed, 'Box2D joint destroyed'); this.enabled = true; this.schedule(); }
    start (): void { if (this.enabled && !this.destroyed) this.schedule(); }
    onDisable (): void { this.enabled = false; this.schedule(); }
    onDestroy (): void { this.enabled = false; this.destroyed = true; this.schedule(); }
    apply (): void {
        checkJoint(!this.destroyed, 'Box2D joint destroyed');
        this.dirty = true;
        this.resetOverrides();
        this.schedule();
    }
    protected abstract resetOverrides (): void;
    protected abstract describe (a: Endpoint<W>, b: Endpoint<W> | null): D;
    protected abstract create (a: PhysicsHandle, b: PhysicsHandle, desc: D): PhysicsHandle;
    protected abstract update (handle: PhysicsHandle): void;
    protected abstract onCreated (desc: D): void;

    protected requestUpdate (): void {
        checkJoint(!this.destroyed, 'Box2D joint destroyed');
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
        this.dirty = true;
    }

    protected anchors (): Physics2DJointAnchors {
        const c = this.component!;
        const anchor = (v: { x: number; y: number }): { x: number; y: number } => {
            checkJoint(Number.isFinite(v.x) && Number.isFinite(v.y)
                && Math.abs(v.x / PHYSICS_2D_PTM_RATIO) <= 100 && Math.abs(v.y / PHYSICS_2D_PTM_RATIO) <= 100,
            'Invalid Box2D joint anchor');
            return { x: v.x, y: v.y };
        };
        checkJoint(typeof c.collideConnected === 'boolean', 'Invalid Box2D joint collideConnected');
        return { localAnchorA: anchor(c.anchor), localAnchorB: anchor(c.connectedAnchor),
            collideConnected: c.collideConnected };
    }

    protected descriptor (value: number): Physics2DDistanceJointDesc {
        return { ...this.anchors(), length: jointLength(value) };
    }

    private reconcile (): void {
        if (!this.enabled || this.destroyed) {
            this.release();
            this.preparation?.();
            this.preparation = undefined;
            return;
        }
        checkJoint(this.component, 'Box2D joint not initialized');
        if (!this.preparation) this.preparation = this.world.registerScenePreparation(() => this.reconcile());
        const [a, b] = this.resolve(this.component);
        if (!a || b === undefined || !a.impl || !a.isContactActive() || (b && (!b.impl || !b.isContactActive()))) {
            this.release();
            return;
        }
        checkJoint(a !== b, 'Box2D joint requires distinct bodies');
        checkJoint(a.rigidBody.type === ERigidBody2DType.Dynamic || b?.rigidBody.type === ERigidBody2DType.Dynamic,
            'Box2D joint requires a dynamic body');
        if (this.handle && this.parentA === a && this.parentB === b && !this.dirty) {
            this.update(this.handle);
            return;
        }
        const desc = this.describe(a, b); // validate before releasing old joint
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
            this.handle = this.create(a.impl, b?.impl ?? this.origin!, desc);
            this.onCreated(desc);
            this.dirty = false;
        } catch (error) {
            try { this.release(); }
            catch (cleanup) { throw new Error('Box2D joint creation failed: ' + String(error) + '; cleanup failed: ' + String(cleanup)); }
            throw error;
        }
    }
}
