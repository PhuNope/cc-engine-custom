import type { ISliderJoint } from '../spec/i-physics-joint';
import type { SliderJoint2D } from '../framework/components/joints/slider-joint-2d';
import { PHYSICS_2D_PTM_RATIO } from '../framework/physics-types';
import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';
import type { Box2DPhysicsWorld } from './physics-world';
import type { Physics2DPrismaticJointDesc, Physics2DPrismaticSettings } from './host-world';
import { Box2DJoint, checkJoint } from './joint';
import type { Physics2DJointResolver } from './joint';

function translation (value: number): number {
    checkJoint(Number.isFinite(value) && Math.abs(value / PHYSICS_2D_PTM_RATIO) <= 1000,
        'Invalid Box2D slider translation range');
    return value;
}

function axisAngle (degrees: number): number {
    checkJoint(Number.isFinite(degrees), 'Invalid Box2D slider axis angle');
    // Reduce before conversion to avoid overflow and keep the native range.
    const radians = (degrees % 360) * Math.PI / 180;
    return Math.atan2(Math.sin(radians), Math.cos(radians));
}

/** Legacy Cocos limits are game units, motor speed is m/s and force is N.
 * Preserve these units at both creation and runtime mutation. */
export class Box2DSliderJoint<W extends object> extends Box2DJoint<W, SliderJoint2D, Physics2DPrismaticJointDesc> implements ISliderJoint {
    private pending: Partial<Physics2DPrismaticSettings> = {};
    private applied: Physics2DPrismaticSettings | undefined;

    constructor (world: Box2DPhysicsWorld<W>, afterStep: (task: () => void) => void, resolve: Physics2DJointResolver<W>) {
        super(world, afterStep, resolve);
        checkJoint(world.supportsPrismaticJoints, 'Box2D V3 prismatic joint capability required');
    }

    enableLimit (v: boolean): void { checkJoint(typeof v === 'boolean', 'Invalid Box2D slider limit flag'); this.change({ enableLimit: v }); }
    enableMotor (v: boolean): void { checkJoint(typeof v === 'boolean', 'Invalid Box2D slider motor flag'); this.change({ enableMotor: v }); }
    setLowerLimit (v: number): void { this.change({ lowerTranslation: translation(v) }); }
    setUpperLimit (v: number): void { this.change({ upperTranslation: translation(v) }); }
    setMotorSpeed (v: number): void {
        checkJoint(Number.isFinite(v) && Math.abs(v) <= 1000, 'Invalid Box2D slider motor speed');
        this.change({ motorSpeed: v });
    }
    setMaxMotorForce (v: number): void {
        checkJoint(Number.isFinite(v) && v >= 0 && v <= 1000000, 'Invalid Box2D slider motor force');
        this.change({ maxMotorForce: v });
    }

    private validate (s: Physics2DPrismaticSettings): Physics2DPrismaticSettings {
        checkJoint(typeof s.enableLimit === 'boolean' && typeof s.enableMotor === 'boolean', 'Invalid Box2D slider flags');
        translation(s.lowerTranslation);
        translation(s.upperTranslation);
        checkJoint(s.lowerTranslation <= s.upperTranslation, 'Invalid Box2D slider translation order');
        checkJoint(Number.isFinite(s.motorSpeed) && Math.abs(s.motorSpeed) <= 1000
            && Number.isFinite(s.maxMotorForce) && s.maxMotorForce >= 0 && s.maxMotorForce <= 1000000,
        'Invalid Box2D slider motor settings');
        return s;
    }

    private change (patch: Partial<Physics2DPrismaticSettings>): void {
        const pending = { ...this.pending, ...patch };
        // Expand the interval first when changing both active limits.
        if (this.impl && this.applied) this.validate({ ...this.applied, ...pending });
        this.pending = pending;
        this.requestUpdate();
    }

    protected resetOverrides (): void { this.pending = {}; }
    protected describe (): Physics2DPrismaticJointDesc {
        const c = this.component!;
        return { ...this.anchors(), localAxisAngle: axisAngle(c.angle), ...this.validate({
            enableLimit: c.enableLimit, lowerTranslation: c.lowerLimit, upperTranslation: c.upperLimit,
            enableMotor: c.enableMotor, motorSpeed: c.motorSpeed, maxMotorForce: c.maxMotorForce,
            ...this.pending,
        }) };
    }
    protected create (a: PhysicsHandle, b: PhysicsHandle, desc: Physics2DPrismaticJointDesc): PhysicsHandle {
        return this.world.createPrismaticJoint(a, b, desc);
    }
    protected onCreated (desc: Physics2DPrismaticJointDesc): void {
        this.applied = { enableLimit: desc.enableLimit, lowerTranslation: desc.lowerTranslation, upperTranslation: desc.upperTranslation,
            enableMotor: desc.enableMotor, motorSpeed: desc.motorSpeed, maxMotorForce: desc.maxMotorForce };
    }
    protected update (handle: PhysicsHandle): void {
        const old = this.applied!;
        const next = this.validate({ ...old, ...this.pending });
        if (next.enableLimit !== old.enableLimit || next.lowerTranslation !== old.lowerTranslation || next.upperTranslation !== old.upperTranslation
            || next.enableMotor !== old.enableMotor || next.motorSpeed !== old.motorSpeed || next.maxMotorForce !== old.maxMotorForce) {
            this.world.setPrismaticSettings(handle, next);
            this.applied = next;
        }
    }
}
