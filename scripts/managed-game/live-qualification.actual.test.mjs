import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, createHash } from 'node:crypto';
import { mkdtemp, mkdir, lstat, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { stageGame, CAMERA_PROFILE } from './stage.mjs';
import { snapshot } from './boot-oracle.mjs';
import { artifactIdentity } from './artifact-identity.mjs';
import { LEASE_EXPIRED_EXIT } from './runtime-lease.mjs';
import { LinuxQualificationScope } from './linux-qualification-scope.mjs';

async function bounded(promise, ms) {
    let timer;
    try {
        return await Promise.race([promise, new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('Qualification child deadline')), ms);
        })]);
    } finally { clearTimeout(timer); }
}
function launch(assets, control, identity, genericCamera, cancellable = false, persistent = false, crashProbe = false, linuxScope = false, { scope, temporaryRoot } = {}) {
    const args = [fileURLToPath(new URL('./live-qualification-host.mjs', import.meta.url)),
        assets, control, identity.receiptSha256, identity.sceneSha256, ...(genericCamera ? ['--generic-camera'] : []), ...(cancellable ? ['--cancellable'] : []), ...(persistent ? ['--persistent'] : []), ...(crashProbe ? ['--crash-probe'] : []), ...(linuxScope ? ['--linux-scope'] : [])];
    const options = {
        stdio: ['pipe','pipe','pipe'],
        env: { ...process.env, NODE_OPTIONS: '', NODE_PATH: '',
            ...(temporaryRoot ? { TMPDIR: temporaryRoot } : {}) },
    };
    const owned = scope?.launch(process.execPath, args, options);
    const child = owned?.child ?? spawn(process.execPath, args, options);
    child.stdin.on('error', () => {});
    child.stderr.resume();
    let size = 0;
    const chunks = [];
    const response = new Promise((resolve, reject) => {
        child.stdout.on('data', bytes => {
            size += bytes.length;
            if (size <= 172) chunks.push(bytes);
        });
        child.stdout.once('end', () => resolve(size <= 172 ? Buffer.concat(chunks) : null));
        child.stdout.once('error', reject);
    });
    // Attach a handler immediately even if startup fails before response is awaited.
    response.catch(() => {});
    const exit = owned?.exit ?? new Promise(resolve => {
        child.once('exit', (code, signal) => resolve({ code, signal }));
        child.once('error', () => resolve({ code: 1 }));
    });
    return { child, response, exit };
}
async function marker(path, peer) {
    const deadline = performance.now() + 65000;
    while (performance.now() < deadline) {
        try {
            const info = await lstat(path);
            assert.ok(info.isFile() && info.size === 0);
            return;
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
        }
        assert.ok(peer.child.exitCode === null && peer.child.signalCode === null, 'Host exited before qualification');
        await delay(50);
    }
    throw new Error('Boot-qualified marker deadline');
}
async function cleanup(peer, control) {
    if (!peer) return;
    try { await writeFile(join(control, 'stop'), '', { flag: 'wx' }); } catch {}
    peer.child.stdin.destroy();
    try { await bounded(peer.exit, 8000); } catch {
        peer.child.kill('SIGKILL');
        await bounded(peer.exit, 2000);
    }
}

async function qualify(genericCamera) {
    const root = await mkdtemp(join(tmpdir(), 'cocos-live-qualification-'));
    const assets = join(root, 'assets'), control = join(root, 'control'), bad = join(root, 'bad');
    let peer, rejected;
    try {
        await mkdir(assets); await mkdir(control); await mkdir(bad);
        let scenePath = fileURLToPath(new URL('./fixtures/camera.scene.json', import.meta.url));
        if (genericCamera) {
            const table = JSON.parse(await readFile(scenePath, 'utf8'));
            table[0]._name = table[1]._name = 'Author Level';
            table[2]._name = 'Camera'; table[10]._name = 'Camera';
            table[1]._children.pop();
            table[2]._children.push({ __id__: 10 });
            table[10]._parent = { __id__: 2 };
            table[10]._lpos.x = 17.25;
            table[11]._color.r = 90;
            scenePath = join(root, 'authored.scene.json');
            await writeFile(scenePath, JSON.stringify(table), { flag: 'wx' });
        }
        await stageGame({ scenePath, assets, width: genericCamera ? 800 : 640,
            height: genericCamera ? 600 : 480, profile: CAMERA_PROFILE });
        const identity = artifactIdentity(await snapshot(assets));
        // Wrong receipt must fail before browser launch and emit no ready bytes.
        const wrong = (identity.receiptSha256[0] === 'a' ? 'b' : 'a') + identity.receiptSha256.slice(1);
        rejected = launch(assets, bad, { ...identity, receiptSha256: wrong }, genericCamera);
        rejected.child.stdin.end();
        assert.notEqual((await bounded(rejected.exit, 10000)).code, 0);
        assert.equal((await bounded(rejected.response, 1000)).length, 0);
        await assert.rejects(lstat(join(bad, 'boot-qualified')), { code: 'ENOENT' });

        if (genericCamera) {
            // Stop already present at entry: verify the exact inventory
            // but do not create a browser or publish readiness.
            const early = join(root, 'early');
            await mkdir(early);
            await writeFile(join(early, 'stop'), '', { flag: 'wx' });
            let stopped;
            try {
                stopped = launch(assets, early, identity, true, true);
                stopped.child.stdin.end();
                assert.equal((await bounded(stopped.exit, 10000)).code, 0);
                assert.equal((await bounded(stopped.response, 1000)).length, 0);
                await assert.rejects(lstat(join(early, 'boot-qualified')), { code: 'ENOENT' });
            } finally { await cleanup(stopped, early); }

            // Browser booted, but no readiness challenge issued.
            const waiting = join(root, 'waiting');
            await mkdir(waiting);
            let pending;
            try {
                pending = launch(assets, waiting, identity, true, true);
                await marker(join(waiting, 'boot-qualified'), pending);
                await writeFile(join(waiting, 'stop'), '', { flag: 'wx' });
                pending.child.stdin.end();
                assert.equal((await bounded(pending.exit, 12000)).code, 0);
                assert.equal((await bounded(pending.response, 1000)).length, 0);
            } finally { await cleanup(pending, waiting); }
        }
        peer = launch(assets, control, identity, genericCamera);
        await marker(join(control, 'boot-qualified'), peer);
        const frame = Buffer.alloc(172);
        frame.write('GRC1');
        frame.writeBigUInt64BE(7n, 4);
        randomBytes(32).copy(frame, 12);
        frame.write(identity.receiptSha256, 44, 'ascii');
        frame.write(identity.sceneSha256, 108, 'ascii');
        peer.child.stdin.end(frame);
        const reply = await bounded(peer.response, 5000);
        const expected = Buffer.from(frame); expected.write('GRR1');
        assert.ok(reply && reply.equals(expected), 'Exact private response required');
        assert.ok(peer.child.exitCode === null && peer.child.signalCode === null, 'Host ended at readiness');
        await delay(1000);
        assert.ok(peer.child.exitCode === null && peer.child.signalCode === null, 'Host did not remain live');
        await writeFile(join(control, 'stop'), '', { flag: 'wx' });
        const result = await bounded(peer.exit, 12000);
        assert.equal(result.code, 0, 'Host must qualify post-readiness frame progress and clean up');
        if (genericCamera) {
            const persistent = join(root, 'persistent');
            await mkdir(persistent);
            let live;
            try {
                live = launch(assets, persistent, identity, true, true, true);
                await marker(join(persistent, 'boot-qualified'), live);
                const challenge = Buffer.from(frame);
                challenge.writeBigUInt64BE(9n, 4);
                randomBytes(32).copy(challenge, 12);
                live.child.stdin.end(challenge);
                const ready = await bounded(live.response, 5000);
                const expectedReady = Buffer.from(challenge); expectedReady.write('GRR1');
                assert.ok(ready && ready.equals(expectedReady), 'Persistent readiness mismatch');
                const started = performance.now();
                let sequence = 0;
                // Deliberately exceed the old 20s lifetime, with owner pulses.
                while (performance.now() - started < 23000) {
                    assert.ok(live.child.exitCode === null && live.child.signalCode === null, 'Persistent host exited early');
                    await writeFile(join(persistent, 'lease-next'), String(++sequence), { flag: 'wx' });
                    await rename(join(persistent, 'lease-next'), join(persistent, 'lease'));
                    await delay(400);
                }
                const ack = join(persistent, 'shutdown-confirmed.json');
                await assert.rejects(lstat(ack), { code: 'ENOENT' });
                await writeFile(join(persistent, 'stop'), '', { flag: 'wx' });
                assert.equal((await bounded(live.exit, 12000)).code, 0, 'Persistent host shutdown failed');
                assert.deepEqual(JSON.parse(await readFile(ack, 'utf8')), {
                    version: 1, kind: 'managed-game-paused-and-closed', session: '9',
                    ...identity, readinessSha256: createHash('sha256').update(expectedReady).digest('hex'),
                });
            } finally { await cleanup(live, persistent); }

            // A stale owner must not keep the browser running indefinitely,
            // and lease loss is not an explicit Stop or a shutdown ACK.
            const abandoned = join(root, 'abandoned');
            await mkdir(abandoned);
            let lost;
            try {
                lost = launch(assets, abandoned, identity, true, true, true);
                await marker(join(abandoned, 'boot-qualified'), lost);
                const challenge = Buffer.from(frame);
                challenge.writeBigUInt64BE(10n, 4);
                randomBytes(32).copy(challenge, 12);
                lost.child.stdin.end(challenge);
                const ready = await bounded(lost.response, 5000);
                const expectedReady = Buffer.from(challenge); expectedReady.write('GRR1');
                assert.ok(ready && ready.equals(expectedReady), 'Lease-loss readiness mismatch');
                // First pulse, then leave the file unchanged: no Stop marker.
                await writeFile(join(abandoned, 'lease-next'), '1', { flag: 'wx' });
                await rename(join(abandoned, 'lease-next'), join(abandoned, 'lease'));
                await delay(1000);
                assert.ok(lost.child.exitCode === null && lost.child.signalCode === null,
                    'Host exited before lease expiration');
                const result = await bounded(lost.exit, 18000);
                assert.equal(result.code, LEASE_EXPIRED_EXIT, 'Expected lease loss with completed cleanup');
                assert.equal(result.signal, null);
                await assert.rejects(lstat(join(abandoned, 'stop')), { code: 'ENOENT' });
                await assert.rejects(lstat(join(abandoned, 'shutdown-confirmed.json')), { code: 'ENOENT' });
            } finally { await cleanup(lost, abandoned); }
        }
    } finally {
        try { await cleanup(peer, control); } finally {
            try { await cleanup(rejected, bad); } finally {
                await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
            }
        }
    }
}

test('actual Camera qualification emits bound readiness and keeps Director advancing until stop',
    { timeout: 180000 }, () => qualify(false));
test('actual generic Camera qualification accepts nested duplicate names and authored values',
    { timeout: 360000 }, () => qualify(true));

async function qualifyCrash(linuxScope) {
        const root = await mkdtemp(join(tmpdir(), 'cocos-browser-crash-'));
        const assets = join(root, 'assets'), control = join(root, 'control');
        let peer;
        try {
            await mkdir(assets); await mkdir(control);
            await stageGame({ scenePath: fileURLToPath(new URL('./fixtures/camera.scene.json', import.meta.url)),
                assets, width: 640, height: 480, profile: CAMERA_PROFILE });
            const identity = artifactIdentity(await snapshot(assets));
            peer = launch(assets, control, identity, true, true, true, true, linuxScope);
            await marker(join(control, 'boot-qualified'), peer);
            const challenge = Buffer.alloc(172);
            challenge.write('GRC1');
            challenge.writeBigUInt64BE(11n, 4);
            randomBytes(32).copy(challenge, 12);
            challenge.write(identity.receiptSha256, 44, 'ascii');
            challenge.write(identity.sceneSha256, 108, 'ascii');
            peer.child.stdin.end(challenge);
            const expected = Buffer.from(challenge); expected.write('GRR1');
            const ready = await bounded(peer.response, 5000);
            assert.ok(ready && ready.equals(expected), 'Crash probe requires actual private readiness');
            await writeFile(join(control, 'lease-next'), '1', { flag: 'wx' });
            await rename(join(control, 'lease-next'), join(control, 'lease'));
            await writeFile(join(control, 'crash'), '', { flag: 'wx' });
            const deadline = performance.now() + 18000;
            let sequence = 1, result;
            while (performance.now() < deadline) {
                result = await Promise.race([peer.exit, delay(400, null)]);
                if (result) break;
                await writeFile(join(control, 'lease-next'), String(++sequence), { flag: 'wx' });
                await rename(join(control, 'lease-next'), join(control, 'lease'));
            }
            assert.deepEqual(result, { code: 1, signal: null }, 'Unexpected browser loss must fail host');
            const observed = await lstat(join(control, 'crash-observed'));
            assert.ok(observed.isFile() && observed.size === 0, 'Actual owned browser exit was not observed');
            await assert.rejects(lstat(join(control, 'stop')), { code: 'ENOENT' });
            await assert.rejects(lstat(join(control, 'shutdown-confirmed.json')), { code: 'ENOENT' });
            const scopeAck = join(control, 'scope-cleanup-confirmed.json');
            if (linuxScope) {
                const info = await lstat(scopeAck);
                assert.ok(info.isFile() && info.size <= 1024, 'Bounded plain scope evidence required');
                assert.deepEqual(JSON.parse(await readFile(scopeAck, 'utf8')), {
                    version: 1, kind: 'managed-game-linux-scope-cleaned-after-crash',
                    session: '11', ...identity, readinessSha256: createHash('sha256').update(expected).digest('hex'),
                    directChildExited: true, subtreeEmpty: true, scopeRemoved: true,
                });
            } else {
                await assert.rejects(lstat(scopeAck), { code: 'ENOENT' });
            }
        } finally {
            try { await cleanup(peer, control); }
            finally { await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
        }
}

test('actual persistent Camera browser termination cannot publish successful shutdown',
    { timeout: 180000 }, () => qualifyCrash(false));
test('actual scoped Chromium crash proves Linux subtree cleanup',
    { skip: process.env.COCOS_TEST_DELEGATED_CGROUP !== '1', timeout: 180000 }, () => qualifyCrash(true));

test('actual Node host death leaves outer Linux scope independently cleanable',
    { skip: process.env.COCOS_TEST_DELEGATED_CGROUP !== '1', timeout: 180000 }, async () => {
        const root = await mkdtemp(join(tmpdir(), 'cocos-host-death-'));
        const assets = join(root, 'assets'), control = join(root, 'control'), temporaryRoot = join(root, 'host-tmp');
        let scope, peer;
        try {
            await mkdir(assets); await mkdir(control); await mkdir(temporaryRoot);
            await stageGame({ scenePath: fileURLToPath(new URL('./fixtures/camera.scene.json', import.meta.url)),
                assets, width: 640, height: 480, profile: CAMERA_PROFILE });
            const identity = artifactIdentity(await snapshot(assets));
            // The surviving test owner creates and retains the OUTER scope.
            // Node and its Chromium inherit it; no host-owned inner scope.
            scope = await LinuxQualificationScope.create();
            peer = launch(assets, control, identity, true, true, true, false, false, { scope, temporaryRoot });
            await marker(join(control, 'boot-qualified'), peer);
            const challenge = Buffer.alloc(172);
            challenge.write('GRC1');
            challenge.writeBigUInt64BE(12n, 4);
            randomBytes(32).copy(challenge, 12);
            challenge.write(identity.receiptSha256, 44, 'ascii');
            challenge.write(identity.sceneSha256, 108, 'ascii');
            peer.child.stdin.end(challenge);
            const expected = Buffer.from(challenge); expected.write('GRR1');
            const ready = await bounded(peer.response, 5000);
            assert.ok(ready && ready.equals(expected), 'Host-death probe requires actual readiness');
            await writeFile(join(control, 'lease-next'), '1', { flag: 'wx' });
            await rename(join(control, 'lease-next'), join(control, 'lease'));
            assert.equal(await scope.populated(), true);
            assert.equal(await scope.hasAdditionalMembers(), true, 'Host and additional browser processes must occupy outer scope');
            assert.equal(peer.child.exitCode, null);
            assert.equal(peer.child.signalCode, null);
            // Only the directly owned Node ChildProcess is terminated.
            // It cannot run finally or emit cleanup evidence after SIGKILL.
            assert.ok(peer.child.kill('SIGKILL'));
            assert.deepEqual(await bounded(peer.exit, 5000), { code: null, signal: 'SIGKILL' });
            for (const name of ['stop', 'crash-observed', 'shutdown-confirmed.json', 'scope-cleanup-confirmed.json']) {
                await assert.rejects(lstat(join(control, name)), { code: 'ENOENT' });
            }
            // Chromium may exit when its CDP pipes close, or leave live
            // descendants. Both paths require independent kernel cleanup.
            assert.deepEqual(await scope.close(), { directChildExited: true, subtreeEmpty: true, scopeRemoved: true });
            scope = undefined;
            // Host private profile/server directory is now safe for the
            // surviving owner to remove, even though Node never ran finally.
            await rm(temporaryRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
            await assert.rejects(lstat(temporaryRoot), { code: 'ENOENT' });
        } finally {
            // Do not delete private files while scope cleanup is unconfirmed.
            if (scope) await scope.close();
            await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
        }
    });
