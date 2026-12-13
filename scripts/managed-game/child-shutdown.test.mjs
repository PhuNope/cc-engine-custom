import test from 'node:test';
import assert from 'node:assert/strict';
import { stopChromiumChild } from './child-shutdown.mjs';

function fixture(exitOn) {
    let finish;
    const exited = new Promise(resolve => { finish = resolve; });
    const signals = [];
    const child = {
        exitCode: null, signalCode: null,
        kill(signal) {
            signals.push(signal);
            if (signal === exitOn) finish({ signal });
            return true;
        },
    };
    return { child, exited, signals, finish };
}

test('graceful exit closes the CDP pipe without sending a signal', async () => {
    const f = fixture();
    let closed = false;
    const pipe = { closed: false, async command(name) {
        assert.equal(name, 'Browser.close');
        f.finish({ code: 0 });
    }, close() { closed = true; } };
    assert.equal(await stopChromiumChild(f.child, f.exited, pipe, 5), 'graceful');
    assert.equal(closed, true);
    assert.deepEqual(f.signals, []);
});

test('escalates from SIGTERM to SIGKILL and requires observed exit', async () => {
    for (const signal of ['SIGTERM', 'SIGKILL']) {
        const f = fixture(signal);
        assert.equal(await stopChromiumChild(f.child, f.exited, undefined, 5), signal);
        assert.deepEqual(f.signals, signal === 'SIGTERM' ? ['SIGTERM'] : ['SIGTERM', 'SIGKILL']);
    }
    const f = fixture();
    await assert.rejects(stopChromiumChild(f.child, f.exited, undefined, 5), /did not exit/);
    assert.deepEqual(f.signals, ['SIGTERM', 'SIGKILL']);
});
