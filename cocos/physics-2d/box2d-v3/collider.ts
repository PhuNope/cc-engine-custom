import { Rect, Vec2 } from '../../core';
import type { IBaseShape, IBoxShape, ICircleShape } from '../spec/i-physics-shape';
import type { Collider2D } from '../framework/components/colliders/collider-2d';
import type { BoxCollider2D } from '../framework/components/colliders/box-collider-2d';
import type { CircleCollider2D } from '../framework/components/colliders/circle-collider-2d';
import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';
import type { Box2DRigidBody } from './rigid-body';
import { Box2DUnsupportedError } from './physics-world';
import type { Box2DPhysicsWorld } from './physics-world';
import type { Physics2DShapeDesc, Physics2DShapeFilter } from './host-world';
import { projectPhysics2DCollider, projectPhysics2DWorldGeometry } from './collider-geometry';
import type { Physics2DColliderGeometry } from './collider-geometry';
import type { Physics2DScenePose } from './scene-sync';
import { projectPhysics2DCollisionFilter, samePhysics2DCollisionFilter } from './collision-filter';
import type { Physics2DCollisionMaskResolver } from './collision-filter';

function check (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}

/** null = no rigid body; undefined = component exists but is not ready. */
export type Physics2DColliderBodyResolver<W extends object> = (collider: Collider2D) => Box2DRigidBody<W> | null | undefined;

export abstract class Box2DCollider<W extends object> implements IBaseShape {
    private component: Collider2D | undefined;
    private body: PhysicsHandle | null = null;
    private shape: PhysicsHandle | null = null;
    private parent: Box2DRigidBody<W> | null = null;
    private releaseParent: (() => void) | undefined;
    private releasePreparation: (() => void) | undefined;
    private applied: Physics2DShapeDesc | undefined;
    private appliedFilter: Physics2DShapeFilter | undefined;
    private scaleX = 0;
    private scaleY = 0;
    private enabled = false;
    private destroyed = false;
    private scheduled = false;
    private dirty = true;
    private busy = false;

    constructor (private readonly world: Box2DPhysicsWorld<W>, private readonly afterStep: (task: () => void) => void,
        private readonly resolveBody: Physics2DColliderBodyResolver<W>, private readonly maskForGroup: Physics2DCollisionMaskResolver) {
        check(world.supportsConfiguredShapes && world.supportsShapeFiltering, 'Box2D configured shapes and filtering required');
    }

    get collider (): Collider2D { check(this.component, 'Box2D collider not initialized'); return this.component; }
    get impl (): PhysicsHandle | null { return this.shape; }
    protected abstract geometry (): Physics2DColliderGeometry;

    initialize (component: Collider2D): void {
        check(!this.component && !this.destroyed, 'Box2D collider already initialized');
        this.component = component;
    }

    onEnable (): void {
        check(!this.destroyed, 'Box2D collider destroyed');
        this.enabled = true;
        this.schedule();
    }
    onDisable (): void {
        this.enabled = false;
        this.schedule();
    }
    onDestroy (): void {
        this.destroyed = true;
        this.enabled = false;
        this.schedule();
    }
    apply (): void {
        check(!this.destroyed, 'Box2D collider destroyed');
        this.dirty = true;
        this.schedule();
    }
    onGroupChanged (): void { if (!this.destroyed) this.schedule(); }

    private schedule (): void {
        if (this.scheduled) return;
        this.scheduled = true;
        this.afterStep(() => {
            this.scheduled = false;
            this.reconcile();
        });
    }

    private pose (): Physics2DScenePose {
        const node = this.collider.node;
        const p = node.worldPosition, q = node.worldRotation;
        check(Math.abs(q.x) <= 1e-5 && Math.abs(q.y) <= 1e-5, 'Box2D requires planar Z rotation');
        return { position: { x: p.x, y: p.y }, angle: Math.atan2(2 * q.w * q.z, 1 - 2 * q.z * q.z) };
    }

    private release (): void {
        if (this.shape) {
            this.world.destroyShape(this.shape);
            this.shape = null;
        }
        if (this.body && !this.parent) this.world.destroyBody(this.body);
        this.releaseParent?.();
        this.releaseParent = undefined;
        this.body = null;
        this.parent = null;
        this.applied = undefined;
        this.appliedFilter = undefined;
        this.dirty = true;
    }

    private validateSettings (parent: Box2DRigidBody<W> | null): void {
        const c = this.collider;
        if (c.sensor && !this.world.componentEventsEnabled) throw new Box2DUnsupportedError('Collider2D sensor without component events');
        if (parent?.rigidBody.enabledContactListener && !this.world.componentEventsEnabled) {
            throw new Box2DUnsupportedError('Collider2D contact listener without component events');
        }
    }

    private reconcile (): void {
        check(!this.busy, 'Reentrant Box2D collider reconciliation');
        this.busy = true;
        try {
            if (!this.enabled || this.destroyed) {
                this.release();
                this.releasePreparation?.();
                this.releasePreparation = undefined;
                return;
            }
            if (!this.releasePreparation) this.releasePreparation = this.world.registerScenePreparation(() => this.reconcile());
            const parent = this.resolveBody(this.collider);
            // Do not allocate a standalone body just because onLoad order differs.
            if (parent === undefined || (parent && (parent.isDestroyRequested || !parent.impl))) return;
            this.validateSettings(parent);
            const filter = projectPhysics2DCollisionFilter(this.collider.group, parent?.rigidBody.group, this.maskForGroup);
            const scale = this.collider.node.worldScale;
            if (this.shape && this.parent === parent && !this.dirty && this.applied?.sensor === this.collider.sensor && scale.x === this.scaleX && scale.y === this.scaleY) {
                if (!samePhysics2DCollisionFilter(this.appliedFilter, filter)) {
                    this.world.setShapeFilter(this.shape, filter);
                    this.appliedFilter = filter;
                }
                return;
            }
            const c = this.collider;
            const desc: Physics2DShapeDesc = { ...projectPhysics2DCollider({
                geometry: this.geometry(), offset: c.offset, scale,
                material: { density: c.density, friction: c.friction, restitution: c.restitution },
            }), sensor: c.sensor };
            if (this.body && this.parent !== parent) this.release();
            if (!this.body) {
                if (parent) {
                    const handle = parent.impl;
                    check(handle, 'Box2D collider body not ready');
                    this.releaseParent = parent.registerColliderRelease(this.world, () => this.release());
                    this.parent = parent;
                    this.body = handle;
                } else {
                    this.body = this.world.createBody('static', { readPose: () => this.pose(), writePose: () => {} });
                }
            }
            try {
                // Preserve the previous shape on invalid descriptor/capacity.
                // One spare slot is required; no solver step occurs between create and destroy.
                const next = this.world.createConfiguredShape(this.body, desc);
                try {
                    this.world.setShapeFilter(next, filter);
                } catch (error) {
                    // Never intentionally publish a shape with unintended collision bits.
                    // If the host faults, the world remains the fallback owner.
                    try { this.world.destroyShape(next); }
                    catch (cleanup) { throw new Error('Box2D filter initialization failed: ' + String(error) + '; cleanup failed: ' + String(cleanup)); }
                    throw error;
                }
                const old = this.shape;
                this.shape = next;
                if (old) this.world.destroyShape(old);
                this.world.bindColliderEvents(next, {
                    collider: c,
                    isActive: () => this.enabled && !this.destroyed && this.shape === next && (!this.parent || this.parent.isContactActive()),
                    hasListener: () => this.parent?.rigidBody.enabledContactListener === true,
                });
                this.applied = desc;
                this.appliedFilter = filter;
                this.scaleX = scale.x; this.scaleY = scale.y;
                this.dirty = false;
            } catch (error) {
                if (!this.shape) this.release();
                throw error;
            }
        } finally { this.busy = false; }
    }

    protected get appliedGeometry (): Physics2DShapeDesc | undefined { return this.applied; }
    protected worldGeometry (): ReturnType<typeof projectPhysics2DWorldGeometry> | undefined {
        if (!this.applied || !this.body) return undefined;
        return projectPhysics2DWorldGeometry(this.applied, this.world.readBody(this.body));
    }
    get worldAABB (): Readonly<Rect> {
        const bounds = this.worldGeometry()?.bounds;
        return bounds ? new Rect(bounds.x, bounds.y, bounds.width, bounds.height) : new Rect();
    }
}

export class Box2DBoxShape<W extends object> extends Box2DCollider<W> implements IBoxShape {
    protected geometry (): Physics2DColliderGeometry {
        const { size } = this.collider as BoxCollider2D;
        return { kind: 'box', width: size.width, height: size.height };
    }
    get worldPoints (): readonly Readonly<Vec2>[] {
        return (this.worldGeometry()?.points ?? []).map(p => new Vec2(p.x, p.y));
    }
}

export class Box2DCircleShape<W extends object> extends Box2DCollider<W> implements ICircleShape {
    protected geometry (): Physics2DColliderGeometry {
        return { kind: 'circle', radius: (this.collider as CircleCollider2D).radius };
    }
    get worldPosition (): Readonly<Vec2> {
        const p = this.worldGeometry()?.center;
        return p ? new Vec2(p.x, p.y) : new Vec2();
    }
    get worldRadius (): number {
        const desc = this.appliedGeometry;
        return desc?.kind === 'circle' ? desc.radius : 0;
    }
}
