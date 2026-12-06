'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { verifyPreparedSources } = require('./verify-native-sources.cjs');

const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

function fixture(t) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'physics-receipt-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const solver = path.join(root, 'solver');
    fs.mkdirSync(path.join(solver, 'src'), { recursive: true });
    const contents = { 'CMakeLists.txt': 'project(test)\n', 'src/body.c': 'int body;\n' };
    for (const [name, content] of Object.entries(contents)) {
        fs.writeFileSync(path.join(solver, name), content);
    }
    const files = Object.entries(contents).map(([name, content]) => ({
        path: name, bytes: Buffer.byteLength(content), sha256: sha256(content),
    }));
    const digest = sha256(JSON.stringify(files));
    const entry = { id: 'solver', commit: 'commit', tree: 'tree', paths: ['CMakeLists.txt', 'src'], fileCount: files.length, sourceInventorySha256: digest };
    const lock = { version: 1, solvers: [entry] };
    const receipt = { version: 1, status: 'physics-core-source-prepared', solvers: [{
        id: entry.id, commit: entry.commit, tree: entry.tree, files, sourceInventorySha256: digest,
    }] };
    const receiptPath = path.join(root, 'source-receipt.json');
    const writeReceipt = () => fs.writeFileSync(receiptPath, JSON.stringify(receipt));
    writeReceipt();
    return { root, solver, lock, receipt, writeReceipt };
}

test('accepts exact bytes and receipt', t => {
    const { root, lock } = fixture(t);
    const result = verifyPreparedSources(root, lock);
    assert.equal(result.status, 'physics-core-source-verified');
    assert.equal(result.solvers[0].fileCount, 2);
});

test('rejects source tampering even with a forged matching receipt', t => {
    const { root, solver, lock, receipt, writeReceipt } = fixture(t);
    const changed = 'int evil;\n';
    fs.writeFileSync(path.join(solver, 'src/body.c'), changed);
    receipt.solvers[0].files[1].sha256 = sha256(changed);
    receipt.solvers[0].sourceInventorySha256 = sha256(JSON.stringify(receipt.solvers[0].files));
    writeReceipt();
    assert.throws(() => verifyPreparedSources(root, lock), /Pinned source inventory mismatch/);
});

test('rejects deleted or injected files', t => {
    const { root, solver, lock } = fixture(t);
    const body = path.join(solver, 'src/body.c');
    fs.unlinkSync(body);
    assert.throws(() => verifyPreparedSources(root, lock), /Unexpected directory contents|Source file count mismatch/);
    fs.writeFileSync(body, 'int body;\n');
    fs.writeFileSync(path.join(solver, 'src/injected.c'), 'injected');
    assert.throws(() => verifyPreparedSources(root, lock), /Unexpected extra source file/);
});

test('rejects receipt-only tampering and unexpected root content', t => {
    const { root, lock, receipt, writeReceipt } = fixture(t);
    receipt.solvers[0].commit = 'other';
    writeReceipt();
    assert.throws(() => verifyPreparedSources(root, lock), /Source receipt mismatch/);
    fs.writeFileSync(path.join(root, 'extra'), '');
    assert.throws(() => verifyPreparedSources(root, lock), /Unexpected prepared root contents/);
});

test('rejects a linked source directory even when bytes are identical', t => {
    const { root, solver, lock } = fixture(t);
    const external = fs.mkdtempSync(path.join(os.tmpdir(), 'physics-link-'));
    t.after(() => fs.rmSync(external, { recursive: true, force: true }));
    fs.renameSync(path.join(solver, 'src'), path.join(external, 'src'));
    fs.symlinkSync(path.join(external, 'src'), path.join(solver, 'src'), process.platform === 'win32' ? 'junction' : 'dir');
    assert.throws(() => verifyPreparedSources(root, lock), /Symbolic link/);
});
