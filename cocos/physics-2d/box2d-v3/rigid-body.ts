import type { IVec2Like, Vec2 } from '../../core';
import type { IRigidBody2D } from '../spec/i-rigid-body';
import type { RigidBody2D } from '../framework/components/rigid-body-2d';
import { ERigidBody2DType, PHYSICS_2D_PTM_RATIO } from '../framework/physics-types';
import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';
import type { Physics2DBodyAction, Physics2DBodyControl, Physics2DBodyQuery, Physics2DBodyType } from './host-world';
import { Box2DUnsupportedError } from './physics-world';
import type { Box2DPhysicsWorld } from './physics-world';

function check (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}
function bodyType (type: ERigidBody2DType): Physics2DBodyType {
    switch (type) {
    case ERigidBody2DType.Static: return 'static';
    case ERigidBody2DType.Kinematic: return 'kinematic';
    case ERigidBody2DType.Dynamic: return 'dynamic';
    default: throw new Box2DUnsupportedError('Animated or unknown RigidBody2D type');
    }
}
function assign<Out extends IVec2Like> (out: Out, v: IVec2Like, scale = 1): Out {
    out.x = v.x * scale; out.y = v.y * scale; return out;
}
function velocity (v: IVec2Like): IVec2Like {
    check(Number.isFinite(v.x) && Number.isFinite(v.y) && Math.abs(v.x) <= 1000 && Math.abs(v.y) <= 1000,
        'Invalid Box2D component linear velocity');
    return { x: v.x, y: v.y };
}
function angularVelocity (v: number): number {
    check(Number.isFinite(v) && Math.abs(v) <= 1000, 'Invalid Box2D component angular velocity');
    return v;
}

/** Explicit dependency injection keeps the concrete adapter independent of the
 * selector singleton. The plugin supplies the engine's after-step scheduler. */
export class Box2DRigidBody<W extends object> implements IRigidBody2D {
    private component: RigidBody2D | undefined;
    private handle: PhysicsHandle | null = null;
    private type: Physics2DBodyType = 'static';
    private desiredActive = false;
    private active = false;
    private destroyRequested = false;
    private scheduled = false;
    private readonly colliderReleases = new Set<() => void>();
    private readonly jointReleases = new Set<() => void>();
    private pendingLinear: IVec2Like = { x: 0, y: 0 };
    private pendingAngular = 0;
    private pendingAwake = true;

    constructor (private readonly world: Box2DPhysicsWorld<W>, private readonly afterStep: (task: () => void) => void) {
        check(world.supportsBodyDynamics && world.supportsBodyTypeChanges, 'Box2D rigid-body capabilities required');
    }

    get impl (): PhysicsHandle | null { return this.handle; }
    get isDestroyRequested (): boolean { return this.destroyRequested; }

    /** Collider-owned shapes must be released before this body is destroyed. */
    registerColliderRelease (world: Box2DPhysicsWorld<W>, release: () => void): () => void {
        check(world === this.world && !this.destroyRequested && this.handle, 'Box2D collider body unavailable');
        this.colliderReleases.add(release);
        return () => { this.colliderReleases.delete(release); };
    }
    registerJointRelease (world: Box2DPhysicsWorld<W>, release: () => void): () => void {
        check(world === this.world && this.isContactActive() && this.handle, 'Box2D joint body unavailable');
        this.jointReleases.add(release);
        return () => { this.jointReleases.delete(release); };
    }

    private releaseJoints (): void {
        for (const release of Array.from(this.jointReleases)) release();
        this.jointReleases.clear();
    }

    get rigidBody (): RigidBody2D {
        check(this.component, 'Box2D rigid body not initialized');
        return this.component;
    }
    get isAwake (): boolean { return this.handle !== null && this.active && this.world.readBodyProperties(this.handle).awake; }
    get isSleeping (): boolean { return this.handle !== null && this.active && !this.isAwake; }

    initialize (component: RigidBody2D): void {
        check(!this.component && !this.destroyRequested, 'Box2D rigid body already initialized or destroyed');
        this.type = bodyType(component.type);
        const initial = component._getPhysicsInitialVelocity();
        this.pendingLinear = velocity(initial.linear);
        this.pendingAngular = angularVelocity(initial.angular);
        this.pendingAwake = component.awakeOnLoad;
        this.component = component;
        this.schedule();
    }

    private schedule (): void {
        if (this.scheduled) return;
        this.scheduled = true;
        this.afterStep(() => {
            this.scheduled = false;
            this.reconcile();
        });
    }

    private requireHandle (): PhysicsHandle {
        check(this.handle && !this.destroyRequested, 'Box2D rigid body not available');
        return this.handle;
    }

    private create (): void {
        const component = this.rigidBody;
        const node = component.node;
        const handle = this.world.createBody(this.type, {
            readPose: () => {
                const p = node.worldPosition, q = node.worldRotation;
                check(Math.abs(q.x) <= 1e-5 && Math.abs(q.y) <= 1e-5, 'Box2D requires planar Z rotation');
                return { position: { x: p.x, y: p.y }, angle: Math.atan2(2 * q.w * q.z, 1 - 2 * q.z * q.z) };
            },
            writePose: pose => {
                node.setWorldPosition(pose.position.x, pose.position.y, node.worldPosition.z);
                node.setWorldRotationFromEuler(0, 0, pose.angle * 180 / Math.PI);
            },
        });
        this.handle = handle;
        try {
            const controls: Physics2DBodyControl[] = [
                { property: 'allowSleep', value: component.allowSleep },
                { property: 'gravityScale', value: component.gravityScale },
                { property: 'linearDamping', value: component.linearDamping },
                { property: 'angularDamping', value: component.angularDamping },
                { property: 'fixedRotation', value: component.fixedRotation },
                { property: 'bullet', value: component.bullet },
                { property: 'enabled', value: false },
            ];
            for (const control of controls) this.world.setBodyControl(handle, control);
        } catch (error) {
            // Fail closed; the world remains the fallback owner if native cleanup fails.
            this.destroyRequested = true;
            try { this.world.destroyBody(handle); this.handle = null; }
            catch (cleanup) { throw new Error('Box2D initialization failed: ' + String(error) + '; cleanup failed: ' + String(cleanup)); }
            throw error;
        }
    }

    private reconcile (): void {
        if (this.destroyRequested) {
            if (this.handle) {
                this.releaseJoints();
                for (const release of Array.from(this.colliderReleases)) release();
                this.colliderReleases.clear();
                this.world.destroyBody(this.handle);
                this.handle = null;
            }
            this.active = false;
            return;
        }
        if (!this.handle) this.create();
        const handle = this.requireHandle();
        if (this.active === this.desiredActive) return;
        if (!this.desiredActive) {
            this.releaseJoints();
            const state = this.world.readBody(handle);
            const properties = this.world.readBodyProperties(handle);
            this.pendingLinear = { x: state.velocity.x / PHYSICS_2D_PTM_RATIO, y: state.velocity.y / PHYSICS_2D_PTM_RATIO };
            this.pendingAngular = properties.angularVelocity;
            this.pendingAwake = properties.awake;
            this.world.setBodyControl(handle, { property: 'enabled', value: false });
            this.active = false;
            return;
        }
        this.world.setBodyControl(handle, { property: 'enabled', value: true });
        this.active = true;
        if (this.type !== 'static') {
            this.world.setVelocity(handle, { x: this.pendingLinear.x * PHYSICS_2D_PTM_RATIO, y: this.pendingLinear.y * PHYSICS_2D_PTM_RATIO });
            if (!this.world.readBodyProperties(handle).fixedRotation) {
                this.world.setBodyControl(handle, { property: 'angularVelocity', value: this.pendingAngular });
            }
            if (this.type === 'dynamic' && !this.pendingAwake && this.rigidBody.allowSleep) {
                this.world.setBodyControl(handle, { property: 'awake', value: false });
            }
        }
    }

    onEnable (): void { this.setActive(true); }
    onDisable (): void { if (!this.destroyRequested) this.setActive(false); }
    onDestroy (): void {
        this.destroyRequested = true;
        this.desiredActive = false;
        this.schedule();
    }
    isActive (): boolean { return this.active && !this.destroyRequested; }
    isContactActive (): boolean { return this.isActive() && this.desiredActive; }
    setActive (value: boolean): void {
        check(this.component && !this.destroyRequested, 'Box2D rigid body not available');
        this.desiredActive = value;
        this.schedule();
    }

    setType (value: ERigidBody2DType): void {
        // Cocos maps Animated to Kinematic before dispatch; check component too.
        if (this.rigidBody.type === ERigidBody2DType.Animated) throw new Box2DUnsupportedError('Animated RigidBody2D');
        const type = bodyType(value);
        check(!this.destroyRequested, 'Box2D rigid body destroyed');
        if (this.handle && this.type !== type) {
            this.releaseJoints();
            this.world.setBodyType(this.handle, type);
        }
        this.type = type;
        if (type === 'static') { this.pendingLinear = { x: 0, y: 0 }; this.pendingAngular = 0; }
    }

    private control (control: Physics2DBodyControl): void {
        check(!this.destroyRequested, 'Box2D rigid body destroyed');
        // Before deferred initialization the component owns serialized settings.
        if (this.handle) this.world.setBodyControl(this.handle, control);
    }
    setLinearDamping (v: number): void { this.control({ property: 'linearDamping', value: v }); }
    setAngularDamping (v: number): void { this.control({ property: 'angularDamping', value: v }); }
    setGravityScale (v: number): void { this.control({ property: 'gravityScale', value: v }); }
    setFixedRotation (v: boolean): void {
        this.control({ property: 'fixedRotation', value: v });
        if (v) this.pendingAngular = 0;
    }
    setAllowSleep (v: boolean): void { this.control({ property: 'allowSleep', value: v }); }
    wakeUp (): void {
        this.pendingAwake = true;
        if (this.isActive() && this.type !== 'static') this.control({ property: 'awake', value: true });
    }
    sleep (): void {
        this.pendingAwake = false;
        if (this.isActive() && this.type === 'dynamic') this.control({ property: 'awake', value: false });
    }
    getMass (): number { return this.world.readBodyProperties(this.requireHandle()).mass; }
    getInertia (): number { return this.world.readBodyProperties(this.requireHandle()).inertia; }

    getLinearVelocity<Out extends IVec2Like> (out: Out): Out {
        if (!this.isActive()) return assign(out, this.pendingLinear);
        return assign(out, this.world.readBody(this.requireHandle()).velocity, 1 / PHYSICS_2D_PTM_RATIO);
    }
    setLinearVelocity (value: IVec2Like): void {
        check(!this.destroyRequested, 'Box2D rigid body destroyed');
        const v = velocity(value);
        if (this.type === 'static') return;
        if (this.isActive()) this.world.setVelocity(this.requireHandle(), { x: v.x * PHYSICS_2D_PTM_RATIO, y: v.y * PHYSICS_2D_PTM_RATIO });
        this.pendingLinear = v;
    }
    getAngularVelocity (): number {
        return this.isActive() ? this.world.readBodyProperties(this.requireHandle()).angularVelocity : this.pendingAngular;
    }
    setAngularVelocity (value: number): void {
        check(!this.destroyRequested, 'Box2D rigid body destroyed');
        const v = angularVelocity(value);
        if (this.type === 'static') return;
        if (this.isActive()) this.control({ property: 'angularVelocity', value: v });
        this.pendingAngular = v;
    }

    private query<Out extends IVec2Like> (query: Physics2DBodyQuery, out: Out): Out {
        return assign(out, this.world.queryBodyVector(this.requireHandle(), query));
    }
    getLinearVelocityFromWorldPoint<Out extends IVec2Like> (input: IVec2Like, out: Out): Out { return this.query({ kind: 'worldPointVelocity', input }, out); }
    getLocalVector<Out extends IVec2Like> (input: IVec2Like, out: Out): Out { return this.query({ kind: 'localVector', input }, out); }
    getWorldVector<Out extends IVec2Like> (input: IVec2Like, out: Out): Out { return this.query({ kind: 'worldVector', input }, out); }
    getLocalPoint<Out extends IVec2Like> (input: IVec2Like, out: Out): Out { return this.query({ kind: 'localPoint', input }, out); }
    getWorldPoint<Out extends IVec2Like> (input: IVec2Like, out: Out): Out { return this.query({ kind: 'worldPoint', input }, out); }
    getLocalCenter<Out extends IVec2Like> (out: Out): Out { return this.query({ kind: 'localCenter' }, out); }
    getWorldCenter<Out extends IVec2Like> (out: Out): Out { return this.query({ kind: 'worldCenter' }, out); }

    private action (action: Physics2DBodyAction): void { this.world.applyBodyAction(this.requireHandle(), action); }
    applyForce (value: Vec2, point: Vec2, wake: boolean): void { this.action({ kind: 'forceAtPoint', value, point, wake }); }
    applyForceToCenter (value: Vec2, wake: boolean): void { this.action({ kind: 'forceAtCenter', value, wake }); }
    applyTorque (value: number, wake: boolean): void { this.action({ kind: 'torque', value, wake }); }
    applyLinearImpulse (value: Vec2, point: Vec2, wake: boolean): void { this.action({ kind: 'impulseAtPoint', value, point, wake }); }
    applyLinearImpulseToCenter (value: Vec2, wake: boolean): void { this.action({ kind: 'impulseAtCenter', value, wake }); }
    applyAngularImpulse (value: number, wake: boolean): void { this.action({ kind: 'angularImpulse', value, wake }); }
}
