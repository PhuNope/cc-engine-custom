import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { EditorPacing } from './editor-pacing.mjs';

function fixture(t) {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let time = 0;
    const watcher = new EventEmitter();
    watcher.close = () => { watcher.closed = true; };
    const pacing = new EditorPacing('control', () => time, () => watcher);
    t.after(() => pacing.close());
    return { pacing, watcher, advance: ms => { time += ms; t.mock.timers.tick(ms); } };
}

test('idle ticks subtract elapsed work and use a timer when notifications are lost', async t => {
    const { pacing, advance } = fixture(t);
    advance(100);
    assert.ok(pacing.captureDue(false));
    advance(63);
    let done = false;
    const tick = pacing.wait().then(() => { done = true; });
    advance(36);
    await Promise.resolve();
    assert.equal(done, false);
    advance(1);
    await tick;
    assert.ok(pacing.captureDue(false));
});

test('only input and stop wake early, coalesced input cannot exceed 30 captures/s', async t => {
    const { pacing, watcher, advance } = fixture(t);
    const signal = file => watcher.emit('change', 'rename', file);
    const tick = pacing.wait();
    signal('editor-live.frame');
    signal('lease');
    signal('editor-input.json');
    await tick;
    assert.ok(pacing.captureDue(true));
    advance(20);
    signal('editor-input.json');
    signal('editor-input.json');
    await pacing.wait();
    assert.equal(pacing.captureDue(true), false);
    const next = pacing.wait();
    advance(14);
    await next;
    assert.ok(pacing.captureDue(false));
    advance(1100);
    assert.ok(pacing.captureDue(false));
    advance(50);
    assert.equal(pacing.captureDue(false), false);
    const closing = pacing.wait();
    signal('stop');
    await closing;
    pacing.close();
    assert.equal(watcher.closed, true);
});

test('watcher failure preserves deadline polling without scheduling extra work', async t => {
    const { pacing, watcher, advance } = fixture(t);
    watcher.emit('error', new Error('unavailable'));
    assert.equal(watcher.closed, true);
    const tick = pacing.wait();
    advance(100);
    await tick;
    assert.ok(pacing.captureDue(false));
});
