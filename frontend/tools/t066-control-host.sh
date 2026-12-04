#!/usr/bin/env bash
set -euo pipefail
umask 077

mode=${1:-}
metadata=${2:-}
expected_ref=refs/heads/diagnostic/t066-controls-520
if [[ ${GITHUB_REF:-} != "$expected_ref" || ${GITHUB_EVENT_NAME:-} != workflow_dispatch ||
      ! ${GITHUB_RUN_ID:-} =~ ^[0-9]+$ || ${GITHUB_RUN_ATTEMPT:-} != 1 || ${GITHUB_JOB:-} != consumer ||
      ! ${GITHUB_SHA:-} =~ ^[0-9a-f]{40}$ || $(pwd -P) != "$GITHUB_WORKSPACE" ]]; then exit 70; fi
run="gha-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT-consumer-unit"
run_dir="target/feature010-evidence/$run"
[[ "$metadata" == "$run_dir/ci-metadata.json" && -f "$metadata" && ! -L "$metadata" ]] || exit 70
node -e 'const m=require("./"+process.argv[1]); if(m.matrix.control!=="cancel" || m.runId!==process.argv[2] || m.checkout.head!==process.env.GITHUB_SHA) process.exit(70)' "$metadata" "$run"
name="feature010-$run"
state="$RUNNER_TEMP/t066-control-$run"
witness="$state/t066-520-cancel-ready-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT.json"

if [[ "$mode" == start ]]; then
  mkdir -m 0700 -- "$state"
  setsid bash -c 'set +e; bash frontend/tools/evidence.sh --sandbox-ci "$1"; result=$?; printf "%d\n" "$result" >"$2"; exit "$result"' \
    t066-supervisor "$metadata" "$state/supervisor.exit" >"$state/supervisor.log" 2>&1 < /dev/null &
  supervisor=$!
  printf '%s\n' "$supervisor" >"$state/supervisor.pid"
  start_cleanup() {
    if [[ ! -s "$witness" ]]; then
      if docker inspect --type container "$name" >/dev/null 2>&1; then
        docker kill --signal=TERM "$name" >/dev/null 2>&1 || true
      else
        kill -TERM -- "-$supervisor" 2>/dev/null || true
      fi
    fi
  }
  trap start_cleanup EXIT
  for ((tick=0; tick<240; tick++)); do
    [[ ! -f "$state/supervisor.exit" ]] || exit 70
    if docker cp "$name:$GITHUB_WORKSPACE/$run_dir/control-ready.txt" - 2>/dev/null |
      tar -xOf - 2>/dev/null | cmp -s - <(printf 'T066_UNIT_REPORTER_ACTIVE 16\n'); then
      settings=$(docker inspect --format '{{.State.Status}}|{{.Config.User}}|{{.HostConfig.CapDrop}}|{{.HostConfig.SecurityOpt}}|{{.HostConfig.ReadonlyRootfs}}' "$name")
      [[ "$settings" == 'running|2000:2000|[ALL]|[no-new-privileges]|true' ]] || exit 70
      snapshot=$(docker top "$name" -eo pid,args)
      printf '%s\n' "$snapshot" | awk '($1 ~ /^[0-9]+$/) && ($0 ~ /\/reconcile.mjs run / || $0 ~ /\/vitest.mjs run /) {print $1}' >"$state/tracked.pids"
      [[ "$snapshot" == *'/reconcile.mjs run '* && "$snapshot" == *'/vitest.mjs run '* ]] || exit 70
      pids=$(awk 'END{print NR+0}' "$state/tracked.pids")
      (( pids >= 2 && pids <= 8 )) || exit 70
      printf '{"phase":"vitest-reporter-finalization","sha":"%s","runId":%s,"attempt":1,"job":"consumer","startedCases":16,"trackedProcesses":%d,"isolationSettingsVerified":true}\n' \
        "$GITHUB_SHA" "$GITHUB_RUN_ID" "$pids" >"$witness"
      printf 'witness=%s\n' "$witness" >>"$GITHUB_OUTPUT"
      exit 0
    fi
    sleep 1
  done
  exit 70
fi

[[ "$mode" == wait && -s "$witness" && -s "$state/supervisor.pid" && -s "$state/tracked.pids" ]] || exit 70
supervisor=$(cat "$state/supervisor.pid")
[[ "$supervisor" =~ ^[0-9]+$ ]] || exit 70

interrupt() {
  local incoming=$1 exit_code=$2 forwarded=false container_absent=false volume_absent=false group_absent=false
  local count=0 pid result=null cleaned=null candidate=null transfer=null isolated=null
  trap '' INT TERM HUP
  set +e
  printf 'T066_CANCEL_RECEIVED %s\n' "$incoming"
  if timeout 2s docker kill --signal=TERM "$name" >/dev/null 2>&1; then forwarded=true; fi
  for ((tick=0; tick<22; tick++)); do
    [[ ! -s "$state/supervisor.exit" ]] || break
    sleep 0.18
  done
  if [[ -s "$state/supervisor.exit" ]]; then
    read -r result <"$state/supervisor.exit"
    [[ "$result" =~ ^[0-9]+$ ]] || result=null
  fi
  if docker info >/dev/null 2>&1; then
    docker inspect --type container "$name" >/dev/null 2>&1 || container_absent=true
    docker volume inspect "$name-work" >/dev/null 2>&1 || volume_absent=true
  fi
  kill -0 -- "-$supervisor" 2>/dev/null || group_absent=true
  while read -r pid; do
    if [[ "$pid" =~ ^[0-9]+$ ]] && kill -0 "$pid" 2>/dev/null; then (( count++ )); fi
  done <"$state/tracked.pids"
  if [[ -s "$run_dir/sandbox.json" ]]; then
    read -r cleaned candidate transfer isolated < <(node -e 'const r=require("./"+process.argv[1]);const ok=x=>x===null||x===true||x===false||Number.isInteger(x);for(const k of ["cleaned","candidateExit","transferExit","isolated"]) if(!ok(r[k])) process.exit(70);console.log(`${r.cleaned} ${r.candidateExit} ${r.transferExit} ${r.isolated}`)' "$run_dir/sandbox.json")
  fi
  printf 'T066_CANCEL_FINAL {"signal":"%s","forwarded":%s,"supervisorExit":%s,"candidateExit":%s,"transferExit":%s,"sandboxIsolated":%s,"sandboxCleaned":%s,"containerAbsent":%s,"volumeAbsent":%s,"groupAbsent":%s,"trackedRemaining":%d}\n' \
    "$incoming" "$forwarded" "$result" "$candidate" "$transfer" "$isolated" "$cleaned" "$container_absent" "$volume_absent" "$group_absent" "$count"
  rm -f -- "$witness" "$state/supervisor.exit" "$state/supervisor.pid" "$state/supervisor.log" "$state/tracked.pids"
  rmdir -- "$state" 2>/dev/null || true
  exit "$exit_code"
}
trap 'interrupt INT 130' INT
trap 'interrupt TERM 143' TERM
trap 'interrupt HUP 129' HUP
while [[ ! -s "$state/supervisor.exit" ]]; do sleep 0.25; done
result=$(cat "$state/supervisor.exit")
[[ "$result" =~ ^[1-9][0-9]*$ ]] || exit 70
exit "$result"
