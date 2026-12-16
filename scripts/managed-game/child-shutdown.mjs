// Test harness only: bounded direct-child shutdown, not process-tree ownership.
async function waitForExit(exited, timeoutMs) {
    let timer;
    try {
        return await Promise.race([
            exited,
            new Promise(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); }),
        ]);
    } finally {
        clearTimeout(timer);
    }
}

export async function stopChromiumChild(child, exited, pipe, timeoutMs = 2000, {
    gracefulMs = process.platform === 'win32' ? timeoutMs * 2 : timeoutMs,
} = {}) {
    // Windows terminates the child forcibly for both fallback signals.
    // A caller-specific grace period does not change either escalation wait.
    const escalationMs = process.platform === 'win32' ? timeoutMs / 2 : timeoutMs;
    try {
        if (pipe && !pipe.closed) {
            try { await pipe.command('Browser.close', {}, undefined, 500); } catch {}
        }
        // Keep reading CDP until the child exits or its grace period ends.
        // A Browser.close reply by itself is not exit evidence.
        if (await waitForExit(exited, gracefulMs)) return 'graceful';
    } finally {
        pipe?.close();
    }
    for (const signal of ['SIGTERM', 'SIGKILL']) {
        if (child.exitCode === null && child.signalCode === null) child.kill(signal);
        if (await waitForExit(exited, escalationMs)) return signal;
    }
    throw new Error('Chromium direct child did not exit after SIGTERM and SIGKILL');
}
