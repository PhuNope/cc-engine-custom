# CI-only, exact allowlisted Rust library tests. No silent zero-test success.
param(
    [Parameter(Mandatory = $true)]
    [string]$TestName
)
$ErrorActionPreference = 'Stop'
$normal = @(
    'application::managed_inspector::s7_tests::s7_hot_reload_same_class_script_move_review_undo_save_reopen',
    'application::managed_inspector::s5_tests::s5_create_prefab_edit_variant_clone_and_revert_one_history',
    'presentation::panels::inspector::managed_dialog::s4_native_managed_graph_review_apply_button_one_undo',
    'presentation::panels::advanced_tools::gd18_native_publish_button_writes_asset_not_scene',
    'presentation::panels::production_readiness::gd19_native_audit_runs_read_only_and_never_claims_release_ready',
    'infrastructure::project_git::tests::gd17_real_git_review_stage_unstage_and_stale_rejection',
    'infrastructure::project_git::tests::gd17_real_git_typed_conflict_reference_review',
    'presentation::panels::project_health::gd17_native_health_audit_button_reports_missing_startup_without_writes',
    'presentation::panels::extensions::gd16_review_install_enable_via_native_panel',
    'extension::sdk_activation::tests::gd16_live_lifecycle_scoped_undo_import_build_and_remove',
    'infrastructure::game_windows_job::owner_death::actual_nested_job_drains_after_rust_owner_death',
    'infrastructure::game_windows_job::tests::windows_private_temp_retries_only_contention_errors',
    'infrastructure::game_windows_job::tests::windows_private_temp_cleanup_verifies_absence_and_preserves_sibling',
    'infrastructure::game_windows_job::tests::actual_windows_job_terminates_orphan_descendants_and_preserves_sibling',
    'infrastructure::game_windows_job::tests::actual_windows_job_last_handle_close_terminates_owned_process',
    'infrastructure::game_windows_job::tests::actual_windows_job_host_death_exit_is_distinct_and_cleanup_is_explicit',
    'infrastructure::game_live_qualification::tests::windows_host_death_requires_request_exact_exit_and_absent_shutdown_markers'
)
$ignored = @(
    'presentation::app::managed_game::tests::editor_camera::actual_gd18_generated_terrain_native_scene3d',
    'infrastructure::build::export::actual_tests::actual_gd15_export_queue',
    'infrastructure::game_runtime_stage::tests::actual_managed_camera_restart_after_host_death',
    'infrastructure::game_runtime_stage::tests::actual_saved_layout_managed_artifact',
    'infrastructure::game_runtime_stage::tests::actual_moved_mesh_identity_managed_artifact',
    'presentation::app::managed_game::tests::editor_camera::actual_editor_camera_saved_layout',
    'presentation::app::managed_game::tests::editor_camera::actual_editor_camera_native_selection_layout',
    'presentation::app::managed_game::tests::editor_camera::actual_editor_camera_native_pivot_gap',
    'presentation::app::managed_game::tests::editor_camera::actual_editor_camera_native_mesh_bounds',
    'presentation::app::managed_game::tests::editor_camera::actual_editor_camera_native_mesh_edge_gap',
    'presentation::app::managed_game::tests::editor_camera::actual_editor_camera_native_mesh_distribute_edges',
    'presentation::app::managed_game::tests::editor_camera::actual_editor_camera_native_mesh_group_center',
    'presentation::app::managed_game::tests::editor_camera::actual_scene3d_separate_camera_both_projections',
    'presentation::app::managed_game::tests::editor_camera::actual_scene3d_live_root_transform',
    'presentation::app::managed_game::tests::editor_camera::actual_scene3d_nested_parent_live_transform',
    'presentation::app::managed_game::tests::editor_camera::actual_scene3d_empty_place_mesh_restarts_owned_snapshot',
    'presentation::app::managed_game::tests::editor_camera::actual_game_debug_full_pause_step_remote_apply_profiler',
    'presentation::app::managed_game::tests::editor_camera::actual_gd10_animation_saved_clip_and_exact_step',
    'presentation::app::managed_game::tests::editor_camera::actual_gd11_baked_ui_crop_game_view',
    'presentation::app::managed_game::tests::editor_camera::actual_gd11b_responsive_nine_slice_two_aspects',
    'presentation::app::managed_game::tests::editor_camera::actual_gd11c_atlas_clip_exact_steps',
    'presentation::app::managed_game::tests::editor_camera::actual_gd11d_control_focus_native_input',
    'presentation::app::managed_game::tests::editor_camera::actual_gd11e_nested_panel_scroll_native',
    'presentation::app::managed_game::tests::editor_camera::actual_gd11f_text_ime_locale_native',
    'presentation::app::managed_game::tests::editor_camera::actual_gd12a_material_pass_preview',
    'presentation::app::managed_game::tests::editor_camera::actual_gd12_full_shader_particles_frame_debugger',
    'presentation::app::managed_game::tests::editor_camera::actual_gd13_runtime_systems',
    'presentation::app::managed_game::tests::editor_camera::actual_gd14_audio_mixer_pcm_native_meters',
    'presentation::app::managed_game::tests::editor_camera::actual_editor_camera_stop',
    'presentation::app::managed_game::tests::editor_camera::actual_editor_camera_sprite',
    'presentation::app::managed_game::tests::editor_camera::actual_editor_camera_sprite_layers',
    'presentation::app::managed_game::tests::editor_camera::actual_editor_camera_render_objects',
    'presentation::app::managed_game::tests::editor_camera::actual_editor_camera_material',
    'presentation::app::managed_game::tests::editor_camera::actual_editor_camera_render_features',
    'presentation::app::managed_game::tests::editor_camera::actual_editor_camera_material_stack',
    'presentation::app::managed_game::tests::editor_camera::actual_editor_camera_prism',
    'presentation::app::managed_game::tests::editor_camera::actual_editor_camera_window_close',
    'infrastructure::game_windows_job::owner_death::actual_camera_job_drains_after_rust_owner_death',
    'infrastructure::game_windows_job::tests::actual_windows_job_private_pipe_readiness_eof',
    'infrastructure::game_runtime_stage::tests::actual_managed_camera_windows_job_worker_stop_join',
    'infrastructure::game_runtime_stage::tests::actual_managed_camera_worker_windows_job_host_death'
)
if ($normal -ccontains $TestName) {
    $selection = @('--exact')
} elseif ($ignored -ccontains $TestName) {
    $selection = @('--ignored', '--exact')
} else {
    throw 'Unknown Windows managed game qualification test'
}
if (!$env:GITHUB_WORKSPACE) { throw 'Engine checkout required' }
$manifest = Join-Path $env:GITHUB_WORKSPACE '.game-editor/Cargo.toml'
if (!(Test-Path -LiteralPath $manifest -PathType Leaf)) {
    throw 'Pinned Editor manifest missing'
}
$arguments = @('+1.100.1-x86_64-pc-windows-msvc', 'test', '--locked',
    '--manifest-path', $manifest, '--lib', $TestName, '--') + $selection
$listed = & cargo @arguments --list
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if ($listed -cnotcontains "${TestName}: test") {
    throw "Missing exact test: $TestName"
}
& cargo @arguments --nocapture
exit $LASTEXITCODE
