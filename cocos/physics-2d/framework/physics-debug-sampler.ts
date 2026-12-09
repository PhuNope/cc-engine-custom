/** Opt-in backend-neutral sampling before capture/projection/serialization.
 * The host supplies a monotonic clock and invokes tick outside physics steps.
 * No timers, subscriptions, retries, queued captures or transport ownership. */
import type { Physics2DDebugSnapshot } from '../spec/physics2d-debug';
import { buildPhysics2DDebugLineFrame } from './physics-debug-lines';
import type { Physics2DDebugLineFrame } from './physics-debug-lines';
import { PHYSICS_DEBUG_WIRE_MAX_LINES } from './physics-debug-wire';

export interface Physics2DDebugCaptureSource {
    captureDebugSnapshot(maxPrimitives: number): Physics2DDebugSnapshot;
}

export interface Physics2DDebugFrameSender {
    send(frame: Physics2DDebugLineFrame): Promise<unknown>;
}

export interface Physics2DDebugSamplingOptions {
    readonly samplesPerSecond?: number;
    readonly maxPrimitives?: number;
    readonly maxLines?: number;
}

export type Physics2DDebugSamplingResult = 'sent' | 'throttled' | 'busy' | 'stopped';

function boundedInteger (value: number, max: number, name: string): number {
    if (!Number.isInteger(value) || value < 1 || value > max) {
        throw new Error('Invalid physics debug sampling ' + name);
    }
    return value;
}

/** One sampling attempt per interval and at most one in-flight send.
 * Failed attempts consume their interval; errors propagate to the host.
 * Long pauses do not cause catch-up bursts. Stop is permanent for this
 * instance and does not cancel an already-started transport write. */
export class Physics2DDebugSampler {
    private readonly _interval: number;
    private readonly _maxPrimitives: number;
    private readonly _maxLines: number;
    private _lastObserved = -1;
    private _lastAttempt = -1;
    private _busy = false;
    private _stopped = false;

    constructor (
        private readonly _source: Physics2DDebugCaptureSource,
        private readonly _sender: Physics2DDebugFrameSender,
        options: Physics2DDebugSamplingOptions = {},
    ) {
        this._interval = 1000 / boundedInteger(options.samplesPerSecond ?? 10, 30, 'rate');
        this._maxPrimitives = boundedInteger(options.maxPrimitives ?? 4096, 8192, 'primitive budget');
        this._maxLines = boundedInteger(options.maxLines ?? PHYSICS_DEBUG_WIRE_MAX_LINES,
            PHYSICS_DEBUG_WIRE_MAX_LINES, 'line budget');
    }

    public async tick (nowMs: number): Promise<Physics2DDebugSamplingResult> {
        if (this._stopped) return 'stopped';
        if (!Number.isFinite(nowMs) || nowMs < 0 || nowMs > Number.MAX_SAFE_INTEGER
            || nowMs < this._lastObserved) {
            throw new Error('Invalid monotonic physics debug sampling time');
        }
        this._lastObserved = nowMs;
        if (this._busy) return 'busy';
        if (this._lastAttempt >= 0 && nowMs - this._lastAttempt < this._interval) return 'throttled';

        // Reserve before any capture. Re-entrant calls cannot capture again.
        this._lastAttempt = nowMs;
        this._busy = true;
        try {
            const snapshot = this._source.captureDebugSnapshot(this._maxPrimitives);
            const frame = buildPhysics2DDebugLineFrame(snapshot, { maxLines: this._maxLines });
            if (this._stopped) return 'stopped';
            await this._sender.send(frame);
            return 'sent';
        } finally {
            this._busy = false;
        }
    }

    public stop (): void {
        this._stopped = true;
    }
}
