'use strict';

// Verify on-disk bytes against an inventory digest pinned independently of
// the generated receipt. Never execute upstream CMake code before this gate.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const pinnedLock = require('../../native-extension/physics/upstream-lock.json');

const MAX_BYTES = 64 * 1024 * 1024;
const MAX_RECEIPT_BYTES = 1024 * 1024;
const MAX_DEPTH = 16;

function sha256(bytes) {
    return crypto.createHash('sha256').update(bytes).digest('hex');
}

function directory(file) {
    const stat = fs.lstatSync(file);
    assert.ok(stat.isDirectory() && !stat.isSymbolicLink(), 'Expected real directory: ' + file);
}

function regularFile(file, limit) {
    const stat = fs.lstatSync(file);
    assert.ok(stat.isFile() && !stat.isSymbolicLink(), 'Expected regular file: ' + file);
    assert.ok(stat.size <= limit, 'Source byte limit exceeded: ' + file);
    const bytes = fs.readFileSync(file);
    assert.equal(bytes.length, stat.size, 'File changed while reading: ' + file);
    return bytes;
}

function collectInventory(root, entry) {
    directory(root);
    const inventory = [];
    let remaining = MAX_BYTES;
    function visit(relative, depth) {
        assert.ok(depth <= MAX_DEPTH, 'Source directory depth exceeded');
        const names = fs.readdirSync(path.join(root, relative));
        assert.ok(names.length > 0 && names.length <= entry.fileCount, 'Unexpected directory contents: ' + relative);
        for (const name of names) {
            assert.match(name, /^[A-Za-z0-9_.-]+$/, 'Unsafe source path segment');
            assert.ok(name !== '.' && name !== '..', 'Unsafe source path segment');
            const rel = relative ? relative + '/' + name : name;
            assert.ok(entry.paths.some(p => rel === p || rel.startsWith(p + '/')), 'Unexpected source path: ' + rel);
            const file = path.join(root, rel);
            const stat = fs.lstatSync(file);
            assert.ok(!stat.isSymbolicLink(), 'Symbolic link in prepared source: ' + rel);
            if (stat.isDirectory()) {
                visit(rel, depth + 1);
            } else {
                assert.ok(inventory.length < entry.fileCount, 'Unexpected extra source file: ' + rel);
                const bytes = regularFile(file, remaining);
                remaining -= bytes.length;
                inventory.push({ path: rel, bytes: bytes.length, sha256: sha256(bytes) });
            }
        }
    }
    visit('', 0);
    inventory.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
    assert.equal(inventory.length, entry.fileCount, 'Source file count mismatch: ' + entry.id);
    const digest = sha256(Buffer.from(JSON.stringify(inventory)));
    assert.equal(digest, entry.sourceInventorySha256, 'Pinned source inventory mismatch: ' + entry.id);
    return { id: entry.id, commit: entry.commit, tree: entry.tree, files: inventory, sourceInventorySha256: digest };
}

// The optional lock argument is for isolated unit fixtures only. The CLI and
// CMake entry point always use the repository's checked-in pinned lock.
function verifyPreparedSources(output, lock = pinnedLock) {
    const root = path.resolve(output);
    directory(root);
    assert.equal(lock.version, 1, 'Unsupported source lock version');
    const expectedNames = ['source-receipt.json', ...lock.solvers.map(entry => entry.id)].sort();
    assert.deepEqual(fs.readdirSync(root).sort(), expectedNames, 'Unexpected prepared root contents');
    const receipt = JSON.parse(regularFile(path.join(root, 'source-receipt.json'), MAX_RECEIPT_BYTES).toString('utf8'));
    const solvers = lock.solvers.map(entry => collectInventory(path.join(root, entry.id), entry));
    assert.deepEqual(receipt, { version: 1, status: 'physics-core-source-prepared', solvers }, 'Source receipt mismatch');
    return { status: 'physics-core-source-verified', solvers: solvers.map(({ id, sourceInventorySha256, files }) => ({ id, sourceInventorySha256, fileCount: files.length })) };
}

if (require.main === module) {
    try {
        assert.equal(process.argv.length, 3, 'Usage: verify-native-sources <prepared-output-dir>');
        console.log(JSON.stringify(verifyPreparedSources(process.argv[2])));
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}
module.exports = { verifyPreparedSources };
