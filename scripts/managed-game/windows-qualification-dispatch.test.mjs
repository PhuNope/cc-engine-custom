import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertDispatch } from './windows-qualification-dispatch.mjs';

const workflow = readFileSync(new URL('../../.github/workflows/saved-layout-qualification.yml', import.meta.url),'utf8').replace(/\r\n/g,'\n');
const runner = readFileSync(new URL('run-windows-rust-test.ps1', import.meta.url),'utf8').replace(/\r\n/g,'\n');
test('saved-layout workflow dispatches every exact test via an allowlisted runner entry', () => {
    assertDispatch(workflow,runner);
});
test('reject missing and duplicate exact entries rather than accepting a broad dispatch', () => {
    const name = 'presentation::app::managed_game::tests::editor_camera::actual_editor_camera_saved_layout';
    assert.throws(()=>assertDispatch(workflow, runner.replace("    '"+name+"',\n",'')), /not allowlisted/);
    assert.throws(()=>assertDispatch(workflow, runner.replace("    '"+name+"',", "    '"+name+"',\n    '"+name+"',")), /Duplicate/);
    assert.throws(()=>assertDispatch(workflow.replace("-TestName '"+name+"'", "-TestName $arbitrary"), runner), /literal exact/);
});
