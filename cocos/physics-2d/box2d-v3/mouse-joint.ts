import type { IMouseJoint } from '../spec/i-physics-joint';
import type { Joint2D } from '../framework/components/joints/joint-2d';
import type { MouseJoint2D } from '../framework/components/joints/mouse-joint-2d';
import type { RigidBody2D } from '../framework/components/rigid-body-2d';
import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';
import type { Physics2DMouseSettings, Physics2DVec2 } from '../spec/physics2d-host';
import type { Physics2DPointerEvent, Physics2DPointerSource } from '../spec/physics2d-pointer';
import type { Box2DPhysicsWorld } from './physics-world';
import type { Box2DRigidBody } from './rigid-body';
import { PHYSICS_2D_PTM_RATIO, ERigidBody2DType } from '../framework/physics-types';
import { checkJoint } from './joint';

export type Physics2DMousePicker<W extends object> = (point: Physics2DVec2) => readonly Box2DRigidBody<W>[];

interface Capture {
    readonly id: string;
    readonly grab: Physics2DVec2;
    target: Physics2DVec2;
}
interface Drag<W extends object> {
    readonly capture: Capture;
    readonly body: Box2DRigidBody<W>;
    readonly mass: number;
    readonly previousConnectedBody: RigidBody2D | null;
    readonly origin: PhysicsHandle;
    readonly joint: PhysicsHandle;
    readonly unsubscribe: () => void;
    applied: Physics2DMouseSettings;
}

function scalar (value: number, max: number, label: string): number {
    checkJoint(Number.isFinite(value) && value >= 0 && value <= max, 'Invalid Box2D mouse ' + label);
    return value;
}
function validPoint (p: Physics2DVec2): boolean {
    return !!p && Number.isFinite(p.x) && Number.isFinite(p.y)
        && Math.abs(p.x / PHYSICS_2D_PTM_RATIO) <= 10000 && Math.abs(p.y / PHYSICS_2D_PTM_RATIO) <= 10000;
}
function copy (p: Physics2DVec2): Physics2DVec2 { return { x: p.x, y: p.y }; }
function same (a: Physics2DMouseSettings, b: Physics2DMouseSettings): boolean {
    return a.target.x === b.target.x && a.target.y === b.target.y && a.frequency === b.frequency
        && a.dampingRatio === b.dampingRatio && a.maxForce === b.maxForce;
}

/** Unlike fixed-endpoint joints, a mouse joint owns a temporary stationary
 * reference and acquires its dynamic endpoint only on pointer start.
 * Use the common world ownership and rigid-body release callback, but do
 * not auto-recreate a drag after the selected body is disabled or retyped. */
export class Box2DMouseJoint<W extends object> implements IMouseJoint {
    private component: MouseJoint2D | undefined;
    private capture: Capture | undefined;
    private drag: Drag<W> | undefined;
    private unsubscribeInput: (() => void) | undefined;
    private enabled = false;
    private destroyed = false;
    private scheduled = false;
    private frequencyOverride: number | undefined;
    private dampingOverride: number | undefined;
    private forceOverride: number | undefined;

    constructor (private readonly world: Box2DPhysicsWorld<W>, private readonly afterStep: (task: () => void) => void,
        private readonly pick: Physics2DMousePicker<W>, private readonly subscribe: Physics2DPointerSource) {
        checkJoint(world.supportsMouseJoints && world.supportsQueries, 'Box2D mouse joint and point query capabilities required');
    }
    get impl (): PhysicsHandle | null { return this.drag?.joint ?? null; }

    initialize (component: Joint2D): void {
        checkJoint(!this.component && !this.destroyed, 'Box2D mouse joint already initialized or destroyed');
        this.component = component as MouseJoint2D;
    }
    onEnable (): void {
        checkJoint(this.component && !this.destroyed, 'Box2D mouse joint unavailable');
        if (this.enabled) return;
        this.enabled = true;
        try { this.unsubscribeInput = this.subscribe(event => this.pointer(event)); }
        catch (error) { this.enabled = false; this.capture = undefined; this.schedule(); throw error; }
    }
    onDisable (): void {
        this.enabled = false;
        this.capture = undefined;
        const unsubscribe = this.unsubscribeInput;
        this.unsubscribeInput = undefined;
        try { unsubscribe?.(); } finally { this.schedule(); }
    }
    onDestroy (): void {
        this.destroyed = true;
        this.onDisable();
    }
    start (): void { /* Input start, not component start, creates the joint. */ }
    update (_dt: number): void { /* Pointer events schedule updates directly. */ }
    apply (): void {
        // A rebuild would recapture the pointer on a different body-local
        // point. Explicit apply instead ends the drag; the next start uses
        // the component's current configuration.
        this.frequencyOverride = this.dampingOverride = this.forceOverride = undefined;
        this.capture = undefined;
        this.schedule();
    }

    setTarget (point: Physics2DVec2): void {
        checkJoint(validPoint(point), 'Invalid Box2D mouse target');
        if (this.capture) { this.capture.target = copy(point); this.schedule(); }
    }
    setFrequency (v: number): void { this.frequencyOverride = scalar(v, 1000, 'frequency'); this.schedule(); }
    setDampingRatio (v: number): void { this.dampingOverride = scalar(v, 10, 'damping ratio'); this.schedule(); }
    setMaxForce (v: number): void {
        scalar(v, 1000000, 'max force coefficient');
        if (this.drag) scalar(v * this.drag.mass, 1000000, 'mass-scaled max force');
        this.forceOverride = v;
        this.schedule();
    }

    private pointer (event: Physics2DPointerEvent): void {
        if (!this.enabled || this.destroyed) return;
        if (event.kind === 'start') {
            if (this.capture || !validPoint(event.point)) return;
            const point = copy(event.point);
            this.capture = { id: event.id, grab: point, target: point };
        } else {
            if (!this.capture || this.capture.id !== event.id) return;
            if (event.kind === 'move') {
                if (!validPoint(event.point)) return;
                this.capture.target = copy(event.point);
            } else this.capture = undefined;
        }
        this.schedule();
    }
    private schedule (): void {
        if (this.scheduled) return;
        this.scheduled = true;
        this.afterStep(() => { this.scheduled = false; this.reconcile(); });
    }
    private settings (target: Physics2DVec2, mass: number): Physics2DMouseSettings {
        const c = this.component!;
        const coefficient = scalar(this.forceOverride ?? c.maxForce, 1000000, 'max force coefficient');
        return { target: copy(target), frequency: scalar(this.frequencyOverride ?? c.frequency, 1000, 'frequency'),
            dampingRatio: scalar(this.dampingOverride ?? c.dampingRatio, 10, 'damping ratio'),
            maxForce: scalar(coefficient * mass, 1000000, 'mass-scaled max force') };
    }
    private release (): void {
        const drag = this.drag;
        if (!drag) return;
        this.world.destroyJoint(drag.joint);
        this.world.destroyBody(drag.origin);
        drag.unsubscribe();
        this.drag = undefined;
        if (this.component?.connectedBody === drag.body.rigidBody) this.component.connectedBody = drag.previousConnectedBody;
    }
    private reconcile (): void {
        if (this.drag && (!this.enabled || this.destroyed || this.capture !== this.drag.capture
            || !this.drag.body.isContactActive())) {
            if (this.capture === this.drag.capture) this.capture = undefined;
            this.release();
        }
        const capture = this.capture;
        if (!this.enabled || this.destroyed || !capture) return;
        if (this.drag) {
            const next = this.settings(capture.target, this.drag.mass);
            if (!same(this.drag.applied, next)) {
                this.world.setMouseSettings(this.drag.joint, next);
                this.drag.applied = next;
            }
            return;
        }
        // Hit-test the original press, not the latest queued move. Ignore
        // non-dynamic or unavailable candidates rather than grabbing index 0.
        let origin: PhysicsHandle | undefined;
        let joint: PhysicsHandle | undefined;
        let unsubscribe: (() => void) | undefined;
        try {
            const body = this.pick(capture.grab).find(candidate => candidate.impl && candidate.isContactActive()
                && candidate.rigidBody.type === ERigidBody2DType.Dynamic);
            if (!body || !body.impl) { this.capture = undefined; return; }
            const mass = this.world.readBodyProperties(body.impl).mass;
            checkJoint(Number.isFinite(mass) && mass > 0, 'Invalid Box2D mouse body mass');
            const initial = this.settings(capture.grab, mass);
            const next = this.settings(capture.target, mass);
            const c = this.component!;
            checkJoint(typeof c.collideConnected === 'boolean', 'Invalid Box2D mouse collision flag');
            const previousConnectedBody = c.connectedBody;
            unsubscribe = body.registerJointRelease(this.world, () => {
                if (this.capture === capture) this.capture = undefined;
                this.release();
            });
            origin = this.world.createBody('static', {
                readPose: () => ({ position: { x: 0, y: 0 }, angle: 0 }), writePose: () => {},
            });
            joint = this.world.createMouseJoint(origin, body.impl, { ...initial, collideConnected: c.collideConnected });
            body.wakeUp();
            if (!same(initial, next)) this.world.setMouseSettings(joint, next);
            this.drag = { capture, body, mass, previousConnectedBody, origin, joint, unsubscribe, applied: next };
            c.connectedBody = body.rigidBody;
        } catch (error) {
            this.capture = undefined;
            if (joint) this.world.destroyJoint(joint);
            if (origin) this.world.destroyBody(origin);
            unsubscribe?.();
            this.drag = undefined;
            throw error;
        }
    }
}
