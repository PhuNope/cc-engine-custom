import { settings, SettingsCategory } from '../../core';
import { game } from '../../game/game';
import { registerAndSelectPhysics2DBackend, requirePhysics2DStartupBackend, selector } from '../framework/physics-selector';
import { createBox2DComponentPlugin } from './component-plugin';
import { loadBox2DWasmHost } from './wasm-loader';
import type { Physics2DWasmFactory } from './wasm-loader';
import { downloadBox2DWasmPackage } from './wasm-transport';
import { BOX2D_COMPONENT_BACKEND_ID, parseBox2DWasmStartupSettings } from './startup-config';

export interface Physics2DWasmStartupDependencies {
    readonly factory: Physics2DWasmFactory;
    readonly fetch: typeof fetch;
    readonly crypto: SubtleCrypto;
    readonly signal?: AbortSignal;
    /** Trusted development player option only, not a project setting. */
    readonly allowLoopbackHttp?: boolean;
}
let installed = false;
function check (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}
function requestedBackend (): unknown {
    return settings.querySettings(SettingsCategory.PHYSICS, 'backend2D');
}
function configuration () {
    return parseBox2DWasmStartupSettings(settings.querySettings(SettingsCategory.PHYSICS, 'box2DWasm'));
}

/** Install once from trusted player code before game.init(). The existing
 * awaited pre-subsystem delegate runs after Settings initialization, before
 * Director initializes PhysicsSystem2D. Not a remote plugin importer.
 * Other backends and projects without an explicit selection are untouched. */
export function installBox2DWasmStartup (dependencies: Physics2DWasmStartupDependencies): void {
    check(!installed && !game.inited && !selector.physicsWorld, 'Physics2D WASM startup already installed or too late');
    const factory = dependencies.factory, fetchImpl = dependencies.fetch, crypto = dependencies.crypto;
    const signal = dependencies.signal, allowLoopbackHttp = dependencies.allowLoopbackHttp === true;
    check(typeof factory === 'function' && typeof fetchImpl === 'function' && crypto
        && typeof crypto.digest === 'function', 'Physics2D startup dependencies required');
    let pending: Promise<void> | undefined;
    let committed = false;
    let committedConfig = '';
    const prepare = async (): Promise<void> => {
        if (requestedBackend() !== BOX2D_COMPONENT_BACKEND_ID) return;
        check(!selector.physicsWorld, 'Physics2D world already initialized');
        const config = configuration();
        const fingerprint = JSON.stringify(config);
        if (committed) {
            check(fingerprint === committedConfig, 'Physics2D startup configuration changed after selection');
            requirePhysics2DStartupBackend(BOX2D_COMPONENT_BACKEND_ID);
            return;
        }
        const input = await downloadBox2DWasmPackage({ ...config, signal, allowLoopbackHttp }, fetchImpl, crypto);
        check(!signal?.aborted, 'Physics2D startup cancelled');
        const host = await loadBox2DWasmHost(input, factory, crypto);
        check(!signal?.aborted, 'Physics2D startup cancelled');
        check(requestedBackend() === BOX2D_COMPONENT_BACKEND_ID && JSON.stringify(configuration()) === fingerprint,
            'Physics2D startup configuration changed during preparation');
        const plugin = createBox2DComponentPlugin(host, config);
        check(plugin.id === BOX2D_COMPONENT_BACKEND_ID, 'Unexpected Physics2D startup plugin ID');
        registerAndSelectPhysics2DBackend(plugin);
        committed = true;
        committedConfig = fingerprint;
    };
    game.onPreSubsystemInitDelegate.add(() => {
        if (!pending) {
            pending = prepare().finally(() => { pending = undefined; });
        }
        return pending;
    });
    installed = true;
}
