/** Shared startup-only plugin registry; independent of components, solver,
 * scene graph, native/WASM and editor. No runtime backend switching. */
export type PhysicsBackendDimension = '2d' | '3d';
export type PhysicsCapabilityState = 'adapter-present' | 'unsupported' | 'not-integrated';
export interface PhysicsCapabilityDiagnostic {
    readonly dimension: PhysicsBackendDimension;
    readonly backendId: string;
    readonly capability: string;
    readonly state: PhysicsCapabilityState;
    readonly code: 'PHYSICS_ADAPTER_PRESENT' | 'PHYSICS_CAPABILITY_UNSUPPORTED' | 'PHYSICS_CAPABILITY_NOT_INTEGRATED';
    readonly message: string;
}

export interface PhysicsBackendPlugin<Adapters extends object> {
    readonly apiVersion: 1;
    readonly id: string;
    readonly version: string;
    readonly adapters: Adapters;
}

export class PhysicsCapabilityError extends Error {
    constructor (readonly diagnostic: PhysicsCapabilityDiagnostic) {
        super(diagnostic.message);
        this.name = 'PhysicsCapabilityError';
    }
}

function check (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}

/** The wrapper only describes installed component adapters, not full solver
 * conformance. Soft-body features remain not-integrated until real ports
 * and components exist, regardless of what an upstream library supports. */
export class PhysicsBackendRegistry<Adapters extends object> {
    private readonly plugins = new Map<string, PhysicsBackendPlugin<Adapters>>();
    private chosen: PhysicsBackendPlugin<Adapters> | undefined;
    private sealed = false;

    constructor (private readonly dimension: PhysicsBackendDimension,
        private readonly slots: readonly string[], private readonly reserved: readonly string[]) {}

    register (plugin: PhysicsBackendPlugin<Adapters>): PhysicsBackendPlugin<Adapters> {
        check(!this.sealed, 'Physics backend registration is closed after world/component initialization');
        check(plugin && plugin.apiVersion === 1 && typeof plugin.id === 'string' &&
            /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)+$/.test(plugin.id) && plugin.id.length <= 128 &&
            this.reserved.indexOf(plugin.id) < 0, 'Invalid or reserved physics plugin ID');
        check(typeof plugin.version === 'string' && /^[A-Za-z0-9][A-Za-z0-9.+_-]{0,63}$/.test(plugin.version),
            'Invalid physics plugin version');
        check(!this.plugins.has(plugin.id), 'Duplicate physics plugin: ' + plugin.id);
        const adapters = plugin.adapters;
        check(adapters && typeof adapters === 'object' &&
            (Object.getPrototypeOf(adapters) === Object.prototype || Object.getPrototypeOf(adapters) === null),
            'Physics plugin adapters must be a plain record');
        const copy = Object.create(null) as Record<string, unknown>;
        for (const key of Reflect.ownKeys(adapters)) {
            check(typeof key === 'string' && this.slots.indexOf(key) >= 0, 'Unknown physics adapter slot');
            const field = Object.getOwnPropertyDescriptor(adapters,key);
            check(field && 'value' in field && typeof field.value === 'function', 'Expected physics adapter constructor: ' + key);
            // Check constructibility without executing third-party code.
            try { Reflect.construct(Object,[],field.value); }
            catch (_) { throw new Error('Expected constructible physics adapter: ' + key); }
            copy[key] = field.value;
        }
        check(typeof copy.PhysicsWorld === 'function', 'PhysicsWorld adapter is required');
        const registered: PhysicsBackendPlugin<Adapters> = Object.freeze({
            apiVersion:1,id:plugin.id,version:plugin.version,adapters:Object.freeze(copy) as Adapters,
        });
        this.plugins.set(registered.id,registered);
        return registered;
    }

    select (id: string): PhysicsBackendPlugin<Adapters> {
        check(!this.sealed, 'Physics backend selection is closed after world/component initialization');
        const plugin=this.plugins.get(id);
        check(plugin, 'Physics plugin is not registered: ' + id);
        check(!this.chosen || this.chosen.id === id, 'Physics plugin already explicitly selected');
        this.chosen=plugin;
        return plugin;
    }

    get selected (): PhysicsBackendPlugin<Adapters> | undefined { return this.chosen; }
    has (id: string): boolean { return this.plugins.has(id); }
    list (): readonly PhysicsBackendPlugin<Adapters>[] { return Array.from(this.plugins.values()); }
    seal (): void { this.sealed=true; }

    describe (backendId:string, wrapper:object, capability:string, slot:string|null): PhysicsCapabilityDiagnostic {
        const installed=slot!==null&&typeof (wrapper as Record<string,unknown>)[slot]==='function';
        const state:PhysicsCapabilityState=slot===null?'not-integrated':installed?'adapter-present':'unsupported';
        const code=state==='adapter-present'?'PHYSICS_ADAPTER_PRESENT':
            state==='unsupported'?'PHYSICS_CAPABILITY_UNSUPPORTED':'PHYSICS_CAPABILITY_NOT_INTEGRATED';
        const label=backendId||'(no backend)';
        const message=state==='adapter-present'?
            '['+this.dimension+'] '+label+' provides an adapter for '+capability+' (solver conformance not implied).':
            '['+this.dimension+'] '+label+' cannot use '+capability+
                (state==='not-integrated'?': engine integration is not available.':': backend adapter is missing.');
        return Object.freeze({dimension:this.dimension,backendId,capability,state,code,message});
    }

    /** Existing legacy selectors retain legacy behavior. Explicit plugins
     * fail closed at component factory boundaries in debug and release. */
    guard (capability:string, slot:string, warn:(message:string)=>void): void {
        this.seal();
        const selected=this.chosen;
        if(!selected)return;
        const diagnostic=this.describe(selected.id,selected.adapters,capability,slot);
        if(diagnostic.state!=='adapter-present'){
            warn(diagnostic.message);
            throw new PhysicsCapabilityError(diagnostic);
        }
    }
}
