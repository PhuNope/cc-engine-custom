import { PhysicsWorldOwner } from '../../physics-shared/world-lifecycle';
import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';

/** Projection of native ABI v1. Split the uint64 world cookie into exact
 * uint32 words; never convert it to a JS number or expose raw Box2D IDs. */
export interface Box2DV3NativeHandle {
    readonly worldHi: number;
    readonly worldLo: number;
    readonly slot: number;
    readonly generation: number;
}

export interface Box2DV3Vec2 { readonly x: number; readonly y: number }
export interface Box2DV3NativeState {
    readonly position: Box2DV3Vec2;
    readonly velocity: Box2DV3Vec2;
    readonly cosine: number;
    readonly sine: number;
}
export interface Box2DV3HostResult<T> { readonly status: number; readonly value?: T }

/** Trusted synchronous host binding. A JSB or WASM implementation marshals
 * the C ABI structs, owns the context pointer, and releases temporary memory. */
export interface Box2DV3Host<W extends object> {
    abiVersion (): number;
    createWorld (gravity: Box2DV3Vec2, capacity: number): Box2DV3HostResult<W>;
    destroyWorld (world: W): void;
    step (world: W, dt: number, substeps: number): number;
    createBody (world: W, type: 0 | 1 | 2, position: Box2DV3Vec2, angle: number): Box2DV3HostResult<Box2DV3NativeHandle>;
    createCircle (world: W, body: Box2DV3NativeHandle, radius: number, density: number): Box2DV3HostResult<Box2DV3NativeHandle>;
    createBox (world: W, body: Box2DV3NativeHandle, halfWidth: number, halfHeight: number, density: number): Box2DV3HostResult<Box2DV3NativeHandle>;
    destroyBody (world: W, body: Box2DV3NativeHandle): number;
    destroyShape (world: W, shape: Box2DV3NativeHandle): number;
    setVelocity (world: W, body: Box2DV3NativeHandle, velocity: Box2DV3Vec2): number;
    /** Additive controls: older ABI v1 hosts may omit these. */
    setGravity? (world: W, gravity: Box2DV3Vec2): number;
    setAllowSleep? (world: W, enabled: boolean): number;
    setTransform? (world: W, body: Box2DV3NativeHandle, p: Box2DV3Vec2, angle: number): number;
    setBodyProperty? (world: W, body: Box2DV3NativeHandle, property: number, value: number): number;
    /** Flat wire order: mass, inertia, angular velocity, five flags, damping x2, gravity scale. */
    readBodyProperties? (world: W, body: Box2DV3NativeHandle): Box2DV3HostResult<readonly number[]>;
    applyBodyAction? (world: W, body: Box2DV3NativeHandle, action: number, value: Box2DV3Vec2, point: Box2DV3Vec2, wake: boolean): number;
    queryBodyVector? (world: W, body: Box2DV3NativeHandle, query: number, input: Box2DV3Vec2): Box2DV3HostResult<Box2DV3Vec2>;
    setBodyType? (world: W, body: Box2DV3NativeHandle, type: 0 | 1 | 2): number;
    createConfiguredShape? (world: W, body: Box2DV3NativeHandle, desc: Box2DV3NativeShapeDesc): Box2DV3HostResult<Box2DV3NativeHandle>;
    readShapeMaterial? (world: W, shape: Box2DV3NativeHandle): Box2DV3HostResult<Box2DV3ShapeMaterial>;
    setShapeFilter? (world: W, shape: Box2DV3NativeHandle, filter: Box2DV3ShapeFilter): number;
    readShapeFilter? (world: W, shape: Box2DV3NativeHandle): Box2DV3HostResult<Box2DV3ShapeFilter>;
    createSensorShape? (world: W, body: Box2DV3NativeHandle, desc: Box2DV3NativeShapeDesc): Box2DV3HostResult<Box2DV3NativeHandle>;
    enableStepEvents? (world: W, capacity: number): number;
    readStepEvents? (world: W): Box2DV3HostResult<readonly Box2DV3NativeStepEvent[]>;
    /** Optional parallel snapshot, one nine-float row per step event. */
    readStepManifolds? (world: W): Box2DV3HostResult<readonly (readonly number[])[]>;
    queryShapes? (world: W, kind: number, a: Box2DV3Vec2, b: Box2DV3Vec2, mask: number, capacity: number): Box2DV3HostResult<readonly Box2DV3NativeQueryHit[]>;
    /** Distance joint host boundary uses meters, not game units. */
    createDistanceJoint? (world: W, a: Box2DV3NativeHandle, b: Box2DV3NativeHandle,
        desc: Box2DV3DistanceJointDesc): Box2DV3HostResult<Box2DV3NativeHandle>;
    /** Optional max-length rope creation; shares the distance length/read/destroy operations. */
    createRopeJoint? (world: W, a: Box2DV3NativeHandle, b: Box2DV3NativeHandle,
        desc: Box2DV3DistanceJointDesc): Box2DV3HostResult<Box2DV3NativeHandle>;
    createSpringJoint? (world: W, a: Box2DV3NativeHandle, b: Box2DV3NativeHandle,
        desc: Box2DV3SpringJointDesc): Box2DV3HostResult<Box2DV3NativeHandle>;
    setSpringTuning? (world: W, joint: Box2DV3NativeHandle, tuning: Box2DV3SpringTuning): number;
    readSpringTuning? (world: W, joint: Box2DV3NativeHandle): Box2DV3HostResult<Box2DV3SpringTuning>;
    createRevoluteJoint? (world: W, a: Box2DV3NativeHandle, b: Box2DV3NativeHandle,
        desc: Box2DV3RevoluteJointDesc): Box2DV3HostResult<Box2DV3NativeHandle>;
    setRevoluteSettings? (world: W, joint: Box2DV3NativeHandle, settings: Box2DV3RevoluteSettings): number;
    readRevoluteState? (world: W, joint: Box2DV3NativeHandle): Box2DV3HostResult<Box2DV3RevoluteState>;
    createPrismaticJoint? (world: W, a: Box2DV3NativeHandle, b: Box2DV3NativeHandle,
        desc: Box2DV3PrismaticJointDesc): Box2DV3HostResult<Box2DV3NativeHandle>;
    setPrismaticSettings? (world: W, joint: Box2DV3NativeHandle, settings: Box2DV3PrismaticSettings): number;
    readPrismaticState? (world: W, joint: Box2DV3NativeHandle): Box2DV3HostResult<Box2DV3PrismaticState>;
    createWeldJoint? (world: W, a: Box2DV3NativeHandle, b: Box2DV3NativeHandle,
        desc: Box2DV3WeldJointDesc): Box2DV3HostResult<Box2DV3NativeHandle>;
    setWeldTuning? (world: W, joint: Box2DV3NativeHandle, tuning: Box2DV3WeldTuning): number;
    readWeldTuning? (world: W, joint: Box2DV3NativeHandle): Box2DV3HostResult<Box2DV3WeldTuning>;
    createWheelJoint? (world: W, a: Box2DV3NativeHandle, b: Box2DV3NativeHandle,
        desc: Box2DV3WheelJointDesc): Box2DV3HostResult<Box2DV3NativeHandle>;
    setWheelSettings? (world: W, joint: Box2DV3NativeHandle, settings: Box2DV3WheelSettings): number;
    readWheelState? (world: W, joint: Box2DV3NativeHandle): Box2DV3HostResult<Box2DV3WheelState>;
    destroyJoint? (world: W, joint: Box2DV3NativeHandle): number;
    setDistanceJointLength? (world: W, joint: Box2DV3NativeHandle, length: number): number;
    readDistanceJoint? (world: W, joint: Box2DV3NativeHandle): Box2DV3HostResult<Box2DV3DistanceJointState>;
    readBodies (world: W, bodies: readonly Box2DV3NativeHandle[]): Box2DV3HostResult<readonly Box2DV3NativeState[]>;
}

export interface Box2DV3WorldConfig {
    readonly gravity: Box2DV3Vec2;
    /** Game units per meter; explicitly choose the project's conversion. */
    readonly unitsPerMeter: number;
    readonly capacity: number;
    readonly solverSubsteps: number;
}
export type Box2DV3BodyType = 'static' | 'kinematic' | 'dynamic';
export interface Box2DV3BodyState {
    readonly position: Box2DV3Vec2;
    readonly velocity: Box2DV3Vec2;
    readonly angle: number;
}
export interface Box2DV3BodyProperties {
    readonly mass: number;
    readonly inertia: number;
    readonly angularVelocity: number;
    readonly enabled: boolean;
    readonly awake: boolean;
    readonly allowSleep: boolean;
    readonly fixedRotation: boolean;
    readonly bullet: boolean;
    readonly linearDamping: number;
    readonly angularDamping: number;
    readonly gravityScale: number;
}

export type Box2DV3BodyControl =
    | { readonly property: 'enabled' | 'awake' | 'allowSleep' | 'fixedRotation' | 'bullet'; readonly value: boolean }
    | { readonly property: 'linearDamping' | 'angularDamping' | 'gravityScale' | 'angularVelocity'; readonly value: number };

/** Forces, impulses and torque remain SI. Point coordinates use game units. */
export type Box2DV3BodyAction =
    | { readonly kind: 'forceAtPoint' | 'impulseAtPoint'; readonly value: Box2DV3Vec2; readonly point: Box2DV3Vec2; readonly wake: boolean }
    | { readonly kind: 'forceAtCenter' | 'impulseAtCenter'; readonly value: Box2DV3Vec2; readonly wake: boolean }
    | { readonly kind: 'torque' | 'angularImpulse'; readonly value: number; readonly wake: boolean };

export type Box2DV3BodyQuery =
    | { readonly kind: 'localVector' | 'worldVector' | 'localPoint' | 'worldPoint' | 'worldPointVelocity'; readonly input: Box2DV3Vec2 }
    | { readonly kind: 'localCenter' | 'worldCenter' };

/** Canonical unsigned 32-bit projection of Cocos collision groups. */
/** Body-local anchors and rest length in game units at the public world API;
 * meters at the native host boundary. */
export interface Box2DV3JointAnchors {
    readonly localAnchorA: Box2DV3Vec2;
    readonly localAnchorB: Box2DV3Vec2;
    readonly collideConnected: boolean;
}
export interface Box2DV3DistanceJointDesc extends Box2DV3JointAnchors {
    readonly length: number;
}
/** Angles in radians, speed in radians/s, torque in N*m at world and host boundaries. */
export interface Box2DV3RevoluteSettings {
    readonly enableLimit: boolean;
    readonly lowerAngle: number;
    readonly upperAngle: number;
    readonly enableMotor: boolean;
    readonly motorSpeed: number;
    readonly maxMotorTorque: number;
}
export interface Box2DV3RevoluteJointDesc extends Box2DV3JointAnchors, Box2DV3RevoluteSettings {}
export interface Box2DV3RevoluteState extends Box2DV3RevoluteSettings {
    readonly currentAngle: number;
    readonly currentSpeed: number;
    readonly currentMotorTorque: number;
}
/** World API: anchors and translations in game units; native host: meters.
 * Local axis is radians, motor/current speed m/s and force N at both boundaries,
 * matching the legacy SliderJoint2D motor units. */
export interface Box2DV3PrismaticSettings {
    readonly enableLimit: boolean;
    readonly lowerTranslation: number;
    readonly upperTranslation: number;
    readonly enableMotor: boolean;
    readonly motorSpeed: number;
    readonly maxMotorForce: number;
}
export interface Box2DV3PrismaticJointDesc extends Box2DV3JointAnchors, Box2DV3PrismaticSettings {
    readonly localAxisAngle: number;
}
export interface Box2DV3PrismaticState extends Box2DV3PrismaticSettings {
    readonly currentTranslation: number;
    readonly currentSpeed: number;
    readonly currentMotorForce: number;
}
/** Independent linear/angular frequency in Hz (zero = rigid) and dimensionless damping. */
export interface Box2DV3WeldTuning {
    readonly linearFrequency: number;
    readonly linearDampingRatio: number;
    readonly angularFrequency: number;
    readonly angularDampingRatio: number;
}
export interface Box2DV3WeldJointDesc extends Box2DV3JointAnchors, Box2DV3WeldTuning {}

/** World anchors and travel limits are game units; native host uses meters.
 * Frequency is Hz (zero disables suspension spring), motor speed rad/s,
 * torque N*m, and damping dimensionless at both boundaries. */
export interface Box2DV3WheelSettings {
    readonly frequency: number;
    readonly dampingRatio: number;
    readonly enableLimit: boolean;
    readonly lowerTranslation: number;
    readonly upperTranslation: number;
    readonly enableMotor: boolean;
    readonly motorSpeed: number;
    readonly maxMotorTorque: number;
}
export interface Box2DV3WheelJointDesc extends Box2DV3JointAnchors, Box2DV3WheelSettings {
    readonly localAxisAngle: number;
}
export interface Box2DV3WheelState extends Box2DV3WheelSettings {
    readonly springEnabled: boolean;
    readonly currentAngularSpeed: number;
    readonly currentMotorTorque: number;
}

export interface Box2DV3SpringTuning {
    readonly frequency: number;
    readonly dampingRatio: number;
}
export interface Box2DV3SpringJointDesc extends Box2DV3DistanceJointDesc, Box2DV3SpringTuning {}

export interface Box2DV3DistanceJointState {
    /** Rest length for a rigid joint, maximum length for a rope joint. */
    readonly restLength: number;
    readonly currentLength: number;
}

export type Box2DV3Query =
    | { readonly kind: 'ray'; readonly from: Box2DV3Vec2; readonly to: Box2DV3Vec2 }
    | { readonly kind: 'point'; readonly point: Box2DV3Vec2 }
    | { readonly kind: 'aabb'; readonly min: Box2DV3Vec2; readonly max: Box2DV3Vec2 };
export interface Box2DV3NativeQueryHit {
    readonly shape: Box2DV3NativeHandle;
    readonly point: Box2DV3Vec2;
    readonly normal: Box2DV3Vec2;
    readonly fraction: number;
}
export interface Box2DV3QueryHit {
    readonly shape: PhysicsHandle;
    readonly point: Box2DV3Vec2;
    readonly normal: Box2DV3Vec2;
    readonly fraction: number;
}

export interface Box2DV3NativeStepEvent {
    readonly kind: number;
    readonly a: Box2DV3NativeHandle;
    readonly b: Box2DV3NativeHandle;
}
export interface Box2DV3WorldManifold {
    readonly normal: Box2DV3Vec2;
    readonly points: readonly Box2DV3Vec2[];
    readonly separations: readonly number[];
}
export interface Box2DV3StepEvent {
    readonly kind: 'contactBegin' | 'contactEnd' | 'sensorBegin' | 'sensorEnd';
    readonly a: PhysicsHandle;
    readonly b: PhysicsHandle;
    readonly manifold?: Box2DV3WorldManifold;
}

export interface Box2DV3ShapeFilter {
    readonly categoryBits: number;
    readonly maskBits: number;
}

function validateShapeFilter (filter: Box2DV3ShapeFilter): Box2DV3ShapeFilter {
    const { categoryBits, maskBits } = filter;
    check(Number.isInteger(categoryBits) && categoryBits > 0 && categoryBits <= 0xffffffff
        && (categoryBits & (categoryBits - 1)) === 0, 'Invalid Box2D category bits');
    check(Number.isInteger(maskBits) && maskBits >= 0 && maskBits <= 0xffffffff, 'Invalid Box2D mask bits');
    return Object.freeze({ categoryBits, maskBits });
}

export interface Box2DV3ShapeMaterial {
    readonly density: number;
    readonly friction: number;
    readonly restitution: number;
}

/** Body-local game units; material stays SI. */
export type Box2DV3ShapeDesc = Box2DV3ShapeMaterial & { readonly center: Box2DV3Vec2; readonly sensor?: boolean } & (
    | { readonly kind: 'circle'; readonly radius: number }
    | { readonly kind: 'box'; readonly halfWidth: number; readonly halfHeight: number }
);

/** Flat host descriptor: body-local meters. Circle halfExtent.y is zero. */
export interface Box2DV3NativeShapeDesc extends Box2DV3ShapeMaterial {
    readonly kind: 0 | 1;
    readonly center: Box2DV3Vec2;
    readonly halfExtent: Box2DV3Vec2;
}

interface BodyResource {
    readonly kind: 'body';
    type: Box2DV3BodyType;
    enabled: boolean;
    readonly native: Box2DV3NativeHandle;
    children: number;
}
interface ShapeResource {
    readonly kind: 'shape';
    readonly native: Box2DV3NativeHandle;
    readonly parent: BodyResource;
}
interface JointResource {
    readonly kind: 'joint';
    readonly jointKind: 'rigid' | 'rope' | 'spring' | 'revolute' | 'prismatic' | 'weld' | 'wheel';
    readonly native: Box2DV3NativeHandle;
    readonly a: BodyResource;
    readonly b: BodyResource;
}
type Resource = BodyResource | ShapeResource | JointResource;
type Phase = 'idle' | 'busy' | 'faulted' | 'closed';

function check (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}
function uint32 (value: number): boolean {
    return Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
}
function scalar (value: number, min: number, max: number, label: string): number {
    check(Number.isFinite(value), 'Invalid Box2D ' + label);
    const rounded = Math.fround(value);
    check(rounded >= Math.fround(min) && rounded <= Math.fround(max), 'Invalid Box2D ' + label);
    return rounded;
}
function boundedInt (value: number, min: number, max: number, label: string): number {
    check(Number.isInteger(value) && value >= min && value <= max, 'Invalid Box2D ' + label);
    return value;
}

export class Box2DV3HostError extends Error {
    constructor (readonly operation: string, readonly status: number) {
        super('Box2D host ' + operation + ' failed: ' + status);
        this.name = 'Box2DV3HostError';
    }
}

/** Composes the shared owner with the native ABI. This is not yet an
 * IPhysicsWorld implementation or an automatically registered backend. */
export class Box2DV3HostWorld<W extends object> {
    private readonly owner: PhysicsWorldOwner<W, Resource>;
    private readonly scale: number;
    private readonly capacity: number;
    private readonly substeps: number;
    private phase: Phase = 'idle';
    private cookie: { hi: number; lo: number } | undefined;
    private readonly nativeKeys = new Set<string>();
    private readonly shapeHandles = new Map<string, PhysicsHandle>();
    private eventCapacity = 0;

    constructor (private readonly host: Box2DV3Host<W>, config: Box2DV3WorldConfig) {
        check(host.abiVersion() === 1, 'Unsupported Box2D host ABI');
        check(Number.isFinite(config.unitsPerMeter) && config.unitsPerMeter >= 0.001
            && config.unitsPerMeter <= 1000000, 'Invalid Box2D unitsPerMeter');
        this.scale = config.unitsPerMeter;
        this.capacity = boundedInt(config.capacity, 1, 65536, 'capacity');
        this.substeps = boundedInt(config.solverSubsteps, 1, 16, 'solver substeps');
        const gravity = this.toMeters(config.gravity, 1000, 'gravity');
        this.owner = new PhysicsWorldOwner<W, Resource>({
            createWorld: () => this.call('createWorld', () => {
                const world = this.value(host.createWorld(gravity, this.capacity), 'createWorld');
                check(world !== null && typeof world === 'object'
                    && typeof (world as { then?: unknown }).then !== 'function', 'Invalid Box2D world context');
                return world;
            }),
            stepWorld: (world, dt) => this.call('step', () => this.status(host.step(world, dt, this.substeps), 'step')),
            destroyWorld: world => {
                check(host.destroyWorld(world) === undefined, 'Box2D destroyWorld must be synchronous');
            },
        }, this.capacity);
    }

    private run<T> (operation: () => T): T {
        check(this.phase === 'idle', 'Box2D world unavailable: ' + this.phase);
        this.phase = 'busy';
        try {
            return operation();
        } finally {
            if (this.phase === 'busy') this.phase = 'idle';
        }
    }

    private call<T> (operation: string, invoke: () => T): T {
        try {
            return invoke();
        } catch (error) {
            this.phase = 'faulted';
            if (error instanceof Error) throw error;
            throw new Error('Box2D host ' + operation + ' failed');
        }
    }

    private status (status: number, operation: string): void {
        check(Number.isInteger(status) && status >= 0 && status <= 5, 'Invalid Box2D host status');
        if (status !== 0) throw new Box2DV3HostError(operation, status);
    }

    private value<T> (result: Box2DV3HostResult<T>, operation: string): T {
        check(result !== null && typeof result === 'object', 'Invalid Box2D host result');
        this.status(result.status, operation);
        check(result.value !== undefined && result.value !== null, 'Missing Box2D host result');
        return result.value;
    }

    private toMeters (value: Box2DV3Vec2, bound: number, label: string): Box2DV3Vec2 {
        return { x: scalar(value.x / this.scale, -bound, bound, label), y: scalar(value.y / this.scale, -bound, bound, label) };
    }

    private fromMeters (value: Box2DV3Vec2): Box2DV3Vec2 {
        check(Number.isFinite(value.x) && Number.isFinite(value.y), 'Invalid Box2D body state');
        const x = value.x * this.scale, y = value.y * this.scale;
        check(Number.isFinite(x) && Number.isFinite(y), 'Invalid Box2D converted body state');
        return Object.freeze({ x, y });
    }

    private key (handle: Box2DV3NativeHandle): string {
        return handle.slot + ':' + handle.generation;
    }

    private acceptHandle (handle: Box2DV3NativeHandle): Box2DV3NativeHandle {
        check(uint32(handle.worldHi) && uint32(handle.worldLo) && (handle.worldHi !== 0 || handle.worldLo !== 0)
            && uint32(handle.slot) && handle.slot < this.capacity
            && uint32(handle.generation) && handle.generation !== 0, 'Invalid Box2D native handle');
        if (this.cookie) {
            check(this.cookie.hi === handle.worldHi && this.cookie.lo === handle.worldLo, 'Foreign Box2D native world cookie');
        } else {
            this.cookie = { hi: handle.worldHi, lo: handle.worldLo };
        }
        const key = this.key(handle);
        check(!this.nativeKeys.has(key), 'Duplicate Box2D native handle');
        this.nativeKeys.add(key);
        return Object.freeze({ worldHi: handle.worldHi, worldLo: handle.worldLo, slot: handle.slot, generation: handle.generation });
    }

    private body (handle: PhysicsHandle): BodyResource {
        let body: BodyResource | undefined;
        this.owner.readResource(handle, (_, resource) => {
            check(resource.kind === 'body', 'Expected Box2D body handle');
            body = resource;
        });
        return body!;
    }

    createBody (type: Box2DV3BodyType, position: Box2DV3Vec2, angle: number): PhysicsHandle {
        return this.run(() => {
            check(type === 'static' || type === 'kinematic' || type === 'dynamic', 'Invalid Box2D body type');
            const nativeType = type === 'static' ? 0 : type === 'kinematic' ? 1 : 2;
            const p = this.toMeters(position, 10000, 'position');
            const a = scalar(angle, -6.283186, 6.283186, 'angle');
            return this.owner.createResource(world => this.call('createBody', () => ({
                kind: 'body', type, enabled: true, children: 0, native: this.acceptHandle(this.value(this.host.createBody(world, nativeType, p, a), 'createBody')),
            })), (world, resource) => {
                this.call('destroyBody', () => {
                    this.status(this.host.destroyBody(world, resource.native), 'destroyBody');
                    this.nativeKeys.delete(this.key(resource.native));
                });
            });
        });
    }

    get supportsDistanceJoints (): boolean {
        return typeof this.host.createDistanceJoint === 'function' && typeof this.host.destroyJoint === 'function'
            && typeof this.host.setDistanceJointLength === 'function' && typeof this.host.readDistanceJoint === 'function';
    }

    get supportsRopeJoints (): boolean {
        return this.supportsDistanceJoints && typeof this.host.createRopeJoint === 'function';
    }

    createDistanceJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Box2DV3DistanceJointDesc): PhysicsHandle {
        return this.createDistanceConstraint(bodyA, bodyB, desc, 'rigid');
    }

    createRopeJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Box2DV3DistanceJointDesc): PhysicsHandle {
        return this.createDistanceConstraint(bodyA, bodyB, desc, 'rope');
    }

    get supportsSpringJoints (): boolean {
        return this.supportsDistanceJoints && typeof this.host.createSpringJoint === 'function'
            && typeof this.host.setSpringTuning === 'function' && typeof this.host.readSpringTuning === 'function';
    }

    createSpringJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Box2DV3SpringJointDesc): PhysicsHandle {
        return this.createDistanceConstraint(bodyA, bodyB, desc, 'spring', desc);
    }

    private springTuning (tuning: Box2DV3SpringTuning): Box2DV3SpringTuning {
        return { frequency: scalar(tuning.frequency, 0, 1000, 'spring frequency'),
            dampingRatio: scalar(tuning.dampingRatio, 0, 10, 'spring damping ratio') };
    }

    private createDistanceConstraint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Box2DV3DistanceJointDesc,
        mode: 'rigid' | 'rope' | 'spring', tuning?: Box2DV3SpringTuning): PhysicsHandle {
        return this.run(() => {
            check(mode === 'spring' ? this.supportsSpringJoints : mode === 'rope' ? this.supportsRopeJoints : this.supportsDistanceJoints,
                'Box2D host does not support ' + (mode === 'rigid' ? 'distance' : mode) + ' joints');
            const operation = mode === 'spring' ? 'createSpringJoint' : mode === 'rope' ? 'createRopeJoint' : 'createDistanceJoint';
            const settings = tuning ? this.springTuning(tuning) : undefined;
            const native: Box2DV3DistanceJointDesc = {
                ...this.jointAnchors(desc), length: scalar(desc.length / this.scale, 0.01, 1000, 'joint length'),
            };
            return this.createJointResource(bodyA, bodyB, mode, operation, (world, a, b) =>
                mode === 'spring' ? this.host.createSpringJoint!(world, a, b, { ...native, ...settings! })
                    : mode === 'rope' ? this.host.createRopeJoint!(world, a, b, native)
                        : this.host.createDistanceJoint!(world, a, b, native));
        });
    }

    private jointAnchors (desc: Box2DV3JointAnchors): Box2DV3JointAnchors {
        check(typeof desc.collideConnected === 'boolean', 'Invalid Box2D collideConnected flag');
        return { localAnchorA: this.toMeters(desc.localAnchorA, 100, 'joint anchor A'),
            localAnchorB: this.toMeters(desc.localAnchorB, 100, 'joint anchor B'), collideConnected: desc.collideConnected };
    }

    private createJointResource (bodyA: PhysicsHandle, bodyB: PhysicsHandle, jointKind: JointResource['jointKind'],
        operation: string, create: (world: W, a: Box2DV3NativeHandle, b: Box2DV3NativeHandle) => Box2DV3HostResult<Box2DV3NativeHandle>): PhysicsHandle {
        const a = this.body(bodyA), b = this.body(bodyB);
        check(a !== b, 'Box2D joint requires distinct bodies');
        check(a.enabled && b.enabled && (a.type === 'dynamic' || b.type === 'dynamic'), 'Box2D joint body dependency');
        const handle = this.owner.createResource(world => this.call(operation, () => ({
            kind: 'joint', jointKind, a, b, native: this.acceptHandle(this.value(create(world, a.native, b.native), operation)),
        })), (world, resource) => {
            check(resource.kind === 'joint', 'Expected Box2D joint resource');
            this.call('destroyJoint', () => {
                this.status(this.host.destroyJoint!(world, resource.native), 'destroyJoint');
                this.nativeKeys.delete(this.key(resource.native));
                --resource.a.children;
                --resource.b.children;
            });
        });
        ++a.children;
        ++b.children;
        return handle;
    }

    get supportsRevoluteJoints (): boolean {
        return typeof this.host.destroyJoint === 'function' && typeof this.host.createRevoluteJoint === 'function'
            && typeof this.host.setRevoluteSettings === 'function' && typeof this.host.readRevoluteState === 'function';
    }

    private revoluteSettings (s: Box2DV3RevoluteSettings): Box2DV3RevoluteSettings {
        check(s && typeof s.enableLimit === 'boolean' && typeof s.enableMotor === 'boolean', 'Invalid Box2D revolute flags');
        const bound = Math.fround(Math.fround(0.99) * Math.fround(Math.PI));
        const lowerAngle = scalar(s.lowerAngle, -bound, bound, 'revolute lower angle');
        const upperAngle = scalar(s.upperAngle, -bound, bound, 'revolute upper angle');
        check(s.lowerAngle <= s.upperAngle, 'Invalid Box2D revolute angle order');
        return { enableLimit: s.enableLimit, lowerAngle, upperAngle, enableMotor: s.enableMotor,
            motorSpeed: scalar(s.motorSpeed, -1000, 1000, 'revolute motor speed'),
            maxMotorTorque: scalar(s.maxMotorTorque, 0, 1000000, 'revolute motor torque') };
    }

    createRevoluteJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Box2DV3RevoluteJointDesc): PhysicsHandle {
        return this.run(() => {
            check(this.supportsRevoluteJoints, 'Box2D host does not support revolute joints');
            const native = { ...this.jointAnchors(desc), ...this.revoluteSettings(desc) };
            return this.createJointResource(bodyA, bodyB, 'revolute', 'createRevoluteJoint',
                (world, a, b) => this.host.createRevoluteJoint!(world, a, b, native));
        });
    }

    private requireRevolute (joint: PhysicsHandle): void {
        check(this.supportsRevoluteJoints, 'Box2D host does not support revolute joints');
        this.owner.readResource(joint, (_, resource) => {
            check(resource.kind === 'joint' && resource.jointKind === 'revolute', 'Expected Box2D revolute joint handle');
        });
    }

    setRevoluteSettings (joint: PhysicsHandle, settings: Box2DV3RevoluteSettings): void {
        this.run(() => {
            this.requireRevolute(joint);
            const value = this.revoluteSettings(settings);
            this.owner.mutateResource(joint, (world, resource) => this.call('setRevoluteSettings', () => {
                this.status(this.host.setRevoluteSettings!(world, resource.native, value), 'setRevoluteSettings');
            }));
        });
    }

    readRevoluteState (joint: PhysicsHandle): Box2DV3RevoluteState {
        return this.run(() => {
            this.requireRevolute(joint);
            let result: Box2DV3RevoluteState | undefined;
            this.owner.readResource(joint, (world, resource) => {
                result = this.call('readRevoluteState', () => {
                    const s = this.value(this.host.readRevoluteState!(world, resource.native), 'readRevoluteState');
                    const settings = this.revoluteSettings(s);
                    check(Number.isFinite(s.currentAngle) && Math.abs(s.currentAngle) <= Math.fround(Math.PI)
                        && Number.isFinite(s.currentSpeed) && Number.isFinite(s.currentMotorTorque), 'Invalid Box2D revolute state');
                    return Object.freeze({ ...settings, currentAngle: s.currentAngle,
                        currentSpeed: s.currentSpeed, currentMotorTorque: s.currentMotorTorque });
                });
            });
            return result!;
        });
    }

    get supportsPrismaticJoints (): boolean {
        return typeof this.host.destroyJoint === 'function' && typeof this.host.createPrismaticJoint === 'function'
            && typeof this.host.setPrismaticSettings === 'function' && typeof this.host.readPrismaticState === 'function';
    }

    private prismaticSettings (s: Box2DV3PrismaticSettings, unitsPerMeter: number): Box2DV3PrismaticSettings {
        check(s && typeof s.enableLimit === 'boolean' && typeof s.enableMotor === 'boolean', 'Invalid Box2D prismatic flags');
        const lowerTranslation = scalar(s.lowerTranslation / unitsPerMeter, -1000, 1000, 'prismatic lower translation');
        const upperTranslation = scalar(s.upperTranslation / unitsPerMeter, -1000, 1000, 'prismatic upper translation');
        check(s.lowerTranslation <= s.upperTranslation, 'Invalid Box2D prismatic translation order');
        return { enableLimit: s.enableLimit, lowerTranslation, upperTranslation, enableMotor: s.enableMotor,
            motorSpeed: scalar(s.motorSpeed, -1000, 1000, 'prismatic motor speed'),
            maxMotorForce: scalar(s.maxMotorForce, 0, 1000000, 'prismatic motor force') };
    }

    createPrismaticJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Box2DV3PrismaticJointDesc): PhysicsHandle {
        return this.run(() => {
            check(this.supportsPrismaticJoints, 'Box2D host does not support prismatic joints');
            const native = { ...this.jointAnchors(desc), ...this.prismaticSettings(desc, this.scale),
                localAxisAngle: scalar(desc.localAxisAngle, -Math.PI, Math.PI, 'prismatic local axis angle') };
            return this.createJointResource(bodyA, bodyB, 'prismatic', 'createPrismaticJoint',
                (world, a, b) => this.host.createPrismaticJoint!(world, a, b, native));
        });
    }

    private requirePrismatic (joint: PhysicsHandle): void {
        check(this.supportsPrismaticJoints, 'Box2D host does not support prismatic joints');
        this.owner.readResource(joint, (_, resource) => {
            check(resource.kind === 'joint' && resource.jointKind === 'prismatic', 'Expected Box2D prismatic joint handle');
        });
    }

    setPrismaticSettings (joint: PhysicsHandle, settings: Box2DV3PrismaticSettings): void {
        this.run(() => {
            this.requirePrismatic(joint);
            const value = this.prismaticSettings(settings, this.scale);
            this.owner.mutateResource(joint, (world, resource) => this.call('setPrismaticSettings', () => {
                this.status(this.host.setPrismaticSettings!(world, resource.native, value), 'setPrismaticSettings');
            }));
        });
    }

    readPrismaticState (joint: PhysicsHandle): Box2DV3PrismaticState {
        return this.run(() => {
            this.requirePrismatic(joint);
            let result: Box2DV3PrismaticState | undefined;
            this.owner.readResource(joint, (world, resource) => {
                result = this.call('readPrismaticState', () => {
                    const state = this.value(this.host.readPrismaticState!(world, resource.native), 'readPrismaticState');
                    const settings = this.prismaticSettings(state, 1);
                    const currentTranslation = state.currentTranslation * this.scale;
                    check(Number.isFinite(currentTranslation) && Number.isFinite(state.currentSpeed)
                        && Number.isFinite(state.currentMotorForce), 'Invalid Box2D prismatic state');
                    return Object.freeze({ ...settings, lowerTranslation: settings.lowerTranslation * this.scale,
                        upperTranslation: settings.upperTranslation * this.scale, currentTranslation,
                        currentSpeed: state.currentSpeed, currentMotorForce: state.currentMotorForce });
                });
            });
            return result!;
        });
    }

    get supportsWeldJoints (): boolean {
        return typeof this.host.destroyJoint === 'function' && typeof this.host.createWeldJoint === 'function'
            && typeof this.host.setWeldTuning === 'function' && typeof this.host.readWeldTuning === 'function';
    }

    private weldTuning (tuning: Box2DV3WeldTuning): Box2DV3WeldTuning {
        check(tuning, 'Missing Box2D weld tuning');
        return { linearFrequency: scalar(tuning.linearFrequency, 0, 1000, 'weld linear frequency'),
            linearDampingRatio: scalar(tuning.linearDampingRatio, 0, 10, 'weld linear damping ratio'),
            angularFrequency: scalar(tuning.angularFrequency, 0, 1000, 'weld angular frequency'),
            angularDampingRatio: scalar(tuning.angularDampingRatio, 0, 10, 'weld angular damping ratio') };
    }

    createWeldJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Box2DV3WeldJointDesc): PhysicsHandle {
        return this.run(() => {
            check(this.supportsWeldJoints, 'Box2D host does not support weld joints');
            const native = { ...this.jointAnchors(desc), ...this.weldTuning(desc) };
            return this.createJointResource(bodyA, bodyB, 'weld', 'createWeldJoint',
                (world, a, b) => this.host.createWeldJoint!(world, a, b, native));
        });
    }

    private requireWeld (joint: PhysicsHandle): void {
        check(this.supportsWeldJoints, 'Box2D host does not support weld joints');
        this.owner.readResource(joint, (_, resource) => {
            check(resource.kind === 'joint' && resource.jointKind === 'weld', 'Expected Box2D weld joint handle');
        });
    }

    setWeldTuning (joint: PhysicsHandle, tuning: Box2DV3WeldTuning): void {
        this.run(() => {
            this.requireWeld(joint);
            const value = this.weldTuning(tuning);
            this.owner.mutateResource(joint, (world, resource) => this.call('setWeldTuning', () => {
                this.status(this.host.setWeldTuning!(world, resource.native, value), 'setWeldTuning');
            }));
        });
    }

    readWeldTuning (joint: PhysicsHandle): Box2DV3WeldTuning {
        return this.run(() => {
            this.requireWeld(joint);
            let result: Box2DV3WeldTuning | undefined;
            this.owner.readResource(joint, (world, resource) => {
                result = this.call('readWeldTuning', () => {
                    const value = this.value(this.host.readWeldTuning!(world, resource.native), 'readWeldTuning');
                    return Object.freeze(this.weldTuning(value));
                });
            });
            return result!;
        });
    }

    get supportsWheelJoints (): boolean {
        return typeof this.host.destroyJoint === 'function' && typeof this.host.createWheelJoint === 'function'
            && typeof this.host.setWheelSettings === 'function' && typeof this.host.readWheelState === 'function';
    }

    private wheelSettings (s: Box2DV3WheelSettings, unitsPerMeter: number): Box2DV3WheelSettings {
        check(s && typeof s.enableLimit === 'boolean' && typeof s.enableMotor === 'boolean', 'Invalid Box2D wheel flags');
        const lowerTranslation = scalar(s.lowerTranslation / unitsPerMeter, -1000, 1000, 'wheel lower translation');
        const upperTranslation = scalar(s.upperTranslation / unitsPerMeter, -1000, 1000, 'wheel upper translation');
        check(s.lowerTranslation <= s.upperTranslation, 'Invalid Box2D wheel translation order');
        return { frequency: scalar(s.frequency, 0, 1000, 'wheel frequency'),
            dampingRatio: scalar(s.dampingRatio, 0, 10, 'wheel damping ratio'),
            enableLimit: s.enableLimit, lowerTranslation, upperTranslation, enableMotor: s.enableMotor,
            motorSpeed: scalar(s.motorSpeed, -1000, 1000, 'wheel motor speed'),
            maxMotorTorque: scalar(s.maxMotorTorque, 0, 1000000, 'wheel motor torque') };
    }

    createWheelJoint (bodyA: PhysicsHandle, bodyB: PhysicsHandle, desc: Box2DV3WheelJointDesc): PhysicsHandle {
        return this.run(() => {
            check(this.supportsWheelJoints, 'Box2D host does not support wheel joints');
            const native = { ...this.jointAnchors(desc), ...this.wheelSettings(desc, this.scale),
                localAxisAngle: scalar(desc.localAxisAngle, -Math.PI, Math.PI, 'wheel local axis angle') };
            return this.createJointResource(bodyA, bodyB, 'wheel', 'createWheelJoint',
                (world, a, b) => this.host.createWheelJoint!(world, a, b, native));
        });
    }

    private requireWheel (joint: PhysicsHandle): void {
        check(this.supportsWheelJoints, 'Box2D host does not support wheel joints');
        this.owner.readResource(joint, (_, resource) => {
            check(resource.kind === 'joint' && resource.jointKind === 'wheel', 'Expected Box2D wheel joint handle');
        });
    }

    setWheelSettings (joint: PhysicsHandle, settings: Box2DV3WheelSettings): void {
        this.run(() => {
            this.requireWheel(joint);
            const value = this.wheelSettings(settings, this.scale);
            this.owner.mutateResource(joint, (world, resource) => this.call('setWheelSettings', () => {
                this.status(this.host.setWheelSettings!(world, resource.native, value), 'setWheelSettings');
            }));
        });
    }

    readWheelState (joint: PhysicsHandle): Box2DV3WheelState {
        return this.run(() => {
            this.requireWheel(joint);
            let result: Box2DV3WheelState | undefined;
            this.owner.readResource(joint, (world, resource) => {
                result = this.call('readWheelState', () => {
                    const state = this.value(this.host.readWheelState!(world, resource.native), 'readWheelState');
                    const settings = this.wheelSettings(state, 1);
                    check(typeof state.springEnabled === 'boolean' && state.springEnabled === (settings.frequency > 0)
                        && Number.isFinite(state.currentAngularSpeed) && Number.isFinite(state.currentMotorTorque),
                        'Invalid Box2D wheel state');
                    return Object.freeze({ ...settings, lowerTranslation: settings.lowerTranslation * this.scale,
                        upperTranslation: settings.upperTranslation * this.scale, springEnabled: state.springEnabled,
                        currentAngularSpeed: state.currentAngularSpeed, currentMotorTorque: state.currentMotorTorque });
                });
            });
            return result!;
        });
    }

    private requireSpring (joint: PhysicsHandle): void {
        check(this.supportsSpringJoints, 'Box2D host does not support spring joints');
        this.owner.readResource(joint, (_, resource) => {
            check(resource.kind === 'joint' && resource.jointKind === 'spring', 'Expected Box2D spring joint handle');
        });
    }

    setSpringTuning (joint: PhysicsHandle, tuning: Box2DV3SpringTuning): void {
        this.run(() => {
            this.requireSpring(joint);
            const value = this.springTuning(tuning);
            this.owner.mutateResource(joint, (world, resource) => this.call('setSpringTuning', () => {
                this.status(this.host.setSpringTuning!(world, resource.native, value), 'setSpringTuning');
            }));
        });
    }

    readSpringTuning (joint: PhysicsHandle): Box2DV3SpringTuning {
        return this.run(() => {
            this.requireSpring(joint);
            let result: Box2DV3SpringTuning | undefined;
            this.owner.readResource(joint, (world, resource) => {
                result = this.call('readSpringTuning', () => {
                    const value = this.value(this.host.readSpringTuning!(world, resource.native), 'readSpringTuning');
                    return Object.freeze(this.springTuning(value));
                });
            });
            return result!;
        });
    }

    private requireJoint (joint: PhysicsHandle): void {
        check(typeof this.host.destroyJoint === 'function', 'Box2D host does not support joints');
        this.owner.readResource(joint, (_, resource) => { check(resource.kind === 'joint', 'Expected Box2D joint handle'); });
    }

    private requireDistance (joint: PhysicsHandle): void {
        check(this.supportsDistanceJoints, 'Box2D host does not support distance joints');
        this.owner.readResource(joint, (_, resource) => {
            check(resource.kind === 'joint' && (resource.jointKind === 'rigid' || resource.jointKind === 'rope' || resource.jointKind === 'spring'), 'Expected Box2D distance joint handle');
        });
    }

    destroyJoint (joint: PhysicsHandle): void {
        this.run(() => {
            this.requireJoint(joint);
            this.owner.destroyResource(joint);
        });
    }

    setDistanceJointLength (joint: PhysicsHandle, length: number): void {
        this.run(() => {
            this.requireDistance(joint);
            const value = scalar(length / this.scale, 0.01, 1000, 'joint length');
            this.owner.mutateResource(joint, (world, resource) => this.call('setDistanceJointLength', () => {
                this.status(this.host.setDistanceJointLength!(world, resource.native, value), 'setDistanceJointLength');
            }));
        });
    }

    readDistanceJoint (joint: PhysicsHandle): Box2DV3DistanceJointState {
        return this.run(() => {
            this.requireDistance(joint);
            let result: Box2DV3DistanceJointState | undefined;
            this.owner.readResource(joint, (world, resource) => {
                result = this.call('readDistanceJoint', () => {
                    const state = this.value(this.host.readDistanceJoint!(world, resource.native), 'readDistanceJoint');
                    check(state && Number.isFinite(state.restLength) && state.restLength >= Math.fround(0.01)
                        && state.restLength <= 1000 && Number.isFinite(state.currentLength) && state.currentLength >= 0,
                    'Invalid Box2D joint state');
                    const restLength = state.restLength * this.scale;
                    const currentLength = state.currentLength * this.scale;
                    check(Number.isFinite(restLength) && Number.isFinite(currentLength), 'Invalid Box2D joint length');
                    return Object.freeze({ restLength, currentLength });
                });
            });
            return result!;
        });
    }

    private shape (body: BodyResource, create: (world: W, native: Box2DV3NativeHandle) => Box2DV3HostResult<Box2DV3NativeHandle>): PhysicsHandle {
        const handle = this.owner.createResource(world => this.call('createShape', () => ({
            kind: 'shape', parent: body, native: this.acceptHandle(this.value(create(world, body.native), 'createShape')),
        })), (world, resource) => {
            check(resource.kind === 'shape', 'Expected Box2D shape resource');
            this.call('destroyShape', () => {
                this.status(this.host.destroyShape(world, resource.native), 'destroyShape');
                this.nativeKeys.delete(this.key(resource.native));
                this.shapeHandles.delete(this.key(resource.native));
                --resource.parent.children;
            });
        });
        ++body.children;
        this.owner.readResource(handle, (_, resource) => { this.shapeHandles.set(this.key(resource.native), handle); });
        return handle;
    }

    createCircle (body: PhysicsHandle, radius: number, density: number): PhysicsHandle {
        return this.run(() => {
            const r = scalar(radius / this.scale, 0.01, 100, 'radius');
            const d = scalar(density, 0, 10000, 'density');
            check(d > 0, 'Invalid Box2D density');
            return this.shape(this.body(body), (world, native) => this.host.createCircle(world, native, r, d));
        });
    }

    createBox (body: PhysicsHandle, halfWidth: number, halfHeight: number, density: number): PhysicsHandle {
        return this.run(() => {
            const x = scalar(halfWidth / this.scale, 0.01, 100, 'half width');
            const y = scalar(halfHeight / this.scale, 0.01, 100, 'half height');
            const d = scalar(density, 0, 10000, 'density');
            check(d > 0, 'Invalid Box2D density');
            return this.shape(this.body(body), (world, native) => this.host.createBox(world, native, x, y, d));
        });
    }

    get supportsConfiguredShapes (): boolean {
        return typeof this.host.createConfiguredShape === 'function' && typeof this.host.readShapeMaterial === 'function';
    }

    createConfiguredShape (body: PhysicsHandle, desc: Box2DV3ShapeDesc): PhysicsHandle {
        return this.run(() => {
            check(this.supportsConfiguredShapes, 'Box2D host does not support configured shapes');
            check(desc.kind === 'circle' || desc.kind === 'box', 'Invalid Box2D shape kind');
            const kind = desc.kind === 'circle' ? 0 : 1;
            const x = scalar((desc.kind === 'circle' ? desc.radius : desc.halfWidth) / this.scale, 0.01, 100, 'half extent x');
            const y = desc.kind === 'circle' ? 0 : scalar(desc.halfHeight / this.scale, 0.01, 100, 'half extent y');
            const center = this.toMeters(desc.center, 100, 'shape center');
            check(Math.fround(Math.abs(center.x) + x) <= 100 && Math.fround(Math.abs(center.y) + (kind === 0 ? x : y)) <= 100,
                'Box2D local geometry exceeds bounds');
            const native: Box2DV3NativeShapeDesc = {
                kind, center, halfExtent: { x, y },
                density: scalar(desc.density, 0, 10000, 'density'),
                friction: scalar(desc.friction, 0, 10, 'friction'),
                restitution: scalar(desc.restitution, 0, 1, 'restitution'),
            };
            check(desc.sensor === undefined || typeof desc.sensor === 'boolean', 'Invalid Box2D sensor flag');
            if (desc.sensor) {
                check(typeof this.host.createSensorShape === 'function', 'Box2D host does not support sensors');
                return this.shape(this.body(body), (world, parent) => this.host.createSensorShape!(world, parent, native));
            }
            return this.shape(this.body(body), (world, parent) => this.host.createConfiguredShape!(world, parent, native));
        });
    }

    readShapeMaterial (handle: PhysicsHandle): Box2DV3ShapeMaterial {
        return this.run(() => {
            check(this.supportsConfiguredShapes, 'Box2D host does not support configured shapes');
            let result: Box2DV3ShapeMaterial | undefined;
            this.owner.readResource(handle, (world, resource) => {
                check(resource.kind === 'shape', 'Expected Box2D shape handle');
                result = this.call('readShapeMaterial', () => {
                    const material = this.value(this.host.readShapeMaterial!(world, resource.native), 'readShapeMaterial');
                    check(Number.isFinite(material.density) && material.density >= 0
                        && Number.isFinite(material.friction) && material.friction >= 0
                        && Number.isFinite(material.restitution) && material.restitution >= 0, 'Invalid Box2D shape material');
                    return Object.freeze({ density: material.density, friction: material.friction, restitution: material.restitution });
                });
            });
            return result!;
        });
    }

    get supportsShapeFiltering (): boolean {
        return typeof this.host.setShapeFilter === 'function' && typeof this.host.readShapeFilter === 'function';
    }

    setShapeFilter (handle: PhysicsHandle, filter: Box2DV3ShapeFilter): void {
        this.run(() => {
            check(this.supportsShapeFiltering, 'Box2D host does not support shape filtering');
            const value = validateShapeFilter(filter);
            this.owner.readResource(handle, (_, resource) => { check(resource.kind === 'shape', 'Expected Box2D shape handle'); });
            this.owner.mutateResource(handle, (world, resource) => this.call('setShapeFilter', () => {
                this.status(this.host.setShapeFilter!(world, resource.native, value), 'setShapeFilter');
            }));
        });
    }

    readShapeFilter (handle: PhysicsHandle): Box2DV3ShapeFilter {
        return this.run(() => {
            check(this.supportsShapeFiltering, 'Box2D host does not support shape filtering');
            let result: Box2DV3ShapeFilter | undefined;
            this.owner.readResource(handle, (world, resource) => {
                check(resource.kind === 'shape', 'Expected Box2D shape handle');
                result = this.call('readShapeFilter', () => validateShapeFilter(this.value(
                    this.host.readShapeFilter!(world, resource.native), 'readShapeFilter')));
            });
            return result!;
        });
    }

    destroyBody (handle: PhysicsHandle): void {
        this.run(() => {
            check(this.body(handle).children === 0, 'Box2D body still owns shapes or joints');
            this.owner.destroyResource(handle);
        });
    }

    destroyShape (handle: PhysicsHandle): void {
        this.run(() => {
            this.owner.readResource(handle, (_, resource) => { check(resource.kind === 'shape', 'Expected Box2D shape handle'); });
            this.owner.destroyResource(handle);
        });
    }

    setVelocity (handle: PhysicsHandle, velocity: Box2DV3Vec2): void {
        this.run(() => {
            const v = this.toMeters(velocity, 1000, 'velocity');
            this.body(handle);
            this.owner.mutateResource(handle, (world, resource) => this.call('setVelocity', () => {
                this.status(this.host.setVelocity(world, resource.native, v), 'setVelocity');
            }));
        });
    }

    /** Required by the future engine scene adapter, not by older probe hosts. */
    get supportsSceneControls (): boolean {
        return typeof this.host.setGravity === 'function' && typeof this.host.setAllowSleep === 'function'
            && typeof this.host.setTransform === 'function';
    }

    setGravity (gravity: Box2DV3Vec2): void {
        this.run(() => {
            check(this.supportsSceneControls, 'Box2D host does not support scene controls');
            const g = this.toMeters(gravity, 1000, 'gravity');
            this.owner.mutateWorld(world => this.call('setGravity', () => {
                this.status(this.host.setGravity!(world, g), 'setGravity');
            }));
        });
    }

    setAllowSleep (enabled: boolean): void {
        this.run(() => {
            check(this.supportsSceneControls, 'Box2D host does not support scene controls');
            check(typeof enabled === 'boolean', 'Invalid Box2D allowSleep');
            this.owner.mutateWorld(world => this.call('setAllowSleep', () => {
                this.status(this.host.setAllowSleep!(world, enabled), 'setAllowSleep');
            }));
        });
    }

    setTransform (handle: PhysicsHandle, position: Box2DV3Vec2, angle: number): void {
        this.run(() => {
            check(this.supportsSceneControls, 'Box2D host does not support scene controls');
            const p = this.toMeters(position, 10000, 'position');
            const a = scalar(angle, -6.283186, 6.283186, 'angle');
            this.body(handle);
            this.owner.mutateResource(handle, (world, resource) => this.call('setTransform', () => {
                this.status(this.host.setTransform!(world, resource.native, p, a), 'setTransform');
            }));
        });
    }

    get supportsBodyControls (): boolean {
        return typeof this.host.setBodyProperty === 'function' && typeof this.host.readBodyProperties === 'function';
    }

    /** Explicit typed control; the transport receives only the stable wire code. */
    setBodyControl (handle: PhysicsHandle, control: Box2DV3BodyControl): void {
        this.run(() => {
            check(this.supportsBodyControls, 'Box2D host does not support body controls');
            let code: number;
            let value: number;
            switch (control.property) {
            case 'enabled': case 'awake': case 'allowSleep': case 'fixedRotation': case 'bullet':
                check(typeof control.value === 'boolean', 'Invalid Box2D boolean control');
                code = control.property === 'enabled' ? 0 : control.property === 'awake' ? 1
                    : control.property === 'allowSleep' ? 2 : control.property === 'fixedRotation' ? 6 : 8;
                value = control.value ? 1 : 0;
                break;
            case 'linearDamping': case 'angularDamping':
                code = control.property === 'linearDamping' ? 3 : 4;
                value = scalar(control.value, 0, 1000, control.property);
                break;
            case 'gravityScale':
                code = 5; value = scalar(control.value, -100, 100, control.property); break;
            case 'angularVelocity':
                code = 7; value = scalar(control.value, -1000, 1000, control.property); break;
            default: throw new Error('Unknown Box2D body control');
            }
            const body = this.body(handle);
            // Reject expected dependency errors before invoking the host.
            if (code === 1 || code === 7) {
                const p = this.readPropertiesInternal(handle);
                check(body.type !== 'static' && p.enabled && !(code === 7 && p.fixedRotation && value !== 0), 'Box2D body control dependency');
            }
            this.owner.mutateResource(handle, (world, resource) => this.call('setBodyProperty', () => {
                this.status(this.host.setBodyProperty!(world, resource.native, code, value), 'setBodyProperty');
            }));
            if (code === 0) body.enabled = value === 1;
        });
    }

    private readPropertiesInternal (handle: PhysicsHandle): Box2DV3BodyProperties {
        let result: Box2DV3BodyProperties | undefined;
        this.owner.readResource(handle, (world, resource) => {
            check(resource.kind === 'body', 'Expected Box2D body handle');
            result = this.call('readBodyProperties', () => {
                const p = this.value(this.host.readBodyProperties!(world, resource.native), 'readBodyProperties');
                check(Array.isArray(p) && p.length === 11 && p.every(Number.isFinite), 'Invalid Box2D body properties');
                check(p[0] >= 0 && p[1] >= 0 && p[8] >= 0 && p[9] >= 0
                    && p.slice(3, 8).every(v => v === 0 || v === 1), 'Invalid Box2D body property values');
                return Object.freeze({ mass: p[0], inertia: p[1], angularVelocity: p[2],
                    enabled: p[3] === 1, awake: p[4] === 1, allowSleep: p[5] === 1,
                    fixedRotation: p[6] === 1, bullet: p[7] === 1, linearDamping: p[8],
                    angularDamping: p[9], gravityScale: p[10] });
            });
        });
        return result!;
    }

    readBodyProperties (handle: PhysicsHandle): Box2DV3BodyProperties {
        return this.run(() => {
            check(this.supportsBodyControls, 'Box2D host does not support body controls');
            return this.readPropertiesInternal(handle);
        });
    }

    get supportsBodyDynamics (): boolean {
        return this.supportsBodyControls && typeof this.host.applyBodyAction === 'function'
            && typeof this.host.queryBodyVector === 'function';
    }

    applyBodyAction (handle: PhysicsHandle, action: Box2DV3BodyAction): void {
        this.run(() => {
            check(this.supportsBodyDynamics, 'Box2D host does not support body dynamics');
            check(typeof action.wake === 'boolean', 'Invalid Box2D wake flag');
            let code: number;
            let point: Box2DV3Vec2 = { x: 0, y: 0 };
            let value: Box2DV3Vec2;
            const force = (v: Box2DV3Vec2): Box2DV3Vec2 => ({
                x: scalar(v.x, -1000000, 1000000, 'action x'), y: scalar(v.y, -1000000, 1000000, 'action y'),
            });
            switch (action.kind) {
            case 'forceAtPoint': case 'impulseAtPoint':
                code = action.kind === 'forceAtPoint' ? 0 : 3;
                value = force(action.value);
                point = this.toMeters(action.point, 10000, 'action point');
                break;
            case 'forceAtCenter': case 'impulseAtCenter':
                code = action.kind === 'forceAtCenter' ? 1 : 4;
                value = force(action.value);
                break;
            case 'torque': case 'angularImpulse':
                code = action.kind === 'torque' ? 2 : 5;
                value = { x: scalar(action.value, -1000000, 1000000, 'angular action'), y: 0 };
                break;
            default: throw new Error('Unknown Box2D body action');
            }
            const body = this.body(handle);
            check(body.type === 'dynamic' && this.readPropertiesInternal(handle).enabled, 'Box2D body action dependency');
            this.owner.mutateResource(handle, (world, resource) => this.call('applyBodyAction', () => {
                this.status(this.host.applyBodyAction!(world, resource.native, code, value, point, action.wake), 'applyBodyAction');
            }));
        });
    }

    /** Every vector/point/center is projected to game units; point velocity is
     * game units/sec, matching legacy Cocos GetLinearVelocityFromWorldPoint. */
    queryBodyVector (handle: PhysicsHandle, query: Box2DV3BodyQuery): Box2DV3Vec2 {
        return this.run(() => {
            check(this.supportsBodyDynamics, 'Box2D host does not support body dynamics');
            let code: number;
            let input: Box2DV3Vec2 = { x: 0, y: 0 };
            switch (query.kind) {
            case 'localVector': case 'worldVector': case 'localPoint': case 'worldPoint': case 'worldPointVelocity':
                code = query.kind === 'localVector' ? 0 : query.kind === 'worldVector' ? 1
                    : query.kind === 'localPoint' ? 2 : query.kind === 'worldPoint' ? 3 : 6;
                input = this.toMeters(query.input, 10000, 'body query');
                break;
            case 'localCenter': code = 4; break;
            case 'worldCenter': code = 5; break;
            default: throw new Error('Unknown Box2D body query');
            }
            this.body(handle);
            let result: Box2DV3Vec2 | undefined;
            this.owner.readResource(handle, (world, resource) => {
                result = this.call('queryBodyVector', () => this.fromMeters(this.value(
                    this.host.queryBodyVector!(world, resource.native, code, input), 'queryBodyVector')));
            });
            return result!;
        });
    }

    get supportsBodyTypeChanges (): boolean { return typeof this.host.setBodyType === 'function'; }

    setBodyType (handle: PhysicsHandle, type: Box2DV3BodyType): void {
        this.run(() => {
            check(this.supportsBodyTypeChanges, 'Box2D host does not support body type changes');
            check(type === 'static' || type === 'kinematic' || type === 'dynamic', 'Invalid Box2D body type');
            const body = this.body(handle);
            if (body.type === type) return;
            const code = type === 'static' ? 0 : type === 'kinematic' ? 1 : 2;
            this.owner.mutateResource(handle, (world, resource) => this.call('setBodyType', () => {
                this.status(this.host.setBodyType!(world, resource.native, code), 'setBodyType');
            }));
            body.type = type;
        });
    }

    get supportsQueries (): boolean { return typeof this.host.queryShapes === 'function'; }

    /** Point/AABB results contain shape identity and canonical zero geometry.
     * Ray results sorted by increasing fraction. */
    queryShapes (query: Box2DV3Query, mask = 0xffffffff, capacity = 4096): readonly Box2DV3QueryHit[] {
        return this.run(() => {
            check(this.supportsQueries, 'Box2D host does not support queries');
            check(Number.isInteger(mask) && mask >= -2147483648 && mask <= 0xffffffff, 'Invalid Box2D query mask');
            check(Number.isInteger(capacity) && capacity > 0 && capacity <= 4096, 'Invalid Box2D query capacity');
            let kind: number, a: Box2DV3Vec2, b: Box2DV3Vec2;
            switch (query.kind) {
            case 'ray':
                kind = 0; a = this.toMeters(query.from, 10000, 'query from'); b = this.toMeters(query.to, 10000, 'query to');
                break;
            case 'point':
                kind = 1; a = this.toMeters(query.point, 10000, 'query point'); b = { x: 0, y: 0 };
                break;
            case 'aabb':
                kind = 2; a = this.toMeters(query.min, 10000, 'query min'); b = this.toMeters(query.max, 10000, 'query max');
                check(a.x <= b.x && a.y <= b.y, 'Invalid Box2D query bounds');
                break;
            default: throw new Error('Unknown Box2D query kind');
            }
            let result: readonly Box2DV3QueryHit[] = [];
            this.owner.readResources([], world => {
                result = this.call('queryShapes', () => {
                    const rows = this.value(this.host.queryShapes!(world, kind, a, b, mask >>> 0, capacity), 'queryShapes');
                    check(Array.isArray(rows) && rows.length <= capacity, 'Invalid Box2D query result count');
                    const seen = new Set<PhysicsHandle>();
                    const hits: Box2DV3QueryHit[] = [];
                    for (const row of rows) {
                        const h = row.shape;
                        check(h && this.cookie && h.worldHi === this.cookie.hi && h.worldLo === this.cookie.lo
                            && uint32(h.slot) && h.slot < this.capacity && uint32(h.generation) && h.generation !== 0, 'Invalid Box2D query handle');
                        const shape = this.shapeHandles.get(this.key(h));
                        check(shape && !seen.has(shape), 'Invalid stale or duplicate Box2D query handle');
                        seen.add(shape);
                        check(Number.isFinite(row.fraction) && Number.isFinite(row.normal.x) && Number.isFinite(row.normal.y)
                            && Number.isFinite(row.point.x) && Number.isFinite(row.point.y), 'Invalid Box2D query geometry');
                        if (kind === 0) {
                            check(row.fraction > 0 && row.fraction <= 1
                                && Math.abs(row.normal.x ** 2 + row.normal.y ** 2 - 1) <= 0.01, 'Invalid Box2D ray hit');
                        } else {
                            check(row.fraction === 0 && row.normal.x === 0 && row.normal.y === 0
                                && row.point.x === 0 && row.point.y === 0, 'Invalid Box2D overlap hit');
                        }
                        hits.push(Object.freeze({ shape, point: this.fromMeters(row.point),
                            normal: Object.freeze({ x: row.normal.x, y: row.normal.y }), fraction: row.fraction }));
                    }
                    if (kind === 0) hits.sort((x, y) => x.fraction - y.fraction);
                    return Object.freeze(hits);
                });
            });
            return result;
        });
    }

    get supportsStepEvents (): boolean {
        return typeof this.host.enableStepEvents === 'function' && typeof this.host.readStepEvents === 'function';
    }

    /** Explicit opt in before shape creation. No implicit callback dispatch. */
    enableStepEvents (capacity = 4096): void {
        this.run(() => {
            check(this.supportsStepEvents, 'Box2D host does not support step events');
            check(!this.eventCapacity && this.shapeHandles.size === 0, 'Enable Box2D events before creating shapes');
            check(Number.isInteger(capacity) && capacity > 0 && capacity <= 4096, 'Invalid Box2D event capacity');
            this.owner.mutateWorld(world => this.call('enableStepEvents', () => {
                this.status(this.host.enableStepEvents!(world, capacity), 'enableStepEvents');
            }));
            this.eventCapacity = capacity;
        });
    }

    get supportsStepManifolds (): boolean { return this.supportsStepEvents && typeof this.host.readStepManifolds === 'function'; }

    /** Repeatable snapshot of the most recent tick. Stale participants are
     * omitted; no native IDs or borrowed memory cross this public boundary. */
    readStepEvents (): readonly Box2DV3StepEvent[] {
        return this.run(() => {
            check(this.eventCapacity > 0, 'Box2D step events not enabled');
            let result: readonly Box2DV3StepEvent[] = [];
            this.owner.readResources([], world => {
                result = this.call('readStepEvents', () => {
                    const rows = this.value(this.host.readStepEvents!(world), 'readStepEvents');
                    check(Array.isArray(rows) && rows.length <= this.eventCapacity, 'Invalid Box2D event count');
                    const manifolds = this.supportsStepManifolds
                        ? this.value(this.host.readStepManifolds!(world), 'readStepManifolds') : undefined;
                    check(manifolds === undefined || (Array.isArray(manifolds) && manifolds.length === rows.length),
                        'Invalid Box2D manifold row count');
                    const events: Box2DV3StepEvent[] = [];
                    const projectManifold = (row: readonly number[], kind: number): Box2DV3WorldManifold | undefined => {
                        check(Array.isArray(row) && row.length === 9 && row.every(Number.isFinite)
                            && Number.isInteger(row[0]) && row[0] >= 0 && row[0] <= 2, 'Invalid Box2D manifold row');
                        const count = row[0];
                        if (!count) return undefined;
                        check(kind === 0 && Math.abs(row[1] * row[1] + row[2] * row[2] - 1) <= 0.01,
                            'Invalid Box2D manifold kind or normal');
                        const points: Box2DV3Vec2[] = [], separations: number[] = [];
                        for (let i = 0; i < count; i++) {
                            points.push(this.fromMeters({ x: row[3 + i * 3], y: row[4 + i * 3] }));
                            const separation = row[5 + i * 3] * this.scale;
                            check(Number.isFinite(separation), 'Invalid Box2D separation');
                            separations.push(separation);
                        }
                        return Object.freeze({ normal: Object.freeze({ x: row[1], y: row[2] }),
                            points: Object.freeze(points), separations: Object.freeze(separations) });
                    };
                    const resolve = (h: Box2DV3NativeHandle): PhysicsHandle | undefined => {
                        check(h && this.cookie && h.worldHi === this.cookie.hi && h.worldLo === this.cookie.lo
                            && uint32(h.slot) && h.slot < this.capacity && uint32(h.generation) && h.generation !== 0,
                        'Invalid Box2D event handle');
                        return this.shapeHandles.get(this.key(h));
                    };
                    const kinds = ['contactBegin', 'contactEnd', 'sensorBegin', 'sensorEnd'] as const;
                    for (let i = 0; i < rows.length; i++) {
                        const row = rows[i];
                        check(row && Number.isInteger(row.kind) && row.kind >= 0 && row.kind < kinds.length, 'Invalid Box2D event kind');
                        const a = resolve(row.a), b = resolve(row.b);
                        const manifold = manifolds ? projectManifold(manifolds[i], row.kind) : undefined;
                        if (a && b) events.push(Object.freeze({ kind: kinds[row.kind], a, b, ...(manifold ? { manifold } : {}) }));
                    }
                    return Object.freeze(events);
                });
            });
            return result;
        });
    }

    stepFixed (dt: number): void {
        this.run(() => {
            this.owner.stepFixed(scalar(dt, 0.001, 0.25, 'tick'));
        });
    }

    readBodies (handles: readonly PhysicsHandle[]): readonly Box2DV3BodyState[] {
        return this.run(() => {
            let result: readonly Box2DV3BodyState[] = [];
            this.owner.readResources(handles, (world, resources) => {
                const native = resources.map(resource => {
                    check(resource.kind === 'body', 'Expected Box2D body handle');
                    return resource.native;
                });
                if (native.length === 0) return;
                result = this.call('readBodies', () => {
                    const states = this.value(this.host.readBodies(world, native), 'readBodies');
                    check(Array.isArray(states) && states.length === native.length, 'Invalid Box2D body state count');
                    return Object.freeze(Array.from(states, state => {
                        check(Number.isFinite(state.cosine) && Number.isFinite(state.sine)
                            && Math.abs(state.cosine * state.cosine + state.sine * state.sine - 1) <= 0.001,
                        'Invalid Box2D rotation');
                        return Object.freeze({ position: this.fromMeters(state.position),
                            velocity: this.fromMeters(state.velocity), angle: Math.atan2(state.sine, state.cosine) });
                    }));
                });
            });
            return result;
        });
    }

    close (): void {
        if (this.phase === 'closed') return;
        check(this.phase !== 'busy', 'Cannot close an active Box2D world');
        this.phase = 'busy';
        try {
            this.owner.close();
        } finally {
            this.nativeKeys.clear();
            this.shapeHandles.clear();
            this.phase = 'closed';
        }
    }
}
