// Qualification fixture only. The service manager, not this process,
// owns the outer service cgroup and must clean it after owner death.
import assert from 'node:assert/strict';
import { lstat, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { LinuxQualificationScope } from './linux-qualification-scope.mjs';

const [control] = process.argv.slice(2);
assert.ok(control && isAbsolute(control) && process.argv.length === 3);
assert.ok((await lstat(control)).isDirectory());
const scope = await LinuxQualificationScope.create();
const childScript = [
    "const {spawn}=require('node:child_process');",
    "process.on('SIGTERM',()=>{});",
    "const child=spawn(process.execPath,['-e',",
    "'process.on(\"SIGTERM\",()=>{});setInterval(()=>{},1000)'],",
    "{detached:true,stdio:'ignore'});",
    "child.once('spawn',()=>child.unref());",
    "setInterval(()=>{},1000);",
].join('');
const { child } = scope.launch(process.execPath, ['-e', childScript], { stdio: 'ignore' });
const deadline = performance.now() + 10000;
while (!(await scope.hasAdditionalMembers())) {
    assert.ok(performance.now() < deadline, 'Owned descendant membership deadline');
    assert.equal(child.exitCode, null);
    assert.equal(child.signalCode, null);
    await delay(20);
}
await writeFile(join(control, 'owner-ready'), '', { flag: 'wx' });
const triggerDeadline = performance.now() + 20000;
for (;;) {
    try {
        const trigger = await lstat(join(control, 'terminate-owner'));
        assert.ok(trigger.isFile() && trigger.size === 0, 'Invalid private owner-death marker');
        assert.equal(child.exitCode, null);
        assert.equal(child.signalCode, null);
        assert.equal(await scope.hasAdditionalMembers(), true);
        // Only self: simulate an abrupt owner failure with no close/finally.
        process.kill(process.pid, 'SIGKILL');
        throw new Error('Owner death injection unexpectedly returned');
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
    assert.ok(performance.now() < triggerDeadline, 'Owner death trigger deadline');
    await delay(20);
}
