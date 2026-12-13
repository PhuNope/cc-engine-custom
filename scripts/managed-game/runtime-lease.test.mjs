import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rename, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RuntimeLease, LEASE_WINDOW_MS } from './runtime-lease.mjs';

async function fixture(run) {
    const root = await mkdtemp(join(tmpdir(), 'cocos-lease-test-'));
    const path = join(root, 'lease');
    const pulse = async value => {
        await writeFile(join(root, 'next'), value, { flag: 'wx' });
        await rename(join(root, 'next'), path);
    };
    try { await run(path, pulse); } finally { await rm(root, { recursive: true, force: true }); }
}
test('fresh increasing pulses renew monotonic lease, unchanged pulses do not', async () => fixture(async (path, pulse) => {
    const lease = new RuntimeLease(0);
    await lease.check(path, 10);
    await pulse('1'); await lease.check(path, 100);
    await pulse('2'); await lease.check(path, 4900);
    await lease.check(path, 9800);
    await assert.rejects(lease.check(path, 4900 + LEASE_WINDOW_MS), /expired/);
}));
test('expired, missing after first pulse, malformed and regressing lease fail closed', async () => fixture(async (path, pulse) => {
    await assert.rejects(new RuntimeLease(0).check(path, LEASE_WINDOW_MS), /expired/);
    const lease = new RuntimeLease(0);
    await pulse('3'); await lease.check(path, 1);
    await pulse('2'); await assert.rejects(lease.check(path, 2), /sequence/);
    await pulse('03'); await assert.rejects(lease.check(path, 3), /pulse/);
    await pulse('9007199254740992'); await assert.rejects(lease.check(path, 4), /sequence/);
    await unlink(path); await assert.rejects(lease.check(path, 5));
}));
