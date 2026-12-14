import test from 'node:test';
import assert from 'node:assert/strict';
import { LinuxQualificationScope, parsePopulated } from './linux-qualification-scope.mjs';

test('cgroup populated evidence is exact and fail-closed', () => {
    assert.equal(parsePopulated('populated 0\nfrozen 0\n'), false);
    assert.equal(parsePopulated('populated 1\nfrozen 0\n'), true);
    for (const value of ['', 'populated 2', 'populated 0\npopulated 1', 'populated 0 extra', 'populated  0']) {
        assert.throws(() => parsePopulated(value), /Invalid cgroup/);
    }
});

test('actual delegated cgroup contains orphaned descendants and isolates sibling',
    { skip: process.env.COCOS_TEST_DELEGATED_CGROUP !== '1', timeout: 20000 }, async () => {
        let owned, sibling;
        try {
            owned = await LinuxQualificationScope.create();
            sibling = await LinuxQualificationScope.create();
            const other = sibling.launch(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' });
            const parent = owned.launch(process.execPath, ['-e',
                'const {spawn}=require("node:child_process");const c=spawn(process.execPath,["-e","setInterval(()=>{},1000)"],{detached:true,stdio:"ignore"});c.once("spawn",()=>{c.unref();});'],
                { stdio: 'ignore' });
            assert.deepEqual(await parent.exit, { code: 0, signal: null });
            assert.equal(await owned.populated(), true, 'Orphaned detached descendant must still populate scope');
            assert.throws(() => owned.launch(process.execPath), /launch unavailable/);
            assert.deepEqual(await owned.close(), { directChildExited: true, subtreeEmpty: true, scopeRemoved: true });
            owned = undefined;
            assert.equal(await sibling.populated(), true, 'Sibling must still be populated');
            assert.equal(other.child.exitCode, null);
            assert.equal(other.child.signalCode, null);
            // Sibling has independent ownership; cleanup must not touch it.
            assert.deepEqual(await sibling.close(), { directChildExited: true, subtreeEmpty: true, scopeRemoved: true });
            sibling = undefined;
        } finally {
            try { if (owned) await owned.close(); }
            finally { if (sibling) await sibling.close(); }
        }
    });
