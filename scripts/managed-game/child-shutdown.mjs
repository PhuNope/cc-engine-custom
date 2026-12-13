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

export async function stopChromiumChild(child, exited, pipe, timeoutMs = 2000) {
    try {
        if (pipe && !pipe.closed) {
            try { await pipe.command('Browser.close', {}, undefined, 500); } catch {}
        }
    } finally {
        pipe?.close();
    }
    if (await waitForExit(exited, timeoutMs)) return 'graceful';
    for (const signal of ['SIGTERM', 'SIGKILL']) {
        if (child.exitCode === null && child.signalCode === null) child.kill(signal);
        if (await waitForExit(exited, timeoutMs)) return signal;
    }
    throw new Error('Chromium direct child did not exit after SIGTERM and SIGKILL');
}
