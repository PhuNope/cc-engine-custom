import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { artifactIdentity } from './artifact-identity.mjs';
const hash = input => createHash('sha256').update(input).digest('hex');
const fixture = () => new Map(['/scene.json', '/index.html', '/game-entry.mjs', '/config.json']
    .map(path => [path, Buffer.from('x')]));
test('receipt identity matches exact compact Rust field order and sorted inventory', () => {
    const h = hash('x');
    const row = path => '{"path":"' + path + '","bytes":1,"sha256":"' + h + '"}';
    const receipt = '{"version":1,"kind":"managed-game-runtime","files":['
        + ['config.json','game-entry.mjs','index.html','scene.json'].map(row).join(',') + ']}';
    const assets = fixture();
    assert.deepEqual(artifactIdentity(assets), { receiptSha256: hash(receipt), sceneSha256: h });
    const original = artifactIdentity(assets);
    assets.set('/index.html', Buffer.from('y'));
    assert.notEqual(artifactIdentity(assets).receiptSha256, original.receiptSha256);
    assert.equal(artifactIdentity(assets).sceneSha256, original.sceneSha256);
});
test('receipt identity rejects missing required, nonportable and receipt entries', () => {
    const missing = fixture(); missing.delete('/scene.json');
    assert.throws(() => artifactIdentity(missing));
    for (const path of ['/game-receipt.json','/../x','/engine/A.js','/con.txt','/engine//x']) {
        const assets = fixture(); assets.set(path, Buffer.from('x'));
        assert.throws(() => artifactIdentity(assets));
    }
});
