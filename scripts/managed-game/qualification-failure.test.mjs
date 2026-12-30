import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { publishShutdown } from './shutdown-evidence.mjs';
import { encodeQualificationFailure } from './qualification-failure.mjs';

test('qualification diagnostics preserve only fixed failure tokens', () => {
    assert.equal(encodeQualificationFailure({phase:'create-target',pipe:'output-eof',child:'exit-nonzero',cleanup:true}),
        'v1 create-target output-eof exit-nonzero cleanup-failed\n');
    assert.equal(encodeQualificationFailure({phase:'stop-paused-frame',pipe:'none',child:'live',cleanup:false}),
        'v1 stop-paused-frame none live cleanup-not-failed\n');
    const hostile = '/private/path secret 172-byte-frame\n';
    assert.equal(encodeQualificationFailure({phase:hostile,pipe:hostile,child:hostile,cleanup:hostile,raw:hostile}),
        'v1 unknown unknown unknown cleanup-unknown\n');
    assert.equal(encodeQualificationFailure({phase:'host-preflight'}),
        'v1 host-preflight unknown unknown cleanup-unknown\n');
});

test('shutdown diagnostics distinguish a forced exit from failed ACK publication', async () => {
    const control = await mkdtemp(join(tmpdir(), 'game-ack-'));
    const ack = join(control, 'shutdown-confirmed.json');
    const failure = join(control, 'qualification-failure.txt');
    const evidence = { session: '77' };
    const clean = { chromiumShutdown: 'graceful', cleanExit: true, child: 'exit-zero' };
    try {
        for (const [chromiumShutdown, child] of [['SIGTERM', 'signal'], ['graceful', 'exit-nonzero']]) {
            await assert.rejects(publishShutdown(control, evidence, { chromiumShutdown, cleanExit: false, child }),
                /Unconfirmed browser close/);
            await assert.rejects(readFile(ack), { code: 'ENOENT' });
            assert.equal(await readFile(failure, 'utf8'), 'v1 live-qualification none ' + child + ' cleanup-failed\n');
            await rm(failure);
        }
        await assert.rejects(publishShutdown(control, evidence, { ...clean, chromiumShutdown: 'SIGKILL' }),
            /Unconfirmed browser close/);
        await assert.rejects(readFile(ack), { code: 'ENOENT' });
        await rm(failure);
        await publishShutdown(control, evidence, clean);
        await assert.rejects(readFile(failure), { code: 'ENOENT' });
        await assert.rejects(publishShutdown(control, { session: '99' }, clean), { code: 'EEXIST' });
        assert.deepEqual(JSON.parse(await readFile(ack, 'utf8')), evidence);
        assert.equal(await readFile(failure, 'utf8'), 'v1 live-qualification none exit-zero cleanup-failed\n');
    } finally {
        await rm(control, { recursive: true, force: true });
    }
});
