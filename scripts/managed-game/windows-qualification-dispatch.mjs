import assert from 'node:assert/strict';

// Static check of the intentionally literal workflow and runner contract.
// Actual runner still selects only exact names and verifies cargo --list.
export function assertDispatch(workflow, runner) {
    const names = new Set();
    for (const key of ['normal','ignored']) {
        const body = runner.match(new RegExp('\\$'+key+' = @\\(([\\s\\S]*?)\\n\\)'))?.[1];
        assert.ok(body,'Missing runner array '+key);
        for (const match of body.matchAll(/'([a-zA-Z0-9_:]+)'/g)) {
            assert.ok(!names.has(match[1]),'Duplicate exact test '+match[1]);
            names.add(match[1]);
        }
    }
    const calls = workflow.split(/\r?\n/).filter(line=>line.includes('run-windows-rust-test.ps1'));
    assert.ok(calls.length>0,'Missing Windows test dispatch');
    for (const line of calls) {
        const match=line.match(/-TestName '([a-zA-Z0-9_:]+)'\s*$/);
        assert.ok(match,'Expected literal exact -TestName: '+line.trim());
        assert.ok(names.has(match[1]),'Test not allowlisted: '+match[1]);
    }
}
