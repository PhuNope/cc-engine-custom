import { Vec2 } from '../../core';
import type { IVec2Like, Rect } from '../../core';
import type { IPhysicsWorld } from '../spec/i-physics-world';
import type { Collider2D } from '../framework/components/colliders/collider-2d';
import type { RaycastResult2D } from '../framework/physics-types';
import { ERaycast2DType, PHYSICS_2D_PTM_RATIO } from '../framework/physics-types';
import type { Physics2DBackendPlugin } from '../framework/physics-selector';
import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';
import { Box2DV3HostWorld } from './host-world';
import type { Box2DV3Host, Box2DV3BodyType, Box2DV3BodyState, Box2DV3BodyControl, Box2DV3BodyProperties, Box2DV3BodyAction, Box2DV3BodyQuery, Box2DV3Vec2, Box2DV3ShapeDesc, Box2DV3ShapeMaterial, Box2DV3ShapeFilter, Box2DV3StepEvent, Box2DV3Query, Box2DV3QueryHit, Box2DV3DistanceJointDesc, Box2DV3DistanceJointState, Box2DV3SpringJointDesc, Box2DV3SpringTuning, Box2DV3RevoluteJointDesc, Box2DV3RevoluteSettings, Box2DV3RevoluteState, Box2DV3PrismaticJointDesc, Box2DV3PrismaticSettings, Box2DV3PrismaticState, Box2DV3WeldJointDesc, Box2DV3WeldTuning, Box2DV3WheelJointDesc, Box2DV3WheelSettings, Box2DV3WheelState } from './host-world';
import { Box2DV3SceneSync } from './scene-sync';
import type { Box2DV3SceneBinding, Box2DV3ScenePose } from './scene-sync';
import { Box2DV3ContactDispatcher } from './contact-events';
import type { Box2DV3ContactBinding, Box2DV3ContactEmitter } from './contact-events';

export interface Box2DV3PhysicsWorldOptions {
    readonly capacity: number;
    readonly solverSubsteps: number;
}
export type Box2DV3BodyScenePort = Pick<Box2DV3SceneBinding, 'readPose' | 'writePose'>;
interface BodyEntry {
    type: Box2DV3BodyType;
    readonly shapes: Set<PhysicsHandle>;
    readonly joints: Set<PhysicsHandle>;
}
type Phase = 'idle' | 'busy' | 'faulted' | 'closed';

function check (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}

export class Box2DV3UnsupportedError extends Error {
    constructor (readonly operation: string) {
        super('[box2d-v3] Unsupported operation: ' + operation);
        this.name = 'Box2DV3UnsupportedError';
    }
}

/** Concrete IPhysicsWorld, with a deliberately limited adapter-side body/shape
 * API. Not a complete RigidBody2D or Collider2D backend yet.
 * Engine schedules steps; Box2D solver substeps are a different setting. */
export class Box2DV3PhysicsWorld<W extends object> implements IPhysicsWorld {
    private readonly hostWorld: Box2DV3HostWorld<W>;
    private readonly sync: Box2DV3SceneSync<W>;
    private readonly bodies = new Map<PhysicsHandle, BodyEntry>();
    private readonly shapes = new Map<PhysicsHandle, PhysicsHandle>();
    private readonly joints = new Map<PhysicsHandle, readonly [PhysicsHandle, PhysicsHandle]>();
    private phase: Phase = 'idle';
    private readonly scenePreparations = new Set<() => void>();
    private preparingScene = false;
    private contactDispatcher: Box2DV3ContactDispatcher | undefined;
    private dispatchingContacts = false;
    private readonly colliderBindings = new Map<PhysicsHandle, Box2DV3ContactBinding>();

    constructor (host: Box2DV3Host<W>, options: Box2DV3PhysicsWorldOptions) {
        check(typeof host.setGravity === 'function' && typeof host.setAllowSleep === 'function'
            && typeof host.setTransform === 'function', 'Box2D scene controls required');
        this.hostWorld = new Box2DV3HostWorld(host, {
            gravity: { x: 0, y: -10 * PHYSICS_2D_PTM_RATIO },
            unitsPerMeter: PHYSICS_2D_PTM_RATIO,
            capacity: options.capacity,
            solverSubsteps: options.solverSubsteps,
        });
        this.sync = new Box2DV3SceneSync(this.hostWorld);
    }

    /** No native context pointer or raw upstream ID is exposed. */
    get impl (): Box2DV3PhysicsWorld<W> { return this; }
    get debugDrawFlags (): number { return 0; }
    set debugDrawFlags (flags: number) {
        if (flags !== 0) throw new Box2DV3UnsupportedError('debugDraw');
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

    queryShapes (query: Box2DV3Query, mask = 0xffffffff, capacity = 4096): readonly Box2DV3QueryHit[] {
        return this.run(() => this.hostWorld.queryShapes(query, mask, capacity));
    }

    private colliderFor (shape: PhysicsHandle): Collider2D | undefined {
        const binding = this.colliderBindings.get(shape);
        return binding?.isActive() ? binding.collider : undefined;
    }

    raycast (p1: IVec2Like, p2: IVec2Like, type: ERaycast2DType, mask: number): RaycastResult2D[] {
        if (!this.componentEventsEnabled || !this.supportsQueries) throw new Box2DV3UnsupportedError('raycast');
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

    private overlap (query: Box2DV3Query): readonly Collider2D[] {
        const colliders = new Set<Collider2D>();
        for (const hit of this.queryShapes(query)) {
            const collider = this.colliderFor(hit.shape);
            if (collider) colliders.add(collider);
        }
        return Array.from(colliders);
    }
    testPoint (p: Vec2): readonly Collider2D[] {
        if (!this.componentEventsEnabled || !this.supportsQueries) throw new Box2DV3UnsupportedError('testPoint');
        return this.overlap({ kind: 'point', point: p });
    }
    testAABB (rect: Rect): readonly Collider2D[] {
        if (!this.componentEventsEnabled || !this.supportsQueries) throw new Box2DV3UnsupportedError('testAABB');
        return this.overlap({ kind: 'aabb', min: { x: rect.xMin, y: rect.yMin }, max: { x: rect.xMax, y: rect.yMax } });
    }
    drawDebug (): void { throw new Box2DV3UnsupportedError('debugDraw'); }

    /** Static is scene-authoritative. Dynamic and velocity-driven kinematic
     * bodies are solver-authoritative. Animated bodies are not supported. */
    createBody (type: Box2DV3BodyType, scene: Box2DV3BodyScenePort): PhysicsHandle {
        return this.run(() => {
            check(type === 'static' || type === 'dynamic' || type === 'kinematic', 'Unsupported Box2D body type');
            const pose = scene.readPose();
            check(pose && pose.position && Number.isFinite(pose.position.x) && Number.isFinite(pose.position.y)
                && Number.isFinite(pose.angle), 'Invalid Box2D scene pose');
            const initial = { position: { x: pose.position.x, y: pose.position.y },
                angle: Math.atan2(Math.sin(pose.angle), Math.cos(pose.angle)) };
            const body = this.hostWorld.createBody(type, initial.position, initial.angle);
            const entry: BodyEntry = { type, shapes: new Set(), joints: new Set() };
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
                    throw new Error('Box2D body attach failed: ' + String(error) + '; rollback failed: ' + String(cleanupError));
                }
                throw error;
            }
        });
    }

    private createShape (body: PhysicsHandle, create: () => PhysicsHandle): PhysicsHandle {
        return this.run(() => {
            const entry = this.body(body);
            const shape = create();
            entry.shapes.add(shape);
            this.shapes.set(shape, body);
            return shape;
        });
    }

    createCircle (body: PhysicsHandle, radius: number, density: number): PhysicsHandle {
        return this.createShape(body, () => this.hostWorld.createCircle(body, radius, density));
    }

    createBox (body: PhysicsHandle, halfWidth: number, halfHeight: number, density: number): PhysicsHandle {
        return this.createShape(body, () => this.hostWorld.createBox(body, halfWidth, halfHeight, density));
    }

    get supportsStepEvents (): boolean { return this.hostWorld.supportsStepEvents; }

    enableStepEvents (capacity = 4096): void { this.run(() => this.hostWorld.enableStepEvents(capacity)); }
    readStepEvents (): readonly Box2DV3StepEvent[] { return this.run(() => this.hostWorld.readStepEvents()); }

    get componentEventsEnabled (): boolean { return this.contactDispatcher !== undefined; }

    enableComponentEvents (emitSystem: Box2DV3ContactEmitter, capacity = 4096): void {
        this.run(() => {
            check(!this.contactDispatcher && typeof emitSystem === 'function', 'Invalid Box2D component event registration');
            this.hostWorld.enableStepEvents(capacity);
            this.contactDispatcher = new Box2DV3ContactDispatcher(emitSystem);
        });
    }

    bindColliderEvents (shape: PhysicsHandle, binding: Box2DV3ContactBinding): void {
        this.run(() => {
            check(this.shapes.has(shape), 'Stale or foreign Box2D shape');
            this.contactDispatcher?.bind(shape, binding);
            this.colliderBindings.set(shape, binding);
        });
    }

    get supportsConfiguredShapes (): boolean { return this.hostWorld.supportsConfiguredShapes; }

    createConfiguredShape (body: PhysicsHandle, desc: Box2DV3ShapeDesc): PhysicsHandle {
        return this.createShape(body, () => this.hostWorld.createConfiguredShape(body, desc));
    }

    readShapeMaterial (shape: PhysicsHandle): Box2DV3ShapeMaterial {
        return this.run(() => {
            check(this.shapes.has(shape), 'Stale or foreign Box2D shape');
            return this.hostWorld.readShapeMaterial(shape);
        });
    }

    get supportsShapeFiltering (): boolean { return this.hostWorld.supportsShapeFiltering; }

    setShapeFilter (shape: PhysicsHandle, filter: Box2DV3ShapeFilter): void {
        this.run(() => {
            check(this.shapes.has(shape), 'Stale or foreign Box2D shape');
            this.hostWorld.setShapeFilter(shape, filter);
        });
    }

    readShapeFilter (shape: PhysicsHandle): Box2DV3ShapeFilter {
        return this.run(() => {
            check(this.shapes.has(shape), 'Stale or foreign Box2D shape');
            return this.hostWorld.readShapeFilter(shape);
        });
    }

    destroyShape (shape: PhysicsHandle): void {
        this.run(() => {
            const body = this.shapes.get(shape);
            check(body, 'Stale or foreign Box2D shape');
            this.hostWorld.destroyShape(shape);
            this.body(body).shapes.delete(shape);
            this.shapes.delete(shape);
            this.contactDispatcher?.unbind(shape);
            this.colliderBindings.delete(shape);
        });
    }

    get supportsDistanceJoints (): boolean { return this.hostWorld.supportsDistanceJoints; }

    get supportsRopeJoints (): boolean { return this.hostWorld.supportsRopeJoints; }

    createDistanceJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Box2DV3DistanceJointDesc): PhysicsHandle {
        return this.createJointResource(bodyA, bodyB, () => this.hostWorld.createDistanceJoint(bodyA, bodyB, desc));
    }

    createRopeJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Box2DV3DistanceJointDesc): PhysicsHandle {
        return this.createJointResource(bodyA, bodyB, () => this.hostWorld.createRopeJoint(bodyA, bodyB, desc));
    }

    get supportsSpringJoints (): boolean { return this.hostWorld.supportsSpringJoints; }

    createSpringJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Box2DV3SpringJointDesc): PhysicsHandle {
        return this.createJointResource(bodyA, bodyB, () => this.hostWorld.createSpringJoint(bodyA, bodyB, desc));
    }

    setSpringTuning (joint: PhysicsHandle, tuning: Box2DV3SpringTuning): void {
        this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            this.hostWorld.setSpringTuning(joint, tuning);
        });
    }

    readSpringTuning (joint: PhysicsHandle): Box2DV3SpringTuning {
        return this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            return this.hostWorld.readSpringTuning(joint);
        });
    }

    get supportsRevoluteJoints (): boolean { return this.hostWorld.supportsRevoluteJoints; }

    createRevoluteJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Box2DV3RevoluteJointDesc): PhysicsHandle {
        return this.createJointResource(bodyA, bodyB, () => this.hostWorld.createRevoluteJoint(bodyA, bodyB, desc));
    }

    setRevoluteSettings (joint: PhysicsHandle, settings: Box2DV3RevoluteSettings): void {
        this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            this.hostWorld.setRevoluteSettings(joint, settings);
        });
    }

    readRevoluteState (joint: PhysicsHandle): Box2DV3RevoluteState {
        return this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            return this.hostWorld.readRevoluteState(joint);
        });
    }

    get supportsPrismaticJoints (): boolean { return this.hostWorld.supportsPrismaticJoints; }

    createPrismaticJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Box2DV3PrismaticJointDesc): PhysicsHandle {
        return this.createJointResource(bodyA, bodyB, () => this.hostWorld.createPrismaticJoint(bodyA, bodyB, desc));
    }

    setPrismaticSettings (joint: PhysicsHandle, settings: Box2DV3PrismaticSettings): void {
        this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            this.hostWorld.setPrismaticSettings(joint, settings);
        });
    }

    readPrismaticState (joint: PhysicsHandle): Box2DV3PrismaticState {
        return this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            return this.hostWorld.readPrismaticState(joint);
        });
    }

    get supportsWeldJoints (): boolean { return this.hostWorld.supportsWeldJoints; }

    createWeldJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Box2DV3WeldJointDesc): PhysicsHandle {
        return this.createJointResource(bodyA, bodyB, () => this.hostWorld.createWeldJoint(bodyA, bodyB, desc));
    }

    setWeldTuning (joint: PhysicsHandle, tuning: Box2DV3WeldTuning): void {
        this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            this.hostWorld.setWeldTuning(joint, tuning);
        });
    }

    readWeldTuning (joint: PhysicsHandle): Box2DV3WeldTuning {
        return this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            return this.hostWorld.readWeldTuning(joint);
        });
    }

    get supportsWheelJoints (): boolean { return this.hostWorld.supportsWheelJoints; }

    createWheelJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Box2DV3WheelJointDesc): PhysicsHandle {
        return this.createJointResource(bodyA, bodyB, () => this.hostWorld.createWheelJoint(bodyA, bodyB, desc));
    }

    setWheelSettings (joint: PhysicsHandle, settings: Box2DV3WheelSettings): void {
        this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            this.hostWorld.setWheelSettings(joint, settings);
        });
    }

    readWheelState (joint: PhysicsHandle): Box2DV3WheelState {
        return this.run(() => {
            check(this.joints.has(joint), 'Stale or foreign Box2D joint');
            return this.hostWorld.readWheelState(joint);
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

    readDistanceJoint (joint: PhysicsHandle): Box2DV3DistanceJointState {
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

    readBody (body: PhysicsHandle): Box2DV3BodyState {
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

    setBodyControl (body: PhysicsHandle, control: Box2DV3BodyControl): void {
        this.run(() => {
            this.body(body);
            this.hostWorld.setBodyControl(body, control);
            if (control.property === 'enabled') {
                this.sync.setActive(body, control.value);
                if (!control.value) {
                    for (const shape of this.body(body).shapes) this.contactDispatcher?.retire(shape);
                }
            }
        });
    }

    readBodyProperties (body: PhysicsHandle): Box2DV3BodyProperties {
        return this.run(() => {
            this.body(body);
            return this.hostWorld.readBodyProperties(body);
        });
    }

    get supportsBodyDynamics (): boolean { return this.hostWorld.supportsBodyDynamics; }

    applyBodyAction (body: PhysicsHandle, action: Box2DV3BodyAction): void {
        this.run(() => {
            this.body(body);
            this.hostWorld.applyBodyAction(body, action);
        });
    }

    queryBodyVector (body: PhysicsHandle, query: Box2DV3BodyQuery): Box2DV3Vec2 {
        return this.run(() => {
            this.body(body);
            return this.hostWorld.queryBodyVector(body, query);
        });
    }

    get supportsBodyTypeChanges (): boolean { return this.hostWorld.supportsBodyTypeChanges; }

    setBodyType (body: PhysicsHandle, type: Box2DV3BodyType): void {
        this.run(() => {
            const entry = this.body(body);
            this.hostWorld.setBodyType(body, type);
            entry.type = type;
        });
    }

    /** Explicit dynamic/kinematic teleport. Static movement comes from scene. */
    teleport (body: PhysicsHandle, pose: Box2DV3ScenePose): void {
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
export function createBox2DV3WorldPlugin<W extends object> (host: Box2DV3Host<W>,
    options: Box2DV3PhysicsWorldOptions): Physics2DBackendPlugin {
    const config = Object.freeze({ capacity: options.capacity, solverSubsteps: options.solverSubsteps });
    class World extends Box2DV3PhysicsWorld<W> {
        constructor () { super(host, config); }
    }
    return {
        apiVersion: 1,
        id: 'cocos.box2d-v3-world',
        version: '0.1.0',
        adapters: { PhysicsWorld: World },
        operations: { raycast: false, testPoint: false, testAABB: false, softBody: false, cloth: false, rigidDeformableCoupling: false },
    };
}
