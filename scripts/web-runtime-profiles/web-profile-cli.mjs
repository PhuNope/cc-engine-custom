// Explicit host command, read-only request and artifact inspection.
import { lstat, open } from 'node:fs/promises';
import { planWebProfile, verifyProfilePhysicsPackage, inspectManagedWebExport } from './web-profile.mjs';

async function readRequest(path) {
    const st = await lstat(path);
    if (!st.isFile() || st.size < 1 || st.size > 64 * 1024) throw Error('Invalid profile request file');
    const f = await open(path, 'r');
    try {
        const opened = await f.stat();
        if (!opened.isFile() || opened.size !== st.size || opened.dev !== st.dev || opened.ino !== st.ino) {
            throw Error('Changed profile request');
        }
        const buffer = Buffer.alloc(st.size + 1);
        let offset = 0;
        while (offset < buffer.length) {
            const { bytesRead } = await f.read(buffer, offset, buffer.length - offset, null);
            if (!bytesRead) break;
            offset += bytesRead;
        }
        const after = await f.stat();
        if (offset !== st.size || after.size !== st.size || after.mtimeMs !== st.mtimeMs || after.ctimeMs !== st.ctimeMs) {
            throw Error('Changed profile request');
        }
        return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, offset)));
    } finally { await f.close(); }
}

try {
    const [mode, file, root, expected, ...extra] = process.argv.slice(2);
    if (!file || extra.length || !(['plan', 'verify-physics', 'inspect-export'].includes(mode)) ||
        (mode === 'plan' ? root !== undefined || expected !== undefined : !root || !expected)) {
        throw Error('Usage: web-profile-cli.mjs plan <request.json> | verify-physics <request.json> <package-dir> <trusted-manifest-sha256> | inspect-export <request.json> <export-dir> <trusted-receipt-sha256>');
    }
    const request = await readRequest(file);
    const result = mode === 'plan' ? planWebProfile(request) : mode === 'verify-physics' ?
        verifyProfilePhysicsPackage(request, root, expected) : await inspectManagedWebExport(request, root, expected);
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    // Conflict reports remain machine readable while the CLI fails closed.
    if (result.status === 'candidate-artifact-conflict') process.exitCode = 2;
} catch (error) {
    console.error('Web runtime profile failed: ' + error.message);
    process.exitCode = 1;
}
