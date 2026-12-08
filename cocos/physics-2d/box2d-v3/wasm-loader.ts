import { Box2DWasmHost } from './wasm-host';
import type { Box2DWasmModule } from './wasm-host';

/** The factory is trusted player code, not JavaScript obtained from a remote
 * package. It must instantiate the supplied wasmBinary without fetching a
 * replacement. The caller owns trust policy and bounded transport. */
export type Physics2DWasmFactory = (options: { wasmBinary: Uint8Array }) => Promise<Box2DWasmModule>;
export interface Physics2DWasmPackageInput {
    readonly manifest: Uint8Array;
    readonly expectedManifestSha256: string;
    readonly wasm: Uint8Array;
}
const SHA = /^[0-9a-f]{64}$/;
export const MAX_PHYSICS_MANIFEST_BYTES = 64 * 1024;
const MAX_WASM = 32 * 1024 * 1024;
const FILES = ['cocos-box2d-wasm-host.mjs', 'cocos-box2d-wasm-host.wasm', 'LICENSE.box2d'];
function check (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}
function copy (bytes: Uint8Array, limit: number): Uint8Array {
    check(bytes instanceof Uint8Array && bytes.length > 0 && bytes.length <= limit, 'Invalid physics package byte length');
    return new Uint8Array(bytes);
}
function record (value: unknown, keys: readonly string[]): Record<string, unknown> {
    check(value !== null && typeof value === 'object' && !Array.isArray(value), 'Invalid physics package schema');
    const result = value as Record<string, unknown>;
    const actual = Object.keys(result);
    check(actual.length === keys.length && keys.every(key => Object.prototype.hasOwnProperty.call(result, key)), 'Invalid physics package schema');
    return result;
}
function digestString (value: unknown): value is string {
    return typeof value === 'string' && SHA.test(value);
}
async function sha256 (bytes: Uint8Array, crypto: SubtleCrypto): Promise<string> {
    const digest = await crypto.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

/** @engineInternal Authenticate metadata before transport allocates WASM bytes. */
export async function inspectBox2DWasmManifest (bytes: Uint8Array, expected: string,
    crypto: SubtleCrypto): Promise<{ readonly bytes: number; readonly sha256: string }> {
    check(digestString(expected), 'Trusted physics manifest SHA-256 required');
    check(crypto && typeof crypto.digest === 'function', 'Physics crypto required');
    const manifestBytes = copy(bytes, MAX_PHYSICS_MANIFEST_BYTES);
    check(await sha256(manifestBytes, crypto) === expected, 'Physics manifest integrity mismatch');
    const manifest = record(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(manifestBytes)), [
        'version', 'backend', 'solverVersion', 'abiVersion', 'target', 'toolchain', 'sourceCommit',
        'sourceInventorySha256', 'initialMemoryBytes', 'maximumMemoryBytes', 'files',
    ]);
    check(manifest.version === 1 && manifest.backend === 'box2d-v3' && manifest.abiVersion === 1
        && manifest.target === 'wasm32-scalar-single-thread'
        && manifest.initialMemoryBytes === 16777216 && manifest.maximumMemoryBytes === 268435456
        && typeof manifest.solverVersion === 'string' && /^\d+\.\d+\.\d+$/.test(manifest.solverVersion)
        && typeof manifest.toolchain === 'string' && /^emscripten-\d+\.\d+\.\d+$/.test(manifest.toolchain)
        && typeof manifest.sourceCommit === 'string' && /^[0-9a-f]{40}$/.test(manifest.sourceCommit)
        && digestString(manifest.sourceInventorySha256), 'Incompatible physics package metadata');
    const files = manifest.files;
    check(Array.isArray(files) && files.length === FILES.length, 'Invalid physics package inventory');
    let wasmDigest = '';
    let wasmBytes = 0;
    for (let fileIndex = 0; fileIndex < FILES.length; fileIndex++) {
        const file = record(files[fileIndex], ['path', 'bytes', 'sha256']);
        check(file.path === FILES[fileIndex] && typeof file.bytes === 'number'
            && Number.isSafeInteger(file.bytes) && file.bytes > 0 && file.bytes <= MAX_WASM
            && digestString(file.sha256), 'Invalid physics package file record');
        if (file.path === FILES[1]) {
            wasmBytes = file.bytes;
            wasmDigest = file.sha256;
        }
    }
    return Object.freeze({ bytes: wasmBytes, sha256: wasmDigest });
}

/** Verify exact manifest and WASM snapshots before calling trusted glue.
 * No registry mutations, implicit download, legacy fallback or world creation. */
export async function loadBox2DWasmHost (input: Physics2DWasmPackageInput,
    factory: Physics2DWasmFactory, crypto: SubtleCrypto): Promise<Box2DWasmHost> {
    const expected = input.expectedManifestSha256;
    check(digestString(expected), 'Trusted physics manifest SHA-256 required');
    check(typeof factory === 'function' && crypto && typeof crypto.digest === 'function', 'Physics factory and crypto required');
    const manifestBytes = copy(input.manifest, MAX_PHYSICS_MANIFEST_BYTES);
    const wasm = copy(input.wasm, MAX_WASM);
    const entry = await inspectBox2DWasmManifest(manifestBytes, expected, crypto);
    check(entry.bytes === wasm.length, 'Physics WASM size mismatch');
    check(await sha256(wasm, crypto) === entry.sha256, 'Physics WASM integrity mismatch');
    check(WebAssembly.validate(wasm), 'Invalid physics WASM binary');
    const module = await factory({ wasmBinary: wasm });
    return new Box2DWasmHost(module);
}
