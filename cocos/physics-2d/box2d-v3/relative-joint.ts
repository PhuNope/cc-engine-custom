import type { IRelativeJoint } from '../spec/i-physics-joint';
import type { RelativeJoint2D } from '../framework/components/joints/relative-joint-2d';
import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';
import type { Physics2DRelativeJointDesc, Physics2DRelativeSettings, Physics2DVec2 } from '../spec/physics2d-host';
import type { Box2DPhysicsWorld } from './physics-world';
import type { Box2DRigidBody } from './rigid-body';
import type { Physics2DJointResolver } from './joint';
import { Box2DJoint, checkJoint } from './joint';
import { PHYSICS_2D_PTM_RATIO } from '../framework/physics-types';

function bounded (value: number, max: number, label: string): number {
    checkJoint(Number.isFinite(value) && value >= 0 && value <= max, 'Invalid Box2D relative ' + label);
    return value;
}

function linearOffset (value: Physics2DVec2): Physics2DVec2 {
    checkJoint(value && Number.isFinite(value.x) && Number.isFinite(value.y)
        && Math.abs(value.x / PHYSICS_2D_PTM_RATIO) <= 10000
        && Math.abs(value.y / PHYSICS_2D_PTM_RATIO) <= 10000, 'Invalid Box2D relative linear offset');
    return { x: value.x, y: value.y };
}

function normalizeAngle (radians: number): number {
    checkJoint(Number.isFinite(radians), 'Invalid Box2D relative angular offset');
    return Math.atan2(Math.sin(radians), Math.cos(radians));
}

function angularOffset (degrees: number): number {
    checkJoint(Number.isFinite(degrees), 'Invalid Box2D relative angular offset');
    return normalizeAngle((degrees % 360) * Math.PI / 180);
}

function scenePose<W extends object> (body: Box2DRigidBody<W> | null): { position: Physics2DVec2; angle: number } {
    if (!body) return { position: { x: 0, y: 0 }, angle: 0 };
    const node = body.rigidBody.node;
    const p = node.worldPosition, q = node.worldRotation;
    checkJoint(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(q.w) && Number.isFinite(q.z)
        && Math.abs(q.x) <= 1e-5 && Math.abs(q.y) <= 1e-5, 'Invalid Box2D relative planar scene pose');
    return { position: { x: p.x, y: p.y }, angle: Math.atan2(2 * q.w * q.z, 1 - 2 * q.z * q.z) };
}

/** Auto offsets are captured once per creation/rebuild from scene poses,
 * before the scene sync runs. Convert world delta to A-local axes; never
 * mutate serialized offsets or follow the pose every tick. */
function captureOffset<W extends object> (a: Box2DRigidBody<W>, b: Box2DRigidBody<W> | null):
Pick<Physics2DRelativeSettings, 'linearOffset' | 'angularOffset'> {
    const pa = scenePose(a), pb = scenePose(b);
    const dx = pb.position.x - pa.position.x, dy = pb.position.y - pa.position.y;
    const c = Math.cos(pa.angle), s = Math.sin(pa.angle);
    return { linearOffset: { x: c * dx + s * dy, y: -s * dx + c * dy },
        angularOffset: normalizeAngle(pb.angle - pa.angle) };
}

export class Box2DRelativeJoint<W extends object> extends Box2DJoint<W, RelativeJoint2D, Physics2DRelativeJointDesc>
    implements IRelativeJoint {
    private pending: Partial<Physics2DRelativeSettings> = {};
    private applied: Physics2DRelativeSettings | undefined;

    constructor (world: Box2DPhysicsWorld<W>, afterStep: (task: () => void) => void, resolve: Physics2DJointResolver<W>) {
        super(world, afterStep, resolve);
        checkJoint(world.supportsRelativeJoints, 'Box2D relative joint capability required');
    }

    setLinearOffset (value: Physics2DVec2): void { this.change({ linearOffset: linearOffset(value) }); }
    setAngularOffset (value: number): void { this.change({ angularOffset: angularOffset(value) }); }
    setMaxForce (value: number): void { this.change({ maxForce: bounded(value, 1000000, 'max force') }); }
    setMaxTorque (value: number): void { this.change({ maxTorque: bounded(value, 1000000, 'max torque') }); }
    setCorrectionFactor (value: number): void { this.change({ correctionFactor: bounded(value, 1, 'correction factor') }); }

    private change (patch: Partial<Physics2DRelativeSettings>): void {
        this.pending = { ...this.pending, ...patch };
        this.requestUpdate();
    }
    protected resetOverrides (): void { this.pending = {}; }

    protected describe (a: Box2DRigidBody<W>, b: Box2DRigidBody<W> | null): Physics2DRelativeJointDesc {
        const c = this.component!;
        checkJoint(typeof c.collideConnected === 'boolean' && typeof c.autoCalcOffset === 'boolean',
            'Invalid Box2D relative flags');
        const auto = c.autoCalcOffset ? captureOffset(a, b) : undefined;
        return { collideConnected: c.collideConnected,
            linearOffset: linearOffset(this.pending.linearOffset ?? auto?.linearOffset ?? c.linearOffset),
            angularOffset: this.pending.angularOffset ?? auto?.angularOffset ?? angularOffset(c.angularOffset),
            maxForce: bounded(this.pending.maxForce ?? c.maxForce, 1000000, 'max force'),
            maxTorque: bounded(this.pending.maxTorque ?? c.maxTorque, 1000000, 'max torque'),
            correctionFactor: bounded(this.pending.correctionFactor ?? c.correctionFactor, 1, 'correction factor') };
    }

    protected create (a: PhysicsHandle, b: PhysicsHandle, desc: Physics2DRelativeJointDesc): PhysicsHandle {
        return this.world.createRelativeJoint(a, b, desc);
    }

    protected onCreated (desc: Physics2DRelativeJointDesc): void {
        this.applied = { linearOffset: desc.linearOffset, angularOffset: desc.angularOffset,
            maxForce: desc.maxForce, maxTorque: desc.maxTorque, correctionFactor: desc.correctionFactor };
    }

    protected update (handle: PhysicsHandle): void {
        const old = this.applied!;
        const next = { ...old, ...this.pending };
        if (next.linearOffset.x !== old.linearOffset.x || next.linearOffset.y !== old.linearOffset.y
            || next.angularOffset !== old.angularOffset || next.maxForce !== old.maxForce
            || next.maxTorque !== old.maxTorque || next.correctionFactor !== old.correctionFactor) {
            this.world.setRelativeSettings(handle, next);
            this.applied = next;
        }
    }
}
