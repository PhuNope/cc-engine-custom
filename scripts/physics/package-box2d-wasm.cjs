'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { verifyPreparedSources } = require('./verify-native-sources.cjs');
const lock = require('../../native-extension/physics/upstream-lock.json');

const names = ['cocos-box2d-wasm-host.mjs', 'cocos-box2d-wasm-host.wasm', 'LICENSE.box2d'];
const maxBytes = 32 * 1024 * 1024;
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
function readRegular(file) {
    const st = fs.lstatSync(file);
    assert.ok(st.isFile() && !st.isSymbolicLink() && st.size > 0 && st.size <= maxBytes, 'Invalid package file: ' + file);
    const bytes = fs.readFileSync(file);
    assert.equal(bytes.length, st.size, 'Package file changed while reading');
    return bytes;
}
function metadata(files) {
    const solver = lock.solvers.find(entry => entry.id === 'box2d');
    return {
        version: 1, backend: 'box2d-v3', solverVersion: '3.2.0', abiVersion: 1,
        target: 'wasm32-scalar-single-thread', toolchain: 'emscripten-4.0.10',
        sourceCommit: solver.commit, sourceInventorySha256: solver.sourceInventorySha256,
        initialMemoryBytes: 16777216, maximumMemoryBytes: 268435456,
        files: names.map(name => ({ path: name, bytes: files.get(name).length, sha256: sha256(files.get(name)) })),
    };
}
function validateWasm(bytes) {
    assert.ok(WebAssembly.validate(bytes), 'Invalid WASM binary');
    const module = new WebAssembly.Module(bytes);
    const exports = new Set(WebAssembly.Module.exports(module).filter(e => e.kind === 'function').map(e => e.name));
    // Emscripten may minify native exports; JS glue exposes the public ABI.
    assert.ok(exports.size > 0, 'Missing WASM functions');
}
function packageWasm(build, prepared, output) {
    verifyPreparedSources(prepared);
    const files = new Map([
        [names[0], readRegular(path.join(build, names[0]))],
        [names[1], readRegular(path.join(build, names[1]))],
        [names[2], readRegular(path.join(prepared, 'box2d', 'LICENSE'))],
    ]);
    validateWasm(files.get(names[1]));
    const manifest = Buffer.from(JSON.stringify(metadata(files), null, 2) + '\n');
    fs.mkdirSync(output);
    try {
        for (const [name, bytes] of files) fs.writeFileSync(path.join(output, name), bytes, { flag: 'wx' });
        fs.writeFileSync(path.join(output, 'manifest.json'), manifest, { flag: 'wx' });
        return sha256(manifest);
    } catch (error) {
        fs.rmSync(output, { recursive: true, force: true });
        throw error;
    }
}
// expectedDigest must come from trusted build output, not the package itself.
function verifyPackage(root, expectedDigest) {
    assert.match(expectedDigest, /^[0-9a-f]{64}$/, 'Trusted manifest SHA-256 required');
    assert.ok(fs.lstatSync(root).isDirectory(), 'Expected real package directory');
    assert.deepEqual(fs.readdirSync(root).sort(), [...names, 'manifest.json'].sort(), 'Unexpected package inventory');
    const raw = readRegular(path.join(root, 'manifest.json'));
    assert.equal(sha256(raw), expectedDigest, 'WASM manifest integrity mismatch');
    const manifest = JSON.parse(raw.toString('utf8'));
    const files = new Map(names.map(name => [name, readRegular(path.join(root, name))]));
    assert.deepEqual(manifest, metadata(files), 'WASM package inventory or metadata mismatch');
    validateWasm(files.get(names[1]));
    return { manifest, files };
}
if (require.main === module) {
    try {
        const args = process.argv.slice(2);
        assert.equal(args.length, 3, 'Usage: package-box2d-wasm <build-dir> <prepared-dir> <new-output-dir>');
        console.log(packageWasm(...args));
    } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { packageWasm, verifyPackage };
