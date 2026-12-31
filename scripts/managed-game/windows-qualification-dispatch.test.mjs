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

test('native group-center replay has its own exact Windows step and dispatch entry', () => {
    const name = 'presentation::app::managed_game::tests::editor_camera::actual_editor_camera_native_mesh_group_center';
    assert.equal(workflow.split("-TestName '"+name+"'").length, 2, 'Expected one group center replay step');
    assert.equal(runner.split("'"+name+"'").length, 2, 'Expected exact allowlist entry');
});

test('GD4a moved mesh stable UUID has exact independent Windows gate',()=>{
    const name='infrastructure::game_runtime_stage::tests::actual_moved_mesh_identity_managed_artifact';
    assert.equal(workflow.split("-TestName '"+name+"'").length,2);
    assert.equal(runner.split("'"+name+"'").length,2);
    assert.throws(()=>assertDispatch(workflow,runner.replace("    '"+name+"',\n",'')),/not allowlisted/);
});

test('GD7a separate Editor camera has exact independent Windows gate',()=>{
    const name='presentation::app::managed_game::tests::editor_camera::actual_scene3d_separate_camera_both_projections';
    assert.equal(workflow.split("-TestName '"+name+"'").length,2);
    assert.equal(runner.split("'"+name+"'").length,2);
    assert.throws(()=>assertDispatch(workflow,runner.replace("    '"+name+"',\n",'')),/not allowlisted/);
});

test('GD7c root live and nested live have independent exact gates even after a cleanup failure',()=>{
    for(const name of ['actual_scene3d_live_root_transform','actual_scene3d_nested_parent_live_transform']){
        const exact='presentation::app::managed_game::tests::editor_camera::'+name;
        assert.equal(workflow.split("-TestName '"+exact+"'").length,2);
        assert.equal(runner.split("'"+exact+"'").length,2);
        assert.throws(()=>assertDispatch(workflow,runner.replace("    '"+exact+"',\n",'')),/not allowlisted/);
    }
});

test('GD7d Scene placement is independently qualified after a verified restart',()=>{
    const name='presentation::app::managed_game::tests::editor_camera::actual_scene3d_empty_place_mesh_restarts_owned_snapshot';
    assert.equal(workflow.split("-TestName '"+name+"'").length,2);
    assert.equal(runner.split("'"+name+"'").length,2);
    assert.throws(()=>assertDispatch(workflow,runner.replace("    '"+name+"',\n",'')),/not allowlisted/);
});

test('GD8 full native Game Debug qualification has independent exact gate',()=>{
    const name='presentation::app::managed_game::tests::editor_camera::actual_game_debug_full_pause_step_remote_apply_profiler';
    assert.equal(workflow.split("-TestName '"+name+"'").length,2);
    assert.equal(runner.split("'"+name+"'").length,2);
    assert.throws(()=>assertDispatch(workflow,runner.replace("    '"+name+"',\n",'')),/not allowlisted/);
});

test('GD12a real pass comparison has an exact independent Windows gate',()=>{
    const name='presentation::app::managed_game::tests::editor_camera::actual_gd12a_material_pass_preview';
    assert.equal(workflow.split("-TestName '"+name+"'").length,2);
    assert.equal(runner.split("'"+name+"'").length,2);
    assert.throws(()=>assertDispatch(workflow,runner.replace("    '"+name+"',\n",'')),/not allowlisted/);
});

test('GD12 whole phase actual graph particle report has exact gate',()=>{
    const name='presentation::app::managed_game::tests::editor_camera::actual_gd12_full_shader_particles_frame_debugger';
    assert.equal(workflow.split("-TestName '"+name+"'").length,2);
    assert.equal(runner.split("'"+name+"'").length,2);
    assert.throws(()=>assertDispatch(workflow,runner.replace("    '"+name+"',\n",'')),/not allowlisted/);
});


test('GD13 full managed systems has independent exact native Windows gate',()=>{
    const name='presentation::app::managed_game::tests::editor_camera::actual_gd13_runtime_systems';
    assert.equal(workflow.split(name).length-1,1);
    assert.equal(runner.split(name).length-1,1);
});


test('GD14 actual PCM graph and analyser gate is exact and independent',()=>{
    const name='presentation::app::managed_game::tests::editor_camera::actual_gd14_audio_mixer_pcm_native_meters';
    assert.equal(workflow.split(name).length-1,1);assert.equal(runner.split(name).length-1,1);
    assert.throws(()=>assertDispatch(workflow,runner.replace("    '"+name+"',\n",'')),/not allowlisted/);
});

test('GD15 standalone queue is separately allowlisted',()=>{
    const name='infrastructure::build::export::actual_tests::actual_gd15_export_queue';
    assert.ok(workflow.includes("-TestName '"+name+"'"));
    assert.ok(runner.includes("'"+name+"'"));
});

test('GD16 editor-only SDK has native exact lifecycle qualification',()=>{
    const name='extension::sdk_activation::tests::gd16_live_lifecycle_scoped_undo_import_build_and_remove';
    assert.ok(workflow.includes("-TestName '"+name+"'"));
    assert.ok(runner.includes("'"+name+"'"));
});

test('GD17 has exact real Git stage/conflict and native health gates',()=>{
    for(const name of ['infrastructure::project_git::tests::gd17_real_git_review_stage_unstage_and_stale_rejection','infrastructure::project_git::tests::gd17_real_git_typed_conflict_reference_review','presentation::panels::project_health::gd17_native_health_audit_button_reports_missing_startup_without_writes']){
        assert.ok(workflow.includes("-TestName '"+name+"'"));assert.ok(runner.includes("'"+name+"'"));
    }
});

test('GD18 and GD19 have separate exact native authoring/evidence gates',()=>{
    for(const name of [
        'presentation::panels::advanced_tools::gd18_native_publish_button_writes_asset_not_scene',
        'presentation::app::managed_game::tests::editor_camera::actual_gd18_generated_terrain_native_scene3d',
        'presentation::panels::production_readiness::gd19_native_audit_runs_read_only_and_never_claims_release_ready'
    ]){
        assert.ok(workflow.includes("-TestName '"+name+"'"));assert.ok(runner.includes("'"+name+"'"));
    }
});

test('S4 managed inspector exact native owner graph gate',()=>{
    const name='presentation::panels::inspector::managed_dialog::s4_native_managed_graph_review_apply_button_one_undo';
    assert.ok(workflow.includes("-TestName '"+name+"'"));assert.ok(runner.includes("'"+name+"'"));
});

test('S5 exact managed prefab variant authoring gate',()=>{
    const name='application::managed_inspector::s5_tests::s5_create_prefab_edit_variant_clone_and_revert_one_history';
    assert.ok(workflow.includes("-TestName '"+name+"'"));assert.ok(runner.includes("'"+name+"'"));
});

test('S7 exact managed migration reopen gate',()=>{
    const name='application::managed_inspector::s7_tests::s7_hot_reload_same_class_script_move_review_undo_save_reopen';
    assert.ok(workflow.includes("-TestName '"+name+"'"));assert.ok(runner.includes("'"+name+"'"));
});
