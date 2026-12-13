// Reconstruct the Rust v1 receipt from the exact detached asset snapshot.
// No disk I/O, signatures or executable attestation in this module.
import { createHash } from 'node:crypto';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
function portable(path) {
    return path.length <= 240 && path.split('/').every(name =>
        /^[a-z0-9_-][a-z0-9_.-]*$/.test(name) && !name.endsWith('.')
        && !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/.test(name));
}

export function artifactIdentity(assets) {
    if (!(assets instanceof Map) || assets.size > 4096 || assets.has('/game-receipt.json')) {
        throw new Error('Invalid game artifact inventory');
    }
    for (const path of ['/index.html', '/game-entry.mjs', '/scene.json', '/config.json']) {
        if (!Buffer.isBuffer(assets.get(path)) || !assets.get(path).length) {
            throw new Error('Missing required game artifact');
        }
    }
    let total = 0;
    const files = [];
    for (const key of [...assets.keys()].sort()) {
        const bytes = assets.get(key);
        if (typeof key !== 'string' || !key.startsWith('/') || !portable(key.slice(1))
            || !Buffer.isBuffer(bytes) || bytes.length > 32 * 1024 * 1024) {
            throw new Error('Invalid game artifact entry');
        }
        total += bytes.length;
        if (total > 128 * 1024 * 1024) throw new Error('Game artifact budget exceeded');
        files.push({ path: key.slice(1), bytes: bytes.length, sha256: digest(bytes) });
    }
    // Property order and compact encoding match serde_json::to_vec(GameReceipt).
    const receipt = JSON.stringify({ version: 1, kind: 'managed-game-runtime', files });
    if (Buffer.byteLength(receipt) > 2 * 1024 * 1024) throw new Error('Game receipt budget exceeded');
    return { receiptSha256: digest(receipt), sceneSha256: digest(assets.get('/scene.json')) };
}
