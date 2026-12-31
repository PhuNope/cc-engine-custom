// Explicit host command, read-only request and artifact inspection.
import { realpath } from 'node:fs/promises';
import { readBounded } from '../feature-clipping/bounded-input.mjs';
import { planWebProfile, verifyProfilePhysicsPackage, inspectManagedWebExport } from './web-profile.mjs';

async function readRequest(path) {
    // Same Windows by-name/handle volume serial distinction as FC1a.
    // Shared bounded reader retains regular-file, canonical path, exact
    // nanosecond metadata, same-domain volume and reopened witness checks.
    const canonical = await realpath(path);
    const bytes = await readBounded(path, 64 * 1024, canonical);
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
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
