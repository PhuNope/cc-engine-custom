/** Explicit same-origin development preview transport, not a production
 * telemetry service. The trusted preview host provisions the session and
 * bearer out of band. Never discover or persist credentials in game assets. */
import { encodePhysics2DDebugPacket } from './physics-debug-wire';
import type { Physics2DDebugLineFrame } from './physics-debug-lines';

export const PHYSICS_DEBUG_BROWSER_PATH = '/__cocos_debug/physics-2d/v1/frame';
const REQUEST_TIMEOUT_MS = 2000;

export interface Physics2DBrowserDebugOptions {
    /** Exact browser page origin, supplied by the trusted preview host. */
    readonly pageOrigin: string;
    readonly session: string;
    readonly tokenHex: string;
}

function previewEndpoint (origin: string): string {
    // Canonical IPv4 loopback origin with an explicit non-default port only.
    // No caller-controlled path, host aliases, query, fragment or userinfo.
    if (typeof origin !== 'string' || !/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(origin)) {
        throw new Error('Invalid physics debug preview origin');
    }
    const url = new URL(origin);
    if (url.origin !== origin || !url.port) throw new Error('Invalid physics debug preview origin');
    return origin + PHYSICS_DEBUG_BROWSER_PATH;
}

/** Implements the sampler's frame-sender port. One in-flight request,
 * no retry, no queue, no automatic bootstrap or frame scheduling.
 * A 204 acknowledges receiver admission; uncertain delivery is terminal.
 * fetchImpl must be a trusted browser fetch adapter that honors AbortSignal. */
export class Physics2DBrowserDebugPeer {
    private readonly _endpoint: string;
    private readonly _session: string;
    private _authorization: string;
    private _sequence = 0;
    private _active: AbortController | undefined;
    private _closed = false;

    constructor (options: Physics2DBrowserDebugOptions, private readonly _fetch: typeof fetch) {
        this._endpoint = previewEndpoint(options.pageOrigin);
        if (typeof options.session !== 'string' || options.session.length !== 32
            || !/^[0-9a-f]{32}$/.test(options.session)) {
            throw new Error('Invalid physics debug session');
        }
        if (typeof options.tokenHex !== 'string' || options.tokenHex.length !== 64
            || !/^[0-9a-f]{64}$/.test(options.tokenHex) || /^0+$/.test(options.tokenHex)) {
            throw new Error('Invalid physics debug transport token');
        }
        if (typeof _fetch !== 'function') throw new Error('Physics debug fetch adapter required');
        this._session = options.session;
        this._authorization = 'Bearer ' + options.tokenHex;
    }

    public async send (frame: Physics2DDebugLineFrame): Promise<number> {
        if (this._closed) throw new Error('Physics debug browser peer closed');
        if (this._active) throw new Error('Physics debug browser request already in flight');
        if (this._sequence === 0xffffffff) {
            this.close();
            throw new Error('Physics debug sequence exhausted');
        }
        const next = this._sequence + 1;
        // Invalid local geometry does not consume a sequence or send bytes.
        const body = encodePhysics2DDebugPacket(this._session, next, frame);
        const controller = new AbortController();
        this._active = controller;
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        try {
            const fetchImpl = this._fetch;
            const response = await fetchImpl(this._endpoint, {
                method: 'POST', mode: 'same-origin', credentials: 'omit',
                redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
                headers: { 'Content-Type': 'application/json', Authorization: this._authorization },
                body, signal: controller.signal,
            });
            if (this._closed || controller.signal.aborted || response.status !== 204
                || response.redirected || (response.url && response.url !== this._endpoint)) {
                throw new Error('Invalid physics debug acknowledgement');
            }
            this._sequence = next;
            return next;
        } catch {
            // Do not echo a URL, response body, underlying error or secret.
            // Delivery may be ambiguous: this peer can never retry a packet.
            this.close();
            throw new Error('Physics debug browser request failed');
        } finally {
            clearTimeout(timer);
            controller.abort();
            this._active = undefined;
        }
    }

    public close (): void {
        this._closed = true;
        this._authorization = '';
        this._active?.abort();
    }
}
