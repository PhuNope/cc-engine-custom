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

test('keep the CDP transport open until the requested browser exit is observed', async () => {
    const f = fixture();
    const order = [];
    const pipe = {
        closed: false,
        async command(name) {
            order.push(name);
            setImmediate(() => {
                order.push('exit');
                f.finish({ code: 0, signal: null });
            });
        },
        close() { order.push('pipe-close'); },
    };
    assert.equal(await stopChromiumChild(f.child, f.exited, pipe, 200), 'graceful');
    assert.deepEqual(order, ['Browser.close', 'exit', 'pipe-close']);
    assert.deepEqual(f.signals, []);
});

test('a close reply alone cannot prove exit, and teardown closes the pipe before escalation', async () => {
    const f = fixture('SIGTERM');
    let closed = false;
    const pipe = { closed: false, async command() {}, close() { closed = true; } };
    const kill = f.child.kill;
    f.child.kill = signal => {
        assert.equal(closed, true);
        return kill(signal);
    };
    assert.equal(await stopChromiumChild(f.child, f.exited, pipe, 5), 'SIGTERM');
    assert.deepEqual(f.signals, ['SIGTERM']);
});

test('a cold profile can finish flushing after the normal grace without a forced exit', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const f = fixture('SIGTERM');
    const pipe = { closed: false, async command() {}, close() { this.closed = true; } };
    const result = stopChromiumChild(f.child, f.exited, pipe, 2000, { gracefulMs: 9000 });
    await Promise.resolve();
    t.mock.timers.tick(4700);
    assert.deepEqual(f.signals, []);
    assert.equal(pipe.closed, false);
    f.finish({ code: 0 });
    assert.equal(await result, 'graceful');
    assert.equal(pipe.closed, true);
});

test('a stalled cold exit still escalates at its explicit grace deadline', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const f = fixture('SIGTERM');
    const result = stopChromiumChild(f.child, f.exited, undefined, 2000, { gracefulMs: 1200 });
    t.mock.timers.tick(1199);
    assert.deepEqual(f.signals, []);
    t.mock.timers.tick(1);
    assert.equal(await result, 'SIGTERM');
    assert.deepEqual(f.signals, ['SIGTERM']);
});
