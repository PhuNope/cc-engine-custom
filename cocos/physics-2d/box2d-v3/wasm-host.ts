import type { Physics2DHost, Physics2DHostResult, Physics2DNativeHandle, Physics2DNativeState, Physics2DVec2, Physics2DNativeShapeDesc, Physics2DShapeMaterial, Physics2DShapeFilter, Physics2DNativeStepEvent, Physics2DNativeQueryHit, Physics2DDistanceJointDesc, Physics2DDistanceJointState, Physics2DSpringJointDesc, Physics2DSpringTuning, Physics2DRevoluteJointDesc, Physics2DRevoluteSettings, Physics2DRevoluteState, Physics2DPrismaticJointDesc, Physics2DPrismaticSettings, Physics2DPrismaticState, Physics2DWeldJointDesc, Physics2DWeldTuning, Physics2DWheelJointDesc, Physics2DWheelSettings, Physics2DWheelState, Physics2DMouseJointDesc, Physics2DMouseSettings, Physics2DMouseState, Physics2DRelativeJointDesc, Physics2DRelativeSettings, Physics2DRelativeState } from './host-world';

/** Initialized Emscripten wasm32 module. Loading and trust policy are the
 * caller's responsibility; this adapter never downloads or chooses a solver. */
export interface Box2DWasmModule {
    readonly HEAPU8: Uint8Array;
    _malloc (bytes: number): number;
    _free (address: number): void;
    _ccb2w_abi_version (): number;
    _ccb2w_create_world (x: number, y: number, capacity: number, out: number): number;
    _ccb2w_destroy_world (world: number): void;
    _ccb2w_step (world: number, dt: number, substeps: number): number;
    _ccb2w_create_body (world: number, type: number, x: number, y: number, angle: number, out: number): number;
    _ccb2w_create_circle (world: number, body: number, radius: number, density: number, out: number): number;
    _ccb2w_create_box (world: number, body: number, x: number, y: number, density: number, out: number): number;
    _ccb2w_destroy_body (world: number, body: number): number;
    _ccb2w_destroy_shape (world: number, shape: number): number;
    _ccb2w_set_velocity (world: number, body: number, x: number, y: number): number;
    _ccb2w_set_gravity (world: number, x: number, y: number): number;
    _ccb2w_set_allow_sleep (world: number, enabled: number): number;
    _ccb2w_set_transform (world: number, body: number, x: number, y: number, angle: number): number;
    _ccb2w_set_body_property (world: number, body: number, property: number, value: number): number;
    _ccb2w_read_body_properties (world: number, body: number, out: number): number;
    _ccb2w_apply_body_action (world: number, body: number, action: number, x: number, y: number, px: number, py: number, wake: number): number;
    _ccb2w_query_body_vector (world: number, body: number, query: number, x: number, y: number, out: number): number;
    _ccb2w_set_body_type (world: number, body: number, type: number): number;
    _ccb2w_create_configured_shape (world: number, body: number, kind: number, hx: number, hy: number,
        cx: number, cy: number, density: number, friction: number, restitution: number, out: number): number;
    _ccb2w_read_shape_material (world: number, shape: number, out: number): number;
    _ccb2w_set_shape_filter (world: number, shape: number, category: number, mask: number): number;
    _ccb2w_read_shape_filter (world: number, shape: number, out: number): number;
    _ccb2w_create_sensor_shape (world: number, body: number, kind: number, hx: number, hy: number,
        cx: number, cy: number, density: number, friction: number, restitution: number, out: number): number;
    _ccb2w_enable_step_events (world: number, capacity: number): number;
    _ccb2w_step_event_count (world: number, out: number): number;
    _ccb2w_read_step_events (world: number, out: number, capacity: number): number;
    _ccb2w_read_step_manifolds (world: number, out: number, capacity: number): number;
    _ccb2w_query_shapes (world: number, kind: number, ax: number, ay: number, bx: number, by: number,
        mask: number, identities: number, geometry: number, capacity: number, count: number): number;
    _ccb2w_create_distance_joint (world: number, a: number, b: number, ax: number, ay: number,
        bx: number, by: number, length: number, collide: number, out: number): number;
    _ccb2w_create_rope_joint (world: number, a: number, b: number, ax: number, ay: number,
        bx: number, by: number, length: number, collide: number, out: number): number;
    _ccb2w_create_spring_joint (world: number, a: number, b: number, ax: number, ay: number, bx: number, by: number,
        length: number, collide: number, frequency: number, damping: number, out: number): number;
    _ccb2w_set_spring_tuning (world: number, joint: number, frequency: number, damping: number): number;
    _ccb2w_read_spring_tuning (world: number, joint: number, out: number): number;
    _ccb2w_create_revolute_joint (world: number, a: number, b: number, ax: number, ay: number, bx: number, by: number,
        collide: number, limit: number, lower: number, upper: number, motor: number, speed: number, torque: number, out: number): number;
    _ccb2w_set_revolute_settings (world: number, joint: number, limit: number, lower: number, upper: number,
        motor: number, speed: number, torque: number): number;
    _ccb2w_read_revolute_state (world: number, joint: number, out: number): number;
    _ccb2w_create_prismatic_joint (world: number, a: number, b: number, ax: number, ay: number, bx: number, by: number,
        axis: number, collide: number, limit: number, lower: number, upper: number, motor: number, speed: number, force: number, out: number): number;
    _ccb2w_set_prismatic_settings (world: number, joint: number, limit: number, lower: number, upper: number,
        motor: number, speed: number, force: number): number;
    _ccb2w_read_prismatic_state (world: number, joint: number, out: number): number;
    _ccb2w_create_weld_joint (world: number, a: number, b: number, ax: number, ay: number, bx: number, by: number,
        collide: number, linearFrequency: number, linearDamping: number, angularFrequency: number, angularDamping: number, out: number): number;
    _ccb2w_set_weld_tuning (world: number, joint: number, linearFrequency: number, linearDamping: number,
        angularFrequency: number, angularDamping: number): number;
    _ccb2w_read_weld_tuning (world: number, joint: number, out: number): number;
    _ccb2w_create_wheel_joint (world: number, a: number, b: number, ax: number, ay: number, bx: number, by: number,
        axis: number, collide: number, frequency: number, damping: number, limit: number, lower: number,
        upper: number, motor: number, speed: number, torque: number, out: number): number;
    _ccb2w_set_wheel_settings (world: number, joint: number, frequency: number, damping: number, limit: number,
        lower: number, upper: number, motor: number, speed: number, torque: number): number;
    _ccb2w_read_wheel_state (world: number, joint: number, out: number): number;
    _ccb2w_create_mouse_joint (world: number, a: number, b: number, x: number, y: number,
        frequency: number, damping: number, force: number, collide: number, out: number): number;
    _ccb2w_set_mouse_settings (world: number, joint: number, x: number, y: number,
        frequency: number, damping: number, force: number): number;
    _ccb2w_read_mouse_state (world: number, joint: number, out: number): number;
    _ccb2w_create_relative_joint (world: number, a: number, b: number, x: number, y: number,
        angle: number, force: number, torque: number, correction: number, collide: number, out: number): number;
    _ccb2w_set_relative_settings (world: number, joint: number, x: number, y: number,
        angle: number, force: number, torque: number, correction: number): number;
    _ccb2w_read_relative_state (world: number, joint: number, out: number): number;
    _ccb2w_destroy_joint (world: number, joint: number): number;
    _ccb2w_set_distance_joint_length (world: number, joint: number, length: number): number;
    _ccb2w_read_distance_joint (world: number, joint: number, out: number): number;
    _ccb2w_read_bodies (world: number, handles: number, count: number, out: number): number;
}

/** Opaque identity token, not a pointer. */
export interface Box2DWasmContext { readonly kind: 'box2d-v3-wasm-world' }

const MAX_BATCH = 65536;
const HANDLE_BYTES = 16;
const STATE_BYTES = 24;
const modules = new WeakSet<Box2DWasmModule>();
function check (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}
function uint32 (n: number): number {
    check(Number.isInteger(n) && n >= 0 && n <= 0xffffffff, 'Invalid Box2D WASM uint32');
    return n;
}
function finite (n: number): number {
    check(Number.isFinite(n) && Number.isFinite(Math.fround(n)), 'Invalid Box2D WASM float32');
    return Math.fround(n);
}
function status (n: number): number {
    check(Number.isInteger(n) && n >= 0 && n <= 5, 'Invalid Box2D WASM status');
    return n;
}

/** Decode one little-endian ABI row without capturing a loop-local index.
 * Keep the layout in one place and avoid block-scoping transforms of closures
 * in the Engine's ccbuild/Babel pipeline. */
function decodeBodyState (view: DataView, offset: number): Physics2DNativeState {
    return {
        position: { x: view.getFloat32(offset, true), y: view.getFloat32(offset + 4, true) },
        velocity: { x: view.getFloat32(offset + 8, true), y: view.getFloat32(offset + 12, true) },
        cosine: view.getFloat32(offset + 16, true),
        sine: view.getFloat32(offset + 20, true),
    };
}

/** Single-threaded portable host. All scratch allocations are synchronous and
 * freed in finally. Views are reacquired after allocations and solver calls,
 * since memory growth invalidates old ArrayBuffer views. */
export class Box2DWasmHost implements Physics2DHost<Box2DWasmContext> {
    private readonly contexts = new WeakMap<Box2DWasmContext, number>();
    private busy = false;

    constructor (private readonly module: Box2DWasmModule) {
        check(module && typeof module._ccb2w_abi_version === 'function'
            && module._ccb2w_abi_version() === 1, 'Unsupported Box2D WASM ABI');
        const functions: (keyof Box2DWasmModule)[] = ['_malloc', '_free', '_ccb2w_create_world',
            '_ccb2w_destroy_world', '_ccb2w_step', '_ccb2w_create_body', '_ccb2w_create_circle',
            '_ccb2w_create_box', '_ccb2w_destroy_body', '_ccb2w_destroy_shape', '_ccb2w_set_velocity', '_ccb2w_read_bodies',
            '_ccb2w_set_gravity', '_ccb2w_set_allow_sleep', '_ccb2w_set_transform',
            '_ccb2w_set_body_property', '_ccb2w_read_body_properties', '_ccb2w_apply_body_action', '_ccb2w_query_body_vector', '_ccb2w_set_body_type', '_ccb2w_create_configured_shape', '_ccb2w_read_shape_material', '_ccb2w_set_shape_filter', '_ccb2w_read_shape_filter', '_ccb2w_create_sensor_shape', '_ccb2w_enable_step_events', '_ccb2w_step_event_count', '_ccb2w_read_step_events', '_ccb2w_read_step_manifolds', '_ccb2w_query_shapes', '_ccb2w_create_distance_joint', '_ccb2w_destroy_joint', '_ccb2w_set_distance_joint_length', '_ccb2w_read_distance_joint', '_ccb2w_create_rope_joint', '_ccb2w_create_spring_joint', '_ccb2w_set_spring_tuning', '_ccb2w_read_spring_tuning', '_ccb2w_create_revolute_joint', '_ccb2w_set_revolute_settings', '_ccb2w_read_revolute_state', '_ccb2w_create_prismatic_joint', '_ccb2w_set_prismatic_settings', '_ccb2w_read_prismatic_state', '_ccb2w_create_weld_joint', '_ccb2w_set_weld_tuning', '_ccb2w_read_weld_tuning', '_ccb2w_create_wheel_joint', '_ccb2w_set_wheel_settings', '_ccb2w_read_wheel_state', '_ccb2w_create_mouse_joint', '_ccb2w_set_mouse_settings', '_ccb2w_read_mouse_state', '_ccb2w_create_relative_joint', '_ccb2w_set_relative_settings', '_ccb2w_read_relative_state'];
        for (const key of functions) check(typeof module[key] === 'function', 'Missing Box2D WASM export: ' + key);
        this.view(0, 0);
        check(!modules.has(module), 'Box2D WASM module already has a host');
        modules.add(module);
    }

    abiVersion (): number { return 1; }

    private run<T> (fn: () => T): T {
        check(!this.busy, 'Reentrant Box2D WASM host call');
        this.busy = true;
        try { return fn(); } finally { this.busy = false; }
    }

    private view (address: number, bytes: number): DataView {
        const heap = this.module.HEAPU8;
        check(heap instanceof Uint8Array && heap.byteOffset === 0 && !(typeof SharedArrayBuffer !== 'undefined'
            && heap.buffer instanceof SharedArrayBuffer), 'Expected non-shared Box2D WASM memory');
        check(Number.isSafeInteger(address) && address >= 0 && Number.isSafeInteger(bytes)
            && bytes >= 0 && address + bytes <= heap.byteLength, 'Box2D WASM memory range invalid');
        return new DataView(heap.buffer, address, bytes);
    }

    private scratch<T> (bytes: number, fn: (address: number) => T): T {
        const raw = this.module._malloc(bytes);
        // wasm32 pointers are i32 values at the JS boundary; preserve bits.
        check(Number.isInteger(raw) && raw >= -2147483648 && raw <= 0xffffffff, 'Invalid Box2D WASM pointer');
        const address = raw >>> 0;
        check(address !== 0, 'Box2D WASM allocation failed');
        try {
            check(address % 4 === 0, 'Unaligned Box2D WASM allocation');
            this.view(address, bytes);
            return fn(address);
        } finally { this.module._free(address); }
    }

    private pointer (world: Box2DWasmContext): number {
        const value = this.contexts.get(world);
        check(value !== undefined && value !== 0, 'Foreign or closed Box2D WASM context');
        return value;
    }

    private writeHandle (address: number, h: Physics2DNativeHandle): void {
        const v = this.view(address, HANDLE_BYTES);
        [h.worldHi, h.worldLo, h.slot, h.generation].forEach((n, i) => v.setUint32(i * 4, uint32(n), true));
    }

    private readHandle (address: number): Physics2DNativeHandle {
        const v = this.view(address, HANDLE_BYTES);
        return { worldHi: v.getUint32(0, true), worldLo: v.getUint32(4, true),
            slot: v.getUint32(8, true), generation: v.getUint32(12, true) };
    }

    createWorld (gravity: Physics2DVec2, capacity: number): Physics2DHostResult<Box2DWasmContext> {
        return this.run(() => this.scratch(4, out => {
            const code = status(this.module._ccb2w_create_world(finite(gravity.x), finite(gravity.y), uint32(capacity), out));
            if (code !== 0) return { status: code };
            const pointer = this.view(out, 4).getUint32(0, true);
            check(pointer !== 0, 'Missing Box2D WASM world pointer');
            this.view(pointer, 1);
            const world: Box2DWasmContext = Object.freeze({ kind: 'box2d-v3-wasm-world' });
            this.contexts.set(world, pointer);
            return { status: 0, value: world };
        }));
    }

    destroyWorld (world: Box2DWasmContext): void {
        this.run(() => {
            const pointer = this.contexts.get(world);
            check(pointer !== undefined, 'Foreign Box2D WASM context');
            if (pointer === 0) return;
            this.contexts.set(world, 0);
            this.module._ccb2w_destroy_world(pointer);
        });
    }

    step (world: Box2DWasmContext, dt: number, substeps: number): number {
        return this.run(() => status(this.module._ccb2w_step(this.pointer(world), finite(dt), uint32(substeps))));
    }

    private create (fn: (out: number) => number): Physics2DHostResult<Physics2DNativeHandle> {
        return this.scratch(HANDLE_BYTES, out => {
            const code = status(fn(out));
            return code === 0 ? { status: code, value: this.readHandle(out) } : { status: code };
        });
    }

    createBody (world: Box2DWasmContext, type: 0 | 1 | 2, p: Physics2DVec2, angle: number): Physics2DHostResult<Physics2DNativeHandle> {
        return this.run(() => this.create(out => this.module._ccb2w_create_body(this.pointer(world),
            uint32(type), finite(p.x), finite(p.y), finite(angle), out)));
    }

    private withHandle<T> (handle: Physics2DNativeHandle, fn: (address: number) => T): T {
        return this.scratch(HANDLE_BYTES, address => {
            this.writeHandle(address, handle);
            return fn(address);
        });
    }

    createCircle (world: Box2DWasmContext, body: Physics2DNativeHandle, radius: number, density: number): Physics2DHostResult<Physics2DNativeHandle> {
        return this.run(() => this.withHandle(body, address => this.create(out => this.module._ccb2w_create_circle(
            this.pointer(world), address, finite(radius), finite(density), out))));
    }

    createBox (world: Box2DWasmContext, body: Physics2DNativeHandle, x: number, y: number, density: number): Physics2DHostResult<Physics2DNativeHandle> {
        return this.run(() => this.withHandle(body, address => this.create(out => this.module._ccb2w_create_box(
            this.pointer(world), address, finite(x), finite(y), finite(density), out))));
    }

    destroyBody (world: Box2DWasmContext, body: Physics2DNativeHandle): number {
        return this.run(() => this.withHandle(body, address => status(this.module._ccb2w_destroy_body(this.pointer(world), address))));
    }

    destroyShape (world: Box2DWasmContext, shape: Physics2DNativeHandle): number {
        return this.run(() => this.withHandle(shape, address => status(this.module._ccb2w_destroy_shape(this.pointer(world), address))));
    }

    setVelocity (world: Box2DWasmContext, body: Physics2DNativeHandle, v: Physics2DVec2): number {
        return this.run(() => this.withHandle(body, address => status(this.module._ccb2w_set_velocity(
            this.pointer(world), address, finite(v.x), finite(v.y)))));
    }

    setGravity (world: Box2DWasmContext, gravity: Physics2DVec2): number {
        return this.run(() => status(this.module._ccb2w_set_gravity(this.pointer(world), finite(gravity.x), finite(gravity.y))));
    }

    setAllowSleep (world: Box2DWasmContext, enabled: boolean): number {
        check(typeof enabled === 'boolean', 'Invalid Box2D allowSleep');
        return this.run(() => status(this.module._ccb2w_set_allow_sleep(this.pointer(world), enabled ? 1 : 0)));
    }

    setTransform (world: Box2DWasmContext, body: Physics2DNativeHandle, p: Physics2DVec2, angle: number): number {
        return this.run(() => this.withHandle(body, address => status(this.module._ccb2w_set_transform(
            this.pointer(world), address, finite(p.x), finite(p.y), finite(angle)))));
    }

    setBodyProperty (world: Box2DWasmContext, body: Physics2DNativeHandle, property: number, value: number): number {
        return this.run(() => this.withHandle(body, address => status(this.module._ccb2w_set_body_property(
            this.pointer(world), address, uint32(property), finite(value)))));
    }

    readBodyProperties (world: Box2DWasmContext, body: Physics2DNativeHandle): Physics2DHostResult<readonly number[]> {
        return this.run(() => this.withHandle(body, address => this.scratch(44, out => {
            const code = status(this.module._ccb2w_read_body_properties(this.pointer(world), address, out));
            if (code !== 0) return { status: code };
            const v = this.view(out, 44);
            return { status: code, value: Array.from({ length: 11 }, (_, i) => v.getFloat32(i * 4, true)) };
        })));
    }

    applyBodyAction (world: Box2DWasmContext, body: Physics2DNativeHandle, action: number,
        value: Physics2DVec2, point: Physics2DVec2, wake: boolean): number {
        check(typeof wake === 'boolean', 'Invalid Box2D wake flag');
        return this.run(() => this.withHandle(body, address => status(this.module._ccb2w_apply_body_action(
            this.pointer(world), address, uint32(action), finite(value.x), finite(value.y), finite(point.x), finite(point.y), wake ? 1 : 0))));
    }

    queryBodyVector (world: Box2DWasmContext, body: Physics2DNativeHandle, query: number, input: Physics2DVec2): Physics2DHostResult<Physics2DVec2> {
        return this.run(() => this.withHandle(body, address => this.scratch(8, out => {
            const code = status(this.module._ccb2w_query_body_vector(this.pointer(world), address, uint32(query), finite(input.x), finite(input.y), out));
            if (code !== 0) return { status: code };
            const v = this.view(out, 8);
            return { status: code, value: { x: v.getFloat32(0, true), y: v.getFloat32(4, true) } };
        })));
    }

    setBodyType (world: Box2DWasmContext, body: Physics2DNativeHandle, type: 0 | 1 | 2): number {
        return this.run(() => this.withHandle(body, address => status(this.module._ccb2w_set_body_type(
            this.pointer(world), address, uint32(type)))));
    }

    createConfiguredShape (world: Box2DWasmContext, body: Physics2DNativeHandle, desc: Physics2DNativeShapeDesc): Physics2DHostResult<Physics2DNativeHandle> {
        return this.run(() => this.withHandle(body, address => this.create(out => this.module._ccb2w_create_configured_shape(
            this.pointer(world), address, uint32(desc.kind), finite(desc.halfExtent.x), finite(desc.halfExtent.y),
            finite(desc.center.x), finite(desc.center.y), finite(desc.density), finite(desc.friction), finite(desc.restitution), out))));
    }

    readShapeMaterial (world: Box2DWasmContext, shape: Physics2DNativeHandle): Physics2DHostResult<Physics2DShapeMaterial> {
        return this.run(() => this.withHandle(shape, address => this.scratch(12, out => {
            const code = status(this.module._ccb2w_read_shape_material(this.pointer(world), address, out));
            if (code !== 0) return { status: code };
            const v = this.view(out, 12);
            return { status: code, value: { density: v.getFloat32(0, true), friction: v.getFloat32(4, true), restitution: v.getFloat32(8, true) } };
        })));
    }

    setShapeFilter (world: Box2DWasmContext, shape: Physics2DNativeHandle, filter: Physics2DShapeFilter): number {
        return this.run(() => this.withHandle(shape, address => status(this.module._ccb2w_set_shape_filter(
            this.pointer(world), address, uint32(filter.categoryBits), uint32(filter.maskBits)))));
    }

    readShapeFilter (world: Box2DWasmContext, shape: Physics2DNativeHandle): Physics2DHostResult<Physics2DShapeFilter> {
        return this.run(() => this.withHandle(shape, address => this.scratch(8, out => {
            const code = status(this.module._ccb2w_read_shape_filter(this.pointer(world), address, out));
            if (code !== 0) return { status: code };
            const v = this.view(out, 8);
            return { status: code, value: { categoryBits: v.getUint32(0, true), maskBits: v.getUint32(4, true) } };
        })));
    }

    createSensorShape (world: Box2DWasmContext, body: Physics2DNativeHandle, desc: Physics2DNativeShapeDesc): Physics2DHostResult<Physics2DNativeHandle> {
        return this.run(() => this.withHandle(body, address => this.create(out => this.module._ccb2w_create_sensor_shape(
            this.pointer(world), address, uint32(desc.kind), finite(desc.halfExtent.x), finite(desc.halfExtent.y),
            finite(desc.center.x), finite(desc.center.y), finite(desc.density), finite(desc.friction), finite(desc.restitution), out))));
    }

    enableStepEvents (world: Box2DWasmContext, capacity: number): number {
        return this.run(() => status(this.module._ccb2w_enable_step_events(this.pointer(world), uint32(capacity))));
    }

    readStepEvents (world: Box2DWasmContext): Physics2DHostResult<readonly Physics2DNativeStepEvent[]> {
        return this.run(() => this.scratch(4, size => {
            const pointer = this.pointer(world);
            const code = status(this.module._ccb2w_step_event_count(pointer, size));
            if (code !== 0) return { status: code };
            const count = this.view(size, 4).getUint32(0, true);
            check(count <= 4096, 'Invalid Box2D WASM event count');
            if (!count) return { status: 0, value: [] };
            return this.scratch(count * 36, out => {
                const read = status(this.module._ccb2w_read_step_events(pointer, out, count));
                if (read !== 0) return { status: read };
                const events: Physics2DNativeStepEvent[] = [];
                for (let i = 0; i < count; i++) {
                    const row = out + i * 36;
                    events.push({ kind: this.view(row, 4).getUint32(0, true), a: this.readHandle(row + 4), b: this.readHandle(row + 20) });
                }
                return { status: read, value: events };
            });
        }));
    }

    readStepManifolds (world: Box2DWasmContext): Physics2DHostResult<readonly (readonly number[])[]> {
        return this.run(() => this.scratch(4, size => {
            const pointer = this.pointer(world);
            const code = status(this.module._ccb2w_step_event_count(pointer, size));
            if (code !== 0) return { status: code };
            const count = this.view(size, 4).getUint32(0, true);
            check(count <= 4096, 'Invalid Box2D WASM manifold count');
            if (!count) return { status: 0, value: [] };
            return this.scratch(count * 36, out => {
                const read = status(this.module._ccb2w_read_step_manifolds(pointer, out, count));
                if (read !== 0) return { status: read };
                const view = this.view(out, count * 36);
                return { status: read, value: Array.from({ length: count }, (_, i) =>
                    Array.from({ length: 9 }, (_, j) => view.getFloat32(i * 36 + j * 4, true))) };
            });
        }));
    }

    queryShapes (world: Box2DWasmContext, kind: number, a: Physics2DVec2, b: Physics2DVec2, mask: number,
        capacity: number): Physics2DHostResult<readonly Physics2DNativeQueryHit[]> {
        return this.run(() => {
            check(Number.isInteger(capacity) && capacity > 0 && capacity <= 4096, 'Invalid Box2D WASM query capacity');
            return this.scratch(4, size => this.scratch(capacity * 16, ids => this.scratch(capacity * 20, geometry => {
                const code = status(this.module._ccb2w_query_shapes(this.pointer(world), uint32(kind),
                    finite(a.x), finite(a.y), finite(b.x), finite(b.y), uint32(mask), ids, geometry, capacity, size));
                if (code !== 0) return { status: code };
                const count = this.view(size, 4).getUint32(0, true);
                check(count <= capacity, 'Invalid Box2D WASM query result count');
                const view = this.view(geometry, count * 20);
                const hits: Physics2DNativeQueryHit[] = [];
                for (let i = 0; i < count; i++) {
                    const j = i * 20;
                    hits.push({ shape: this.readHandle(ids + i * 16),
                        point: { x: view.getFloat32(j, true), y: view.getFloat32(j + 4, true) },
                        normal: { x: view.getFloat32(j + 8, true), y: view.getFloat32(j + 12, true) },
                        fraction: view.getFloat32(j + 16, true) });
                }
                return { status: code, value: hits };
            })));
        });
    }

    createDistanceJoint (world: Box2DWasmContext, a: Physics2DNativeHandle, b: Physics2DNativeHandle,
        desc: Physics2DDistanceJointDesc): Physics2DHostResult<Physics2DNativeHandle> {
        return this.run(() => this.withHandle(a, pa => this.withHandle(b, pb => this.create(out =>
            this.module._ccb2w_create_distance_joint(this.pointer(world), pa, pb,
                finite(desc.localAnchorA.x), finite(desc.localAnchorA.y), finite(desc.localAnchorB.x), finite(desc.localAnchorB.y),
                finite(desc.length), desc.collideConnected ? 1 : 0, out)))));
    }

    createRopeJoint (world: Box2DWasmContext, a: Physics2DNativeHandle, b: Physics2DNativeHandle,
        desc: Physics2DDistanceJointDesc): Physics2DHostResult<Physics2DNativeHandle> {
        return this.run(() => this.withHandle(a, pa => this.withHandle(b, pb => this.create(out =>
            this.module._ccb2w_create_rope_joint(this.pointer(world), pa, pb,
                finite(desc.localAnchorA.x), finite(desc.localAnchorA.y), finite(desc.localAnchorB.x), finite(desc.localAnchorB.y),
                finite(desc.length), desc.collideConnected ? 1 : 0, out)))));
    }

    createSpringJoint (world: Box2DWasmContext, a: Physics2DNativeHandle, b: Physics2DNativeHandle,
        desc: Physics2DSpringJointDesc): Physics2DHostResult<Physics2DNativeHandle> {
        return this.run(() => this.withHandle(a, pa => this.withHandle(b, pb => this.create(out =>
            this.module._ccb2w_create_spring_joint(this.pointer(world), pa, pb,
                finite(desc.localAnchorA.x), finite(desc.localAnchorA.y), finite(desc.localAnchorB.x), finite(desc.localAnchorB.y),
                finite(desc.length), desc.collideConnected ? 1 : 0, finite(desc.frequency), finite(desc.dampingRatio), out)))));
    }

    setSpringTuning (world: Box2DWasmContext, joint: Physics2DNativeHandle, tuning: Physics2DSpringTuning): number {
        return this.run(() => this.withHandle(joint, address => status(
            this.module._ccb2w_set_spring_tuning(this.pointer(world), address, finite(tuning.frequency), finite(tuning.dampingRatio)))));
    }

    readSpringTuning (world: Box2DWasmContext, joint: Physics2DNativeHandle): Physics2DHostResult<Physics2DSpringTuning> {
        return this.run(() => this.withHandle(joint, address => this.scratch(8, out => {
            const code = status(this.module._ccb2w_read_spring_tuning(this.pointer(world), address, out));
            if (code !== 0) return { status: code };
            const v = this.view(out, 8);
            return { status: code, value: { frequency: v.getFloat32(0, true), dampingRatio: v.getFloat32(4, true) } };
        })));
    }

    createRevoluteJoint (world: Box2DWasmContext, a: Physics2DNativeHandle, b: Physics2DNativeHandle,
        d: Physics2DRevoluteJointDesc): Physics2DHostResult<Physics2DNativeHandle> {
        return this.run(() => this.withHandle(a, pa => this.withHandle(b, pb => this.create(out =>
            this.module._ccb2w_create_revolute_joint(this.pointer(world), pa, pb,
                finite(d.localAnchorA.x), finite(d.localAnchorA.y), finite(d.localAnchorB.x), finite(d.localAnchorB.y),
                d.collideConnected ? 1 : 0, d.enableLimit ? 1 : 0, finite(d.lowerAngle), finite(d.upperAngle),
                d.enableMotor ? 1 : 0, finite(d.motorSpeed), finite(d.maxMotorTorque), out)))));
    }

    setRevoluteSettings (world: Box2DWasmContext, joint: Physics2DNativeHandle, s: Physics2DRevoluteSettings): number {
        return this.run(() => this.withHandle(joint, address => status(this.module._ccb2w_set_revolute_settings(
            this.pointer(world), address, s.enableLimit ? 1 : 0, finite(s.lowerAngle), finite(s.upperAngle),
            s.enableMotor ? 1 : 0, finite(s.motorSpeed), finite(s.maxMotorTorque)))));
    }

    readRevoluteState (world: Box2DWasmContext, joint: Physics2DNativeHandle): Physics2DHostResult<Physics2DRevoluteState> {
        return this.run(() => this.withHandle(joint, address => this.scratch(36, out => {
            const code = status(this.module._ccb2w_read_revolute_state(this.pointer(world), address, out));
            if (code !== 0) return { status: code };
            const v = this.view(out, 36);
            const flag = (offset: number): boolean => {
                const value = v.getFloat32(offset, true);
                check(value === 0 || value === 1, 'Invalid Box2D WASM revolute flag');
                return value === 1;
            };
            return { status: code, value: { enableLimit: flag(0), lowerAngle: v.getFloat32(4, true),
                upperAngle: v.getFloat32(8, true), enableMotor: flag(12), motorSpeed: v.getFloat32(16, true),
                maxMotorTorque: v.getFloat32(20, true), currentAngle: v.getFloat32(24, true),
                currentSpeed: v.getFloat32(28, true), currentMotorTorque: v.getFloat32(32, true) } };
        })));
    }

    createPrismaticJoint (world: Box2DWasmContext, a: Physics2DNativeHandle, b: Physics2DNativeHandle,
        d: Physics2DPrismaticJointDesc): Physics2DHostResult<Physics2DNativeHandle> {
        return this.run(() => this.withHandle(a, pa => this.withHandle(b, pb => this.create(out =>
            this.module._ccb2w_create_prismatic_joint(this.pointer(world), pa, pb,
                finite(d.localAnchorA.x), finite(d.localAnchorA.y), finite(d.localAnchorB.x), finite(d.localAnchorB.y),
                finite(d.localAxisAngle), d.collideConnected ? 1 : 0, d.enableLimit ? 1 : 0, finite(d.lowerTranslation), finite(d.upperTranslation),
                d.enableMotor ? 1 : 0, finite(d.motorSpeed), finite(d.maxMotorForce), out)))));
    }

    setPrismaticSettings (world: Box2DWasmContext, joint: Physics2DNativeHandle, s: Physics2DPrismaticSettings): number {
        return this.run(() => this.withHandle(joint, address => status(this.module._ccb2w_set_prismatic_settings(
            this.pointer(world), address, s.enableLimit ? 1 : 0, finite(s.lowerTranslation), finite(s.upperTranslation),
            s.enableMotor ? 1 : 0, finite(s.motorSpeed), finite(s.maxMotorForce)))));
    }

    readPrismaticState (world: Box2DWasmContext, joint: Physics2DNativeHandle): Physics2DHostResult<Physics2DPrismaticState> {
        return this.run(() => this.withHandle(joint, address => this.scratch(36, out => {
            const code = status(this.module._ccb2w_read_prismatic_state(this.pointer(world), address, out));
            if (code !== 0) return { status: code };
            const v = this.view(out, 36);
            const flag = (offset: number): boolean => {
                const value = v.getFloat32(offset, true);
                check(value === 0 || value === 1, 'Invalid Box2D WASM prismatic flag');
                return value === 1;
            };
            return { status: code, value: { enableLimit: flag(0), lowerTranslation: v.getFloat32(4, true),
                upperTranslation: v.getFloat32(8, true), enableMotor: flag(12), motorSpeed: v.getFloat32(16, true),
                maxMotorForce: v.getFloat32(20, true), currentTranslation: v.getFloat32(24, true),
                currentSpeed: v.getFloat32(28, true), currentMotorForce: v.getFloat32(32, true) } };
        })));
    }

    createWeldJoint (world: Box2DWasmContext, a: Physics2DNativeHandle, b: Physics2DNativeHandle,
        d: Physics2DWeldJointDesc): Physics2DHostResult<Physics2DNativeHandle> {
        return this.run(() => this.withHandle(a, pa => this.withHandle(b, pb => this.create(out =>
            this.module._ccb2w_create_weld_joint(this.pointer(world), pa, pb,
                finite(d.localAnchorA.x), finite(d.localAnchorA.y), finite(d.localAnchorB.x), finite(d.localAnchorB.y),
                d.collideConnected ? 1 : 0, finite(d.linearFrequency), finite(d.linearDampingRatio),
                finite(d.angularFrequency), finite(d.angularDampingRatio), out)))));
    }

    setWeldTuning (world: Box2DWasmContext, joint: Physics2DNativeHandle, t: Physics2DWeldTuning): number {
        return this.run(() => this.withHandle(joint, address => status(this.module._ccb2w_set_weld_tuning(
            this.pointer(world), address, finite(t.linearFrequency), finite(t.linearDampingRatio),
            finite(t.angularFrequency), finite(t.angularDampingRatio)))));
    }

    readWeldTuning (world: Box2DWasmContext, joint: Physics2DNativeHandle): Physics2DHostResult<Physics2DWeldTuning> {
        return this.run(() => this.withHandle(joint, address => this.scratch(16, out => {
            const code = status(this.module._ccb2w_read_weld_tuning(this.pointer(world), address, out));
            if (code !== 0) return { status: code };
            const v = this.view(out, 16);
            return { status: code, value: { linearFrequency: v.getFloat32(0, true), linearDampingRatio: v.getFloat32(4, true),
                angularFrequency: v.getFloat32(8, true), angularDampingRatio: v.getFloat32(12, true) } };
        })));
    }

    createWheelJoint (world: Box2DWasmContext, a: Physics2DNativeHandle, b: Physics2DNativeHandle,
        d: Physics2DWheelJointDesc): Physics2DHostResult<Physics2DNativeHandle> {
        return this.run(() => this.withHandle(a, pa => this.withHandle(b, pb => this.create(out =>
            this.module._ccb2w_create_wheel_joint(this.pointer(world), pa, pb,
                finite(d.localAnchorA.x), finite(d.localAnchorA.y), finite(d.localAnchorB.x), finite(d.localAnchorB.y),
                finite(d.localAxisAngle), d.collideConnected ? 1 : 0, finite(d.frequency), finite(d.dampingRatio),
                d.enableLimit ? 1 : 0, finite(d.lowerTranslation), finite(d.upperTranslation),
                d.enableMotor ? 1 : 0, finite(d.motorSpeed), finite(d.maxMotorTorque), out)))));
    }

    setWheelSettings (world: Box2DWasmContext, joint: Physics2DNativeHandle, s: Physics2DWheelSettings): number {
        return this.run(() => this.withHandle(joint, address => status(this.module._ccb2w_set_wheel_settings(
            this.pointer(world), address, finite(s.frequency), finite(s.dampingRatio),
            s.enableLimit ? 1 : 0, finite(s.lowerTranslation), finite(s.upperTranslation),
            s.enableMotor ? 1 : 0, finite(s.motorSpeed), finite(s.maxMotorTorque)))));
    }

    readWheelState (world: Box2DWasmContext, joint: Physics2DNativeHandle): Physics2DHostResult<Physics2DWheelState> {
        return this.run(() => this.withHandle(joint, address => this.scratch(44, out => {
            const code = status(this.module._ccb2w_read_wheel_state(this.pointer(world), address, out));
            if (code !== 0) return { status: code };
            const v = this.view(out, 44);
            const flag = (offset: number): boolean => {
                const value = v.getFloat32(offset, true);
                check(value === 0 || value === 1, 'Invalid Box2D WASM wheel flag');
                return value === 1;
            };
            return { status: code, value: { frequency: v.getFloat32(0, true), dampingRatio: v.getFloat32(4, true),
                enableLimit: flag(8), lowerTranslation: v.getFloat32(12, true), upperTranslation: v.getFloat32(16, true),
                enableMotor: flag(20), motorSpeed: v.getFloat32(24, true), maxMotorTorque: v.getFloat32(28, true),
                springEnabled: flag(32), currentAngularSpeed: v.getFloat32(36, true), currentMotorTorque: v.getFloat32(40, true) } };
        })));
    }

    createMouseJoint (world: Box2DWasmContext, a: Physics2DNativeHandle, b: Physics2DNativeHandle,
        d: Physics2DMouseJointDesc): Physics2DHostResult<Physics2DNativeHandle> {
        return this.run(() => this.withHandle(a, pa => this.withHandle(b, pb => this.create(out =>
            this.module._ccb2w_create_mouse_joint(this.pointer(world), pa, pb,
                finite(d.target.x), finite(d.target.y), finite(d.frequency), finite(d.dampingRatio),
                finite(d.maxForce), d.collideConnected ? 1 : 0, out)))));
    }

    setMouseSettings (world: Box2DWasmContext, joint: Physics2DNativeHandle, s: Physics2DMouseSettings): number {
        return this.run(() => this.withHandle(joint, address => status(this.module._ccb2w_set_mouse_settings(
            this.pointer(world), address, finite(s.target.x), finite(s.target.y), finite(s.frequency),
            finite(s.dampingRatio), finite(s.maxForce)))));
    }

    readMouseState (world: Box2DWasmContext, joint: Physics2DNativeHandle): Physics2DHostResult<Physics2DMouseState> {
        return this.run(() => this.withHandle(joint, address => this.scratch(36, out => {
            const code = status(this.module._ccb2w_read_mouse_state(this.pointer(world), address, out));
            if (code !== 0) return { status: code };
            const v = this.view(out, 36);
            return { status: code, value: { target: { x: v.getFloat32(0, true), y: v.getFloat32(4, true) },
                frequency: v.getFloat32(8, true), dampingRatio: v.getFloat32(12, true), maxForce: v.getFloat32(16, true),
                localGrabPoint: { x: v.getFloat32(20, true), y: v.getFloat32(24, true) },
                currentForce: { x: v.getFloat32(28, true), y: v.getFloat32(32, true) } } };
        })));
    }

    createRelativeJoint (world: Box2DWasmContext, a: Physics2DNativeHandle, b: Physics2DNativeHandle,
        d: Physics2DRelativeJointDesc): Physics2DHostResult<Physics2DNativeHandle> {
        return this.run(() => this.withHandle(a, pa => this.withHandle(b, pb => this.create(out =>
            this.module._ccb2w_create_relative_joint(this.pointer(world), pa, pb,
                finite(d.linearOffset.x), finite(d.linearOffset.y), finite(d.angularOffset),
                finite(d.maxForce), finite(d.maxTorque), finite(d.correctionFactor), d.collideConnected ? 1 : 0, out)))));
    }

    setRelativeSettings (world: Box2DWasmContext, joint: Physics2DNativeHandle, s: Physics2DRelativeSettings): number {
        return this.run(() => this.withHandle(joint, address => status(this.module._ccb2w_set_relative_settings(
            this.pointer(world), address, finite(s.linearOffset.x), finite(s.linearOffset.y), finite(s.angularOffset),
            finite(s.maxForce), finite(s.maxTorque), finite(s.correctionFactor)))));
    }

    readRelativeState (world: Box2DWasmContext, joint: Physics2DNativeHandle): Physics2DHostResult<Physics2DRelativeState> {
        return this.run(() => this.withHandle(joint, address => this.scratch(48, out => {
            const code = status(this.module._ccb2w_read_relative_state(this.pointer(world), address, out));
            if (code !== 0) return { status: code };
            const v = this.view(out, 48);
            return { status: code, value: { linearOffset: { x: v.getFloat32(0, true), y: v.getFloat32(4, true) },
                angularOffset: v.getFloat32(8, true), maxForce: v.getFloat32(12, true),
                maxTorque: v.getFloat32(16, true), correctionFactor: v.getFloat32(20, true),
                currentLinearOffset: { x: v.getFloat32(24, true), y: v.getFloat32(28, true) },
                currentAngularOffset: v.getFloat32(32, true),
                currentForce: { x: v.getFloat32(36, true), y: v.getFloat32(40, true) },
                currentTorque: v.getFloat32(44, true) } };
        })));
    }

    destroyJoint (world: Box2DWasmContext, joint: Physics2DNativeHandle): number {
        return this.run(() => this.withHandle(joint, address => status(this.module._ccb2w_destroy_joint(this.pointer(world), address))));
    }

    setDistanceJointLength (world: Box2DWasmContext, joint: Physics2DNativeHandle, length: number): number {
        return this.run(() => this.withHandle(joint, address => status(
            this.module._ccb2w_set_distance_joint_length(this.pointer(world), address, finite(length)))));
    }

    readDistanceJoint (world: Box2DWasmContext, joint: Physics2DNativeHandle): Physics2DHostResult<Physics2DDistanceJointState> {
        return this.run(() => this.withHandle(joint, address => this.scratch(8, out => {
            const code = status(this.module._ccb2w_read_distance_joint(this.pointer(world), address, out));
            if (code !== 0) return { status: code };
            const v = this.view(out, 8);
            return { status: code, value: { restLength: v.getFloat32(0, true), currentLength: v.getFloat32(4, true) } };
        })));
    }

    readBodies (world: Box2DWasmContext, bodies: readonly Physics2DNativeHandle[]): Physics2DHostResult<readonly Physics2DNativeState[]> {
        return this.run(() => {
            const pointer = this.pointer(world);
            check(Array.isArray(bodies) && bodies.length <= MAX_BATCH, 'Invalid Box2D WASM read batch');
            const count = bodies.length;
            if (count === 0) {
                const code = status(this.module._ccb2w_read_bodies(pointer, 0, 0, 0));
                return code === 0 ? { status: code, value: [] } : { status: code };
            }
            return this.scratch(count * HANDLE_BYTES, input => this.scratch(count * STATE_BYTES, output => {
                for (let handleIndex = 0; handleIndex < count; handleIndex++) {
                    this.writeHandle(input + handleIndex * HANDLE_BYTES, bodies[handleIndex]);
                }
                const code = status(this.module._ccb2w_read_bodies(pointer, input, count, output));
                if (code !== 0) return { status: code };
                const v = this.view(output, count * STATE_BYTES);
                const states: Physics2DNativeState[] = [];
                for (let stateIndex = 0; stateIndex < count; stateIndex++) {
                    states.push(decodeBodyState(v, stateIndex * STATE_BYTES));
                }
                return { status: code, value: states };
            }));
        });
    }
}
