import { Vec2 } from '../../core';
import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';
import type { Collider2D } from '../framework/components/colliders/collider-2d';
import type { IPhysics2DContact, IPhysics2DManifold, IPhysics2DWorldManifold, IPhysics2DImpulse } from '../spec/i-physics-contact';
import type { Box2DV3StepEvent, Box2DV3WorldManifold } from './host-world';

export type Box2DV3ContactEventName = 'begin-contact' | 'end-contact';
export type Box2DV3ContactEmitter = (type: Box2DV3ContactEventName, a: Collider2D, b: Collider2D, contact: IPhysics2DContact) => void;

function unsupported (operation: string): never {
    throw new Error('[box2d-v3] Unsupported contact operation: ' + operation);
}

/** Begin/end payload only. No borrowed native contact ID and no fake manifold.
 * This is the state at event time, not a live contact query. */
export class Box2DV3ContactSnapshot implements IPhysics2DContact {
    constructor (readonly colliderA: Collider2D, readonly colliderB: Collider2D,
        readonly kind: Box2DV3StepEvent['kind'], private readonly manifold?: Box2DV3WorldManifold) {
        Object.freeze(this);
    }

    get disabled (): boolean { return false; }
    set disabled (value: boolean) { if (value) unsupported('disabled'); }
    get disabledOnce (): boolean { return false; }
    set disabledOnce (value: boolean) { if (value) unsupported('disabledOnce'); }
    isTouching (): boolean { return this.kind === 'contactBegin' || this.kind === 'sensorBegin'; }
    get hasWorldManifold (): boolean { return this.manifold !== undefined; }
    getWorldManifold (): IPhysics2DWorldManifold {
        const m = this.manifold;
        if (!m) return unsupported('getWorldManifold for this event');
        // Legacy return contract is mutable Vec2 arrays. Return detached copies.
        return { normal: new Vec2(m.normal.x, m.normal.y),
            points: m.points.map(p => new Vec2(p.x, p.y)), separations: [...m.separations] };
    }
    getManifold (): IPhysics2DManifold { return unsupported('getManifold'); }
    getImpulse (): IPhysics2DImpulse | null { return null; } // Only available in PostSolve.
    setTangentSpeed (_value: number): void { unsupported('setTangentSpeed'); }
    getTangentSpeed (): number { return unsupported('getTangentSpeed'); }
    setFriction (_value: number): void { unsupported('setFriction'); }
    getFriction (): number { return unsupported('getFriction'); }
    setRestitution (_value: number): void { unsupported('setRestitution'); }
    getRestitution (): number { return unsupported('getRestitution'); }
}

export interface Box2DV3ContactBinding {
    readonly collider: Collider2D;
    isActive (): boolean;
    hasListener (): boolean;
}

/** Registry keyed by opaque public shape identity. No event is delivered for
 * an unregistered, disabled, destroyed or replaced participant. */
export class Box2DV3ContactDispatcher {
    private readonly bindings = new Map<PhysicsHandle, Box2DV3ContactBinding>();
    private dispatching = false;

    constructor (private readonly emitSystem: Box2DV3ContactEmitter) {}

    bind (shape: PhysicsHandle, binding: Box2DV3ContactBinding): void {
        if (this.bindings.has(shape)) throw new Error('Box2D contact binding already registered');
        this.bindings.set(shape, binding);
    }
    unbind (shape: PhysicsHandle): void { this.bindings.delete(shape); }
    clear (): void {
        if (this.dispatching) throw new Error('Cannot clear active Box2D contact dispatcher');
        this.bindings.clear();
    }

    dispatch (events: readonly Box2DV3StepEvent[]): void {
        if (this.dispatching) throw new Error('Reentrant Box2D contact dispatch');
        this.dispatching = true;
        try {
            for (const event of events) {
                const a = this.bindings.get(event.a), b = this.bindings.get(event.b);
                if (!a || !b) continue;
                const live = (): boolean => this.bindings.get(event.a) === a && this.bindings.get(event.b) === b
                    && a.isActive() && b.isActive();
                if (!live()) continue;
                const contact = new Box2DV3ContactSnapshot(a.collider, b.collider, event.kind, event.manifold);
                const type = contact.isTouching() ? 'begin-contact' : 'end-contact';
                let delivered = false;
                if (a.hasListener()) {
                    delivered = true;
                    a.collider.emit(type, a.collider, b.collider, contact);
                }
                if (live() && b.hasListener()) {
                    delivered = true;
                    b.collider.emit(type, b.collider, a.collider, contact);
                }
                if (delivered && live()) this.emitSystem(type, a.collider, b.collider, contact);
            }
        } finally { this.dispatching = false; }
    }
}
