// Fixed-token failure evidence, never a readiness or cleanup receipt.
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const PHASES = Object.freeze(['stage','authored-snapshot','chromium-launch','create-target','navigate',
    'await-scene','director-oracle','render-submission-oracle','live-qualification','live-debug','live-probe','live-lease','live-input','live-stream','stop-input-release','stop-pause-evaluate','stop-pause-state','stop-pause-probe','stop-paused-frame','stop-paused-scene','host-preflight','unknown']);
export const PIPES = Object.freeze(['none','input-error','output-error','input-close','output-close','output-eof',
    'invalid-chunk','message-budget','invalid-json','invalid-message','reply-mismatch','command-deadline',
    'write-error','explicit-close','unknown']);
export const CHILDREN = Object.freeze(['not-started','live','exit-zero','exit-nonzero','signal','unknown']);
function token(value, allowed) { return allowed.includes(value) ? value : 'unknown'; }

export function encodeQualificationFailure({ phase, pipe, child, cleanup }) {
    // Exactly four allowlisted tokens; never serialize arbitrary error
    // messages, paths, URLs, argv, stack, PID, or private frame bytes.
    return ['v1', token(phase, PHASES), token(pipe, PIPES), token(child, CHILDREN),
        cleanup === true ? 'cleanup-failed' : cleanup === false ? 'cleanup-not-failed' : 'cleanup-unknown'].join(' ') + '\n';
}

export async function recordQualificationFailure(control, state) {
    // Keep the first failure. A diagnostic write error must never replace it.
    try {
        await writeFile(join(control, 'qualification-failure.txt'), encodeQualificationFailure(state), { flag: 'wx' });
    } catch {}
}
