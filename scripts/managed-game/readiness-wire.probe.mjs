// Explicit test-only interoperability peer. No browser, host readiness,
// lifecycle permission, project data, logging or production CLI integration.
import { encodeReadyResponse } from './readiness-wire.mjs';

async function run() {
    const frame = Buffer.alloc(172);
    let length = 0;
    for await (const chunk of process.stdin) {
        if (chunk.length > frame.length - length) throw new Error('Invalid challenge length');
        chunk.copy(frame, length);
        length += chunk.length;
    }
    if (length !== frame.length) throw new Error('Invalid challenge length');
    const reply = encodeReadyResponse(frame);
    await new Promise((resolve, reject) => {
        process.stdout.write(reply, error => error ? reject(error) : resolve());
    });
}

try {
    await run();
} catch {
    // No challenge material or stack traces on either output channel.
    process.exitCode = 1;
}
