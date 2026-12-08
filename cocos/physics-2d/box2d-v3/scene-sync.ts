import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';
import type { Box2DHostWorld, Physics2DVec2 } from './host-world';

export interface Physics2DScenePose {
    readonly position: Physics2DVec2;
    readonly angle: number;
}

/** Adapter-side scene seam: world-space game units, radians. No Node or
 * Component dependency. Dynamic bodies are solver-authoritative; static and
 * kinematic bodies accept explicit scene edits, not a per-frame teleport. */
export interface Physics2DSceneBinding {
    readonly authority: 'scene' | 'solver';
    readPose (): Physics2DScenePose;
    writePose (pose: Physics2DScenePose): void;
}

interface Binding {
    readonly port: Physics2DSceneBinding;
    last: Physics2DScenePose;
    active: boolean;
}

function check (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}
function snapshot (pose: Physics2DScenePose): Physics2DScenePose {
    check(pose && pose.position && Number.isFinite(pose.position.x) && Number.isFinite(pose.position.y)
        && Number.isFinite(pose.angle), 'Invalid Box2D scene pose');
    // Normalize angles before crossing the bounded native ABI.
    const angle = Math.atan2(Math.sin(pose.angle), Math.cos(pose.angle));
    return Object.freeze({ position: Object.freeze({ x: pose.position.x, y: pose.position.y }), angle });
}
function same (a: Physics2DScenePose, b: Physics2DScenePose): boolean {
    return a.position.x === b.position.x && a.position.y === b.position.y
        && Math.abs(Math.atan2(Math.sin(a.angle - b.angle), Math.cos(a.angle - b.angle))) <= 1e-9;
}

/** Compose inside a future IPhysicsWorld adapter. Does not own body lifetime;
 * detach before destroy. No duplicate simulation scheduler. */
export class Physics2DSceneSync<W extends object> {
    private readonly bindings = new Map<PhysicsHandle, Binding>();
    private busy = false;

    constructor (private readonly world: Box2DHostWorld<W>) {
        check(world.supportsSceneControls, 'Box2D scene controls required');
    }

    private run (fn: () => void): void {
        check(!this.busy, 'Reentrant Box2D scene synchronization');
        this.busy = true;
        try { fn(); } finally { this.busy = false; }
    }

    attach (body: PhysicsHandle, port: Physics2DSceneBinding, initialPose?: Physics2DScenePose): void {
        this.run(() => {
            check(!this.bindings.has(body), 'Box2D scene body already attached');
            check(port.authority === 'scene' || port.authority === 'solver', 'Invalid Box2D scene authority');
            this.world.readBodies([body]); // Validate body identity before keeping it.
            const last = snapshot(initialPose ?? port.readPose());
            this.bindings.set(body, { port, last, active: true });
        });
    }

    /** Disable both scene reads and writebacks while a native body is disabled.
     * Retain last pose so a static scene edit during disable is applied on resume. */
    setActive (body: PhysicsHandle, active: boolean): void {
        this.run(() => {
            const binding = this.bindings.get(body);
            check(binding, 'Unknown Box2D scene binding');
            binding.active = active;
        });
    }

    detach (body: PhysicsHandle): void {
        this.run(() => { this.bindings.delete(body); });
    }

    clear (): void {
        this.run(() => { this.bindings.clear(); });
    }

    syncSceneToPhysics (): void {
        this.run(() => {
            // Snapshot and validate every scene pose before issuing writes.
            const changed: { body: PhysicsHandle; binding: Binding; pose: Physics2DScenePose }[] = [];
            for (const [body, binding] of this.bindings) {
                if (!binding.active || binding.port.authority !== 'scene') continue;
                const pose = snapshot(binding.port.readPose());
                if (!same(pose, binding.last)) changed.push({ body, binding, pose });
            }
            for (const { body, binding, pose } of changed) {
                this.world.setTransform(body, pose.position, pose.angle);
                binding.last = pose;
            }
        });
    }

    syncPhysicsToScene (): void {
        this.run(() => {
            // Project handles and bindings together, in insertion order. Avoid
            // tuple destructuring and iterator lowering in the bundled path.
            const handles: PhysicsHandle[] = [];
            const targets: Binding[] = [];
            this.bindings.forEach((binding, body) => {
                if (binding.active && binding.port.authority === 'solver') {
                    handles.push(body);
                    targets.push(binding);
                }
            });
            if (!handles.length) return;
            const states = this.world.readBodies(handles);
            check(states.length === targets.length, 'Invalid Box2D scene state count');
            // Validate and detach every pose before any scene callback runs.
            const poses = states.map(snapshot);
            for (let targetIndex = 0; targetIndex < targets.length; targetIndex++) {
                const binding = targets[targetIndex];
                const pose = poses[targetIndex];
                binding.port.writePose(pose);
                binding.last = pose;
            }
        });
    }
}
