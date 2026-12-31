import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { planWebProfile, verifyProfilePhysicsPackage, inspectManagedWebExport } from './web-profile.mjs';
import { CAMERA_PROFILE } from '../managed-game/stage.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const camera = await readFile(new URL('../managed-game/fixtures/camera.scene.json', import.meta.url));
const upstream = JSON.parse(await readFile(new URL('../../native-extension/physics/upstream-lock.json', import.meta.url)));
const cc = JSON.parse(await readFile(new URL('../../cc.config.json', import.meta.url)));
const request = (profile, features = {}, backend = null) => ({
    version: 1, profile, features: { version: 1, target: 'web-webgl2', ...features }, physics2dBackend: backend,
});
const box2d = () => request('webassembly', { enable: ['physics-2d'] }, 'box2d-v3');

test('JS and WASM choices are explicit deterministic candidates with unchanged upstream mode', () => {
    const a = planWebProfile(request('javascript', { enable: ['ui', 'audio', 'ui'] }));
    const b = planWebProfile(request('javascript', { enable: ['audio', 'ui'] }));
    assert.deepEqual(a, b);
    const wasm = planWebProfile(request('webassembly', { enable: ['audio', 'ui'] }));
    assert.notEqual(a.fingerprint, wasm.fingerprint);
    assert.deepEqual(a.features, wasm.features);
    assert.equal(a.nativeCodeBundleModeCandidate, 0);
    assert.equal(wasm.nativeCodeBundleModeCandidate, 1);
    assert.equal(a.core, 'javascript-esm');
    assert.equal(wasm.core, 'javascript-esm');
    assert.equal(cc.constants.NATIVE_CODE_BUNDLE_MODE.value, 2);
    assert.deepEqual(wasm.implementations, []);
    assert.equal(wasm.buildQualified, false);
    assert.equal(a.buildQualified, false);
});

test('explicit Box2D-v3 closure selects only WASM scalar ABI, never unrelated JS fallback', () => {
    const plan = planWebProfile(box2d());
    assert.deepEqual(plan.requirements, ['webassembly']);
    assert.deepEqual(plan.implementations, [{
        module: 'physics-2d', implementation: 'box2d-v3', format: 'wasm',
        abiVersion: 1, artifactTarget: 'wasm32-scalar-single-thread',
        solverVersion: '3.2.0', needsPackageEvidence: true,
    }]);
    assert.throws(() => planWebProfile(request('javascript', { enable: ['physics-2d'] }, 'box2d-v3')), /no qualified JavaScript/);
    assert.throws(() => planWebProfile(request('webassembly', { preserve: ['physics-debug-2d'] })), /explicit supported backend/);
    assert.throws(() => planWebProfile(request('webassembly', {}, 'box2d-v3')), /without Physics 2D/);
    assert.throws(() => planWebProfile(request('webassembly', { enable: ['physics-3d'] })), /Physics 3D.*not qualified/);
    assert.throws(() => planWebProfile(request('webassembly', { enable: ['physics-2d'], disable: ['physics-2d'] }, 'box2d-v3')), /Disabled required/);
    for (const p of ['dual', 'auto', 'JavaScript']) assert.throws(() => planWebProfile(request(p)), /Unsupported|unsupported/);
    for (const t of ['android-vulkan', 'windows-vulkan']) {
        assert.throws(() => planWebProfile(request('javascript', { target: t })), /Unsupported|unsupported/);
    }
});

// Exact binary fixture with one function f() -> 42. It is deliberately not a
// solver: this gate tests manifest identity and artifact verification only.
const fixtureWasm = Buffer.from([0,97,115,109,1,0,0,0,1,5,1,96,0,1,127,3,2,1,0,7,5,1,1,102,0,0,10,6,1,4,0,65,42,11]);
async function physicsFixture(t) {
    const root = await mkdtemp(join(tmpdir(), 'wr-profile-package-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const files = new Map([
        ['cocos-box2d-wasm-host.mjs', Buffer.from('export default () => { throw Error("not a solver fixture") };')],
        ['cocos-box2d-wasm-host.wasm', fixtureWasm], ['LICENSE.box2d', Buffer.from('metadata test fixture only')],
    ]);
    for (const [path, bytes] of files) await writeFile(join(root, path), bytes);
    const solver = upstream.solvers.find(s => s.id === 'box2d');
    const manifest = {
        version: 1, backend: 'box2d-v3', solverVersion: '3.2.0', abiVersion: 1,
        target: 'wasm32-scalar-single-thread', toolchain: 'emscripten-4.0.10',
        sourceCommit: solver.commit, sourceInventorySha256: solver.sourceInventorySha256,
        initialMemoryBytes: 16777216, maximumMemoryBytes: 268435456,
        files: [...files].map(([path, bytes]) => ({ path, bytes: bytes.length, sha256: sha(bytes) })),
    };
    const raw = Buffer.from(JSON.stringify(manifest));
    await writeFile(join(root, 'manifest.json'), raw);
    return { root, manifest, raw, expected: sha(raw) };
}

test('standalone package evidence verifies exact bytes and pinned metadata, never proves solve or integration', async t => {
    const { root, expected, manifest } = await physicsFixture(t);
    const report = verifyProfilePhysicsPackage(box2d(), root, expected);
    assert.equal(report.integrated, false);
    assert.equal(report.buildQualified, false);
    assert.equal(report.manifestSha256, expected);
    assert.deepEqual(report.files, manifest.files);
    assert.equal(report.totalBytes, manifest.files.reduce((sum, f) => sum + f.bytes, 0));
    assert.throws(() => verifyProfilePhysicsPackage(box2d(), root, ''), /Trusted SHA/);
    assert.throws(() => verifyProfilePhysicsPackage(box2d(), root, '0'.repeat(64)), /manifest integrity/);
    assert.throws(() => verifyProfilePhysicsPackage(request('javascript'), root, expected), /No native Box2D/);
    await writeFile(join(root, 'cocos-box2d-wasm-host.wasm'), Buffer.from('bad'));
    assert.throws(() => verifyProfilePhysicsPackage(box2d(), root, expected), /inventory or metadata mismatch/);
    await writeFile(join(root, 'cocos-box2d-wasm-host.wasm'), fixtureWasm);
    const changed = Buffer.from(JSON.stringify({ ...manifest, abiVersion: 2 }));
    await writeFile(join(root, 'manifest.json'), changed);
    assert.throws(() => verifyProfilePhysicsPackage(box2d(), root, sha(changed)), /inventory or metadata mismatch/);
});

async function exportFixture(t, extras = {}) {
    const root = await mkdtemp(join(tmpdir(), 'wr-gd15-inventory-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const files = {
        'config.json': JSON.stringify({ version: 1, profile: CAMERA_PROFILE, entry: '/engine/cc.js', design: { width: 640, height: 480 } }),
        'engine/cc.js': 'export const stageFixture = true;',
        'export-server.mjs': 'const mime = "application/wasm";',
        'game-entry.mjs': 'import "/engine/cc.js";',
        'scene.json': camera, 'index.html': '<script type="module" src="/game-entry.mjs"></script>',
        'resource-manifest.json': '{}', 'run-web.cmd': '@echo off', ...extras,
    };
    const records = [];
    for (const path of Object.keys(files).sort()) {
        const bytes = Buffer.from(files[path]), file = join(root, path);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, bytes);
        records.push({ path, bytes: bytes.length, sha256: sha(bytes) });
    }
    const raw = Buffer.from(JSON.stringify({ version: 1, target: 'webgl2', files: records,
        total_bytes: records.reduce((sum, f) => sum + f.bytes, 0) }));
    await writeFile(join(root, 'export-receipt.json'), raw);
    return { root, expected: sha(raw), raw, files, records };
}

test('GD15 exact sealed export inventory and real Camera scene, no native-free graph qualification', async t => {
    const { root, expected, records } = await exportFixture(t);
    const r = await inspectManagedWebExport(request('javascript', { enable: ['render-core'] }), root, expected);
    assert.equal(r.status, 'no-wasm-artifact-indicator-observed');
    assert.equal(r.buildQualified, false);
    assert.equal(r.featureClosureMatched, false);
    assert.equal(r.exactInventory, true);
    assert.equal(r.receiptSha256, expected);
    assert.equal(r.sizes.wasm, 0);
    assert.equal(Object.values(r.sizes).reduce((a, b) => a + b), records.reduce((sum, f) => sum + f.bytes, 0));
    const wasm = await inspectManagedWebExport(request('webassembly'), root, expected);
    assert.notEqual(wasm.fingerprint, r.fingerprint);
    assert.equal(wasm.nativeModuleIntegrated, false);
    await assert.rejects(inspectManagedWebExport(box2d(), root, expected), /cannot evidence/);
    await assert.rejects(inspectManagedWebExport(request('javascript', { target: 'web-webgpu' }), root, expected), /cannot evidence/);
    await assert.rejects(inspectManagedWebExport(request('javascript'), root, '0'.repeat(64)), /changed since publication/);
    await writeFile(join(root, 'game-entry.mjs'), 'tampered');
    await assert.rejects(inspectManagedWebExport(request('javascript'), root, expected), /Artifact receipt|artifact/);
});

test('actual pinned upstream preview WASM is detected even with disguised extension; direct hints stay blockers', async t => {
    const upstreamPreview = await readFile(new URL('../../bin/native-preview/assets/box2d.release.wasm-FOUq4jPK.wasm', import.meta.url));
    assert.ok(WebAssembly.validate(upstreamPreview));
    const { root, expected } = await exportFixture(t, {
        'resources/hidden.bin': upstreamPreview, 'invalid.wasm': 'not wasm',
        'player-loader.mjs': 'export const supported = typeof WebAssembly !== "undefined";',
        'fallback.asm.js': 'export const fallback = true;',
    });
    const js = await inspectManagedWebExport(request('javascript'), root, expected);
    assert.equal(js.status, 'candidate-artifact-conflict');
    assert.deepEqual(js.blockers, [
        { path: 'invalid.wasm', kind: 'invalid-wasm-artifact' },
        { path: 'player-loader.mjs', kind: 'wasm-loader-indicator' },
        { path: 'resources/hidden.bin', kind: 'unbound-wasm-binary' },
    ]);
    assert.equal(js.sizes.wasm, upstreamPreview.length + 8);
    const wasm = await inspectManagedWebExport(request('webassembly'), root, expected);
    assert.ok(wasm.blockers.some(b => b.path === 'fallback.asm.js' && b.kind === 'unbound-asmjs-fallback'));
    assert.equal(wasm.buildQualified, false);
});

test('CLI read-only machine output and nonzero conflict code', async t => {
    const { root, expected, raw } = await exportFixture(t, { 'hidden.bin': fixtureWasm });
    const req = join(dirname(root), `wr-${root.split(/[\\/]/).at(-1)}.json`);
    t.after(() => rm(req, { force: true }));
    await writeFile(req, JSON.stringify(request('javascript')));
    const cli = fileURLToPath(new URL('./web-profile-cli.mjs', import.meta.url));
    const run = (...args) => execFileSync(process.execPath, [cli, ...args], { encoding: 'utf8', stdio: ['ignore','pipe','pipe'] });
    const result = JSON.parse(run('plan', req));
    assert.equal(result.profile, 'javascript');
    assert.throws(() => run('inspect-export', req, root, expected), e => e.status === 2 &&
        JSON.parse(e.stdout).status === 'candidate-artifact-conflict');
    assert.deepEqual(await readFile(join(root, 'export-receipt.json')), raw);
    assert.throws(() => run('inspect-export', req, root), /Usage/);
    assert.throws(() => run('plan', root), e => e.status === 1 && /Invalid file type or byte budget/.test(e.stderr));
    await writeFile(req, Buffer.alloc(64 * 1024 + 1, 65));
    assert.throws(() => run('plan', req), e => e.status === 1 && /Invalid file type or byte budget/.test(e.stderr));
});
