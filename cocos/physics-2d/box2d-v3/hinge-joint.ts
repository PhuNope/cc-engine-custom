import type { IHingeJoint } from '../spec/i-physics-joint';
import type { HingeJoint2D } from '../framework/components/joints/hinge-joint-2d';
import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';
import type { Box2DPhysicsWorld } from './physics-world';
import type { Physics2DRevoluteJointDesc, Physics2DRevoluteSettings } from './host-world';
import { Box2DJoint, checkJoint } from './joint';
import type { Physics2DJointResolver } from './joint';

function radians (degrees: number, max: number, label: string): number {
    const value = degrees * Math.PI / 180;
    checkJoint(Number.isFinite(value) && Math.abs(value) <= max, 'Invalid Box2D hinge ' + label);
    return value;
}

/** Public Cocos angle and motor speed values are degrees and degrees/s.
 * Convert at this boundary for both creation and runtime mutation. */
export class Box2DHingeJoint<W extends object> extends Box2DJoint<W, HingeJoint2D, Physics2DRevoluteJointDesc> implements IHingeJoint {
    private pending: Partial<Physics2DRevoluteSettings> = {};
    private applied: Physics2DRevoluteSettings | undefined;

    constructor (world: Box2DPhysicsWorld<W>, afterStep: (task: () => void) => void, resolve: Physics2DJointResolver<W>) {
        super(world, afterStep, resolve);
        checkJoint(world.supportsRevoluteJoints, 'Box2D V3 revolute joint capability required');
    }

    enableLimit (v: boolean): void { checkJoint(typeof v === 'boolean', 'Invalid Box2D hinge limit flag'); this.change({ enableLimit: v }); }
    enableMotor (v: boolean): void { checkJoint(typeof v === 'boolean', 'Invalid Box2D hinge motor flag'); this.change({ enableMotor: v }); }
    setLowerAngle (v: number): void { this.change({ lowerAngle: radians(v, 0.99 * Math.PI, 'lower angle') }); }
    setUpperAngle (v: number): void { this.change({ upperAngle: radians(v, 0.99 * Math.PI, 'upper angle') }); }
    setMotorSpeed (v: number): void { this.change({ motorSpeed: radians(v, 1000, 'motor speed') }); }
    setMaxMotorTorque (v: number): void {
        checkJoint(Number.isFinite(v) && v >= 0 && v <= 1000000, 'Invalid Box2D hinge motor torque');
        this.change({ maxMotorTorque: v });
    }

    private validate (s: Physics2DRevoluteSettings): Physics2DRevoluteSettings {
        checkJoint(typeof s.enableLimit === 'boolean' && typeof s.enableMotor === 'boolean', 'Invalid Box2D hinge flags');
        checkJoint(Number.isFinite(s.lowerAngle) && Number.isFinite(s.upperAngle)
            && Math.abs(s.lowerAngle) <= 0.99 * Math.PI && Math.abs(s.upperAngle) <= 0.99 * Math.PI
            && s.lowerAngle <= s.upperAngle, 'Invalid Box2D hinge angle order or range');
        checkJoint(Number.isFinite(s.motorSpeed) && Math.abs(s.motorSpeed) <= 1000
            && Number.isFinite(s.maxMotorTorque) && s.maxMotorTorque >= 0 && s.maxMotorTorque <= 1000000,
        'Invalid Box2D hinge motor settings');
        return s;
    }

    private change (patch: Partial<Physics2DRevoluteSettings>): void {
        const pending = { ...this.pending, ...patch };
        // An active joint must never publish an invalid pair. Set the bound
        // that expands the interval first when changing both limits.
        if (this.impl && this.applied) this.validate({ ...this.applied, ...pending });
        this.pending = pending;
        this.requestUpdate();
    }

    protected resetOverrides (): void { this.pending = {}; }
    protected describe (): Physics2DRevoluteJointDesc {
        const c = this.component!;
        return { ...this.anchors(), ...this.validate({
            enableLimit: c.enableLimit, lowerAngle: c.lowerAngle * Math.PI / 180, upperAngle: c.upperAngle * Math.PI / 180,
            enableMotor: c.enableMotor, motorSpeed: c.motorSpeed * Math.PI / 180, maxMotorTorque: c.maxMotorTorque,
            ...this.pending,
        }) };
    }
    protected create (a: PhysicsHandle, b: PhysicsHandle, desc: Physics2DRevoluteJointDesc): PhysicsHandle {
        return this.world.createRevoluteJoint(a, b, desc);
    }
    protected onCreated (desc: Physics2DRevoluteJointDesc): void {
        this.applied = { enableLimit: desc.enableLimit, lowerAngle: desc.lowerAngle, upperAngle: desc.upperAngle,
            enableMotor: desc.enableMotor, motorSpeed: desc.motorSpeed, maxMotorTorque: desc.maxMotorTorque };
    }
    protected update (handle: PhysicsHandle): void {
        const old = this.applied!;
        const next = this.validate({ ...old, ...this.pending });
        if (next.enableLimit !== old.enableLimit || next.lowerAngle !== old.lowerAngle || next.upperAngle !== old.upperAngle
            || next.enableMotor !== old.enableMotor || next.motorSpeed !== old.motorSpeed || next.maxMotorTorque !== old.maxMotorTorque) {
            this.world.setRevoluteSettings(handle, next);
            this.applied = next;
        }
    }
}
