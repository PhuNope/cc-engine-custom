import { Vec2 } from '../../core';
import type { IVec2Like, Rect } from '../../core';
import type { IPhysicsWorld } from '../spec/i-physics-world';
import type { Physics2DDebugPrimitive, Physics2DDebugSnapshot } from '../spec/physics2d-debug';
import { admittedDebugShape, appendDebugShape } from './debug-snapshot';
import type { Collider2D } from '../framework/components/colliders/collider-2d';
import type { RaycastResult2D } from '../framework/physics-types';
import { ERaycast2DType, PHYSICS_2D_PTM_RATIO } from '../framework/physics-types';
import type { Physics2DBackendPlugin } from '../framework/physics-selector';
import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';
import { Box2DHostWorld } from './host-world';
import type { Physics2DHost, Physics2DBodyType, Physics2DBodyState, Physics2DBodyControl, Physics2DBodyProperties, Physics2DBodyAction, Physics2DBodyQuery, Physics2DVec2, Physics2DShapeDesc, Physics2DShapeMaterial, Physics2DShapeFilter, Physics2DStepEvent, Physics2DQuery, Physics2DQueryHit, Physics2DDistanceJointDesc, Physics2DDistanceJointState, Physics2DSpringJointDesc, Physics2DSpringTuning, Physics2DRevoluteJointDesc, Physics2DRevoluteSettings, Physics2DRevoluteState, Physics2DPrismaticJointDesc, Physics2DPrismaticSettings, Physics2DPrismaticState, Physics2DWeldJointDesc, Physics2DWeldTuning, Physics2DWheelJointDesc, Physics2DWheelSettings, Physics2DWheelState, Physics2DMouseJointDesc, Physics2DMouseSettings, Physics2DMouseState, Physics2DRelativeJointDesc, Physics2DRelativeSettings, Physics2DRelativeState } from './host-world';
import { Physics2DSceneSync } from './scene-sync';
import type { Physics2DSceneBinding, Physics2DScenePose } from './scene-sync';
import { Physics2DContactDispatcher } from './contact-events';
import type { Physics2DContactBinding, Physics2DContactEmitter } from './contact-events';

export interface Physics2DWorldOptions {
    readonly capacity: number;
    readonly solverSubsteps: number;
}
export type Physics2DBodyScenePort = Pick<Physics2DSceneBinding, 'readPose' | 'writePose'>;
interface BodyEntry {
    type: Physics2DBodyType;
    enabled: boolean;
    readonly shapes: Set<PhysicsHandle>;
    readonly joints: Set<PhysicsHandle>;
}
type Phase = 'idle' | 'busy' | 'faulted' | 'closed';

function check (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}

export class Box2DUnsupportedError extends Error {
    constructor (readonly operation: string) {
        super('[box2d-v3] Unsupported operation: ' + operation);
        this.name = 'Box2DUnsupportedError';
    }
}

/** Concrete IPhysicsWorld, with a deliberately limited adapter-side body/shape
 * API. Not a complete RigidBody2D or Collider2D backend yet.
 * Engine schedules steps; Box2D solver substeps are a different setting. */
export class Box2DPhysicsWorld<W extends object> implements IPhysicsWorld {
    private readonly hostWorld: Box2DHostWorld<W>;
    private readonly sync: Physics2DSceneSync<W>;
    private readonly bodies = new Map<PhysicsHandle, BodyEntry>();
    private readonly shapes = new Map<PhysicsHandle, { readonly body: PhysicsHandle; readonly geometry: Physics2DShapeDesc }>();
    private readonly joints = new Map<PhysicsHandle, readonly [PhysicsHandle, PhysicsHandle]>();
    private phase: Phase = 'idle';
    private readonly scenePreparations = new Set<() => void>();
    private preparingScene = false;
    private contactDispatcher: Physics2DContactDispatcher | undefined;
    private dispatchingContacts = false;
    private readonly colliderBindings = new Map<PhysicsHandle, Physics2DContactBinding>();

    constructor (host: Physics2DHost<W>, options: Physics2DWorldOptions) {
        check(typeof host.setGravity === 'function' && typeof host.setAllowSleep === 'function'
            && typeof host.setTransform === 'function', 'Box2D scene controls required');
        this.hostWorld = new Box2DHostWorld(host, {
            gravity: { x: 0, y: -10 * PHYSICS_2D_PTM_RATIO },
            unitsPerMeter: PHYSICS_2D_PTM_RATIO,
            capacity: options.capacity,
            solverSubsteps: options.solverSubsteps,
        });
        this.sync = new Physics2DSceneSync(this.hostWorld);
    }

    /** No native context pointer or raw upstream ID is exposed. */
    get impl (): Box2DPhysicsWorld<W> { return this; }
    get debugDrawFlags (): number { return 0; }
    set debugDrawFlags (flags: number) {
        if (flags !== 0) throw new Box2DUnsupportedError('debugDraw');
    }

    private run<T> (fn: () => T): T {
        check(this.phase === 'idle', 'Box2D physics world unavailable: ' + this.phase);
        this.phase = 'busy';
        try { return fn(); } finally { if (this.phase === 'busy') this.phase = 'idle'; }
    }

    private body (handle: PhysicsHandle): BodyEntry {
        const value = this.bodies.get(handle);
        check(value, 'Stale or foreign Box2D body');
        return value;
    }

    /** IPhysicsWorld receives gravity in meters/s² from PhysicsSystem2D.
     * HostWorld receives game units/s², then converts at its native boundary. */
    setGravity (v: IVec2Like): void {
        this.run(() => this.hostWorld.setGravity({ x: v.x * PHYSICS_2D_PTM_RATIO, y: v.y * PHYSICS_2D_PTM_RATIO }));
    }

    setAllowSleep (v: boolean): void {
        this.run(() => this.hostWorld.setAllowSleep(v));
    }

    step (dt: number, _velocityIterations?: number, _positionIterations?: number): void {
        // Box2D V3 uses configured solver substeps, not legacy iterations.
        check(!this.preparingScene && !this.dispatchingContacts, 'Cannot step during Box2D scene preparation or contact dispatch');
        const events = this.run(() => {
            this.hostWorld.stepFixed(dt);
            return this.contactDispatcher ? this.hostWorld.readStepEvents() : undefined;
        });
        // Dispatch outside the native and world mutation gate, once per actual
        // engine fixed tick, before a later tick overwrites its snapshot.
        if (events && this.contactDispatcher) {
            this.dispatchingContacts = true;
            try { this.contactDispatcher.dispatch(events); }
            finally { this.dispatchingContacts = false; }
        }
    }

    /** Component preparation is outside the world mutation gate: callbacks may
     * create/destroy shapes. No nested step/sync/close is permitted. */
    registerScenePreparation (prepare: () => void): () => void {
        check(this.phase === 'idle', 'Box2D world unavailable');
        this.scenePreparations.add(prepare);
        return () => { this.scenePreparations.delete(prepare); };
    }

    syncSceneToPhysics (): void {
        check(this.phase === 'idle' && !this.preparingScene && !this.dispatchingContacts, 'Reentrant Box2D scene preparation');
        this.preparingScene = true;
        try {
            for (const prepare of Array.from(this.scenePreparations)) {
                if (this.scenePreparations.has(prepare)) prepare();
            }
        } finally { this.preparingScene = false; }
        this.run(() => this.sync.syncSceneToPhysics());
    }
    syncPhysicsToScene (): void {
        check(!this.preparingScene && !this.dispatchingContacts, 'Cannot write scene during Box2D scene preparation or contact dispatch');
        this.run(() => this.sync.syncPhysicsToScene());
    }

    get supportsQueries (): boolean { return this.hostWorld.supportsQueries; }

    queryShapes (query: Physics2DQuery, mask = 0xffffffff, capacity = 4096): readonly Physics2DQueryHit[] {
        return this.run(() => this.hostWorld.queryShapes(query, mask, capacity));
    }

    private colliderFor (shape: PhysicsHandle): Collider2D | undefined {
        const binding = this.colliderBindings.get(shape);
        return binding?.isActive() ? binding.collider : undefined;
    }

    raycast (p1: IVec2Like, p2: IVec2Like, type: ERaycast2DType, mask: number): RaycastResult2D[] {
        if (!this.componentEventsEnabled || !this.supportsQueries) throw new Box2DUnsupportedError('raycast');
        check(type === ERaycast2DType.Closest || type === ERaycast2DType.Any || type === ERaycast2DType.All
            || type === ERaycast2DType.AllClosest, 'Invalid Box2D raycast type');
        const results: RaycastResult2D[] = [];
        const seen = new Set<Collider2D>();
        for (const hit of this.queryShapes({ kind: 'ray', from: p1, to: p2 }, mask)) {
            const collider = this.colliderFor(hit.shape);
            if (!collider || (type === ERaycast2DType.AllClosest && seen.has(collider))) continue;
            seen.add(collider);
            results.push({ collider, fixtureIndex: 0, point: new Vec2(hit.point.x, hit.point.y),
                normal: new Vec2(hit.normal.x, hit.normal.y), fraction: hit.fraction });
            if (type === ERaycast2DType.Closest || type === ERaycast2DType.Any) break;
        }
        return results;
    }

    private overlap (query: Physics2DQuery): readonly Collider2D[] {
        const colliders = new Set<Collider2D>();
        for (const hit of this.queryShapes(query)) {
            const collider = this.colliderFor(hit.shape);
            if (collider) colliders.add(collider);
        }
        return Array.from(colliders);
    }
    testPoint (p: Vec2): readonly Collider2D[] {
        if (!this.componentEventsEnabled || !this.supportsQueries) throw new Box2DUnsupportedError('testPoint');
        return this.overlap({ kind: 'point', point: p });
    }
    testAABB (rect: Rect): readonly Collider2D[] {
        if (!this.componentEventsEnabled || !this.supportsQueries) throw new Box2DUnsupportedError('testAABB');
        return this.overlap({ kind: 'aabb', min: { x: rect.xMin, y: rect.yMin }, max: { x: rect.xMax, y: rect.yMax } });
    }
    drawDebug (): void { throw new Box2DUnsupportedError('debugDraw'); }

    /** Read solver poses in one bounded batch. Shape geometry comes from
     * admitted descriptors, not a live Component or scene transform.
     * Internal world-origin bodies are included if enabled. */
    captureDebugSnapshot (maxPrimitives = 4096): Physics2DDebugSnapshot {
        check(!this.preparingScene && !this.dispatchingContacts, 'Cannot capture debug snapshot during Box2D preparation or contact dispatch');
        check(Number.isInteger(maxPrimitives) && maxPrimitives >= 1 && maxPrimitives <= 65536,
            'Invalid Physics2D debug primitive budget');
        return this.run(() => {
            let count = 0;
            const add = (n: number): void => {
                count += n;
                check(count <= maxPrimitives, 'Physics2D debug primitive budget exceeded');
            };
            const handles: PhysicsHandle[] = [];
            this.bodies.forEach((entry, handle) => {
                if (!entry.enabled) return;
                add(1);
                handles.push(handle);
            });
            this.shapes.forEach(entry => { if (this.body(entry.body).enabled) add(2); });
            this.joints.forEach(pair => { if (this.body(pair[0]).enabled && this.body(pair[1]).enabled) add(1); });
            const states = this.hostWorld.readBodies(handles);
            check(states.length === handles.length, 'Invalid debug body snapshot count');
            const poses = new Map<PhysicsHandle, Physics2DBodyState>();
            const primitives: Physics2DDebugPrimitive[] = [];
            handles.forEach((handle, i) => {
                const state = states[i];
                poses.set(handle, state);
                primitives.push(Object.freeze({ kind: 'body-origin', position: Object.freeze({ ...state.position }),
                    bodyType: this.body(handle).type }));
            });
            this.shapes.forEach(entry => {
                const pose = poses.get(entry.body);
                if (pose) appendDebugShape(primitives, entry.geometry, pose);
            });
            this.joints.forEach(pair => {
                const a = poses.get(pair[0]), b = poses.get(pair[1]);
                if (a && b) primitives.push(Object.freeze({ kind: 'joint-link',
                    from: Object.freeze({ ...a.position }), to: Object.freeze({ ...b.position }) }));
            });
            check(primitives.length === count, 'Invalid debug primitive count');
            return Object.freeze({ version: 1, units: 'game-units', primitives: Object.freeze(primitives) });
        });
    }

    /** Static is scene-authoritative. Dynamic and velocity-driven kinematic
     * bodies are solver-authoritative. Animated bodies are not supported. */
    createBody (type: Physics2DBodyType, scene: Physics2DBodyScenePort): PhysicsHandle {
        return this.run(() => {
            check(type === 'static' || type === 'dynamic' || type === 'kinematic', 'Unsupported Box2D body type');
            const pose = scene.readPose();
            check(pose && pose.position && Number.isFinite(pose.position.x) && Number.isFinite(pose.position.y)
                && Number.isFinite(pose.angle), 'Invalid Box2D scene pose');
            const initial = { position: { x: pose.position.x, y: pose.position.y },
                angle: Math.atan2(Math.sin(pose.angle), Math.cos(pose.angle)) };
            const body = this.hostWorld.createBody(type, initial.position, initial.angle);
            const entry: BodyEntry = { type, enabled: true, shapes: new Set(), joints: new Set() };
            this.bodies.set(body, entry);
            try {
                this.sync.attach(body, {
                    get authority () { return entry.type === 'static' ? 'scene' : 'solver'; },
                    readPose: () => scene.readPose(),
                    writePose: value => scene.writePose(value),
                }, initial);
                return body;
            } catch (error) {
                // Keep the world closeable even when the host itself faults.
                try { this.hostWorld.destroyBody(body); this.bodies.delete(body); }
                catch (cleanupError) {
                    this.phase = 'faulted';
                    // Retain the original stack even if fail-closed rollback cannot run.
                    const original = error instanceof Error ? error.stack || error.message : String(error);
                    const rollback = cleanupError instanceof Error ? cleanupError.stack || cleanupError.message : String(cleanupError);
                    throw new Error('Box2D body attach failed: ' + original + '; rollback failed: ' + rollback);
                }
                throw error;
            }
        });
    }

    private createShape (body: PhysicsHandle, desc: Physics2DShapeDesc, create: (input: Physics2DShapeDesc) => PhysicsHandle): PhysicsHandle {
        return this.run(() => {
            const entry = this.body(body);
            // Read caller-owned data once, before any host call. Preserve
            // admission validation of the original descriptor by the host.
            const input = { ...desc, center: { x: desc.center.x, y: desc.center.y } } as Physics2DShapeDesc;
            const geometry = admittedDebugShape(input, PHYSICS_2D_PTM_RATIO);
            const shape = create(input);
            entry.shapes.add(shape);
            this.shapes.set(shape, { body, geometry });
            return shape;
        });
    }

    createCircle (body: PhysicsHandle, radius: number, density: number): PhysicsHandle {
        return this.createShape(body, { kind: 'circle', center: { x: 0, y: 0 }, radius, density, friction: 0, restitution: 0 },
            () => this.hostWorld.createCircle(body, radius, density));
    }

    createBox (body: PhysicsHandle, halfWidth: number, halfHeight: number, density: number): PhysicsHandle {
        return this.createShape(body, { kind: 'box', center: { x: 0, y: 0 }, halfWidth, halfHeight, density, friction: 0, restitution: 0 },
            () => this.hostWorld.createBox(body, halfWidth, halfHeight, density));
    }

    get supportsStepEvents (): boolean { return this.hostWorld.supportsStepEvents; }

    enableStepEvents (capacity = 4096): void { this.run(() => this.hostWorld.enableStepEvents(capacity)); }
    readStepEvents (): readonly Physics2DStepEvent[] { return this.run(() => this.hostWorld.readStepEvents()); }

    get componentEventsEnabled (): boolean { return this.contactDispatcher !== undefined; }

    enableComponentEvents (emitSystem: Physics2DContactEmitter, capacity = 4096): void {
        this.run(() => {
            check(!this.contactDispatcher && typeof emitSystem === 'function', 'Invalid Box2D component event registration');
            this.hostWorld.enableStepEvents(capacity);
            this.contactDispatcher = new Physics2DContactDispatcher(emitSystem);
        });
    }

    bindColliderEvents (shape: PhysicsHandle, binding: Physics2DContactBinding): void {
        this.run(() => {
            check(this.shapes.has(shape), 'Stale or foreign Box2D shape');
            this.contactDispatcher?.bind(shape, binding);
            this.colliderBindings.set(shape, binding);
        });
    }

    get supportsConfiguredShapes (): boolean { return this.hostWorld.supportsConfiguredShapes; }

    createConfiguredShape (body: PhysicsHandle, desc: Physics2DShapeDesc): PhysicsHandle {
        return this.createShape(body, desc, input => this.hostWorld.createConfiguredShape(body, input));
    }

    readShapeMaterial (shape: PhysicsHandle): Physics2DShapeMaterial {
        return this.run(() => {
            check(this.shapes.has(shape), 'Stale or foreign Box2D shape');
            return this.hostWorld.readShapeMaterial(shape);
        });
    }

    get supportsShapeFiltering (): boolean { return this.hostWorld.supportsShapeFiltering; }

    setShapeFilter (shape: PhysicsHandle, filter: Physics2DShapeFilter): void {
        this.run(() => {
            check(this.shapes.has(shape), 'Stale or foreign Box2D shape');
            this.hostWorld.setShapeFilter(shape, filter);
        });
    }

    readShapeFilter (shape: PhysicsHandle): Physics2DShapeFilter {
        return this.run(() => {
            check(this.shapes.has(shape), 'Stale or foreign Box2D shape');
            return this.hostWorld.readShapeFilter(shape);
        });
    }

    destroyShape (shape: PhysicsHandle): void {
        this.run(() => {
            const entry = this.shapes.get(shape);
            check(entry, 'Stale or foreign Box2D shape');
            this.hostWorld.destroyShape(shape);
            this.body(entry.body).shapes.delete(shape);
            this.shapes.delete(shape);
            this.contactDispatcher?.unbind(shape);
            this.colliderBindings.delete(shape);
        });
    }

    get supportsDistanceJoints (): boolean { return this.hostWorld.supportsDistanceJoints; }

    get supportsRopeJoints (): boolean { return this.hostWorld.supportsRopeJoints; }

    createDistanceJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Physics2DDistanceJointDesc): PhysicsHandle {
        return this.createJointResource(bodyA, bodyB, () => this.hostWorld.createDistanceJoint(bodyA, bodyB, desc));
    }

    createRopeJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Physics2DDistanceJointDesc): PhysicsHandle {
        return this.createJointResource(bodyA, bodyB, () => this.hostWorld.createRopeJoint(bodyA, bodyB, desc));
    }

    get supportsSpringJoints (): boolean { return this.hostWorld.supportsSpringJoints; }

    createSpringJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Physics2DSpringJointDesc): PhysicsHandle {
        return this.createJointResource(bodyA, bodyB, () => this.hostWorld.createSpringJoint(bodyA, bodyB, desc));
    }

    setSpringTuning (joint: PhysicsHandle, tuning: Physics2DSpringTuning): void {
        this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            this.hostWorld.setSpringTuning(joint, tuning);
        });
    }

    readSpringTuning (joint: PhysicsHandle): Physics2DSpringTuning {
        return this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            return this.hostWorld.readSpringTuning(joint);
        });
    }

    get supportsRevoluteJoints (): boolean { return this.hostWorld.supportsRevoluteJoints; }

    createRevoluteJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Physics2DRevoluteJointDesc): PhysicsHandle {
        return this.createJointResource(bodyA, bodyB, () => this.hostWorld.createRevoluteJoint(bodyA, bodyB, desc));
    }

    setRevoluteSettings (joint: PhysicsHandle, settings: Physics2DRevoluteSettings): void {
        this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            this.hostWorld.setRevoluteSettings(joint, settings);
        });
    }

    readRevoluteState (joint: PhysicsHandle): Physics2DRevoluteState {
        return this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            return this.hostWorld.readRevoluteState(joint);
        });
    }

    get supportsPrismaticJoints (): boolean { return this.hostWorld.supportsPrismaticJoints; }

    createPrismaticJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Physics2DPrismaticJointDesc): PhysicsHandle {
        return this.createJointResource(bodyA, bodyB, () => this.hostWorld.createPrismaticJoint(bodyA, bodyB, desc));
    }

    setPrismaticSettings (joint: PhysicsHandle, settings: Physics2DPrismaticSettings): void {
        this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            this.hostWorld.setPrismaticSettings(joint, settings);
        });
    }

    readPrismaticState (joint: PhysicsHandle): Physics2DPrismaticState {
        return this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            return this.hostWorld.readPrismaticState(joint);
        });
    }

    get supportsWeldJoints (): boolean { return this.hostWorld.supportsWeldJoints; }

    createWeldJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Physics2DWeldJointDesc): PhysicsHandle {
        return this.createJointResource(bodyA, bodyB, () => this.hostWorld.createWeldJoint(bodyA, bodyB, desc));
    }

    setWeldTuning (joint: PhysicsHandle, tuning: Physics2DWeldTuning): void {
        this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            this.hostWorld.setWeldTuning(joint, tuning);
        });
    }

    readWeldTuning (joint: PhysicsHandle): Physics2DWeldTuning {
        return this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            return this.hostWorld.readWeldTuning(joint);
        });
    }

    get supportsWheelJoints (): boolean { return this.hostWorld.supportsWheelJoints; }

    createWheelJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Physics2DWheelJointDesc): PhysicsHandle {
        return this.createJointResource(bodyA, bodyB, () => this.hostWorld.createWheelJoint(bodyA, bodyB, desc));
    }

    setWheelSettings (joint: PhysicsHandle, settings: Physics2DWheelSettings): void {
        this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            this.hostWorld.setWheelSettings(joint, settings);
        });
    }

    readWheelState (joint: PhysicsHandle): Physics2DWheelState {
        return this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            return this.hostWorld.readWheelState(joint);
        });
    }

    get supportsMouseJoints (): boolean { return this.hostWorld.supportsMouseJoints; }

    createMouseJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Physics2DMouseJointDesc): PhysicsHandle {
        return this.createJointResource(bodyA, bodyB, () => this.hostWorld.createMouseJoint(bodyA, bodyB, desc));
    }

    setMouseSettings (joint: PhysicsHandle, settings: Physics2DMouseSettings): void {
        this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            this.hostWorld.setMouseSettings(joint, settings);
        });
    }

    readMouseState (joint: PhysicsHandle): Physics2DMouseState {
        return this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            return this.hostWorld.readMouseState(joint);
        });
    }

    get supportsRelativeJoints (): boolean { return this.hostWorld.supportsRelativeJoints; }

    createRelativeJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Physics2DRelativeJointDesc): PhysicsHandle {
        return this.createJointResource(bodyA, bodyB, () => this.hostWorld.createRelativeJoint(bodyA, bodyB, desc));
    }

    setRelativeSettings (joint: PhysicsHandle, settings: Physics2DRelativeSettings): void {
        this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            this.hostWorld.setRelativeSettings(joint, settings);
        });
    }

    readRelativeState (joint: PhysicsHandle): Physics2DRelativeState {
        return this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            return this.hostWorld.readRelativeState(joint);
        });
    }

    private createJointResource (bodyA: PhysicsHandle, bodyB: PhysicsHandle, create: () => PhysicsHandle): PhysicsHandle {
        return this.run(() => {
            const a = this.body(bodyA), b = this.body(bodyB);
            const joint = create();
            a.joints.add(joint);
            b.joints.add(joint);
            this.joints.set(joint, [bodyA, bodyB]);
            return joint;
        });
    }

    destroyJoint (joint: PhysicsHandle): void {
        this.run(() => {
            const parents = this.joints.get(joint);
            check(parents, 'Stale or foreign Box2D joint');
            this.hostWorld.destroyJoint(joint);
            this.body(parents[0]).joints.delete(joint);
            this.body(parents[1]).joints.delete(joint);
            this.joints.delete(joint);
        });
    }

    setDistanceJointLength (joint: PhysicsHandle, length: number): void {
        this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            this.hostWorld.setDistanceJointLength(joint, length);
        });
    }

    readDistanceJoint (joint: PhysicsHandle): Physics2DDistanceJointState {
        return this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            return this.hostWorld.readDistanceJoint(joint);
        });
    }

    /** Require explicit child-first destruction. This avoids invalidating a
     * still-live Collider2D adapter behind the component's back. */
    destroyBody (body: PhysicsHandle): void {
        this.run(() => {
            check(this.body(body).shapes.size === 0, 'Box2D body still owns shapes');
            check(this.body(body).joints.size === 0, 'Box2D body still owns joints');
            this.hostWorld.destroyBody(body);
            this.sync.detach(body);
            this.bodies.delete(body);
        });
    }

    readBody (body: PhysicsHandle): Physics2DBodyState {
        return this.run(() => {
            this.body(body);
            return this.hostWorld.readBodies([body])[0];
        });
    }

    setVelocity (body: PhysicsHandle, value: IVec2Like): void {
        this.run(() => {
            check(this.body(body).type !== 'static', 'Cannot set velocity on static Box2D body');
            this.hostWorld.setVelocity(body, value);
        });
    }

    get supportsBodyControls (): boolean { return this.hostWorld.supportsBodyControls; }

    setBodyControl (body: PhysicsHandle, control: Physics2DBodyControl): void {
        this.run(() => {
            this.body(body);
            this.hostWorld.setBodyControl(body, control);
            if (control.property === 'enabled') {
                this.body(body).enabled = control.value;
                this.sync.setActive(body, control.value);
                if (!control.value) {
                    for (const shape of this.body(body).shapes) this.contactDispatcher?.retire(shape);
                }
            }
        });
    }

    readBodyProperties (body: PhysicsHandle): Physics2DBodyProperties {
        return this.run(() => {
            this.body(body);
            return this.hostWorld.readBodyProperties(body);
        });
    }

    get supportsBodyDynamics (): boolean { return this.hostWorld.supportsBodyDynamics; }

    applyBodyAction (body: PhysicsHandle, action: Physics2DBodyAction): void {
        this.run(() => {
            this.body(body);
            this.hostWorld.applyBodyAction(body, action);
        });
    }

    queryBodyVector (body: PhysicsHandle, query: Physics2DBodyQuery): Physics2DVec2 {
        return this.run(() => {
            this.body(body);
            return this.hostWorld.queryBodyVector(body, query);
        });
    }

    get supportsBodyTypeChanges (): boolean { return this.hostWorld.supportsBodyTypeChanges; }

    setBodyType (body: PhysicsHandle, type: Physics2DBodyType): void {
        this.run(() => {
            const entry = this.body(body);
            this.hostWorld.setBodyType(body, type);
            entry.type = type;
        });
    }

    /** Explicit dynamic/kinematic teleport. Static movement comes from scene. */
    teleport (body: PhysicsHandle, pose: Physics2DScenePose): void {
        this.run(() => {
            check(this.body(body).type !== 'static', 'Edit static Box2D scene pose instead');
            check(Number.isFinite(pose.angle), 'Invalid Box2D scene angle');
            this.hostWorld.setTransform(body, pose.position, Math.atan2(Math.sin(pose.angle), Math.cos(pose.angle)));
        });
    }

    /** Explicit teardown for a test/adapter owner, not automatic scene unload. */
    close (): void {
        if (this.phase === 'closed') return;
        check(this.phase !== 'busy' && !this.preparingScene && !this.dispatchingContacts, 'Cannot close an active Box2D physics world');
        this.phase = 'closed';
        try { this.sync.clear(); } finally {
            this.contactDispatcher?.clear();
            this.colliderBindings.clear();
            this.scenePreparations.clear();
            this.shapes.clear();
            this.joints.clear();
            this.bodies.clear();
            this.hostWorld.close();
        }
    }
}

/** Experimental world-only plugin descriptor. Explicitly register/select
 * before PhysicsSystem2D initialization only for adapter development.
 * Missing gameplay slots are intentional and rejected by the registry. */
export function createBox2DWorldPlugin<W extends object> (host: Physics2DHost<W>,
    options: Physics2DWorldOptions): Physics2DBackendPlugin {
    const config = Object.freeze({ capacity: options.capacity, solverSubsteps: options.solverSubsteps });
    class World extends Box2DPhysicsWorld<W> {
        constructor () { super(host, config); }
    }
    return {
        apiVersion: 1,
        id: 'cocos.box2d-v3-world',
        version: '0.1.0',
        adapters: { PhysicsWorld: World },
        operations: { raycast: false, testPoint: false, testAABB: false, debugSnapshot: true, softBody: false, cloth: false, rigidDeformableCoupling: false },
    };
}
