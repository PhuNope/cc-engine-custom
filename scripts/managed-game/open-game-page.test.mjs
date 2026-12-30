import test from 'node:test';
import assert from 'node:assert/strict';
import { openGamePage } from './open-game-page.mjs';

function fixture(delays, stopAt = 0) {
    const calls = [], phases = [];
    let clock = 120;
    const responses = [{ targetId: 'target' }, { sessionId: 'session' }, { frameId: 'frame' }, { frameId: 'frame' }];
    const pipe = {
        navigateGame(url, session, timeout) {
            return this.command('Page.navigate', { url }, session, timeout);
        },
        async command(method, params, session, timeout) {
            calls.push({ method, params, session, timeout });
            clock += delays[calls.length - 1];
            return responses[calls.length - 1];
        },
    };
    const run = () => openGamePage(pipe, 'http://127.0.0.1:5000/', {
        stopRequested: async () => calls.length === stopAt,
        onPhase: phase => phases.push(phase),
        now: () => clock,
    });
    return { run, calls, phases, pipe };
}

test('first navigation can use spare startup time without exceeding the CDP cap', async () => {
    const f = fixture([5000, 500, 3500]);
    assert.deepEqual(await f.run(), { sessionId: 'session', deadline: 120 + 9000 + 45000 });
    assert.deepEqual(f.calls.map(c => c.timeout), [8000, 7000, 14500]);
    assert.deepEqual(f.calls.map(c => c.method), ['Target.createTarget', 'Target.attachToTarget', 'Page.navigate']);
    assert.equal(f.calls[1].params.targetId, 'target');
    assert.equal(f.calls[2].session, 'session');
    assert.deepEqual(f.phases, ['create-target', 'navigate']);
});

test('startup rejects late callbacks and never retries a failed command', async () => {
    const late = fixture([7800, 1200, 11000]);
    await assert.rejects(late.run(), /deadline/);
    assert.deepEqual(late.calls.map(c => c.timeout), [8000, 4200, 11000]);
    const capped = fixture([8001, 1, 1]);
    await assert.rejects(capped.run(), /deadline/);
    assert.equal(capped.calls.length, 1);
    const failed = fixture([]);
    let attempts = 0;
    failed.pipe.command = async () => { attempts++; throw new Error('pipe failed'); };
    await assert.rejects(failed.run(), /pipe failed/);
    assert.equal(attempts, 1);
});

test('each early Stop prevents further startup commands', async () => {
    for (const stopAt of [1, 2, 3]) {
        const f = fixture([300, 100, 100], stopAt);
        assert.equal(await f.run(), undefined);
        assert.equal(f.calls.length, stopAt);
    }
});

test('missing identities and navigation errors cannot admit a page', async () => {
    for (const [position, reply, pattern] of [
        [1, {}, /Missing Chromium target/],
        [2, {}, /Missing Chromium session/],
        [3, { errorText: 'failed' }, /Navigation failed/],
    ]) {
        const f = fixture([1, 1, 1]);
        const send = f.pipe.command;
        f.pipe.command = async (...args) => {
            const result = await send(...args);
            return f.calls.length === position ? reply : result;
        };
        await assert.rejects(f.run(), pattern);
        assert.equal(f.calls.length, position);
    }
});

test('slow target and navigation share the original 57 s budget with Director progress', async () => {
    const cold = fixture([7400, 3800, 6500]);
    assert.deepEqual(await cold.run(), { sessionId: 'session', deadline: 120 + 57000 });
    assert.deepEqual(cold.calls.map(c => c.timeout), [8000, 4600, 8800]);
    const lateAttach = fixture([7400, 4600, 1]);
    await assert.rejects(lateAttach.run(), /deadline/);
    assert.equal(lateAttach.calls.length, 2);
});

test('a slow local navigation uses unused target time, still within 20 s total', async () => {
    const f = fixture([5100, 500, 10500]);
    assert.deepEqual(await f.run(), { sessionId: 'session', deadline: 120 + 57000 });
    assert.equal(f.calls[2].timeout, 14400);
    const over = fixture([300, 200, 15001]);
    await assert.rejects(over.run(), /deadline/);
    assert.equal(over.calls[2].timeout, 15000);
});

test('early Stop can interrupt a stalled navigation before owner shutdown', { timeout: 2000 }, async () => {
    const f = fixture([1000, 100], 3);
    let closed = false;
    f.pipe.navigateGame = () => {
        f.calls.push({ method: 'Page.navigate' });
        return new Promise(() => {});
    };
    f.pipe.close = () => { closed = true; };
    assert.equal(await f.run(), undefined);
    assert.equal(closed, true);
    assert.equal(f.calls.length, 3);
});


test('responsive preview sets actual bounded viewport before navigation, preserving stop checks', async () => {
    const f = fixture([20, 30, 40, 50]);
    const result = await openGamePage(f.pipe, 'http://127.0.0.1:5000/', {
        viewport: {width:480,height:640}, stopRequested: async()=>false, onPhase:()=>{}, now:()=>120,
    });
    assert.equal(result.sessionId, 'session');
    assert.deepEqual(f.calls.map(c=>c.method), ['Target.createTarget','Target.attachToTarget','Emulation.setDeviceMetricsOverride','Page.navigate']);
    assert.deepEqual(f.calls[2].params, {width:480,height:640,deviceScaleFactor:1,mobile:false});
    assert.equal(f.calls[2].session,'session');
    const stopped=fixture([20,30,40]);
    assert.equal(await openGamePage(stopped.pipe,'http://127.0.0.1:5000/',{viewport:{width:640,height:480},stopRequested:async()=>stopped.calls.length===3,onPhase:()=>{},now:()=>120}),undefined);
    assert.equal(stopped.calls.length,3);
});
