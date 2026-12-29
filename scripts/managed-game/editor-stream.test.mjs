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

test('fixture projection is published with the exact live packet and waits for ACK', async t => {
    const { dir, stream, file }=await fixture(t);
    const capture=async()=>({png:Buffer.from([8]),projection:{source:'readback',director:101}});
    await stream.offer(100,capture,async()=>false);
    const metric=file+'.projection.json';
    assert.deepEqual(JSON.parse(await readFile(metric,'utf8')),{source:'readback',director:101,packet:100});
    await stream.offer(102,capture,async()=>false);
    assert.equal((await readFile(file)).readBigUInt64BE(8),100n);
    await unlink(metric);await unlink(file);
    await stream.offer(103,capture,async()=>false);
    assert.equal(JSON.parse(await readFile(metric,'utf8')).packet,103);
});

test('scene mode carries monotonic applied pose revision in a separate 24-byte header',async t=>{
    const dir=await mkdtemp(join(tmpdir(),'scene-stream-'));
    t.after(()=>rm(dir,{recursive:true,force:true}));
    const stream=new EditorStream(dir,15n,10,true);
    const slot=join(dir,'editor-live.frame');
    await stream.offer(11,async()=>Buffer.from([7]),async()=>false,8);
    const first=await readFile(slot);assert.equal(first.length,25);assert.equal(first.readBigUInt64BE(0),15n);assert.equal(first.readBigUInt64BE(8),11n);assert.equal(first.readBigUInt64BE(16),8n);assert.equal(first[24],7);
    await unlink(slot);
    await assert.rejects(stream.offer(12,async()=>Buffer.from([9]),async()=>false,7),/pose acknowledgement/);
    await stream.offer(12,async()=>Buffer.from([9]),async()=>false,8);
    assert.equal((await readFile(slot)).readBigUInt64BE(16),8n);
    const ordinary=new EditorStream(dir,15n,12);
    await assert.rejects(ordinary.offer(13,async()=>Buffer.from([9]),async()=>false,1),/pose acknowledgement/);
});
