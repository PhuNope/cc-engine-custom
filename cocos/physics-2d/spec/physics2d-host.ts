import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';

// Version-neutral host/world contracts. The host wire layout is ABI v1;
// solver implementations must explicitly satisfy this contract or use the component plugin ports.

/** Projection of native ABI v1. Split the uint64 world cookie into exact
 * uint32 words; never convert it to a JS number or expose raw Box2D IDs. */
export interface Physics2DNativeHandle {
    readonly worldHi: number;
    readonly worldLo: number;
    readonly slot: number;
    readonly generation: number;
}

export interface Physics2DVec2 { readonly x: number; readonly y: number }
export interface Physics2DNativeState {
    readonly position: Physics2DVec2;
    readonly velocity: Physics2DVec2;
    readonly cosine: number;
    readonly sine: number;
}
export interface Physics2DHostResult<T> { readonly status: number; readonly value?: T }

/** Trusted synchronous host binding. A JSB or WASM implementation marshals
 * the C ABI structs, owns the context pointer, and releases temporary memory. */
export interface Physics2DHost<W extends object> {
    abiVersion (): number;
    createWorld (gravity: Physics2DVec2, capacity: number): Physics2DHostResult<W>;
    destroyWorld (world: W): void;
    step (world: W, dt: number, substeps: number): number;
    createBody (world: W, type: 0 | 1 | 2, position: Physics2DVec2, angle: number): Physics2DHostResult<Physics2DNativeHandle>;
    createCircle (world: W, body: Physics2DNativeHandle, radius: number, density: number): Physics2DHostResult<Physics2DNativeHandle>;
    createBox (world: W, body: Physics2DNativeHandle, halfWidth: number, halfHeight: number, density: number): Physics2DHostResult<Physics2DNativeHandle>;
    destroyBody (world: W, body: Physics2DNativeHandle): number;
    destroyShape (world: W, shape: Physics2DNativeHandle): number;
    setVelocity (world: W, body: Physics2DNativeHandle, velocity: Physics2DVec2): number;
    /** Additive controls: older ABI v1 hosts may omit these. */
    setGravity? (world: W, gravity: Physics2DVec2): number;
    setAllowSleep? (world: W, enabled: boolean): number;
    setTransform? (world: W, body: Physics2DNativeHandle, p: Physics2DVec2, angle: number): number;
    setBodyProperty? (world: W, body: Physics2DNativeHandle, property: number, value: number): number;
    /** Flat wire order: mass, inertia, angular velocity, five flags, damping x2, gravity scale. */
    readBodyProperties? (world: W, body: Physics2DNativeHandle): Physics2DHostResult<readonly number[]>;
    applyBodyAction? (world: W, body: Physics2DNativeHandle, action: number, value: Physics2DVec2, point: Physics2DVec2, wake: boolean): number;
    queryBodyVector? (world: W, body: Physics2DNativeHandle, query: number, input: Physics2DVec2): Physics2DHostResult<Physics2DVec2>;
    setBodyType? (world: W, body: Physics2DNativeHandle, type: 0 | 1 | 2): number;
    createConfiguredShape? (world: W, body: Physics2DNativeHandle, desc: Physics2DNativeShapeDesc): Physics2DHostResult<Physics2DNativeHandle>;
    readShapeMaterial? (world: W, shape: Physics2DNativeHandle): Physics2DHostResult<Physics2DShapeMaterial>;
    setShapeFilter? (world: W, shape: Physics2DNativeHandle, filter: Physics2DShapeFilter): number;
    readShapeFilter? (world: W, shape: Physics2DNativeHandle): Physics2DHostResult<Physics2DShapeFilter>;
    createSensorShape? (world: W, body: Physics2DNativeHandle, desc: Physics2DNativeShapeDesc): Physics2DHostResult<Physics2DNativeHandle>;
    enableStepEvents? (world: W, capacity: number): number;
    readStepEvents? (world: W): Physics2DHostResult<readonly Physics2DNativeStepEvent[]>;
    /** Optional parallel snapshot, one nine-float row per step event. */
    readStepManifolds? (world: W): Physics2DHostResult<readonly (readonly number[])[]>;
    queryShapes? (world: W, kind: number, a: Physics2DVec2, b: Physics2DVec2, mask: number, capacity: number): Physics2DHostResult<readonly Physics2DNativeQueryHit[]>;
    /** Distance joint host boundary uses meters, not game units. */
    createDistanceJoint? (world: W, a: Physics2DNativeHandle, b: Physics2DNativeHandle,
        desc: Physics2DDistanceJointDesc): Physics2DHostResult<Physics2DNativeHandle>;
    /** Optional max-length rope creation; shares the distance length/read/destroy operations. */
    createRopeJoint? (world: W, a: Physics2DNativeHandle, b: Physics2DNativeHandle,
        desc: Physics2DDistanceJointDesc): Physics2DHostResult<Physics2DNativeHandle>;
    createSpringJoint? (world: W, a: Physics2DNativeHandle, b: Physics2DNativeHandle,
        desc: Physics2DSpringJointDesc): Physics2DHostResult<Physics2DNativeHandle>;
    setSpringTuning? (world: W, joint: Physics2DNativeHandle, tuning: Physics2DSpringTuning): number;
    readSpringTuning? (world: W, joint: Physics2DNativeHandle): Physics2DHostResult<Physics2DSpringTuning>;
    createRevoluteJoint? (world: W, a: Physics2DNativeHandle, b: Physics2DNativeHandle,
        desc: Physics2DRevoluteJointDesc): Physics2DHostResult<Physics2DNativeHandle>;
    setRevoluteSettings? (world: W, joint: Physics2DNativeHandle, settings: Physics2DRevoluteSettings): number;
    readRevoluteState? (world: W, joint: Physics2DNativeHandle): Physics2DHostResult<Physics2DRevoluteState>;
    createPrismaticJoint? (world: W, a: Physics2DNativeHandle, b: Physics2DNativeHandle,
        desc: Physics2DPrismaticJointDesc): Physics2DHostResult<Physics2DNativeHandle>;
    setPrismaticSettings? (world: W, joint: Physics2DNativeHandle, settings: Physics2DPrismaticSettings): number;
    readPrismaticState? (world: W, joint: Physics2DNativeHandle): Physics2DHostResult<Physics2DPrismaticState>;
    createWeldJoint? (world: W, a: Physics2DNativeHandle, b: Physics2DNativeHandle,
        desc: Physics2DWeldJointDesc): Physics2DHostResult<Physics2DNativeHandle>;
    setWeldTuning? (world: W, joint: Physics2DNativeHandle, tuning: Physics2DWeldTuning): number;
    readWeldTuning? (world: W, joint: Physics2DNativeHandle): Physics2DHostResult<Physics2DWeldTuning>;
    createWheelJoint? (world: W, a: Physics2DNativeHandle, b: Physics2DNativeHandle,
        desc: Physics2DWheelJointDesc): Physics2DHostResult<Physics2DNativeHandle>;
    setWheelSettings? (world: W, joint: Physics2DNativeHandle, settings: Physics2DWheelSettings): number;
    readWheelState? (world: W, joint: Physics2DNativeHandle): Physics2DHostResult<Physics2DWheelState>;
    createMouseJoint? (world: W, a: Physics2DNativeHandle, b: Physics2DNativeHandle,
        desc: Physics2DMouseJointDesc): Physics2DHostResult<Physics2DNativeHandle>;
    setMouseSettings? (world: W, joint: Physics2DNativeHandle, settings: Physics2DMouseSettings): number;
    readMouseState? (world: W, joint: Physics2DNativeHandle): Physics2DHostResult<Physics2DMouseState>;
    createRelativeJoint? (world: W, a: Physics2DNativeHandle, b: Physics2DNativeHandle,
        desc: Physics2DRelativeJointDesc): Physics2DHostResult<Physics2DNativeHandle>;
    setRelativeSettings? (world: W, joint: Physics2DNativeHandle, settings: Physics2DRelativeSettings): number;
    readRelativeState? (world: W, joint: Physics2DNativeHandle): Physics2DHostResult<Physics2DRelativeState>;
    destroyJoint? (world: W, joint: Physics2DNativeHandle): number;
    setDistanceJointLength? (world: W, joint: Physics2DNativeHandle, length: number): number;
    readDistanceJoint? (world: W, joint: Physics2DNativeHandle): Physics2DHostResult<Physics2DDistanceJointState>;
    readBodies (world: W, bodies: readonly Physics2DNativeHandle[]): Physics2DHostResult<readonly Physics2DNativeState[]>;
}

export interface Physics2DWorldConfig {
    readonly gravity: Physics2DVec2;
    /** Game units per meter; explicitly choose the project's conversion. */
    readonly unitsPerMeter: number;
    readonly capacity: number;
    readonly solverSubsteps: number;
}
export type Physics2DBodyType = 'static' | 'kinematic' | 'dynamic';
export interface Physics2DBodyState {
    readonly position: Physics2DVec2;
    readonly velocity: Physics2DVec2;
    readonly angle: number;
}
export interface Physics2DBodyProperties {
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

export type Physics2DBodyControl =
    | { readonly property: 'enabled' | 'awake' | 'allowSleep' | 'fixedRotation' | 'bullet'; readonly value: boolean }
    | { readonly property: 'linearDamping' | 'angularDamping' | 'gravityScale' | 'angularVelocity'; readonly value: number };

/** Forces, impulses and torque remain SI. Point coordinates use game units. */
export type Physics2DBodyAction =
    | { readonly kind: 'forceAtPoint' | 'impulseAtPoint'; readonly value: Physics2DVec2; readonly point: Physics2DVec2; readonly wake: boolean }
    | { readonly kind: 'forceAtCenter' | 'impulseAtCenter'; readonly value: Physics2DVec2; readonly wake: boolean }
    | { readonly kind: 'torque' | 'angularImpulse'; readonly value: number; readonly wake: boolean };

export type Physics2DBodyQuery =
    | { readonly kind: 'localVector' | 'worldVector' | 'localPoint' | 'worldPoint' | 'worldPointVelocity'; readonly input: Physics2DVec2 }
    | { readonly kind: 'localCenter' | 'worldCenter' };

/** Canonical unsigned 32-bit projection of Cocos collision groups. */
/** Body-local anchors and rest length in game units at the public world API;
 * meters at the native host boundary. */
export interface Physics2DJointAnchors {
    readonly localAnchorA: Physics2DVec2;
    readonly localAnchorB: Physics2DVec2;
    readonly collideConnected: boolean;
}
export interface Physics2DDistanceJointDesc extends Physics2DJointAnchors {
    readonly length: number;
}
/** Angles in radians, speed in radians/s, torque in N*m at world and host boundaries. */
export interface Physics2DRevoluteSettings {
    readonly enableLimit: boolean;
    readonly lowerAngle: number;
    readonly upperAngle: number;
    readonly enableMotor: boolean;
    readonly motorSpeed: number;
    readonly maxMotorTorque: number;
}
export interface Physics2DRevoluteJointDesc extends Physics2DJointAnchors, Physics2DRevoluteSettings {}
export interface Physics2DRevoluteState extends Physics2DRevoluteSettings {
    readonly currentAngle: number;
    readonly currentSpeed: number;
    readonly currentMotorTorque: number;
}
/** World API: anchors and translations in game units; native host: meters.
 * Local axis is radians, motor/current speed m/s and force N at both boundaries,
 * matching the legacy SliderJoint2D motor units. */
export interface Physics2DPrismaticSettings {
    readonly enableLimit: boolean;
    readonly lowerTranslation: number;
    readonly upperTranslation: number;
    readonly enableMotor: boolean;
    readonly motorSpeed: number;
    readonly maxMotorForce: number;
}
export interface Physics2DPrismaticJointDesc extends Physics2DJointAnchors, Physics2DPrismaticSettings {
    readonly localAxisAngle: number;
}
export interface Physics2DPrismaticState extends Physics2DPrismaticSettings {
    readonly currentTranslation: number;
    readonly currentSpeed: number;
    readonly currentMotorForce: number;
}
/** Independent linear/angular frequency in Hz (zero = rigid) and dimensionless damping. */
export interface Physics2DWeldTuning {
    readonly linearFrequency: number;
    readonly linearDampingRatio: number;
    readonly angularFrequency: number;
    readonly angularDampingRatio: number;
}
export interface Physics2DWeldJointDesc extends Physics2DJointAnchors, Physics2DWeldTuning {}

/** World anchors and travel limits are game units; native host uses meters.
 * Frequency is Hz (zero disables suspension spring), motor speed rad/s,
 * torque N*m, and damping dimensionless at both boundaries. */
export interface Physics2DWheelSettings {
    readonly frequency: number;
    readonly dampingRatio: number;
    readonly enableLimit: boolean;
    readonly lowerTranslation: number;
    readonly upperTranslation: number;
    readonly enableMotor: boolean;
    readonly motorSpeed: number;
    readonly maxMotorTorque: number;
}
export interface Physics2DWheelJointDesc extends Physics2DJointAnchors, Physics2DWheelSettings {
    readonly localAxisAngle: number;
}
export interface Physics2DWheelState extends Physics2DWheelSettings {
    readonly springEnabled: boolean;
    readonly currentAngularSpeed: number;
    readonly currentMotorTorque: number;
}

/** Mouse target and local grab point use game units in the World API and
 * meters at the host boundary. Frequency Hz, damping dimensionless, force N.
 * Zero frequency or force disables the spring. A is a stationary static
 * reference, B a dynamic body; capture the local grab point at creation. */
export interface Physics2DMouseSettings {
    readonly target: Physics2DVec2;
    readonly frequency: number;
    readonly dampingRatio: number;
    readonly maxForce: number;
}
export interface Physics2DMouseJointDesc extends Physics2DMouseSettings {
    readonly collideConnected: boolean;
}
export interface Physics2DMouseState extends Physics2DMouseSettings {
    readonly localGrabPoint: Physics2DVec2;
    /** Last-step solver force, not a newly computed force after a settings update. */
    readonly currentForce: Physics2DVec2;
}

/** Desired B origin in A-local axes. Offsets are game units in World and
 * meters in Host; angles radians, force N, torque N*m. Correction [0,1]
 * controls pose correction per outer physics tick; zero controls only velocity. */
export interface Physics2DRelativeSettings {
    readonly linearOffset: Physics2DVec2;
    readonly angularOffset: number;
    readonly maxForce: number;
    readonly maxTorque: number;
    readonly correctionFactor: number;
}
export interface Physics2DRelativeJointDesc extends Physics2DRelativeSettings {
    readonly collideConnected: boolean;
}
export interface Physics2DRelativeState extends Physics2DRelativeSettings {
    readonly currentLinearOffset: Physics2DVec2;
    readonly currentAngularOffset: number;
    /** Last-step solver force in world axes, and direct motor torque. */
    readonly currentForce: Physics2DVec2;
    readonly currentTorque: number;
}

export interface Physics2DSpringTuning {
    readonly frequency: number;
    readonly dampingRatio: number;
}
export interface Physics2DSpringJointDesc extends Physics2DDistanceJointDesc, Physics2DSpringTuning {}

export interface Physics2DDistanceJointState {
    /** Rest length for a rigid joint, maximum length for a rope joint. */
    readonly restLength: number;
    readonly currentLength: number;
}

export type Physics2DQuery =
    | { readonly kind: 'ray'; readonly from: Physics2DVec2; readonly to: Physics2DVec2 }
    | { readonly kind: 'point'; readonly point: Physics2DVec2 }
    | { readonly kind: 'aabb'; readonly min: Physics2DVec2; readonly max: Physics2DVec2 };
export interface Physics2DNativeQueryHit {
    readonly shape: Physics2DNativeHandle;
    readonly point: Physics2DVec2;
    readonly normal: Physics2DVec2;
    readonly fraction: number;
}
export interface Physics2DQueryHit {
    readonly shape: PhysicsHandle;
    readonly point: Physics2DVec2;
    readonly normal: Physics2DVec2;
    readonly fraction: number;
}

export interface Physics2DNativeStepEvent {
    readonly kind: number;
    readonly a: Physics2DNativeHandle;
    readonly b: Physics2DNativeHandle;
}
export interface Physics2DWorldManifold {
    readonly normal: Physics2DVec2;
    readonly points: readonly Physics2DVec2[];
    readonly separations: readonly number[];
}
export interface Physics2DStepEvent {
    readonly kind: 'contactBegin' | 'contactEnd' | 'sensorBegin' | 'sensorEnd';
    readonly a: PhysicsHandle;
    readonly b: PhysicsHandle;
    readonly manifold?: Physics2DWorldManifold;
}

export interface Physics2DShapeFilter {
    readonly categoryBits: number;
    readonly maskBits: number;
}

export interface Physics2DShapeMaterial {
    readonly density: number;
    readonly friction: number;
    readonly restitution: number;
}

/** Body-local game units; material stays SI. */
export type Physics2DShapeDesc = Physics2DShapeMaterial & { readonly center: Physics2DVec2; readonly sensor?: boolean } & (
    | { readonly kind: 'circle'; readonly radius: number }
    | { readonly kind: 'box'; readonly halfWidth: number; readonly halfHeight: number }
);

/** Flat host descriptor: body-local meters. Circle halfExtent.y is zero. */
export interface Physics2DNativeShapeDesc extends Physics2DShapeMaterial {
    readonly kind: 0 | 1;
    readonly center: Physics2DVec2;
    readonly halfExtent: Physics2DVec2;
}
