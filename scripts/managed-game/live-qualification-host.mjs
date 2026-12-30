// Private trusted host for Camera V2 and the authored Camera oracle.
// No generic game profile, production Play, browser input or UI integration.
import { isAbsolute, join, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { RuntimeLease, LeaseExpiredError, LEASE_EXPIRED_EXIT } from './runtime-lease.mjs';
import { lstat, readdir, realpath, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { EditorInput } from './editor-input.mjs';
import { EditorPacing } from './editor-pacing.mjs';
import { EditorStream } from './editor-stream.mjs';
import { EditorDebug } from './editor-debug.mjs';
import { qualifyBoot } from './boot-oracle.mjs';
import { encodeReadyResponse } from './readiness-wire.mjs';
import { writeReadyAndClose, writeWindowsReadyAndClose, isWindowsReadyPipeName } from './readiness-output.mjs';
import { recordQualificationFailure } from './qualification-failure.mjs';
import { publishShutdown } from './shutdown-evidence.mjs';

const HEX = /^[a-f0-9]{64}$/;
const FRAME_BYTES = 172;
class EmptyChallenge extends Error {}
class InjectedBrowserLost extends Error {}
function check(condition, message) { if (!condition) throw new Error(message); }
async function bounded(promise, ms, message) {
    let timer;
    try {
        return await Promise.race([promise, new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(message)), ms);
        })]);
    } finally { clearTimeout(timer); }
}
async function readChallenge() {
    const frame = Buffer.alloc(FRAME_BYTES);
    let size = 0;
    try {
        await bounded((async () => {
            for await (const chunk of process.stdin) {
                check(chunk.length <= frame.length - size, 'Challenge framing');
                chunk.copy(frame, size);
                size += chunk.length;
            }
        })(), 5000, 'Challenge deadline');
    } finally { process.stdin.destroy(); }
    if (size === 0) throw new EmptyChallenge('Empty challenge');
    check(size === FRAME_BYTES, 'Challenge framing');
    return frame;
}
async function stopRequested(path) {
    try {
        const info = await lstat(path);
        check(info.isFile() && info.size === 0, 'Invalid stop marker');
        return true;
    } catch (error) {
        if (error.code === 'ENOENT') return false;
        throw error;
    }
}
function contains(parent, child) {
    const rel = relative(parent, child);
    return rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep));
}
async function main() {
    const flags = process.argv.slice(6);
    const genericCamera = flags[0] === '--generic-camera';
    const cancellable = genericCamera && flags[1] === '--cancellable';
    const persistent = cancellable && flags[2] === '--persistent';
    const inputCI = flags[3] === '--editor-input-ci';
    const gameDebug=flags[3]==='--game-debug';
    const sceneCamera = flags[3] === '--scene-camera' || flags[3] === '--scene-camera-ci';
    const editorCI = inputCI || flags[3] === '--editor-camera-ci' || flags[3] === '--scene-camera-ci';
    const editor = editorCI || flags[3] === '--editor-camera' || sceneCamera || gameDebug;
    if (editor) {
        check(persistent && (process.platform === 'linux' || process.platform === 'win32'),
            'Editor Camera requires a contained persistent session');
        flags.splice(3, 1);
        check(process.platform === 'win32'
            ? flags.length === 5 && flags[3] === '--windows-readiness-pipe'
            : flags.length === 3, 'Invalid editor Camera options');
    }
    const crashProbe = persistent && flags[3] === '--crash-probe';
    const linuxScope = crashProbe && flags[4] === '--linux-scope';
    const windowsPipe = persistent && flags[3] === '--windows-readiness-pipe'
        && flags.length === 5 && process.platform === 'win32' && isWindowsReadyPipeName(flags[4]);
    check(flags.length === 0 || (genericCamera && flags.length === 1)
        || (cancellable && flags.length === 2) || (persistent && flags.length === 3) || (crashProbe && flags.length === 4) || (linuxScope && flags.length === 5) || windowsPipe,
        'Expected private assets/control paths and two artifact digests');
    const [assetsPath, controlPath, receiptSha256, sceneSha256] = process.argv.slice(2);
    check(isAbsolute(assetsPath) && isAbsolute(controlPath) && HEX.test(receiptSha256) && HEX.test(sceneSha256),
        'Invalid qualification host arguments');
    check((await lstat(assetsPath)).isDirectory() && (await lstat(controlPath)).isDirectory(),
        'Expected plain directories');
    const assets = await realpath(assetsPath), control = await realpath(controlPath);
    check(!contains(assets, control) && !contains(control, assets), 'Control directory must be outside assets');
    const stop = join(control, 'stop');
    const initial = await readdir(control);
    check(initial.length === 0 || (cancellable && initial.length === 1
        && initial[0] === 'stop' && await stopRequested(stop)), 'Expected private control directory');
    const earlyStop = async () => cancellable && await stopRequested(stop);
    let shutdownEvidence, crashBinding, failureState, pacing;
    const cleanup = await qualifyBoot(true, { assetsPath: assets, receiptSha256, sceneSha256, genericCamera }, async (checkLive, pauseAndConfirm, terminateOwnedBrowser, capture, transport, setPhase) => {
        if (await earlyStop()) return;
        check(!(await stopRequested(stop)), 'Stopped before readiness');
        await checkLive();
        if (await earlyStop()) return;
        // Nonsecret boot-qualified notification, never exposed by asset server.
        await writeFile(join(control, 'boot-qualified'), '', { flag: 'wx' });
        let challenge;
        try {
            challenge = await readChallenge();
        } catch (error) {
            // Only an explicit valid stop marker plus EOF without a
            // challenge can authorize early cancellation (not bad frames).
            if (error instanceof EmptyChallenge && await earlyStop()) return;
            throw error;
        }
        const response = encodeReadyResponse(challenge);
        check(challenge.subarray(44, 108).toString('ascii') === receiptSha256
            && challenge.subarray(108, 172).toString('ascii') === sceneSha256, 'Challenge artifact mismatch');
        if (await earlyStop()) return;
        check(!(await stopRequested(stop)), 'Stopped before readiness');
        const baseline = await checkLive();
        if (await earlyStop()) return;
        // One fixed-size write on the exclusively owned private pipe.
        // The parent must drain it; no hard OS write deadline is claimed.
        if (windowsPipe) await writeWindowsReadyAndClose(response, flags[4]);
        else writeReadyAndClose(response);
        // Keep the qualified game alive after exact private response EOF. No ready
        // response is equivalent to cleanup confirmation.
        const deadline = persistent ? Infinity : performance.now() + 20000;
        const lease = persistent ? new RuntimeLease() : null;
        const input = editor ? new EditorInput(control, challenge.readBigUInt64BE(4), transport,sceneCamera) : null;
        const stream = editor ? new EditorStream(control, challenge.readBigUInt64BE(4), baseline,sceneCamera) : null;
        const debug=gameDebug?new EditorDebug(control,challenge.readBigUInt64BE(4),transport):null;
        if (editor) pacing = new EditorPacing(control);
        let frames = baseline, progressAt = performance.now();
        while (performance.now() < deadline) {
            if (pacing) await pacing.wait();
            else await delay(100);
            setPhase('live-debug');
            if(debug)await debug.poll(earlyStop,()=>input.release());
            setPhase('live-probe');
            const current = await checkLive(gameDebug);
            if (persistent) {
                check(current >= frames, 'Director frame counter regressed');
                if (current > frames || debug?.paused) progressAt = performance.now();
                check(performance.now() - progressAt < 5000, 'Director stopped advancing');
            }
            frames = current;
            if (await stopRequested(stop)) {
                if (!cancellable) check(frames >= baseline + 3, 'No post-readiness frame progress');
                if (persistent) {
                    setPhase('stop-input-release');
                    // In the UI gate check the focus-loss releases before Stop cleanup.
                    if (inputCI) await transport.verify();
                    if (input) await input.release();
                    await pauseAndConfirm();
                    shutdownEvidence = { version: 1, kind: 'managed-game-paused-and-closed',
                        session: challenge.readBigUInt64BE(4).toString(),
                        receiptSha256, sceneSha256,
                        readinessSha256: createHash('sha256').update(response).digest('hex') };
                }
                return;
            }
            setPhase('live-lease');
            if (lease) await lease.check(join(control, 'lease'));
            if (stream) {
                setPhase('live-input');
                const received = await input.poll(earlyStop,!!debug?.paused);
                if (pacing.captureDue(received || input.held) && !await earlyStop()) {
                    setPhase('live-stream');
                    await stream.offer(sceneCamera&&received?await checkLive():current,capture,earlyStop,input.revision);
                }
            }
            if (crashProbe && frames >= baseline + 3 && await stopRequested(join(control, 'crash'))) {
                await terminateOwnedBrowser();
                // Publish only after observing the actual direct child exit.
                // This is not cleanup evidence or a successful shutdown ACK.
                await writeFile(join(control, 'crash-observed'), '', { flag: 'wx' });
                try { await checkLive(); }
                catch {
                    crashBinding = { session: challenge.readBigUInt64BE(4).toString(),
                        receiptSha256, sceneSha256,
                        readinessSha256: createHash('sha256').update(response).digest('hex') };
                    throw new InjectedBrowserLost('Injected browser termination revoked liveness');
                }
                throw new Error('Injected browser termination did not revoke liveness');
            }
        }
        throw new Error('Qualification host stop deadline');
    }, earlyStop, {
        linuxScope, editorCI, inputCI, sceneCamera,gameDebug,
        editorFrame: editor ? async (png, projection) => {
            if (projection) await writeFile(join(control,'editor-frame.projection.json'),JSON.stringify(projection),{flag:'wx'});
            await writeFile(join(control,'editor-frame.png'),png,{flag:'wx'});
        } : undefined,
        onFailure: state => { failureState = state; },
    }).finally(() => pacing?.close()).catch(async error => {
        // Private fixed-token evidence, written only on actual boot/host
        // failure, after all original cleanup attempts. Best effort only.
        await recordQualificationFailure(control, failureState ?? { phase: 'host-preflight' });
        if (linuxScope && error.cause instanceof InjectedBrowserLost && crashBinding
            && error.scopeCleanup?.directChildExited === true
            && error.scopeCleanup.subtreeEmpty === true && error.scopeCleanup.scopeRemoved === true) {
            // Separate cleanup evidence, NEVER a successful shutdown ACK.
            await writeFile(join(control, 'scope-cleanup-confirmed.json'), JSON.stringify({
                version: 1, kind: 'managed-game-linux-scope-cleaned-after-crash',
                ...crashBinding, ...error.scopeCleanup,
            }), { flag: 'wx' });
        }
        throw error;
    });
    if (shutdownEvidence) {
        // This is narrower than Engine resource destruction: verified pause,
        // stable frame count, clean direct Chromium exit without force, and
        // successful server/profile cleanup. Publish only after all succeed.
        await publishShutdown(control, shutdownEvidence, cleanup);
    }
}
try {
    await main();
} catch (error) {
    // qualifyBoot wraps the original failure as cause only when cleanup
    // completed. Aggregate cleanup failures never take the lease exit path.
    // No stack, raw pipe bytes or credential-bearing arguments in logs.
    if (error.cause instanceof LeaseExpiredError) {
        console.error('Managed game owner lease expired; host cleanup completed');
        process.exitCode = LEASE_EXPIRED_EXIT;
    } else {
        console.error('Managed game live qualification failed');
        process.exitCode = 1;
    }
}
