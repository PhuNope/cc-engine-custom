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

export type PhysicsOperationState = 'declared-supported' | 'unsupported' | 'undeclared' | 'not-integrated';
export interface PhysicsOperationDiagnostic {
    readonly dimension: PhysicsBackendDimension;
    readonly backendId: string;
    readonly operation: string;
    readonly state: PhysicsOperationState;
    readonly code: 'PHYSICS_OPERATION_DECLARED_SUPPORTED' | 'PHYSICS_OPERATION_UNSUPPORTED' |
        'PHYSICS_OPERATION_UNDECLARED' | 'PHYSICS_OPERATION_NOT_INTEGRATED';
    readonly message: string;
}
export class PhysicsOperationError extends Error {
    constructor (readonly diagnostic: PhysicsOperationDiagnostic) {
        super(diagnostic.message);
        this.name = 'PhysicsOperationError';
    }
}

export interface PhysicsBackendPlugin<Adapters extends object, Operation extends string = string> {
    readonly apiVersion: 1;
    readonly id: string;
    readonly version: string;
    readonly adapters: Adapters;
    /** Explicit optional operation claims; omission means undeclared, not supported. */
    readonly operations?: Readonly<Partial<Record<Operation, boolean>>>;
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
export class PhysicsBackendRegistry<Adapters extends object, Operation extends string = string> {
    private readonly plugins = new Map<string, PhysicsBackendPlugin<Adapters, Operation>>();
    private chosen: PhysicsBackendPlugin<Adapters, Operation> | undefined;
    private sealed = false;

    constructor (private readonly dimension: PhysicsBackendDimension,
        private readonly slots: readonly string[], private readonly reserved: readonly string[],
        private readonly operationSlots: Readonly<Record<Operation, string | null>>) {}

    register (plugin: PhysicsBackendPlugin<Adapters, Operation>): PhysicsBackendPlugin<Adapters, Operation> {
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
        const operations = Object.create(null) as Partial<Record<Operation, boolean>>;
        if (plugin.operations !== undefined) {
            const declared = plugin.operations;
            check(declared && typeof declared === 'object' &&
                (Object.getPrototypeOf(declared) === Object.prototype || Object.getPrototypeOf(declared) === null),
                'Physics operations must be a plain record');
            for (const key of Reflect.ownKeys(declared)) {
                check(typeof key === 'string' && Object.prototype.hasOwnProperty.call(this.operationSlots,key),
                    'Unknown physics operation');
                const field = Object.getOwnPropertyDescriptor(declared,key);
                check(field && 'value' in field && typeof field.value === 'boolean', 'Expected boolean physics operation: '+key);
                const slot = this.operationSlots[key as Operation];
                check(!field.value || (slot !== null && typeof copy[slot] === 'function'),
                    'Physics operation requires an integrated adapter: '+key);
                operations[key as Operation] = field.value;
            }
        }
        const registered: PhysicsBackendPlugin<Adapters, Operation> = Object.freeze({
            apiVersion:1,id:plugin.id,version:plugin.version,adapters:Object.freeze(copy) as unknown as Adapters,
            operations:Object.freeze(operations),
        });
        this.plugins.set(registered.id,registered);
        return registered;
    }

    select (id: string): PhysicsBackendPlugin<Adapters, Operation> {
        check(!this.sealed, 'Physics backend selection is closed after world/component initialization');
        const plugin=this.plugins.get(id);
        check(plugin, 'Physics plugin is not registered: ' + id);
        check(!this.chosen || this.chosen.id === id, 'Physics plugin already explicitly selected');
        this.chosen=plugin;
        return plugin;
    }

    get selected (): PhysicsBackendPlugin<Adapters, Operation> | undefined { return this.chosen; }
    has (id: string): boolean { return this.plugins.has(id); }
    list (): readonly PhysicsBackendPlugin<Adapters, Operation>[] { return Array.from(this.plugins.values()); }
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

    describeOperation (backendId: string, wrapper: object, operation: Operation): PhysicsOperationDiagnostic {
        check(Object.prototype.hasOwnProperty.call(this.operationSlots,operation), 'Unknown physics operation: '+operation);
        const slot = this.operationSlots[operation];
        const claim = this.chosen?.operations?.[operation];
        const state: PhysicsOperationState = slot === null ? 'not-integrated'
            : typeof (wrapper as Record<string,unknown>)[slot] !== 'function' || claim === false ? 'unsupported'
            : claim === true ? 'declared-supported' : 'undeclared';
        const code = state === 'declared-supported' ? 'PHYSICS_OPERATION_DECLARED_SUPPORTED'
            : state === 'unsupported' ? 'PHYSICS_OPERATION_UNSUPPORTED'
            : state === 'undeclared' ? 'PHYSICS_OPERATION_UNDECLARED' : 'PHYSICS_OPERATION_NOT_INTEGRATED';
        const message = '['+this.dimension+'] '+(backendId||'(no backend)')+' '+operation+': '+state+
            (state==='declared-supported'?' (backend declaration, not conformance evidence).':'.');
        return Object.freeze({dimension:this.dimension,backendId,operation,state,code,message});
    }

    /** Runtime guards apply to explicitly selected plugins only. Legacy
     * adapters have no operation manifest and keep their previous behavior. */
    guardOperation (operation: Operation, warn: (message:string)=>void): void {
        if (!this.chosen) return;
        const diagnostic = this.describeOperation(this.chosen.id,this.chosen.adapters,operation);
        if (diagnostic.state !== 'declared-supported') {
            warn(diagnostic.message);
            throw new PhysicsOperationError(diagnostic);
        }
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
