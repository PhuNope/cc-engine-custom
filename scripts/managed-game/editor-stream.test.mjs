import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EditorStream } from './editor-stream.mjs';

async function fixture(t) {
    const dir = await mkdtemp(join(tmpdir(), 'editor-stream-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const session = 0x20000000000001n;
    const stream = new EditorStream(dir, session, 90);
    return { dir, stream, session, file: join(dir, 'editor-live.frame') };
}

test('bootstrap and slow reader block capture, the next tick takes the latest Director count', async t => {
    const { dir, stream, session, file } = await fixture(t);
    const initial = join(dir, 'editor-frame.png');
    await writeFile(initial, 'bootstrap');
    let count = 0;
    const grab = async () => Buffer.from([++count]);
    const tick = n => stream.offer(n, grab, async () => false);
    await tick(91);
    assert.equal(count, 0);
    await unlink(initial);
    await tick(92);
    for (let n = 93; n < 110; n++) await tick(n);
    assert.equal(count, 1);
    assert.deepEqual(await readdir(dir), ['editor-live.frame']);
    const bytes = await readFile(file);
    assert.equal(bytes.readBigUInt64BE(0), session);
    assert.equal(bytes.readBigUInt64BE(8), 92n);
    assert.deepEqual([...bytes.subarray(16)], [1]);
    await unlink(file);
    await tick(110);
    assert.equal((await readFile(file)).readBigUInt64BE(8), 110n);
    assert.equal(count, 2);
    await unlink(file);
    await tick(110);
    assert.equal(count, 2);
    await assert.rejects(tick(109));
});

test('Stop during capture discards the image and failures leave no partial frame visible', async t => {
    const { dir, stream } = await fixture(t);
    let stopped = false;
    await stream.offer(91, async () => { stopped = true; return Buffer.from([1]); }, async () => stopped);
    assert.deepEqual(await readdir(dir), []);
    await assert.rejects(stream.offer(92, async () => { throw Error('browser closed'); }, async () => false));
    assert.deepEqual(await readdir(dir), []);
});
