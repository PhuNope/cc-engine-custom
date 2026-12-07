import { Vec2 } from '../../core';
import type { PhysicsHandle } from '../../physics-shared/world-lifecycle';
import type { Collider2D } from '../framework/components/colliders/collider-2d';
import type { IPhysics2DContact, IPhysics2DManifold, IPhysics2DWorldManifold, IPhysics2DImpulse } from '../spec/i-physics-contact';
import type { Box2DV3StepEvent, Box2DV3WorldManifold } from './host-world';

export type Box2DV3ContactEndReason = 'native' | 'lifecycle';
export type Box2DV3ContactEventName = 'begin-contact' | 'end-contact';
export type Box2DV3ContactEmitter = (type: Box2DV3ContactEventName, a: Collider2D, b: Collider2D, contact: IPhysics2DContact) => void;

function unsupported (operation: string): never {
    throw new Error('[box2d-v3] Unsupported contact operation: ' + operation);
}

/** Begin/end payload only. No borrowed native contact ID and no fake manifold.
 * This is the state at event time, not a live contact query. */
export class Box2DV3ContactSnapshot implements IPhysics2DContact {
    constructor (readonly colliderA: Collider2D, readonly colliderB: Collider2D,
        readonly kind: Box2DV3StepEvent['kind'], private readonly manifold?: Box2DV3WorldManifold,
        readonly endReason?: Box2DV3ContactEndReason) {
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

interface ActivePair {
    readonly a: PhysicsHandle;
    readonly b: PhysicsHandle;
    readonly first: Box2DV3ContactBinding;
    readonly second: Box2DV3ContactBinding;
    readonly kind: 'contactBegin' | 'sensorBegin';
    sentA: boolean;
    sentB: boolean;
    sentSystem: boolean;
    retiredA: boolean;
    retiredB: boolean;
}

export class Box2DV3ContactDispatchError extends Error {
    readonly errors: readonly unknown[];
    constructor (errors: readonly unknown[]) {
        super('Box2D contact dispatch failed (' + errors.length + ' listener errors)');
        this.name = 'Box2DV3ContactDispatchError';
        this.errors = Object.freeze([...errors]);
    }
}

/** Bounded symmetric pair ledger. Lifecycle END is synthesized from an observed
 * BEGIN, never from overlap guesses. Retired recipients are not called.
 * Retain retired pairs until the next dispatch, outside resource teardown. */
export class Box2DV3ContactDispatcher {
    private readonly bindings = new Map<PhysicsHandle, Box2DV3ContactBinding>();
    private readonly adjacency = new Map<PhysicsHandle, Map<PhysicsHandle, ActivePair>>();
    private readonly pairs = new Set<ActivePair>();
    private dispatching = false;
    private faulted = false;

    constructor (private readonly emitSystem: Box2DV3ContactEmitter, private readonly maxPairs = 65536) {
        if (!Number.isInteger(maxPairs) || maxPairs < 1 || maxPairs > 65536) {
            throw new Error('Invalid Box2D active contact capacity');
        }
    }

    get activePairCount (): number { return this.pairs.size; }

    bind (shape: PhysicsHandle, binding: Box2DV3ContactBinding): void {
        if (this.bindings.has(shape)) throw new Error('Box2D contact binding already registered');
        this.bindings.set(shape, binding);
    }
    /** Mark one side retired even if the body is re-enabled before the next tick. */
    retire (shape: PhysicsHandle): void {
        this.adjacency.get(shape)?.forEach(pair => {
            if (pair.a === shape) pair.retiredA = true;
            else pair.retiredB = true;
        });
    }
    unbind (shape: PhysicsHandle): void {
        this.retire(shape);
        this.bindings.delete(shape);
    }
    clear (): void {
        if (this.dispatching) throw new Error('Cannot clear active Box2D contact dispatcher');
        this.bindings.clear();
        this.adjacency.clear();
        this.pairs.clear();
    }

    private getPair (a: PhysicsHandle, b: PhysicsHandle): ActivePair | undefined {
        return this.adjacency.get(a)?.get(b);
    }

    private add (pair: ActivePair): void {
        if (this.pairs.size >= this.maxPairs) {
            this.faulted = true;
            throw new Error('Box2D active contact capacity exceeded; close world');
        }
        const insert = (a: PhysicsHandle, b: PhysicsHandle): void => {
            let neighbors = this.adjacency.get(a);
            if (!neighbors) {
                neighbors = new Map();
                this.adjacency.set(a, neighbors);
            }
            neighbors.set(b, pair);
        };
        insert(pair.a, pair.b);
        insert(pair.b, pair.a);
        this.pairs.add(pair);
    }

    private remove (pair: ActivePair): void {
        const erase = (a: PhysicsHandle, b: PhysicsHandle): void => {
            const neighbors = this.adjacency.get(a);
            neighbors?.delete(b);
            if (!neighbors?.size) this.adjacency.delete(a);
        };
        erase(pair.a, pair.b);
        erase(pair.b, pair.a);
        this.pairs.delete(pair);
    }

    private live (pair: ActivePair, first: boolean): boolean {
        const binding = first ? pair.first : pair.second;
        return !(first ? pair.retiredA : pair.retiredB)
            && this.bindings.get(first ? pair.a : pair.b) === binding && binding.isActive();
    }

    private emit (pair: ActivePair, contact: Box2DV3ContactSnapshot, errors: unknown[]): void {
        const attempt = (fn: () => void): void => {
            try { fn(); } catch (error) { errors.push(error); }
        };
        const begin = contact.isTouching();
        const type = begin ? 'begin-contact' : 'end-contact';
        const a = pair.first, b = pair.second;
        const liveA = (): boolean => this.live(pair, true);
        const liveB = (): boolean => this.live(pair, false);
        if (liveA() && (begin ? liveB() && a.hasListener() : pair.sentA && a.hasListener())) {
            if (begin) pair.sentA = true; // record attempted delivery even if listener throws
            attempt(() => { a.collider.emit(type, a.collider, b.collider, contact); });
        }
        if (liveB() && (begin ? liveA() && b.hasListener() : pair.sentB && b.hasListener())) {
            if (begin) pair.sentB = true;
            attempt(() => { b.collider.emit(type, b.collider, a.collider, contact); });
        }
        if (begin ? (pair.sentA || pair.sentB) && liveA() && liveB() : pair.sentSystem && (liveA() || liveB())) {
            if (begin) pair.sentSystem = true;
            attempt(() => this.emitSystem(type, a.collider, b.collider, contact));
        }
    }

    private end (pair: ActivePair, reason: Box2DV3ContactEndReason, errors: unknown[]): void {
        // Remove before invoking gameplay; duplicate native END cannot re-emit.
        this.remove(pair);
        const kind = pair.kind === 'sensorBegin' ? 'sensorEnd' : 'contactEnd';
        this.emit(pair, new Box2DV3ContactSnapshot(pair.first.collider, pair.second.collider, kind, undefined, reason), errors);
    }

    dispatch (events: readonly Box2DV3StepEvent[]): void {
        if (this.dispatching || this.faulted) throw new Error('Box2D contact dispatcher unavailable');
        this.dispatching = true;
        const errors: unknown[] = [];
        try {
            // End existing pairs before new begins. Native arrays have no
            // cross-array chronology; consume native ends for previously known
            // pairs first, including a duplicate of a lifecycle end.
            const consumed = new Set<Box2DV3StepEvent>();
            for (const event of events) {
                if (event.kind !== 'contactEnd' && event.kind !== 'sensorEnd') continue;
                const pair = this.getPair(event.a, event.b);
                if (!pair || (pair.kind === 'sensorBegin') !== (event.kind === 'sensorEnd')) continue;
                consumed.add(event);
                this.end(pair, this.live(pair, true) && this.live(pair, false) ? 'native' : 'lifecycle', errors);
            }
            for (const pair of Array.from(this.pairs)) {
                if (!this.live(pair, true) || !this.live(pair, false)) this.end(pair, 'lifecycle', errors);
            }
            for (const event of events) {
                if (consumed.has(event) || event.a === event.b) continue;
                const existing = this.getPair(event.a, event.b);
                if (event.kind === 'contactEnd' || event.kind === 'sensorEnd') {
                    if (existing && (existing.kind === 'sensorBegin') === (event.kind === 'sensorEnd')) {
                        this.end(existing, this.live(existing, true) && this.live(existing, false) ? 'native' : 'lifecycle', errors);
                    }
                    continue;
                }
                if (existing) continue; // repeated BEGIN for an observed pair
                const a = this.bindings.get(event.a), b = this.bindings.get(event.b);
                if (!a || !b || !a.isActive() || !b.isActive()) continue;
                const pair: ActivePair = { a: event.a, b: event.b, first: a, second: b, kind: event.kind,
                    sentA: false, sentB: false, sentSystem: false, retiredA: false, retiredB: false };
                this.add(pair);
                this.emit(pair, new Box2DV3ContactSnapshot(a.collider, b.collider, event.kind, event.manifold), errors);
            }
        } finally { this.dispatching = false; }
        if (errors.length) throw new Box2DV3ContactDispatchError(errors);
    }
}
