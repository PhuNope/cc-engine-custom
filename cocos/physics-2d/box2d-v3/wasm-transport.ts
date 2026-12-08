import { inspectBox2DWasmManifest, MAX_PHYSICS_MANIFEST_BYTES } from './wasm-loader';
import type { Physics2DWasmPackageInput } from './wasm-loader';

export interface Physics2DWasmDownloadOptions {
    readonly baseUrl: string;
    readonly expectedManifestSha256: string;
    /** Deadline per HTTP request, including consumption of the response body. */
    readonly timeoutMs?: number;
    readonly signal?: AbortSignal;
    /** Explicit development/test exception; never permits arbitrary HTTP hosts. */
    readonly allowLoopbackHttp?: boolean;
}
function check (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}
function checkpoint (signal?: AbortSignal): void {
    check(!signal?.aborted, 'Physics package download cancelled');
}
function trustedDirectory (value: string, allowLoopback: boolean): string {
    const url = new URL(value);
    const loopback = url.hostname === '127.0.0.1' || url.hostname === '[::1]' || url.hostname === 'localhost';
    check((url.protocol === 'https:' || (allowLoopback && loopback && url.protocol === 'http:'))
        && !url.username && !url.password && !url.search && !url.hash && url.pathname.endsWith('/'),
    'Expected trusted HTTPS physics package directory');
    return url.href;
}

/** Fetch implementation is a trusted platform adapter and must honor abort.
 * Count decoded response bytes, independently of Content-Length. */
async function readBounded (url: string, limit: number, exact: boolean, fetchImpl: typeof fetch,
    timeoutMs: number, signal?: AbortSignal): Promise<Uint8Array> {
    checkpoint(signal);
    const controller = new AbortController();
    const abort = (): void => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; abort(); }, timeoutMs);
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
        const response = await fetchImpl(url, {
            method: 'GET', redirect: 'error', credentials: 'omit',
            cache: 'no-store', referrerPolicy: 'no-referrer', signal: controller.signal,
        });
        checkpoint(controller.signal);
        check(response.status === 200 && !response.redirected && response.body
            && (!response.url || response.url === url), 'Invalid physics package HTTP response');
        reader = response.body.getReader();
        const bytes = new Uint8Array(limit);
        let offset = 0;
        while (true) {
            checkpoint(controller.signal);
            const chunk = await reader.read();
            checkpoint(controller.signal);
            if (chunk.done) break;
            check(chunk.value instanceof Uint8Array && chunk.value.length <= limit - offset,
                'Physics package response exceeds byte limit');
            bytes.set(chunk.value, offset);
            offset += chunk.value.length;
        }
        check(offset > 0 && (!exact || offset === limit), 'Truncated physics package response');
        return exact ? bytes : bytes.slice(0, offset);
    } catch (error) {
        if (timedOut) throw new Error('Physics package download timed out');
        checkpoint(signal);
        throw error;
    } finally {
        clearTimeout(timer);
        controller.abort();
        if (reader) {
            void reader.cancel().catch(() => {});
            reader.releaseLock();
        }
        signal?.removeEventListener('abort', abort);
    }
}

/** Stage bounded bytes for loadBox2DWasmHost, which re-verifies both inputs
 * before factory execution. The manifest is authenticated before requesting
 * WASM. No fetching of remote JavaScript, registry mutation or fallback. */
export async function downloadBox2DWasmPackage (options: Physics2DWasmDownloadOptions,
    fetchImpl: typeof fetch, crypto: SubtleCrypto): Promise<Physics2DWasmPackageInput> {
    const expectedManifestSha256 = options.expectedManifestSha256;
    const signal = options.signal;
    const timeoutMs = options.timeoutMs ?? 30000;
    const base = trustedDirectory(options.baseUrl, options.allowLoopbackHttp === true);
    check(typeof expectedManifestSha256 === 'string' && /^[0-9a-f]{64}$/.test(expectedManifestSha256),
        'Trusted physics manifest SHA-256 required');
    check(Number.isSafeInteger(timeoutMs) && timeoutMs >= 1 && timeoutMs <= 120000, 'Invalid physics download timeout');
    check(typeof fetchImpl === 'function' && crypto && typeof crypto.digest === 'function', 'Physics fetch and crypto required');
    const manifest = await readBounded(base + 'manifest.json', MAX_PHYSICS_MANIFEST_BYTES, false, fetchImpl, timeoutMs, signal);
    checkpoint(signal);
    const entry = await inspectBox2DWasmManifest(manifest, expectedManifestSha256, crypto);
    checkpoint(signal);
    const wasm = await readBounded(base + 'cocos-box2d-wasm-host.wasm', entry.bytes, true, fetchImpl, timeoutMs, signal);
    checkpoint(signal);
    return { manifest, wasm, expectedManifestSha256 };
}
