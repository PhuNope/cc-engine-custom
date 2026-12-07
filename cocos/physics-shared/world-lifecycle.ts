/** Adapter-side primitives. No scene, native or solver dependencies. */
function check (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}

/** Opaque per-world handle. A copied or foreign handle is not valid. */
export interface PhysicsHandle {
    readonly slot: number;
    readonly generation: number;
}
interface Slot<T extends object> {
    generation: number;
    handle?: PhysicsHandle;
    value?: T;
}

/** Bounded generational registry; destroy callback belongs to the adapter.
 * Invalidate before destruction so failed/reentrant cleanup cannot revive IDs. */
export class PhysicsHandleTable<T extends object> {
    private readonly slots: Slot<T>[] = [];
    private readonly free: number[] = [];
    private closed = false;
    constructor (private readonly capacity = 65536) {
        check(Number.isSafeInteger(capacity)&&capacity>0&&capacity<=1048576,'Invalid physics handle capacity');
    }
    create (value:T): PhysicsHandle {
        check(!this.closed,'Physics handle table closed');
        check(value!==null&&typeof value==='object','Invalid physics handle value');
        let index:number;
        if(this.free.length) index=this.free.pop()!;
        else {
            check(this.slots.length<this.capacity,'Physics handle capacity exceeded');
            index=this.slots.length;
            this.slots.push({generation:1});
        }
        const slot=this.slots[index];
        const handle=Object.freeze({slot:index,generation:slot.generation});
        slot.handle=handle;slot.value=value;
        return handle;
    }
    get (handle:PhysicsHandle):T {
        check(!this.closed&&handle&&this.slots[handle.slot]?.handle===handle,'Stale or foreign physics handle');
        return this.slots[handle.slot].value!;
    }
    destroy (handle:PhysicsHandle, dispose:(value:T)=>void):void {
        const value=this.get(handle), slot=this.slots[handle.slot];
        slot.handle=undefined;slot.value=undefined;
        // Do not recycle until the disposer finishes successfully. On failure
        // the slot stays invalid and is quarantined for the rest of the world.
        dispose(value);
        if(!this.closed&&slot.generation<Number.MAX_SAFE_INTEGER){
            slot.generation++;this.free.push(handle.slot);
        }
    }
    close (dispose:(value:T)=>void):void {
        if(this.closed)return;
        this.closed=true;
        const values:T[]=[];
        for(const slot of this.slots){
            if(slot.value!==undefined)values.push(slot.value);
            slot.handle=undefined;slot.value=undefined;
        }
        this.free.length=0;
        let failed=false, first:unknown;
        for(const value of values){
            try{dispose(value);}catch(error){if(!failed){failed=true;first=error;}}
        }
        if(failed)throw first;
    }
}

export interface FixedStepReport {
    readonly steps:number;
    readonly simulatedSeconds:number;
    readonly droppedSeconds:number;
    readonly interpolationAlpha:number;
}

/** Bounded catch-up and deferred mutations for future V2 worlds.
 * One owner invokes advance; callbacks must be synchronous. No claim of
 * cross-platform numerical determinism. Existing physics systems are unchanged. */
export class PhysicsFixedStep {
    private accumulator=0;
    private running=false;
    private paused=false;
    private failed=false;
    private closed=false;
    private readonly pending:(()=>void)[]=[];
    constructor (private readonly timestep=1/60,private readonly maxSteps=4,private readonly maxCommands=4096) {
        check(Number.isFinite(timestep)&&timestep>=1/1000&&timestep<=1,'Invalid physics timestep');
        check(Number.isSafeInteger(maxSteps)&&maxSteps>=1&&maxSteps<=64,'Invalid physics substep limit');
        check(Number.isSafeInteger(maxCommands)&&maxCommands>=1&&maxCommands<=65536,'Invalid physics command limit');
    }
    private available ():void {check(!this.failed&&!this.closed,'Physics scheduler closed or faulted');}
    setPaused (paused:boolean):void {
        this.available();check(!this.running,'Cannot pause during physics step');
        this.paused=paused;this.accumulator=0;
    }
    mutate (command:()=>void):void {
        this.available();
        if(this.running){
            check(this.pending.length<this.maxCommands,'Physics mutation queue limit exceeded');
            this.pending.push(command);return;
        }
        try{check(command()===undefined,'Physics command must be synchronous');}
        catch(error){this.failed=true;throw error;}
    }
    advance (seconds:number,step:(dt:number)=>void):FixedStepReport {
        this.available();
        check(!this.running,'Reentrant physics step');
        check(Number.isFinite(seconds)&&seconds>=0,'Invalid physics delta');
        if(this.paused)return {steps:0,simulatedSeconds:0,droppedSeconds:seconds,interpolationAlpha:0};
        const total=this.accumulator+seconds;
        const cap=this.timestep*this.maxSteps;
        const dropped=Math.max(0,total-cap);
        this.accumulator=Math.min(total,cap);
        this.running=true;
        let steps=0;
        try{
            // Epsilon handles exact decimal boundary error, never unbounded catch-up.
            while(steps<this.maxSteps&&this.accumulator+this.timestep*1e-9>=this.timestep){
                check(step(this.timestep)===undefined,'Physics step must be synchronous');
                this.accumulator=Math.max(0,this.accumulator-this.timestep);
                steps++;
                // Drain a snapshot; mutations from a draining callback are
                // deferred to the next step, bounded by maxCommands.
                for(const command of this.pending.splice(0)){
                    check(command()===undefined,'Physics command must be synchronous');
                }
            }
            return {steps,simulatedSeconds:steps*this.timestep,droppedSeconds:dropped,
                interpolationAlpha:Math.min(1,this.accumulator/this.timestep)};
        }catch(error){
            this.failed=true;this.pending.length=0;throw error;
        }finally{this.running=false;}
    }
    /** Execute exactly one engine-scheduled tick; no accumulator or catch-up. */
    stepOnce (seconds: number, step: (dt: number) => void): void {
        this.available();
        check(!this.running, 'Reentrant physics step');
        check(Number.isFinite(seconds) && seconds > 0 && seconds <= 1, 'Invalid physics tick');
        if (this.paused) return;
        this.running = true;
        try {
            check(step(seconds) === undefined, 'Physics step must be synchronous');
            for (const command of this.pending.splice(0)) {
                check(command() === undefined, 'Physics command must be synchronous');
            }
        } catch (error) {
            this.failed = true;
            this.pending.length = 0;
            throw error;
        } finally {
            this.running = false;
        }
    }

    close ():void {
        check(!this.running,'Cannot close during physics step');
        this.closed=true;this.pending.length=0;this.accumulator=0;
    }
}

/** Synchronous native/WASM world port. The port owns solver-specific units,
 * ABI and exception safety. A failed create must clean up partial allocations. */
export interface PhysicsWorldPort<W extends object> {
    createWorld (): W;
    stepWorld (world: W, dt: number): void;
    destroyWorld (world: W): void;
}

interface OwnedResource<W extends object, R extends object> {
    readonly value: R;
    readonly dispose: (world: W, value: R) => void;
}

type OwnerPhase = 'idle' | 'stepping' | 'callback' | 'faulted' | 'closed';

function synchronousObject (value: object): void {
    check(value !== null && typeof value === 'object'
        && typeof (value as { then?: unknown }).then !== 'function', 'Physics resource must be a synchronous object');
}

/**
 * Composition root for a V2 IPhysicsWorld adapter. The Engine already owns
 * fixed-step timing: call stepFixed once per IPhysicsWorld.step invocation,
 * never advance a second accumulator inside an adapter.
 *
 * Children must be registered parent-first and destroyed child-first. A
 * resource callback may not retain native references or call back into this
 * owner. The solver's step callback may enqueue resource mutations.
 */
export class PhysicsWorldOwner<W extends object, R extends object> {
    private readonly world: W;
    private readonly handles: PhysicsHandleTable<OwnedResource<W, R>>;
    private readonly live = new Set<PhysicsHandle>();
    private readonly scheduler: PhysicsFixedStep;
    private phase: OwnerPhase = 'idle';

    constructor (private readonly port: PhysicsWorldPort<W>, private readonly capacity = 65536, maxCommands = 4096) {
        this.handles = new PhysicsHandleTable(capacity);
        this.scheduler = new PhysicsFixedStep(1 / 60, 1, maxCommands);
        this.world = port.createWorld();
        synchronousObject(this.world);
    }

    private requireIdle (): void {
        check(this.phase === 'idle', 'Physics world not idle: ' + this.phase);
    }

    private requireMutable (): void {
        check(this.phase === 'idle' || this.phase === 'stepping', 'Physics world unavailable: ' + this.phase);
    }

    private callback (operation: () => void): void {
        const previous = this.phase;
        this.phase = 'callback';
        try {
            check(operation() === undefined, 'Physics callback must be synchronous');
        } finally {
            this.phase = previous;
        }
    }

    /** Creation is intentionally idle-only: no uninitialized handle escapes
     * while the native world is locked. Request creation after the tick. */
    createResource (create: (world: W) => R, dispose: (world: W, value: R) => void): PhysicsHandle {
        this.requireIdle();
        check(this.live.size < this.capacity, 'Physics resource capacity exceeded');
        let handle: PhysicsHandle | undefined;
        try {
            this.callback(() => {
                const value = create(this.world);
                synchronousObject(value);
                try {
                    handle = this.handles.create({ value, dispose });
                } catch (error) {
                    check(dispose(this.world, value) === undefined, 'Physics disposal must be synchronous');
                    throw error;
                }
                this.live.add(handle);
            });
            return handle!;
        } catch (error) {
            this.phase = 'faulted';
            throw error;
        }
    }

    /** Borrow a resource synchronously for an idle-world query. */
    readResource (handle: PhysicsHandle, read: (world: W, value: R) => void): void {
        this.requireIdle();
        const resource = this.handles.get(handle);
        this.callback(() => read(this.world, resource.value));
    }

    /** Validate the complete batch before borrowing any resource. */
    readResources (handles: readonly PhysicsHandle[], read: (world: W, values: readonly R[]) => void): void {
        this.requireIdle();
        check(handles.length <= this.capacity, 'Physics read batch capacity exceeded');
        const values = handles.map(handle => this.handles.get(handle).value);
        this.callback(() => read(this.world, values));
    }

    private enqueue (operation: () => void): void {
        this.requireMutable();
        try {
            this.scheduler.mutate(() => this.callback(operation));
        } catch (error) {
            if (this.phase === 'idle') this.phase = 'faulted';
            throw error;
        }
    }

    /** Execute or queue a world-level mutation under the same ownership gate. */
    mutateWorld (mutate: (world: W) => void): void {
        this.enqueue(() => mutate(this.world));
    }

    mutateResource (handle: PhysicsHandle, mutate: (world: W, value: R) => void): void {
        this.requireMutable();
        this.handles.get(handle);
        this.enqueue(() => mutate(this.world, this.handles.get(handle).value));
    }

    destroyResource (handle: PhysicsHandle): void {
        this.requireMutable();
        this.handles.get(handle);
        this.enqueue(() => {
            this.live.delete(handle);
            this.handles.destroy(handle, resource => {
                check(resource.dispose(this.world, resource.value) === undefined, 'Physics disposal must be synchronous');
            });
        });
    }

    stepFixed (dt: number): void {
        this.requireIdle();
        this.phase = 'stepping';
        try {
            this.scheduler.stepOnce(dt, seconds => this.port.stepWorld(this.world, seconds));
            this.phase = 'idle';
        } catch (error) {
            this.phase = 'faulted';
            throw error;
        }
    }

    /** Idempotent; invalidates all public access before disposal. Attempt
     * every remaining resource, then destroy the native world even on error. */
    close (): void {
        if (this.phase === 'closed') return;
        check(this.phase === 'idle' || this.phase === 'faulted', 'Cannot close an active physics world');
        this.phase = 'closed';
        this.scheduler.close();
        let failed = false;
        let first: unknown;
        const attempt = (operation: () => void): void => {
            try {
                check(operation() === undefined, 'Physics disposal must be synchronous');
            } catch (error) {
                if (!failed) { failed = true; first = error; }
            }
        };
        for (const handle of Array.from(this.live).reverse()) {
            attempt(() => this.handles.destroy(handle, resource => {
                check(resource.dispose(this.world, resource.value) === undefined, 'Physics disposal must be synchronous');
            }));
        }
        this.live.clear();
        attempt(() => this.handles.close(resource => resource.dispose(this.world, resource.value)));
        attempt(() => this.port.destroyWorld(this.world));
        if (failed) throw first;
    }
}
