#!/usr/bin/env bash
# CI-only: run an exact ignored library test in an unprivileged delegated service.
# The caller resolves the executable from locked Cargo compiler-artifact output.
set -euo pipefail
if [[ "$#" != 2 ]]; then
    echo "Expected library test executable and exact test name" >&2
    exit 2
fi
test_bin="$1"
test_name="$2"
case "$test_name" in
    infrastructure::game_runtime_stage::tests::actual_managed_camera_worker_scoped_crash_cleanup|\
    infrastructure::game_linux_scope::tests::actual_rust_outer_scope_cleans_node_host_death_and_preserves_sibling|\
    infrastructure::game_runtime_stage::tests::actual_managed_camera_restart_after_host_death|\
    presentation::app::managed_game::tests::editor_camera::actual_editor_camera_saved_layout|\
    presentation::app::managed_game::tests::editor_camera::actual_editor_camera_stop|\
    presentation::app::managed_game::tests::editor_camera::actual_editor_camera_sprite|\
    presentation::app::managed_game::tests::editor_camera::actual_editor_camera_sprite_layers|\
    presentation::app::managed_game::tests::editor_camera::actual_editor_camera_render_objects|\
    presentation::app::managed_game::tests::editor_camera::actual_editor_camera_material|\
    presentation::app::managed_game::tests::editor_camera::actual_editor_camera_render_features|\
    presentation::app::managed_game::tests::editor_camera::actual_editor_camera_material_stack|\
    presentation::app::managed_game::tests::editor_camera::actual_editor_camera_prism|\
    presentation::app::managed_game::tests::editor_camera::actual_editor_camera_window_close|\
    infrastructure::game_runtime_stage::tests::actual_managed_camera_worker_outer_scope_host_death) ;;
    *) echo "Unknown delegated qualification test" >&2; exit 2 ;;
esac
[[ "$test_bin" = /* && -f "$test_bin" && -x "$test_bin" ]]
: "${GITHUB_WORKSPACE:?Engine checkout required}"
"$test_bin" --ignored --exact "$test_name" --list | grep -Fx "$test_name: test"
sudo systemd-run --wait --pipe --collect \
    --property=Delegate=yes --property=User="$(id -un)" \
    --property=WorkingDirectory="$GITHUB_WORKSPACE/.game-editor" \
    --setenv=HOME="$HOME" --setenv=PATH="$PATH" \
    --setenv=COCOS_CHROMIUM_NO_SANDBOX=1 \
    --setenv=COCOS_TEST_CHROME="$(command -v google-chrome)" \
    --setenv=COCOS_MANAGED_GAME_CHROME="$(command -v google-chrome)" \
    --setenv=COCOS_MANAGED_GAME_NODE="$(command -v node)" \
    --setenv=COCOS_MANAGED_GAME_ENGINE="$GITHUB_WORKSPACE" \
    "$test_bin" --ignored --exact "$test_name" --nocapture
