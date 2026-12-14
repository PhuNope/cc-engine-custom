#!/usr/bin/env bash
# CI-only external supervisor proof. No externally supplied PID/unit/path.
set -euo pipefail
: "$GITHUB_WORKSPACE"
node_bin="$(command -v node)"
# Default remains the original Node fixture. Rust mode accepts only the
# locked Cargo test artifact selected by the CI preparation step.
mode=node
runtime_max=45
ready_polls=200
workdir="$GITHUB_WORKSPACE"
if [[ "$#" == 2 && ( "$1" == --rust || "$1" == --rust-preflight ) ]]; then
    mode="${1#--}"
    test_bin="$2"
    if [[ "$mode" == rust-preflight ]]; then
        # The already-qualified owned Node host-death test, now under the
        # exact asynchronous Type=exec supervisor environment. This does
        # not claim Rust owner death and must exit normally.
        test_name=infrastructure::game_runtime_stage::tests::actual_managed_camera_worker_outer_scope_host_death
    else
        test_name=infrastructure::game_runtime_stage::tests::actual_managed_camera_worker_supervisor_owner_death
    fi
    [[ "$test_bin" = /* && -f "$test_bin" && -x "$test_bin" ]]
    "$test_bin" --ignored --exact "$test_name" --list | grep -Fx "$test_name: test"
    runtime_max=450
    ready_polls=4000
    workdir="$GITHUB_WORKSPACE/.game-editor"
elif [[ "$#" != 0 ]]; then
    echo "Expected no arguments, --rust or --rust-preflight with the locked test executable" >&2
    exit 2
fi
# Keep the canonical parent short and independent of the runner's TMPDIR.
# The Rust owner adds a private 32-hex leaf before Chrome's Unix socket.
private_root="$(mktemp -d /tmp/tmp.XXXXXXXXXX)"
control="$private_root/control"
temporary="$private_root/tmp"
mkdir -m 700 -- "$control" "$temporary"
unit="cocos-owner-death-$(basename "$private_root" | tr -cd 'a-zA-Z0-9').service"
group="/sys/fs/cgroup/system.slice/$unit"
started=0

scope_empty() {
    [[ -r /sys/fs/cgroup/system.slice && -x /sys/fs/cgroup/system.slice ]] || return 1
    if [[ ! -e "$group" ]]; then
        return 0
    fi
    [[ -d "$group" && -r "$group/cgroup.events" ]] &&
        awk '$1 == "populated" { n++; if ($0 == "populated 0") empty++ }
             END { exit !(n == 1 && empty == 1) }' "$group/cgroup.events"
}

cleanup() {
    local result=$?
    trap - EXIT
    if [[ "$started" == 1 ]]; then
        sudo systemctl stop "$unit" >/dev/null 2>&1 || true
        sudo systemctl reset-failed "$unit" >/dev/null 2>&1 || true
        if ! scope_empty; then
            echo "Service scope cleanup unconfirmed; retaining private files" >&2
            exit 1
        fi
    fi
    rm -rf -- "$private_root"
    exit "$result"
}
trap cleanup EXIT

# No --collect: retain failed unit metadata until evidence has been checked.
# Bound both startup fixture lifetime and the supervisor's stop escalation.
[[ "$(systemctl show "$unit" --property=LoadState --value)" == not-found ]]
[[ ! -e "$group" ]]
started=1
service_options=()
if [[ "$mode" == rust-preflight ]]; then
    # A successful transient unit can be unloaded before the first poll
    # after exit. Retain its exit evidence until we explicitly stop it.
    service_options+=(--remain-after-exit)
fi
service_env=()
if [[ "$mode" != node ]]; then
    service_env=(
        --setenv=HOME="$HOME" --setenv=PATH="$PATH"
        --setenv=TMPDIR="$temporary"
        --setenv=COCOS_TEST_OWNER_DEATH_CONTROL="$control"
        --setenv=COCOS_CHROMIUM_NO_SANDBOX=1
        --setenv=COCOS_TEST_CHROME="$(command -v google-chrome)"
        --setenv=COCOS_MANAGED_GAME_NODE="$node_bin"
        --setenv=COCOS_MANAGED_GAME_ENGINE="$GITHUB_WORKSPACE"
    )
    service_command=("$test_bin" --ignored --exact "$test_name" --nocapture)
else
    service_command=("$node_bin" "$GITHUB_WORKSPACE/scripts/managed-game/linux-owner-death-fixture.mjs" "$control")
fi
sudo systemd-run --unit="$unit" --slice=system.slice \
    "${service_options[@]}" \
    --property=Type=exec --property=Delegate=yes \
    --property=User="$(id -un)" \
    --property=WorkingDirectory="$workdir" \
    --property=Restart=no --property=KillMode=control-group \
    --property=SendSIGKILL=yes --property=TimeoutStopSec=5s \
    --property=RuntimeMaxSec="${runtime_max}s" \
    "${service_env[@]}" "${service_command[@]}"

if [[ "$mode" == rust-preflight ]]; then
    # Observe the retained main exit and an empty kernel scope *before*
    # stop. A fallback stop cannot turn a leaking worker into a pass.
    for ((i=0; i<ready_polls; i++)); do
        substate="$(systemctl show "$unit" --property=SubState --value)"
        case "$substate" in
            start*|running) ;;
            *) break ;;
        esac
        sleep 0.1
    done
    state="$(systemctl show "$unit" --property=ActiveState --value)"
    result="$(systemctl show "$unit" --property=Result --value)"
    code="$(systemctl show "$unit" --property=ExecMainCode --value)"
    status="$(systemctl show "$unit" --property=ExecMainStatus --value)"
    if [[ "$state" != active || "$substate" != exited || "$result" != success || "$code" != 1 || "$status" != 0 ]] || ! scope_empty; then
        echo "Rust preflight failed: service did not exit successfully with empty scope" >&2
        sudo journalctl --unit="$unit" --no-pager -n 30 >&2 || true
        exit 1
    fi
    for marker in "$control/owner-ready" "$control/terminate-owner"; do
        [[ ! -e "$marker" && ! -L "$marker" ]]
    done
    sudo systemctl stop "$unit"
    [[ "$(systemctl show "$unit" --property=ActiveState --value)" == inactive ]]
    scope_empty
    started=0
    echo "Verified Rust host-death recovery under asynchronous supervisor environment; no owner death claimed"
    exit 0
fi

for ((i=0; i<ready_polls; i++)); do
    if [[ -f "$control/owner-ready" && ! -L "$control/owner-ready" && ! -s "$control/owner-ready" ]]; then
        break
    fi
    state="$(systemctl show "$unit" --property=ActiveState --value)"
    if [[ "$state" != active && "$state" != activating ]]; then
        echo "Owner service exited before readiness: $state" >&2
        sudo journalctl --unit="$unit" --no-pager -n 30 >&2 || true
        exit 1
    fi
    sleep 0.1
done
[[ -f "$control/owner-ready" && ! -L "$control/owner-ready" && ! -s "$control/owner-ready" ]]
[[ "$(systemctl show "$unit" --property=ActiveState --value)" == active ]]
[[ "$(systemctl show "$unit" --property=ControlGroup --value)" == "/system.slice/$unit" ]]
[[ "$(systemctl show "$unit" --property=KillMode --value)" == control-group ]]
[[ "$(systemctl show "$unit" --property=SendSIGKILL --value)" == yes ]]
[[ "$(systemctl show "$unit" --property=Delegate --value)" == yes ]]
[[ "$(systemctl show "$unit" --property=Restart --value)" == no ]]
grep -Fx 'populated 1' "$group/cgroup.events"
# The fixture observes a private file and terminates itself, not a PID
# selected by this external script.
( set -o noclobber; : > "$control/terminate-owner" )

for ((i=0; i<200; i++)); do
    if [[ "$(systemctl show "$unit" --property=ActiveState --value)" == failed ]] && scope_empty; then
        break
    fi
    sleep 0.1
done
[[ "$(systemctl show "$unit" --property=ActiveState --value)" == failed ]]
[[ "$(systemctl show "$unit" --property=Result --value)" == signal ]]
# CLD_KILLED = 2, SIGKILL = 9; require actual main process death.
[[ "$(systemctl show "$unit" --property=ExecMainCode --value)" == 2 ]]
[[ "$(systemctl show "$unit" --property=ExecMainStatus --value)" == 9 ]]
scope_empty
echo "Verified owner SIGKILL and empty or removed service cgroup"
