import type { IWheelJoint } from '../spec/i-physics-joint';
import type { WheelJoint2D } from '../framework/components/joints/wheel-joint-2d';
import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';
import type { Box2DPhysicsWorld } from './physics-world';
import type { Physics2DWheelJointDesc, Physics2DWheelSettings } from '../spec/physics2d-host';
import { Box2DJoint, checkJoint } from './joint';
import type { Physics2DJointResolver } from './joint';

function frequency (value: number): number {
    checkJoint(Number.isFinite(value) && value >= 0 && value <= 1000, 'Invalid Box2D wheel frequency');
    return value;
}

function damping (value: number): number {
    checkJoint(Number.isFinite(value) && value >= 0 && value <= 10, 'Invalid Box2D wheel damping ratio');
    return value;
}

function motorSpeed (degreesPerSecond: number): number {
    const radians = degreesPerSecond * (Math.PI / 180);
    checkJoint(Number.isFinite(radians) && Math.abs(radians) <= 1000, 'Invalid Box2D wheel motor speed');
    return radians;
}

function motorTorque (value: number): number {
    checkJoint(Number.isFinite(value) && value >= 0 && value <= 1000000, 'Invalid Box2D wheel motor torque');
    return value;
}

function axisAngle (degrees: number): number {
    checkJoint(Number.isFinite(degrees), 'Invalid Box2D wheel axis angle');
    const radians = (degrees % 360) * Math.PI / 180;
    return Math.atan2(Math.sin(radians), Math.cos(radians));
}

function motorEnabled (value: boolean): boolean {
    checkJoint(typeof value === 'boolean', 'Invalid Box2D wheel motor flag');
    return value;
}

/** Public component angles/speed use degrees and degrees/s consistently.
 * The typed World boundary uses radians and rad/s. Travel limits are not
 * part of the legacy serialized component and remain disabled here. */
export class Box2DWheelJoint<W extends object> extends Box2DJoint<W, WheelJoint2D, Physics2DWheelJointDesc> implements IWheelJoint {
    private pending: Partial<Physics2DWheelSettings> = {};
    private applied: Physics2DWheelSettings | undefined;

    constructor (world: Box2DPhysicsWorld<W>, afterStep: (task: () => void) => void, resolve: Physics2DJointResolver<W>) {
        super(world, afterStep, resolve);
        checkJoint(world.supportsWheelJoints, 'Box2D wheel joint capability required');
    }

    setFrequency (value: number): void { this.change({ frequency: frequency(value) }); }
    setDampingRatio (value: number): void { this.change({ dampingRatio: damping(value) }); }
    enableMotor (value: boolean): void { this.change({ enableMotor: motorEnabled(value) }); }
    setMotorSpeed (value: number): void { this.change({ motorSpeed: motorSpeed(value) }); }
    setMaxMotorTorque (value: number): void { this.change({ maxMotorTorque: motorTorque(value) }); }

    private change (patch: Partial<Physics2DWheelSettings>): void {
        this.pending = { ...this.pending, ...patch };
        this.requestUpdate();
    }

    protected resetOverrides (): void { this.pending = {}; }

    protected describe (): Physics2DWheelJointDesc {
        const c = this.component!;
        return { ...this.anchors(), localAxisAngle: axisAngle(c.angle),
            frequency: this.pending.frequency ?? frequency(c.frequency),
            dampingRatio: this.pending.dampingRatio ?? damping(c.dampingRatio),
            enableMotor: this.pending.enableMotor ?? motorEnabled(c.enableMotor),
            motorSpeed: this.pending.motorSpeed ?? motorSpeed(c.motorSpeed),
            maxMotorTorque: this.pending.maxMotorTorque ?? motorTorque(c.maxMotorTorque),
            enableLimit: false, lowerTranslation: 0, upperTranslation: 0 };
    }

    protected create (a: PhysicsHandle, b: PhysicsHandle, desc: Physics2DWheelJointDesc): PhysicsHandle {
        return this.world.createWheelJoint(a, b, desc);
    }

    protected onCreated (desc: Physics2DWheelJointDesc): void {
        this.applied = { frequency: desc.frequency, dampingRatio: desc.dampingRatio, enableMotor: desc.enableMotor,
            motorSpeed: desc.motorSpeed, maxMotorTorque: desc.maxMotorTorque, enableLimit: false,
            lowerTranslation: 0, upperTranslation: 0 };
    }

    protected update (handle: PhysicsHandle): void {
        const old = this.applied!;
        const next = { ...old, ...this.pending };
        if (next.frequency !== old.frequency || next.dampingRatio !== old.dampingRatio
            || next.enableMotor !== old.enableMotor || next.motorSpeed !== old.motorSpeed
            || next.maxMotorTorque !== old.maxMotorTorque) {
            this.world.setWheelSettings(handle, next);
            this.applied = next;
        }
    }
}
