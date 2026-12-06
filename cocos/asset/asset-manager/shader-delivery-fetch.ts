import type { DeliveryAdmissionInput, DeliveryCrypto, DeliveryObject, ShaderDeliveryAdmission } from './shader-delivery-trust';

/** @engineInternal Cache is untrusted: bytes are verified on every read.
 * Implementations must atomically replace a complete object, never expose a
 * partially written file. Storage errors must reject rather than imply a miss.
 */
export interface ShaderObjectCache {
    read (sha256: string): Promise<Uint8Array | null>;
    put (sha256: string, bytes: Uint8Array): Promise<void>;
}

/** @engineInternal A trusted platform transport must enforce the size limit
 * while reading, not only after allocating an entire response. */
export interface ShaderObjectFetcher {
    fetch (object: DeliveryObject, signal?: AbortSignal): Promise<Uint8Array>;
}

export interface ShaderStagingReport {
    readonly manifestSha256: string;
    readonly sequence: number;
    readonly packages: readonly string[];
    readonly groups: readonly string[];
    readonly downloadedObjects: number;
    readonly downloadedBytes: number;
    readonly reusedObjects: number;
    readonly reusedBytes: number;
    readonly invalidCacheObjects: number;
    readonly runtimeQualified: false;
}

const SHA = /^[0-9a-f]{64}$/;
const MAX_OBJECT = 16 * 1024 * 1024;
function requireValue (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}
function checkpoint (signal?: AbortSignal): void {
    requireValue(!signal || !signal.aborted, 'Shader staging cancelled');
}
function validateObject (object: DeliveryObject): void {
    requireValue(typeof object.sha256 === 'string' && SHA.test(object.sha256) &&
        Number.isSafeInteger(object.bytes) && object.bytes > 0 && object.bytes <= MAX_OBJECT, 'Invalid shader object reference');
}
function copyBounded (bytes: Uint8Array, limit: number): Uint8Array {
    requireValue(bytes instanceof Uint8Array && bytes.length > 0 && bytes.length <= limit, 'Invalid shader input size');
    return new Uint8Array(bytes);
}

/** @engineInternal Sequential bounded staging. No acceptance/activation or
 * eviction; verified immutable cache objects may survive failure or cancellation.
 */
export class ShaderDeliveryStager {
    constructor (private readonly admission: ShaderDeliveryAdmission,
        private readonly crypto: DeliveryCrypto, private readonly cache: ShaderObjectCache,
        private readonly fetcher: ShaderObjectFetcher) {}

    private async verified (bytes: Uint8Array | null, object: DeliveryObject): Promise<Uint8Array | null> {
        if (!(bytes instanceof Uint8Array) || bytes.length !== object.bytes) return null;
        const copy = new Uint8Array(bytes);
        return await this.crypto.sha256(copy) === object.sha256 ? copy : null;
    }

    async stage (input: DeliveryAdmissionInput, signal?: AbortSignal): Promise<ShaderStagingReport> {
        checkpoint(signal);
        // Snapshot caller-owned data for both admission passes before any await.
        const snapshot: DeliveryAdmissionInput = {
            manifest: copyBounded(input.manifest, MAX_OBJECT),
            signature: copyBounded(input.signature, 4096),
            trustedPolicy: copyBounded(input.trustedPolicy, 128 * 1024),
            scope: input.scope.kind === 'boot' ? {kind:'boot'} : {kind:input.scope.kind,id:input.scope.id},
        };
        const admitted = await this.admission.inspect(snapshot);
        let downloadedObjects = 0; let downloadedBytes = 0;
        let reusedObjects = 0; let reusedBytes = 0; let invalidCacheObjects = 0;
        for (const object of admitted.objects) {
            checkpoint(signal); validateObject(object);
            const cached = await this.cache.read(object.sha256);
            const valid = await this.verified(cached, object);
            checkpoint(signal);
            if (valid) {
                reusedObjects++; reusedBytes += object.bytes;
                continue;
            }
            if (cached !== null) invalidCacheObjects++;
            const fetched = await this.fetcher.fetch(object, signal);
            const verified = await this.verified(fetched, object);
            requireValue(verified, 'Fetched shader object hash or size mismatch: ' + object.sha256);
            checkpoint(signal);
            await this.cache.put(object.sha256, verified);
            const readback = await this.verified(await this.cache.read(object.sha256), object);
            requireValue(readback, 'Shader cache readback failed: ' + object.sha256);
            downloadedObjects++; downloadedBytes += object.bytes;
        }
        checkpoint(signal);
        // Detect a newer accepted release while fetching; this is still not an
        // activation transaction. The coordinator must recheck before activation.
        await this.admission.inspect(snapshot);
        checkpoint(signal);
        return {manifestSha256:admitted.manifestSha256,sequence:admitted.sequence,
            packages:admitted.packages,groups:admitted.groups,downloadedObjects,downloadedBytes,
            reusedObjects,reusedBytes,invalidCacheObjects,runtimeQualified:false};
    }
}

/** @engineInternal Browser adapter: fixed trusted HTTPS objects directory,
 * no redirects, credentials or implicit fallback. Count decoded stream bytes.
 */
export class HttpsShaderObjectFetcher implements ShaderObjectFetcher {
    private readonly base: string;
    constructor (baseUrl: string, private readonly fetchImpl: typeof fetch,
        private readonly timeoutMs = 30000) {
        const url = new URL(baseUrl);
        requireValue(url.protocol === 'https:' && !url.username && !url.password &&
            !url.search && !url.hash && url.pathname.endsWith('/'), 'Expected trusted HTTPS objects directory URL');
        requireValue(Number.isSafeInteger(timeoutMs) && timeoutMs >= 1 && timeoutMs <= 120000, 'Invalid shader fetch timeout');
        this.base = url.href;
    }

    async fetch (object: DeliveryObject, signal?: AbortSignal): Promise<Uint8Array> {
        validateObject(object); checkpoint(signal);
        const controller = new AbortController();
        const abort = (): void => controller.abort();
        if (signal) signal.addEventListener('abort', abort, {once:true});
        const timer = setTimeout(abort, this.timeoutMs);
        let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
        try {
            const response = await this.fetchImpl(this.base + object.sha256, {
                method:'GET', redirect:'error', credentials:'omit', cache:'no-store',
                referrerPolicy:'no-referrer', signal:controller.signal,
            });
            checkpoint(controller.signal);
            requireValue(response.status === 200 && !response.redirected && response.body, 'Invalid shader HTTP response');
            reader = response.body.getReader();
            const bytes = new Uint8Array(object.bytes);
            let offset = 0;
            while (true) {
                checkpoint(controller.signal);
                const chunk = await reader.read();
                checkpoint(controller.signal);
                if (chunk.done) break;
                requireValue(chunk.value instanceof Uint8Array && chunk.value.length <= bytes.length - offset, 'Shader response exceeds declared size');
                bytes.set(chunk.value,offset); offset += chunk.value.length;
            }
            requireValue(offset === bytes.length, 'Truncated shader HTTP response');
            return bytes;
        } finally {
            controller.abort();
            if (reader) {
                // Cancel without waiting for a misbehaving remote stream.
                void reader.cancel().catch(() => {});
                reader.releaseLock();
            }
            clearTimeout(timer);
            if (signal) signal.removeEventListener('abort', abort);
        }
    }
}
