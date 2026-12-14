#!/usr/bin/env bash
# CI-only external supervisor proof. No externally supplied PID/unit/path.
set -euo pipefail
: "$GITHUB_WORKSPACE"
node_bin="$(command -v node)"
control="$(mktemp -d)"
unit="cocos-owner-death-$(basename "$control" | tr -cd 'a-zA-Z0-9').service"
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
    rm -rf -- "$control"
    exit "$result"
}
trap cleanup EXIT

# No --collect: retain failed unit metadata until evidence has been checked.
# Bound both startup fixture lifetime and the supervisor's stop escalation.
[[ "$(systemctl show "$unit" --property=LoadState --value)" == not-found ]]
[[ ! -e "$group" ]]
started=1
sudo systemd-run --unit="$unit" --slice=system.slice \
    --property=Type=exec --property=Delegate=yes \
    --property=User="$(id -un)" \
    --property=WorkingDirectory="$GITHUB_WORKSPACE" \
    --property=Restart=no --property=KillMode=control-group \
    --property=SendSIGKILL=yes --property=TimeoutStopSec=5s \
    --property=RuntimeMaxSec=45s \
    "$node_bin" "$GITHUB_WORKSPACE/scripts/managed-game/linux-owner-death-fixture.mjs" "$control"

for ((i=0; i<200; i++)); do
    if [[ -f "$control/owner-ready" && ! -L "$control/owner-ready" && ! -s "$control/owner-ready" ]]; then
        break
    fi
    sleep 0.1
done
[[ -f "$control/owner-ready" && ! -L "$control/owner-ready" && ! -s "$control/owner-ready" ]]
[[ "$(systemctl show "$unit" --property=ActiveState --value)" == active ]]
[[ "$(systemctl show "$unit" --property=ControlGroup --value)" == "/system.slice/$unit" ]]
[[ "$(systemctl show "$unit" --property=KillMode --value)" == control-group ]]
[[ "$(systemctl show "$unit" --property=SendSIGKILL --value)" == yes ]]
[[ "$(systemctl show "$unit" --property=Delegate --value)" == yes ]]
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
