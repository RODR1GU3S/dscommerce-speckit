#!/usr/bin/env bash
# Usage: bash frontend/tools/evidence.sh PLAN.json RUN_ID STAGE
# CI preparation: bash frontend/tools/evidence.sh --prepare-ci
# CI execution: bash frontend/tools/evidence.sh --sandbox-ci METADATA.json
# CI publication: bash frontend/tools/evidence.sh --collect-ci METADATA.json
# The coordinator owns tool exits; this launcher captures its own child immediately.
set -u
set -o pipefail

if [ "$#" -eq 1 ] && [ "$1" = --prepare-ci ]; then
  node --input-type=module - <<'NODE'
import { execFileSync } from 'node:child_process';
import { appendFileSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';

const env = process.env;
const commandOutput = (command, args) =>
  execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd();
const git = (...args) => commandOutput('git', args);
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const writeJson = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
const requireCi = (condition, code) => {
  if (!condition) throw new Error(code);
};

try {
  const ref = env.GITHUB_REF;
  const server = env.GITHUB_SERVER_URL;
  const repository = env.GITHUB_REPOSITORY;
  requireCi(env.GITHUB_ACTIONS === 'true' && env.GITHUB_OUTPUT && ref &&
    /^https:\/\/[A-Za-z0-9.-]+(?::[0-9]+)?$/.test(server ?? '') &&
    /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository ?? ''), 'E010_CI_ENVIRONMENT');
  const event = env.GITHUB_EVENT_NAME;
  requireCi(['pull_request', 'push', 'workflow_dispatch'].includes(event), 'E010_CI_EVENT');

  const featureDirectory = 'specs/010-jornada-consumidora';
  const matrix = JSON.parse(env.FEATURE010_CI_MATRIX);
  const { stage, context } = matrix;
  const job = env.GITHUB_JOB;
  const workflowRunId = env.GITHUB_RUN_ID;
  const attempt = env.GITHUB_RUN_ATTEMPT;
  const digits = /^[1-9][0-9]*$/;
  const segment = /^[a-z][a-z0-9_-]{0,63}$/;
  requireCi(segment.test(stage ?? '') && segment.test(job ?? '') &&
    digits.test(workflowRunId ?? '') && digits.test(attempt ?? '') &&
    ['none', 'root', '/api'].includes(context), 'E010_CI_IDENTITY');
  // The stage name distinguishes context and selection within the matrix job.
  const runId = ['gha', workflowRunId, attempt, job, stage].join('-');
  requireCi(runId.length <= 96, 'E010_CI_IDENTITY');
  const artifactName = 'feature010-' + runId;
  const runDirectory = 'target/feature010-evidence/' + runId;
  const evidenceDirectory = runDirectory + '/' + stage;
  const metadataFile = runDirectory + '/ci-metadata.json';

  const workspace = realpathSync(env.GITHUB_WORKSPACE);
  const cleanCheckout = process.cwd() === workspace && git('rev-parse', '--show-toplevel') === workspace &&
    git('rev-parse', '--is-shallow-repository') === 'false' &&
    git('branch', '--show-current') === '' &&
    git('status', '--porcelain=v1', '--untracked-files=all', '--ignored=matching') === '';
  requireCi(cleanCheckout, 'E010_CI_CHECKOUT');
  const head = git('rev-parse', '--verify', 'HEAD');
  const main = git('rev-parse', '--verify', 'refs/remotes/origin/main^{commit}');
  requireCi(head === env.GITHUB_SHA, 'E010_CI_HEAD');

  let merge;
  if (event === 'pull_request') {
    const pr = readJson(env.GITHUB_EVENT_PATH).pull_request;
    const [base, source, ...extra] = git('show', '-s', '--format=%P', head).split(' ');
    requireCi(/^refs\/pull\/[1-9][0-9]*\/merge$/.test(ref) &&
      pr?.base?.ref === 'main' && base === pr.base.sha &&
      source && source === pr.head?.sha && extra.length === 0, 'E010_CI_PR_MERGE');
    merge = { sha: head, parents: [base, source] };
  }

  const versions = readJson('frontend/package.json').engines;
  requireCi(versions.node === process.versions.node, 'E010_CI_NODE_VERSION');
  requireCi(versions.npm === commandOutput('npm', ['--version']), 'E010_CI_NPM_VERSION');
  const featureFile = '.specify/feature.json';
  requireCi(lstatSync('.specify').isDirectory() && lstatSync(featureDirectory).isDirectory() &&
    !lstatSync('target', { throwIfNoEntry: false }), 'E010_CI_LAYOUT');
  git('check-ignore', '--quiet', '--', featureFile);
  git('check-ignore', '--quiet', '--', evidenceDirectory);

  // Recreate the references and ignored inputs expected by reconcile.mjs.
  git('update-ref', 'refs/heads/main', main, '0'.repeat(main.length));
  requireCi(git('rev-parse', '--verify', 'main') === main, 'E010_CI_MAIN');
  writeJson(featureFile, { feature_directory: featureDirectory });
  mkdirSync('target/feature010-evidence', { recursive: true, mode: 0o700 });
  mkdirSync(runDirectory, { mode: 0o700 });
  // Leave creation of the stage itself to the coordinator's exclusive mkdir.
  writeJson(metadataFile, {
    feature: '010',
    featureDirectory,
    event,
    ref,
    runUrl: server + '/' + repository + '/actions/runs/' + workflowRunId,
    workflowRunId,
    attempt,
    job,
    checkout: { head, main, merge },
    runId,
    stage,
    context,
    artifactName,
    evidenceDirectory,
    environment: { os: process.platform, arch: process.arch, versions },
    criteria: [featureDirectory + '/tasks.md', featureDirectory + '/contracts/validation-matrix.md'],
    matrix,
  });
  appendFileSync(env.GITHUB_OUTPUT, [
    'run-id=' + runId,
    'stage=' + stage,
    'artifact-name=' + artifactName,
    'evidence-directory=' + evidenceDirectory,
    'metadata-file=' + metadataFile,
  ].join('\n') + '\n');
} catch (error) {
  // Report a fixed diagnostic without echoing event data or filesystem input.
  const code = /^E010_CI_[A-Z_]+$/.test(error.message) ? error.message : 'E010_CI_PREPARATION';
  console.error(code);
  process.exitCode = 70;
}
NODE
  exit "$?"
fi

# CI supervisor runs on the hosted worker. Only the pinned toolchains and
# verified Playwright distribution enter the administrative build context.
if [[ "$#" -eq 2 && "$1" == --sandbox-ci ]]; then
  set -e
  umask 077
  metadata=$2
  workspace=$(pwd -P)
  if ! [[ "$metadata" =~ ^target/feature010-evidence/gha-[a-z0-9_-]{1,92}/ci-metadata\.json$ &&
          -f "$metadata" && ! -L "$metadata" && "$workspace" == "$GITHUB_WORKSPACE" &&
          "$workspace" =~ ^/[A-Za-z0-9._/-]+$ ]]; then
    printf '%s\n' E010_CI_SANDBOX_LAYOUT >&2
    exit 70
  fi
  run_directory=${metadata%/*}
  name=feature010-${run_directory##*/}
  image=$name
  container=$name
  volume=$name-work
  private=$(mktemp -d "$RUNNER_TEMP/feature010.XXXXXXXX")
  base=sha256:168a88cc61bdd95c8f871e3903d4e0a525e340c2b28a70dadd6d1503ecc7c391
  provision_exit=null
  candidate_exit=null
  transfer_exit=null
  isolation=false
  volume_created=false
  container_started=false
  cleanup() {
    local exit_code=$? cleaned=true
    trap - EXIT
    set +e
    if [[ "$container_started" == true ]] &&
       docker inspect "$container" > /dev/null 2>&1; then
      docker rm -f "$container" > /dev/null 2>&1 || cleaned=false
    fi
    if [[ "$volume_created" == true ]]; then
      docker volume rm "$volume" > /dev/null 2>&1 || cleaned=false
    fi
    rm -rf -- "$private" || cleaned=false
    printf '{"image":"%s","provisionExit":%s,"candidateExit":%s,"transferExit":%s,"isolated":%s,"cleaned":%s}\n' \
      "$base" "$provision_exit" "$candidate_exit" "$transfer_exit" "$isolation" "$cleaned" \
      > "$run_directory/sandbox.json" || { if (( exit_code == 0 )); then exit_code=70; fi; }
    if (( exit_code == 0 )) && [[ "$cleaned" == false ]]; then exit_code=70; fi
    if (( exit_code != 0 )); then
      printf 'E010_CI_SANDBOX provision=%s candidate=%s transfer=%s\n' \
        "$provision_exit" "$candidate_exit" "$transfer_exit" >&2
    fi
    exit "$exit_code"
  }
  trap cleanup EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  trap 'exit 129' HUP

  layer=$(node -e 'const m = JSON.parse(require("node:fs").readFileSync(process.argv[1])); process.stdout.write(m.matrix.layer)' "$metadata")
  browser=0
  case "$layer" in
    B|R) browser=1 ;;
    build|U|I) ;;
    *) exit 70 ;;
  esac
  mkdir -p "$private/build/java" "$private/input"
  cp -a "$(dirname "$(dirname "$(command -v node)")")" "$private/build/node"
  if [[ "$layer" == R ]]; then
    cp -a "$JAVA_HOME/." "$private/build/java/"
  fi
  git bundle create "$private/input/source.bundle" HEAD refs/remotes/origin/main >"$private/bundle.log" 2>&1
  cp -- "$metadata" "$private/input/ci-metadata.json"
  cp -- .specify/feature.json "$private/input/feature.json"

  cat >"$private/build/Dockerfile" <<'T066_DOCKER'
ARG BASE
FROM docker.io/library/ubuntu@$BASE
ARG BROWSER
ENV PATH=/opt/node/bin:/opt/java/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
COPY node/ /opt/node/
COPY java/ /opt/java/
RUN set -eu; apt-get update -qq; \
    DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      ca-certificates git passwd procps unzip wget; \
    groupadd --gid 2000 candidate; \
    useradd --uid 2000 --gid 2000 --no-create-home --home-dir /tmp/feature010-home candidate; \
    install -d -m 0755 /input /work; \
    if [ "$BROWSER" = 1 ]; then \
      mkdir /tmp/playwright; cd /tmp/playwright; \
      npm pack --ignore-scripts --registry=https://registry.npmjs.org playwright-core@1.64.1; \
      printf '%s  %s\n' \
        042e2cf32e9211503a435ad2c594eda3c848d4a508df15e51c6660bc6a8fe08a8f748fdae855fd1f6f480cdcfbbcaa3d976d5be8b7d8a2c49c3cbe8cdf1c720d \
        playwright-core-1.64.1.tgz | sha512sum --check --status; \
      tar -xzf playwright-core-1.64.1.tgz; \
      node package/cli.js install-deps chromium firefox webkit; \
      dpkg --audit > /tmp/package-audit; test ! -s /tmp/package-audit; \
      node package/cli.js install-deps --dry-run chromium firefox webkit; \
      cd /; rm -rf /tmp/playwright /tmp/package-audit; \
    fi; rm -rf /var/lib/apt/lists/*
USER 2000:2000
T066_DOCKER

  cat >"$private/input/launch.sh" <<'T066_LAUNCH'
set -euo pipefail
umask 077
[[ "$(id -u):$(id -g):$(id -G)" == 2000:2000:2000 ]] || exit 70
awk '/^NoNewPrivs:/ { nnp=$2==1 } /^Cap(Inh|Prm|Eff|Bnd|Amb):/ {
  caps++; if ($2 !~ /^0+$/) bad=1
} END { exit !(nnp && caps==5 && !bad) }' /proc/self/status || exit 70
! command -v sudo >/dev/null || exit 70
! su -s /bin/sh root -c true </dev/null >/dev/null 2>&1 || exit 70
[[ ! -w /input && ! -w /etc && ! -w /opt &&
   ! -e /run/docker.sock && ! -e /run/containerd/containerd.sock &&
   ! -e /run/podman/podman.sock ]] || exit 70
printf '%s\n' E010_CI_ISOLATED
exec >/dev/null 2>&1
export HOME=/tmp/feature010-home
mkdir "$HOME"
if [[ -x /opt/java/bin/java ]]; then export JAVA_HOME=/opt/java; fi
git init --quiet
git fetch --quiet --no-tags /input/source.bundle HEAD refs/remotes/origin/main:refs/remotes/origin/main
git checkout --quiet --detach FETCH_HEAD
[[ "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]] || exit 70
git update-ref refs/heads/main refs/remotes/origin/main
cp -- /input/feature.json .specify/feature.json
mkdir -p "${1%/*}"
cp -- /input/ci-metadata.json "$1"
new_home="$GITHUB_WORKSPACE/target/feature010-home"
[[ -d target && ! -L target && "$(realpath -e -- target)" == "$GITHUB_WORKSPACE/target" ]] || exit 70
git check-ignore --quiet -- "$new_home" || exit 70
mkdir -m 0700 -- "$new_home"
export HOME="$new_home"
exec bash frontend/tools/evidence.sh --run-ci "$1"
T066_LAUNCH

  # Receive data from the stopped container, never its Git directory or tools.
  # Reject links, traversal, collisions and oversized archives before importing.
  cat >"$private/import.py" <<'T066_IMPORT'
import pathlib
import shutil
import sys
import tarfile
import tempfile

destination = pathlib.Path(sys.argv[1])
metadata = (destination / "ci-metadata.json").read_bytes()
limit = 64 * 1024 * 1024
seen = set()
size = 0
with tempfile.TemporaryDirectory(prefix=".import-", dir=destination) as staging:
    root = pathlib.Path(staging)
    with tarfile.open(fileobj=sys.stdin.buffer, mode="r|") as archive:
        for member in archive:
            name = pathlib.PurePosixPath(member.name)
            parts = name.parts
            if name.is_absolute() or ".." in parts or "\\" in member.name:
                raise ValueError("unsafe path")
            if not parts and member.isdir():
                continue
            if (not parts or name in seen or len(seen) >= 8192
                    or parts[0] in {"sandbox.json", "publication"}
                    or parts[0].endswith(".tar.gz")):
                raise ValueError("unexpected path")
            seen.add(name)
            target = root.joinpath(*parts)
            if member.isdir():
                target.mkdir(parents=True, exist_ok=True)
            elif member.isreg() and 0 <= member.size <= limit:
                size += member.size
                if size > 8 * limit:
                    raise ValueError("oversized evidence")
                with archive.extractfile(member) as source:
                    if parts == ("ci-metadata.json",):
                        if member.size != len(metadata) or source.read() != metadata:
                            raise ValueError("metadata changed")
                    else:
                        target.parent.mkdir(parents=True, exist_ok=True)
                        with target.open("xb") as output:
                            shutil.copyfileobj(source, output)
            else:
                raise ValueError("unexpected archive member")
    if pathlib.PurePosixPath("ci-metadata.json") not in seen:
        raise ValueError("metadata missing")
    entries = list(root.iterdir())
    if any((destination / entry.name).exists() or (destination / entry.name).is_symlink()
           for entry in entries):
        raise ValueError("destination collision")
    for entry in entries:
        entry.rename(destination / entry.name)
T066_IMPORT

  chmod 0755 "$private/input"
  chmod 0444 "$private/input/"*
  provision_exit=0
  docker build --pull --build-arg "BASE=$base" --build-arg "BROWSER=$browser" \
    -t "$image" "$private/build" >"$private/build.log" 2>&1 || provision_exit=$?
  (( provision_exit == 0 )) || exit "$provision_exit"
  docker volume create "$volume" >"$private/volume.log" 2>&1
  volume_created=true
  docker run --rm --network none --user 0:0 --read-only --entrypoint /usr/bin/install \
    --mount "type=volume,src=$volume,dst=/work" "$image" -d -m 0700 -o 2000 -g 2000 /work \
    >"$private/volume-init.log" 2>&1
  container_started=true
  candidate_exit=0
  docker run --name "$container" --init --user 2000:2000 --cap-drop ALL --security-opt no-new-privileges \
    --read-only --pids-limit 512 --shm-size 512m --tmpfs /tmp:rw,nosuid,nodev,mode=1777 \
    --mount "type=volume,src=$volume,dst=$workspace,volume-nocopy" --workdir "$workspace" \
    --mount "type=bind,src=$private/input,dst=/input,readonly" \
    --env CI=true --env GITHUB_ACTIONS=true --env "GITHUB_WORKSPACE=$workspace" \
    --env GITHUB_SHA --env GITHUB_JOB --env GITHUB_RUN_ID --env GITHUB_RUN_ATTEMPT --env RUNNER_TRACKING_ID \
    "$image" bash /input/launch.sh "$metadata" >"$private/candidate.stdout" 2>"$private/candidate.stderr" \
    || candidate_exit=$?
  if [[ "$(docker inspect --format '{{.State.Status}}' "$container" 2>/dev/null)" == exited ]] &&
     printf '%s\n' E010_CI_ISOLATED | cmp -s - "$private/candidate.stdout"; then
    isolation=true
    transfer_exit=0
    docker cp "$container:$workspace/$run_directory/." - 2>"$private/copy.log" |
      python3 -I "$private/import.py" "$run_directory" >"$private/import.log" 2>&1 || transfer_exit=$?
  fi
  (( candidate_exit == 0 )) || exit "$candidate_exit"
  [[ "$isolation" == true && "$transfer_exit" == 0 ]] || exit 70
  exit 0
fi

if [[ "$#" -gt 0 && ( "$1" == --run-ci || "$1" == --discover-ci || "$1" == --collect-ci ) ]]; then
  exec node --input-type=module - "$@" <<'CI_NODE'
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { appendFileSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { delimiter, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [mode, metadataPath, ...args] = process.argv.slice(2);
const maven = ['--batch-mode', '--no-transfer-progress'];
const browsers = ['chromium', 'firefox', 'webkit'];
const buildChecks = ['typecheck:none', 'build:root', 'build:/api'];
const jhClass = 'com.devsuperior.dscommerce.config.ConsumerJourneySupportTest';
const surefire = 'org.apache.maven.plugins:maven-surefire-plugin:3.2.5';
const dependency = 'org.apache.maven.plugins:maven-dependency-plugin:3.6.1:';
const help = 'org.apache.maven.plugins:maven-help-plugin:3.4.1:';
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const requireCi = (condition, code) => { if (!condition) throw new Error(code); };
const write = (file, value) => writeFileSync(file, value, { flag: 'wx', mode: 0o600 });
const writeJson = (file, value) => write(file, JSON.stringify(value, null, 2) + '\n');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const git = (cwd, argv) => execFileSync('git', argv, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
let validationDirectory;
const maxOutput = 64 * 1024 * 1024;
let interruption;
let stopActiveProcess;
const onInterrupt = (signal) => {
  interruption ??= signal;
  stopActiveProcess?.(signal);
};
const interruptHandlers = ['SIGINT', 'SIGTERM', 'SIGHUP'].map(signal => [signal, () => onInterrupt(signal)]);

function childEnvironment(overrides) {
  const env = { ...process.env, ...overrides };
  const names = ['PATH', 'HOME', 'USER', 'LOGNAME', 'LANG', 'LC_ALL', 'TZ', 'TMPDIR', 'JAVA_HOME', 'CI',
    'GITHUB_ACTIONS', 'GITHUB_WORKSPACE', 'GITHUB_SHA', 'GITHUB_JOB', 'GITHUB_RUN_ID', 'GITHUB_RUN_ATTEMPT',
    'RUNNER_TRACKING_ID',
    'CONSUMER_API_CONTEXT', 'VITE_API_CONTEXT', 'CONSUMER_BASE_URL', 'API_PROXY_TARGET',
    'PLAYWRIGHT_JSON_OUTPUT_NAME', 'CONSUMER010_TEST_CLASSPATH'];
  return Object.fromEntries(names.filter(name => env[name] !== undefined).map(name => [name, env[name]]));
}

// The outer CI caller owns one Linux process group per command. Nested
// discovery and the existing coordinator stay in that same group.
function ownedProcess(executable, argv, options) {
  requireCi(process.platform === 'linux', 'E010_CI_PROCESS_PLATFORM');
  requireCi(!interruption, 'E010_CI_INTERRUPTED');
  return new Promise((resolveProcess) => {
    const child = spawn(executable, argv, { stdio: ['ignore', 'pipe', 'pipe'], ...options, detached: true });
    const output = { stdout: [], stderr: [] };
    let error;
    let result;
    let timer;
    let groupSignalled = false;

    const signalGroup = (signal) => {
      if (!child.pid) return false;
      try { process.kill(-child.pid, signal); return true; }
      catch (failure) {
        if (failure.code !== 'ESRCH') error ??= failure;
        return false;
      }
    };
    const finish = () => {
      if (!result || timer) return;
      stopActiveProcess = undefined;
      resolveProcess({ ...result, error, stdout: Buffer.concat(output.stdout), stderr: Buffer.concat(output.stderr) });
    };
    const stop = (signal) => {
      if (timer) return;
      groupSignalled = signalGroup(signal);
      timer = setTimeout(() => {
        if (groupSignalled) signalGroup('SIGKILL');
        groupSignalled = false;
        if (result) {
          timer = undefined;
          finish();
        } else {
          // Let the pipes close after the kill before treating capture as incomplete.
          timer = setTimeout(() => {
            timer = undefined;
            if (!result) {
              error ??= new Error('E010_CI_PROCESS');
              child.stdout?.destroy();
              child.stderr?.destroy();
            }
            finish();
          }, 250);
        }
      }, 750);
    };
    stopActiveProcess = stop;
    child.once('spawn', () => { if (interruption) stop(interruption); });
    child.once('error', failure => { error ??= failure; });
    child.once('exit', () => stop('SIGTERM'));
    child.once('close', (code, signal) => {
      result = { status: Number.isInteger(code) && code >= 0 ? code : null, signal };
      if (timer && !groupSignalled) {
        clearTimeout(timer);
        timer = undefined;
      }
      finish();
    });
    for (const stream of ['stdout', 'stderr']) {
      let size = 0;
      child[stream]?.on('data', (chunk) => {
        size += chunk.length;
        if (size <= maxOutput) output[stream].push(chunk);
        else {
          error ??= new Error('E010_CI_PROCESS');
          stop('SIGTERM');
        }
      });
    }
  });
}

function checkCheckout(repo, head) {
  requireCi(git(repo, ['rev-parse', 'HEAD']).trimEnd() === head &&
    git(repo, ['branch', '--show-current']) === '' &&
    git(repo, ['status', '--porcelain=v1', '--untracked-files=all']) === '', 'E010_CI_CHECKOUT');
}

class CommandFailure extends Error {
  constructor(status, label) {
    super('E010_CI_COMMAND_FAILED ' + label);
    this.status = status;
  }
}

// Keep the actual subordinate exit, even if evidence writing also fails.
// Never forward unscanned command logs to the Actions console.
async function command(directory, label, executable, argv, options = {}) {
  const execution = { ...options, env: childEnvironment(options.env) };
  const result = mode === '--discover-ci'
    ? spawnSync(executable, argv, { ...execution, maxBuffer: maxOutput })
    : await ownedProcess(executable, argv, execution);
  const status = result.status;
  try {
    if (Number.isInteger(status)) write(join(directory, label + '.exit'), String(status) + '\n');
    else write(join(directory, label + '.exit-unavailable.txt'), 'E010_EXIT_UNAVAILABLE\n');
  } catch {
    console.error('E010_CI_RECEIPT ' + label);
    if (Number.isInteger(status) && status !== 0) throw new CommandFailure(status, label);
    throw new Error('E010_CI_RECEIPT');
  }
  if (Number.isInteger(status) && status !== 0) throw new CommandFailure(status, label);
  requireCi(!interruption, 'E010_CI_INTERRUPTED');
  if (!Number.isInteger(status) || result.error || result.signal) throw new Error('E010_CI_PROCESS');
  return result.stdout;
}

function selection(row) {
  const { layer, stage, context } = row;
  if (layer === 'build') {
    requireCi(stage === 'typecheck-build' && context === 'none' &&
      same(row.checks.map(check => check.script + ':' + check.context), buildChecks), 'E010_CI_MATRIX');
    return;
  }
  const kind = { U: 'unit', I: 'integration', B: 'controlled', R: 'real' }[layer];
  requireCi(typeof kind === 'string', 'E010_CI_MATRIX');
  const browser = layer === 'B' || layer === 'R';
  const testDir = 'tests/' + (browser ? 'browser-' : '') + kind;
  const projects = browser ? browsers.map(name => kind + '-' + name) : [kind];
  requireCi((browser ? ['root', '/api'].includes(context) : context === 'none') &&
    stage === (browser ? kind + (context === 'root' ? '-root' : '-api') : kind) &&
    row.format === (browser ? 'playwright' : 'vitest') &&
    same(row.selection, [testDir]) && same(Object.keys(row.projects).sort(), [...projects].sort()) &&
    Number.isSafeInteger(row.expected) &&
    Object.values(row.projects).every(count => Number.isSafeInteger(count) && count > 0) &&
    Object.values(row.projects).reduce((sum, count) => sum + count, 0) === row.expected, 'E010_CI_MATRIX');
  if (layer === 'I') {
    const counts = row.contexts;
    requireCi(same(Object.keys(counts).sort(), ['/api', 'root', 'shared']) &&
      Object.values(counts).every(count => Number.isSafeInteger(count) && count > 0) &&
      Object.values(counts).reduce((sum, count) => sum + count, 0) === row.expected, 'E010_CI_MATRIX');
  }
  if (layer === 'R') requireCi(row.jh.selection === jhClass && row.jh.expected === 9 &&
    same(row.ttls, ['PT15M', 'PT2S']), 'E010_CI_JH_MATRIX');
  return { browser, projects, testDir };
}

const focusPath = 'tests/browser-real/us3-session.spec.ts';
const focusTitle = '^.*US3\\.1 reload ';
function testCommand(row, selected, discovery) {
  const file = discovery ? 'discovery.json' : 'result.json';
  if (!selected.browser) {
    const base = ['node_modules/vitest/vitest.mjs', discovery ? 'list' : 'run',
      '--config', 'vitest.config.ts', '--project', selected.projects[0], selected.testDir];
    const flags = discovery ? ['--no-static-parse', '--json={evidence}/' + file] :
      ['--reporter=json', '--outputFile.json={evidence}/' + file];
    return { executable: 'node', cwd: 'frontend', args: [...base, ...flags] };
  }
  const context = row.context === '/api' ? '/api' : '';
  const base = ['node_modules/@playwright/test/cli.js', 'test', row.focal ? focusPath : selected.testDir,
    '--config', 'playwright.evidence.config.ts', ...selected.projects.flatMap(project => ['--project', project]),
    ...(row.focal ? ['--grep', focusTitle] : [])];
  const flags = discovery ? ['--list'] : ['--output={evidence}/browser-artifacts'];
  return { executable: 'node', cwd: 'frontend', args: [...base, ...flags], env: {
    CONSUMER_API_CONTEXT: context,
    VITE_API_CONTEXT: context,
    CONSUMER_BASE_URL: 'http://127.0.0.1:5173',
    API_PROXY_TARGET: 'http://127.0.0.1:8080',
    PLAYWRIGHT_JSON_OUTPUT_NAME: '{evidence}/' + file,
  } };
}

function checkDiscovery(repo, row, selected, report, tests) {
  const folder = 'frontend/' + (row.focal ? focusPath : selected.testDir);
  if (row.focal) requireCi(tests.every(test => new RegExp(focusTitle).test(test.title)), 'E010_CI_DISCOVERY_SELECTION');
  const files = git(repo, ['ls-files', '-z', '--', folder])
    .split('\0').filter(file => file.endsWith(selected.browser ? '.spec.ts' : '.test.ts')).sort();
  requireCi(files.length > 0 && tests.length === row.expected &&
    new Set(tests.map(test => JSON.stringify(test))).size === tests.length &&
    tests.every(test => selected.projects.includes(test.project)), 'E010_CI_DISCOVERY_INVENTORY');
  let cases;
  for (const project of selected.projects) {
    const found = tests.filter(test => test.project === project);
    requireCi(found.length === row.projects[project] &&
      same([...new Set(found.map(test => test.file))].sort(), files), 'E010_CI_DISCOVERY_SELECTION');
    if (selected.browser) {
      const context = row.context === '/api' ? '/api' : '';
      const identities = found.map(test => JSON.stringify([test.file, test.title])).sort();
      requireCi(report.config.projects.find(item => item.name === project)?.metadata?.apiContext === context &&
        (!cases || same(cases, identities)), 'E010_CI_DISCOVERY_CONTEXT');
      cases = identities;
    }
  }
  if (row.layer === 'I') {
    const counts = { root: 0, '/api': 0, shared: 0 };
    for (const test of tests) {
      const suite = test.title.split(' > ')[0];
      const context = /\/ root$| root context$/.test(suite) ? 'root' :
        /\/ \/?api$| api context$/.test(suite) ? '/api' : 'shared';
      counts[context]++;
    }
    requireCi(Object.keys(counts).every(context => counts[context] === row.contexts[context]), 'E010_CI_DISCOVERY_CONTEXT');
  }
  if (row.layer === 'R' && !row.focal) {
    const contract = readFileSync(join(repo, 'specs/010-jornada-consumidora/contracts/validation-matrix.md'), 'utf8');
    const expected = contract.split('\n').map(line => line.split('|').map(cell => cell.trim()))
      .filter(cells => /^US\d+\.\d+$/.test(cells[1] ?? '') && cells[4]?.split(/\s*,\s*/).includes('R'))
      .map(cells => cells[1]).sort();
    const ids = [...new Set(tests.flatMap(test => test.title.match(/\bUS\d+\.\d+\b/g) ?? []))].sort();
    requireCi(expected.length > 0 && same(ids, expected), 'E010_CI_DISCOVERY_SCENARIOS');
  }
  return { discovered: tests.length, projects: row.projects };
}

function* browserCases(suite) {
  for (const spec of suite.specs ?? []) yield* spec.tests;
  for (const child of suite.suites ?? []) yield* browserCases(child);
}

// Source-file mode runs the real JUnit discovery and expands only the verified
// annotation-backed provider, without invoking the tests during discovery.
const discoverJH = String.raw`
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.*;
import java.util.*;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.xpath.XPathFactory;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ArgumentsSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.params.support.AnnotationConsumerInitializer;
import org.junit.platform.commons.support.AnnotationSupport;
import org.junit.platform.engine.support.descriptor.MethodSource;
import org.junit.platform.launcher.core.LauncherDiscoveryRequestBuilder;
import org.junit.platform.launcher.core.LauncherFactory;
import static org.junit.platform.engine.discovery.DiscoverySelectors.selectClass;
import static org.junit.platform.launcher.EngineFilter.includeEngines;

class DiscoverJH {
    static void require(boolean condition) {
        if (!condition) throw new IllegalStateException();
    }

    public static void main(String[] args) {
        try {
            String selection = args[0];
            var factory = DocumentBuilderFactory.newDefaultInstance();
            factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
            factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
            var pom = factory.newDocumentBuilder().parse(args[2]);
            var xpath = XPathFactory.newInstance().newXPath();
            String plugin = "/project/build/plugins/plugin[(not(groupId) or groupId='org.apache.maven.plugins') and artifactId='maven-surefire-plugin']";
            require(xpath.evaluate("string(" + plugin + "/version)", pom).equals("3.2.5"));
            for (String configuration : List.of(plugin + "/configuration",
                    plugin + "/executions/execution[id='default-test']/configuration")) {
                String retries = xpath.evaluate("string(" + configuration + "/rerunFailingTestsCount)", pom);
                require(retries.isEmpty() || retries.equals("0"));
            }
            require(Files.readString(Path.of(args[3])).contains("surefire.reportNameSuffix"));

            var request = LauncherDiscoveryRequestBuilder.request()
                .selectors(selectClass(selection)).filters(includeEngines("junit-jupiter")).build();
            var plan = LauncherFactory.create().discover(request);
            var titles = new TreeSet<String>();
            for (var root : plan.getRoots()) {
                for (var test : plan.getDescendants(root)) {
                    if (!(test.getSource().orElse(null) instanceof MethodSource source)) continue;
                    require(source.getClassName().equals(selection));
                    var method = source.getJavaMethod();
                    if (test.isTest() && !test.isContainer() && method.getParameterCount() == 0) {
                        require(titles.add(source.getMethodName()));
                        continue;
                    }
                    require(!test.isTest() && test.isContainer() && method.isAnnotationPresent(ParameterizedTest.class)
                            && method.isAnnotationPresent(ValueSource.class));
                    var sources = AnnotationSupport.findRepeatableAnnotations(method, ArgumentsSource.class);
                    require(sources.size() == 1);
                    var providerType = sources.getFirst().value();
                    require(providerType.getName().equals("org.junit.jupiter.params.provider.ValueArgumentsProvider"));
                    var constructor = providerType.getDeclaredConstructor();
                    require(constructor.trySetAccessible());
                    var provider = AnnotationConsumerInitializer.initialize(method, constructor.newInstance());
                    try (var arguments = provider.provideArguments(null)) {
                        var vectors = arguments.toList();
                        require(vectors.size() == 2);
                        for (int index = 0; index < vectors.size(); index++) {
                            var vector = vectors.get(index).get();
                            require(vector.length == 1 && vector[0].equals(index == 0 ? "" : "/api"));
                            require(titles.add(test.getLegacyReportingName() + "[" + (index + 1) + "]"));
                        }
                    }
                }
            }
            require(titles.size() == Integer.parseInt(args[1]));
            Files.writeString(Path.of(args[4]), "Effective Surefire 3.2.5; reportNameSuffix verified; retries 0; class suffix in parentheses.\n",
                StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE);
            var tests = titles.stream().map(title -> Map.of("file", selection, "title", title, "project", "surefire")).toList();
            new ObjectMapper().writeValue(System.out, Map.of("tests", tests));
        } catch (Exception | LinkageError failure) {
            System.err.println("E010_CI_JH_DISCOVERY");
            System.exit(70);
        }
    }
}
`;

async function prepareJH(repo, runDirectory, row) {
  const dir = join(runDirectory, 'jh-setup');
  mkdirSync(dir, { mode: 0o700 });
  const deps = join(dir, 'classpath.txt');
  const pom = join(dir, 'effective-pom.xml');
  const descriptor = join(dir, 'surefire-test.txt');
  const source = join(dir, 'DiscoverJH.java');
  const proof = join(dir, 'surefire-proof.txt');

  const javaVersion = (await command(dir, 'java-version', 'java', ['--version'])).toString().split('\n')[0];
  requireCi(/^openjdk 21(?:[.\s]|$)/.test(javaVersion), 'E010_CI_JAVA_VERSION');
  const receipt = join(runDirectory, 'maven-segments.json');
  const mavenVersion = (await command(dir, 'maven-wrapper-version', 'node',
    ['frontend/tools/t066-maven-segments.cjs', 'measure-api', receipt], { cwd: repo })).toString();
  requireCi(/Apache Maven 3\.9\.16(?:\s|$)/.test(mavenVersion), 'E010_CI_MAVEN_VERSION');
  const mvnw = (label, argv) => command(dir, label, './mvnw', [...maven, ...argv]);
  await mvnw('test-compile', ['test-compile', dependency + 'build-classpath', '-DincludeScope=test', '-Dmdep.outputFile=' + deps]);
  await mvnw('junit-launcher', [dependency + 'copy', '-Dartifact=org.junit.platform:junit-platform-launcher:1.10.3',
    '-DoutputDirectory=' + dir]);
  await mvnw('effective-pom', [help + 'effective-pom', '-Doutput=' + pom]);
  await mvnw('surefire-descriptor', [help + 'describe', '-Dplugin=' + surefire, '-Dgoal=test', '-Ddetail', '-Doutput=' + descriptor]);

  const dependencies = readFileSync(deps, 'utf8').trim().split(delimiter);
  requireCi(dependencies.length > 0 && dependencies.every(file => file.startsWith('/') && lstatSync(file).isFile()) &&
    dependencies.some(file => /\/h2-[^/]+\.jar$/.test(file)), 'E010_CI_TEST_CLASSPATH');
  const classes = ['target/test-classes', 'target/classes'].map(file => join(repo, file));
  const launcher = join(dir, 'junit-platform-launcher-1.10.3.jar');
  requireCi(classes.every(file => lstatSync(file).isDirectory()) &&
    lstatSync(join(classes[0], jhClass.replaceAll('.', '/') + '.class')).isFile() && lstatSync(launcher).isFile(),
  'E010_CI_TEST_CLASSPATH');
  write(source, discoverJH);
  const classpath = [...classes, ...dependencies].join(delimiter);
  return { classpath, javaVersion, plan: {
    discovery: { executable: 'java', cwd: '.', stdoutJson: true,
      args: ['-cp', classpath + delimiter + launcher, source, row.jh.selection, String(row.jh.expected), pom, descriptor, proof] },
    execute: { executable: './mvnw', cwd: '.', args: [...maven, '-Dtest=' + row.jh.selection,
      '-Dsurefire.reportNameSuffix={suffix}', 'test'] },
    surefireSuffixConfirmed: true,
    surefireClassSuffix: 'parentheses',
    surefirePluginEvidence: relative(repo, proof),
  } };
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const fingerprint = (file, bytes) => ({ file, size: bytes.length, sha256: sha256(bytes) });
const exitPattern = /^(?:0|[1-9][0-9]{0,2})\n$/;
const unavailable = 'E010_EXIT_UNAVAILABLE\n';
const gitReceipts = ['git-head', 'git-branch', 'git-main', 'git-status', 'git-head-after',
  ...['before', 'after'].flatMap(when => ['git-files', 'git-new'].map(name => when + '-' + name))];
const phaseFiles = new Set(['plan.json', 'identity.json', 'sources-after.json', 'discovery.json',
  'inventory.json', 'result.json', 'results.json', 'reconciliation.json', 'selection-validated.json',
  'runner.exit', 'failure.txt', 'surefire-plugin-proof.txt', 'discovery-native.exit',
  'discovery-native.exit-unavailable.txt', ...gitReceipts.map(name => name + '.tool.exit'),
  ...['discovery', 'execution'].flatMap(name => ['tool.exit', 'exit-unavailable.txt', 'stdout.log', 'stderr.log']
    .map(ext => name + '.' + ext))]);
const preparation = ['java-version', 'maven-wrapper-version', 'test-compile', 'junit-launcher',
  'effective-pom', 'surefire-descriptor'];

function regularBytes(file) {
  const stat = lstatSync(file);
  requireCi(stat.isFile() && stat.nlink === 1 && stat.size <= 64 * 1024 * 1024 &&
    realpathSync(file) === file, 'E010_CI_ARTIFACT_PATH');
  return readFileSync(file);
}

function receipt(bytes, missing = false) {
  if (!bytes) return null;
  const value = bytes.toString();
  if (missing) {
    requireCi(value === unavailable, 'E010_CI_RECEIPT');
    return null;
  }
  requireCi(exitPattern.test(value) && Number(value) <= 255, 'E010_CI_RECEIPT');
  return Number(value);
}

const exists = file => Boolean(lstatSync(file, { throwIfNoEntry: false }));

function readJobExit(runDirectory, label) {
  const file = join(runDirectory, label + '.exit');
  const missing = join(runDirectory, label + '.exit-unavailable.txt');
  requireCi(!(exists(file) && exists(missing)), 'E010_CI_RECEIPT');
  if (exists(missing)) return receipt(regularBytes(missing), true);
  return exists(file) ? receipt(regularBytes(file)) : null;
}

function verifiedPhase(directory, phase, suffix, browser) {
  function rejectManifest(detail) {
    const error = new Error('E010_CI_MANIFEST');
    error.manifestDetail = detail;
    throw error;
  }
  const manifestPath = join(directory, 'manifest.json');
  if (!exists(manifestPath)) rejectManifest('missing');
  let manifest;
  try { manifest = JSON.parse(regularBytes(manifestPath)); }
  catch { rejectManifest('invalid-file-or-json'); }
  if (!(manifest?.algorithm === 'sha256' && same(manifest.excludes, ['manifest.json']) &&
    Array.isArray(manifest.files))) rejectManifest('schema');
  const allowed = new Set(phaseFiles);
  if (browser) allowed.add('browser-artifacts/.last-run.json');
  if (phase === 'jh') {
    for (const name of ['TEST-' + jhClass + '-' + suffix + '.xml', jhClass + '-' + suffix + '.txt',
      jhClass + '-' + suffix + '-output.txt']) allowed.add('reports/' + name);
  }
  const expected = new Map();
  for (const entry of manifest.files) {
    if (!allowed.has(entry?.file)) rejectManifest('unexpected-entry');
    if (expected.has(entry.file)) rejectManifest('duplicate-entry');
    if (!/^[a-f0-9]{64}$/.test(entry.sha256) || !Number.isSafeInteger(entry.size) || entry.size < 0)
      rejectManifest('invalid-fingerprint');
    expected.set(entry.file, entry);
  }
  const actual = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      requireCi(['reports', 'browser-artifacts'].includes(entry.name), 'E010_CI_ARTIFACT_PATH');
      for (const child of readdirSync(join(directory, entry.name), { withFileTypes: true })) {
        const file = entry.name + '/' + child.name;
        requireCi(allowed.has(file) && child.isFile(), 'E010_CI_ARTIFACT_PATH');
        actual.push(file);
      }
    } else {
      requireCi(entry.isFile(), 'E010_CI_ARTIFACT_PATH');
      if (entry.name !== 'manifest.json') actual.push(entry.name);
    }
  }
  if (!same(actual.sort(), [...expected.keys()].sort())) rejectManifest('path-set');
  const verified = (file) => {
    const entry = expected.get(file);
    if (!entry) return null;
    const bytes = regularBytes(join(directory, file));
    if (bytes.length !== entry.size || sha256(bytes) !== entry.sha256) rejectManifest('content');
    return bytes;
  };
  for (const file of actual) verified(file);
  return { get: verified, files: actual };
}

function sourceFingerprints(repo) {
  const files = [...new Set([...git(repo, ['ls-files', '-z']).split('\0'), '.specify/feature.json'])].filter(Boolean).sort();
  return files.map(file => fingerprint(file, regularBytes(join(repo, file))));
}

// Native reports retain the format's identities and outcomes. Free-form output,
// stacks, fixture data, report properties and attachment bodies stay local.
function publicVitest(native, discovery, tests, repo) {
  if (discovery) return tests.map(test => ({ file: test.file.slice('frontend/'.length),
    name: test.title, projectName: test.project }));
  return {
    numTotalTests: native.numTotalTests,
    success: native.success === true,
    numRuntimeErrorTestSuites: native.numRuntimeErrorTestSuites ?? 0,
    testResults: native.testResults.map(suite => {
      requireCi(['passed', 'failed', 'pending', 'skipped'].includes(suite.status), 'E010_CI_NATIVE_REPORT');
      return { name: relative(join(repo, 'frontend'), resolve(repo, 'frontend', suite.name)), status: suite.status,
        assertionResults: suite.assertionResults.map(test => {
          requireCi(test.ancestorTitles.every(title => typeof title === 'string'), 'E010_CI_NATIVE_REPORT');
          return { ancestorTitles: test.ancestorTitles, title: test.title, status: test.status,
            ...(Number.isFinite(test.duration) ? { duration: test.duration } : {}) };
        }) };
    }),
  };
}

function publicBrowser(native, selected, context, repo, discovery = false) {
  const suite = item => {
    requireCi(typeof item.title === 'string', 'E010_CI_NATIVE_REPORT');
    return {
      title: item.title,
      suites: (item.suites ?? []).map(suite),
      specs: (item.specs ?? []).map(spec => ({
        file: relative(join(repo, 'frontend/tests'), resolve(native.config.rootDir, spec.file)),
        title: spec.title,
        tests: spec.tests.map(test => {
          requireCi(Array.isArray(test.results) && (!discovery || test.results.length === 0), 'E010_CI_NATIVE_REPORT');
          return {
            projectName: test.projectName,
            results: test.results.map(result => ({
              status: result.status, retry: result.retry ?? 0,
              ...(Number.isFinite(result.duration) ? { duration: result.duration } : {}),
              annotations: (result.annotations ?? []).filter(note => note.type === 'R_BACKEND_READY')
                .map(() => ({ type: 'R_BACKEND_READY' })),
              attachments: [],
            })),
          };
        }),
      })),
    };
  };
  return {
    config: { rootDir: 'frontend/tests', projects: native.config.projects
      .filter(project => selected.projects.includes(project.name))
      .map(project => ({ name: project.name, retries: project.retries, repeatEach: project.repeatEach,
        metadata: { apiContext: context } })) },
    suites: native.suites.map(suite),
  };
}

function publicSurefire(tests, suffix, counts) {
  const xml = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
  const tags = { failed: 'failure', error: 'error', skipped: 'skipped' };
  const cases = tests.map(test => {
    const tag = tags[test.status];
    return '  <testcase classname="' + xml(test.file + '(' + suffix + ')') + '" name="' +
      xml(test.title) + '">' + (tag ? '<' + tag + '/>' : '') + '</testcase>';
  });
  return '<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="' + jhClass +
    '" tests="' + tests.length + '" failures="' + counts.failed + '" errors="' + counts.error +
    '" skipped="' + counts.skipped + '">\n' + cases.join('\n') + '\n</testsuite>\n';
}

function browserObservations(native) {
  const cases = [...browserCases(native)];
  const ready = cases.filter(test => test.results[0]?.annotations?.some(note => note.type === 'R_BACKEND_READY')).length;
  const focus = [];
  for (const test of cases) for (const chunk of test.results[0]?.stdout ?? []) {
    for (const line of String(chunk.text ?? '').split(/\r?\n/)) {
      if (!line.startsWith('T061_CONFIRMATION_FOCUS ')) continue;
      const trace = JSON.parse(line.slice('T061_CONFIRMATION_FOCUS '.length));
      const focusState = (state) => {
        const keys = ['originalFocused', 'focusVisible', 'outlined', 'blurred'];
        requireCi(state.activeTag === 'BUTTON' && keys.every(key => typeof state[key] === 'boolean'), 'E010_CI_TRACE');
        return { activeTag: 'BUTTON', ...Object.fromEntries(keys.map(key => [key, state[key]])) };
      };
      const keys = ['secondEnterMs', 'responseMs', 'status', 'interceptedPosts', 'fulfilledPosts'];
      requireCi(keys.every(key => Number.isSafeInteger(trace[key]) && trace[key] >= 0) &&
        Number.isSafeInteger(trace.statusRegion.emptyBefore) && typeof trace.statusRegion.sameRegion === 'boolean' &&
        typeof trace.statusRegion.outsideBusy === 'boolean', 'E010_CI_TRACE');
      focus.push({ project: test.projectName, afterFirstEnter: focusState(trace.afterFirstEnter),
        afterSecondEnter: focusState(trace.afterSecondEnter),
        ...Object.fromEntries(keys.map(key => [key, trace[key]])),
        statusRegion: { emptyBefore: trace.statusRegion.emptyBefore, sameRegion: trace.statusRegion.sameRegion,
          outsideBusy: trace.statusRegion.outsideBusy } });
    }
  }
  return { ready, count: cases.length, focus };
}

function auditPhase(repo, directory, phase, meta, selected, harness, sources, add, readExit) {
  const { stage, matrix: row, runId, checkout } = meta;
  const jh = phase === 'jh';
  const format = jh ? 'surefire' : row.format;
  const context = jh ? 'none' : row.context;
  const stageSelection = jh ? [jhClass] : row.selection;
  const suffix = runId + '-' + phase;
  const { get, files } = verifiedPhase(directory, phase, suffix, !jh && selected.browser);
  const json = (file) => {
    const bytes = get(file);
    requireCi(bytes, 'E010_CI_REPORT_MISSING');
    try { return JSON.parse(bytes); } catch { throw new Error('E010_CI_NATIVE_REPORT'); }
  };
  const exits = Object.fromEntries(files.filter(file => file.endsWith('.exit') || file.endsWith('.exit-unavailable.txt'))
    .map(file => [file, receipt(get(file), file.endsWith('.exit-unavailable.txt'))]));
  const runner = exits['runner.exit'];
  requireCi([0, 1, 70].includes(runner) && runner === readExit(phase + '.launcher'), 'E010_CI_RUNNER_EXIT');
  add(phase + '/receipts.json', exits);
  const failure = get('failure.txt');
  const fail = failure?.toString();
  if (fail) {
    requireCi(/^E010_[A-Z_]+\n$/.test(fail), 'E010_CI_DIAGNOSTIC');
    add(phase + '/failure.json', { code: fail.trim() });
  }
  const toolReceipts = [['discovery.tool.exit', 'discovery.exit-unavailable.txt'],
    ['execution.tool.exit', 'execution.exit-unavailable.txt'],
    ['discovery-native.exit', 'discovery-native.exit-unavailable.txt']];
  requireCi(toolReceipts.every(([code, marker]) => !(Object.hasOwn(exits, code) && Object.hasOwn(exits, marker))),
    'E010_CI_RECEIPT');
  if (runner === 0) {
    const required = [...gitReceipts.map(label => label + '.tool.exit'),
      'discovery.tool.exit', 'execution.tool.exit', ...(jh ? [] : ['discovery-native.exit'])];
    requireCi(!failure && required.every(file => exits[file] === 0) &&
      toolReceipts.every(([, marker]) => !Object.hasOwn(exits, marker)), 'E010_CI_RECEIPT');
  }
  add(phase + '/integrity.json', { sourceManifestVerified: true, files: files.length });

  if (!get('identity.json')) {
    requireCi(runner !== 0, 'E010_CI_REPORT_MISSING');
    return false;
  }
  const identity = json('identity.json');
  const actualSources = sources();
  requireCi(identity.head === checkout.head && identity.main === checkout.main && identity.context === context &&
    identity.suffix === suffix && identity.branch === '' && identity.status === '' &&
    identity.selection?.feature_directory === meta.featureDirectory && same(identity.sources, actualSources),
  'E010_CI_SOURCE_IDENTITY');
  const plan = json('plan.json');
  requireCi(plan.format === format && plan.context === context && plan.layer === (jh ? 'J' : row.layer) &&
    same(plan.selection, stageSelection) && same(plan.criteria, meta.criteria), 'E010_CI_PLAN');
  requireCi(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(identity.startedAt), 'E010_CI_SOURCE_IDENTITY');
  const versions = Object.fromEntries(['node', 'npm', 'java', 'maven'].flatMap(key => {
    const value = identity.environment?.versions?.[key];
    return typeof value === 'string' ? [[key, value]] : [];
  }));
  add(phase + '/identity.json', { head: identity.head, main: identity.main, context, suffix,
    format, selection: stageSelection, startedAt: identity.startedAt, versions });
  if (get('sources-after.json')) {
    requireCi(same(json('sources-after.json'), actualSources) && exits['git-head-after.tool.exit'] === 0,
      'E010_CI_SOURCE_IDENTITY');
    add(phase + '/sources-after.json', actualSources);
  } else requireCi(runner !== 0, 'E010_CI_REPORT_MISSING');

  if (exits['discovery.tool.exit'] !== 0) {
    requireCi(runner !== 0, 'E010_CI_DISCOVERY_STATUS');
    return false;
  }
  const discoveredNative = json(jh ? 'discovery.stdout.log' : 'discovery.json');
  const discovered = jh ? discoveredNative.tests.map(({file, title, project}) => ({file, title, project})) :
    selected.browser ? harness.playwrightTests(discoveredNative, true) : harness.vitestTests(discoveredNative, true, selected.projects[0]);
  const expected = jh ? row.jh.expected : row.expected;
  requireCi(same(json('inventory.json').tests, discovered) && discovered.length === expected, 'E010_CI_DISCOVERY_INVENTORY');
  if (jh) requireCi(discovered.every(test => test.file === jhClass && test.project === 'surefire') &&
    new Set(discovered.map(test => test.title)).size === expected, 'E010_CI_DISCOVERY_INVENTORY');
  else {
    const checked = checkDiscovery(repo, row, selected, discoveredNative, discovered);
    requireCi(exits['discovery-native.exit'] === 0 &&
      same(json('selection-validated.json'), checked), 'E010_CI_DISCOVERY_STATUS');
  }
  const apiContext = context === '/api' ? '/api' : '';
  add(phase + '/inventory.json', { tests: discovered });
  add(phase + '/discovery.json', jh ? { tests: discovered } : selected.browser ?
    publicBrowser(discoveredNative, selected, apiContext, repo, true) : publicVitest(discoveredNative, true, discovered, repo));

  let native;
  let actual;
  if (jh) {
    const xml = get('reports/TEST-' + jhClass + '-' + suffix + '.xml');
    requireCi(xml, 'E010_CI_REPORT_MISSING');
    actual = harness.surefireTests(xml.toString(), suffix, 'parentheses');
  } else {
    native = json('result.json');
    if (selected.browser) requireCi(selected.projects.every(project =>
      native.config.projects.find(item => item.name === project)?.metadata?.apiContext === apiContext), 'E010_CI_RESULT_CONTEXT');
    actual = selected.browser ? harness.playwrightTests(native, false) : harness.vitestTests(native, false, selected.projects[0]);
  }
  requireCi(actual.length > 0 && same(json('results.json').tests, actual), 'E010_CI_RESULT_INVENTORY');
  const summary = harness.reconcile(discovered, actual);
  requireCi(same(json('reconciliation.json'), summary), 'E010_CI_RECONCILIATION');
  const approved = exits['execution.tool.exit'] === 0 && summary.approved && summary.reported === expected;
  requireCi((runner === 0) === approved, 'E010_CI_RECONCILIATION');
  add(phase + '/results.json', { tests: actual });
  add(phase + '/reconciliation.json', summary);
  if (jh) {
    requireCi(get('surefire-plugin-proof.txt')?.toString() ===
      'Effective Surefire 3.2.5; reportNameSuffix verified; retries 0; class suffix in parentheses.\n', 'E010_CI_SUREFIRE_PROOF');
    add(phase + '/surefire.json', { version: '3.2.5', classSuffix: 'parentheses', retries: 0 });
    add(phase + '/result.xml', publicSurefire(actual, suffix, summary.counts));
  } else if (selected.browser) {
    const observations = browserObservations(native);
    if (row.layer === 'R') {
      const readiness = { expected, ready: observations.ready };
      if (phase === stage && approved) {
        requireCi(observations.count === expected && observations.ready === expected &&
          same(readiness, JSON.parse(regularBytes(join(directory, '..', 'fixture-readiness.json')))),
        'E010_CI_FIXTURE_READINESS');
      }
      add(phase + '/fixture-readiness.json', readiness);
    }
    if (observations.focus.length) add(phase + '/focus.json', observations.focus);
    add(phase + '/result.json', publicBrowser(native, selected, apiContext, repo));
  } else add(phase + '/result.json', publicVitest(native, false, actual, repo));
  return approved;
}

function diagnostic(error) {
  return /^E010_[A-Z_]+$/.test(error.message) ? error.message : 'E010_CI_COLLECTION';
}

async function collectPublication(repo, runDirectory, meta, selected, harness, env, fullRow) {
  const outcome = env.FEATURE010_CI_EXECUTION_OUTCOME;
  requireCi(['success', 'failure', 'skipped'].includes(outcome) && env.GITHUB_OUTPUT, 'E010_CI_COLLECTION_ENVIRONMENT');
  const { stage, context, runId, matrix: row, checkout } = meta;
  const artifactName = 'feature010-' + runId;
  requireCi(meta.artifactName === artifactName, 'E010_CI_IDENTITY');
  const files = new Map();
  const issues = [];
  const knownSecrets = Object.entries(env).filter(([key, value]) => value &&
    /^(?:GITHUB_TOKEN|GH_TOKEN|GIT_AUTH_TOKEN|ACTIONS_RUNTIME_TOKEN|ACTIONS_ID_TOKEN_REQUEST_TOKEN|NPM_TOKEN|NODE_AUTH_TOKEN|JWT_SECRET_BASE64|CONSUMER010_PASSWORD_.+)$/.test(key))
    .flatMap(([, value]) => [value, JSON.stringify(value).slice(1, -1)]);
  const scanText = (content) => {
    try { harness.scan(Buffer.from(content)); } catch { throw new Error('E010_CI_SENSITIVE'); }
    requireCi(!knownSecrets.some(value => value && content.includes(value)) &&
      !/\b(?:proxy-)?authorization\b["']?\s*[:=]\s*["']?\s*basic\s+[A-Za-z0-9+/]+=*/i.test(content) &&
      !/\b[A-Za-z0-9.!#$%&'*+\/=?^_{}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b|\b\d{3}\.\d{3}\.\d{3}-\d{2}\b|\b\d{3}-\d{2}-\d{4}\b|\b\d\d[ )]+\d{4,5}-\d{4}\b/i.test(content) &&
      !/["']?\b(?:proxy-authorization|set-cookie|cookie|api[-_ ]?key|client[-_ ]?secret|session[-_ ]?id|cpf|ssn|telefone|phone)\b["']?\s*[:=]\s*["']?[^\s"',}\]]/i.test(content),
    'E010_CI_SENSITIVE');
  };
  const scanValues = (value) => {
    if (typeof value === 'string') scanText(value);
    else if (value !== null && typeof value === 'object') {
      for (const child of Object.values(value)) scanValues(child);
    }
  };
  const add = (file, data) => {
    // JSON escaping can hide a header inside a single title from a byte-only scan.
    scanValues(data);
    const content = typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n';
    scanText(content);
    files.set(file, Buffer.from(content));
  };
  const attempt = (part, action) => {
    try { return action(); } catch (error) { issues.push({ part, code: diagnostic(error) }); }
  };
  const mainMatches = attempt('checkout', () => {
    checkCheckout(repo, checkout.head);
    requireCi(checkout.main === git(repo, ['rev-parse', 'main']).trimEnd(), 'E010_CI_SOURCE_IDENTITY');
    return true;
  });
  const hash = /^[0-9a-f]{40}$/;
  attempt('metadata', () => {
    requireCi(hash.test(checkout.head) && hash.test(checkout.main) && meta.event === env.GITHUB_EVENT_NAME &&
      meta.ref === env.GITHUB_REF && meta.workflowRunId === env.GITHUB_RUN_ID &&
      meta.attempt === env.GITHUB_RUN_ATTEMPT && meta.job === env.GITHUB_JOB &&
      meta.runUrl === env.GITHUB_SERVER_URL + '/' + env.GITHUB_REPOSITORY + '/actions/runs/' + meta.workflowRunId &&
      (meta.event === 'pull_request' ? checkout.merge?.sha === checkout.head &&
        same(checkout.merge?.parents, git(repo, ['show', '-s', '--format=%P', checkout.head]).trim().split(' ')) &&
        checkout.merge.parents.length === 2 && checkout.merge.parents.every(parent => hash.test(parent)) : !checkout.merge),
    'E010_CI_IDENTITY');
    add('metadata.json', { feature: '010', event: meta.event, ref: meta.ref, runUrl: meta.runUrl,
      workflowRunId: meta.workflowRunId, attempt: meta.attempt, job: meta.job, stage, context,
      artifactName: artifactName + '.tar.gz',
      versions: { node: meta.environment?.versions?.node, npm: meta.environment?.versions?.npm },
      checkout: { head: checkout.head, main: checkout.main, ...(checkout.merge &&
        { merge: { sha: checkout.merge.sha, parents: checkout.merge.parents } }) } });
  });

  const readExit = label => readJobExit(runDirectory, label);
  const labels = ['validation', 'npm-ci', ...(row.layer === 'build' ?
    ['typecheck', 'build-root', 'build-api'].map(name => stage + '/' + name) : [stage + '.launcher']),
    ...(selected?.browser ? ['playwright-install'] : []),
    ...(row.layer === 'R' ? ['jh.launcher', ...preparation.map(name => 'jh-setup/' + name)] : [])];
  const exits = Object.fromEntries(labels.map(label => [label, attempt(label, () => readExit(label)) ?? null]));
  add('receipts.json', exits);
  let supervisorFailed = false;
  const isolated = attempt('sandbox', () => {
    const file = join(runDirectory, 'sandbox.json');
    if (!exists(file)) {
      requireCi(outcome === 'skipped', 'E010_CI_SANDBOX');
      return false;
    }
    const data = JSON.parse(regularBytes(file));
    const { image, provisionExit, candidateExit, transferExit, isolated, cleaned } = data;
    const exitCode = (value) => value === null || (Number.isInteger(value) && value >= 0 && value <= 255);
    requireCi(/^sha256:[0-9a-f]{64}$/.test(image) &&
      [provisionExit, candidateExit, transferExit].every(exitCode) &&
      typeof isolated === 'boolean' && typeof cleaned === 'boolean', 'E010_CI_SANDBOX');
    add('sandbox.json', { image, provisionExit, candidateExit, transferExit, isolated, cleaned });
    requireCi(exits.validation === null || exits.validation === candidateExit, 'E010_CI_RECEIPT');
    supervisorFailed = provisionExit !== 0 || candidateExit === null || transferExit !== 0 || !isolated || !cleaned;
    requireCi(!supervisorFailed, 'E010_CI_SANDBOX');
    return candidateExit === 0;
  });
  const failureFile = join(runDirectory, 'validation-failure.txt');
  if (exists(failureFile)) attempt('validation-diagnostic', () => {
    const value = regularBytes(failureFile).toString();
    requireCi(/^E010_[A-Z_]+(?: [a-z0-9.-]+)?\n$/.test(value), 'E010_CI_DIAGNOSTIC');
    add('validation-failure.json', { code: value.trim() });
    requireCi(outcome !== 'success' && exits.validation !== 0, 'E010_CI_RECEIPT');
  });
  let sourceCache;
  const sources = () => {
    if (!sourceCache) {
      const actual = sourceFingerprints(repo);
      add('sources.json', actual);
      sourceCache = actual;
    }
    return sourceCache;
  };
  const mavenExit = exits['jh-setup/maven-wrapper-version'];
  if (mavenExit !== null) {
    try {
      const segment = (await import(pathToFileURL(join(repo, 'frontend/tools/t066-maven-segments.cjs')).href)).default;
      const proof = JSON.parse(regularBytes(join(runDirectory, 'maven-segments.json')));
      segment.validateApi(proof);
      requireCi(proof.maven.exit === mavenExit, 'E010_CI_MAVEN_SEGMENT');
      add('maven-segments.json', proof);
    } catch { issues.push({ part: 'maven', code: 'E010_CI_MAVEN_SEGMENT' }); }
  }
  const phases = {};
  let rManifestDetail = null;
  if (mainMatches && files.has('metadata.json') && row.layer !== 'build') {
    for (const phase of row.layer === 'R' ? ['jh', stage] : [stage]) {
      const directory = join(runDirectory, phase);
      phases[phase] = exists(directory) && attempt(phase, () => {
        try { return auditPhase(repo, directory, phase, meta, selected, harness, sources, add, readExit); }
        catch (error) {
          if (phase === stage) rManifestDetail = error.manifestDetail ?? null;
          // An invalid manifest permits only a fixed, independently checked diagnostic.
          const failure = join(directory, 'failure.txt');
          if (error.message === 'E010_CI_MANIFEST' && exists(failure)) {
            const code = attempt(phase + '-diagnostic', () => regularBytes(failure).toString().trim());
            if (['E010_SECRET', 'E010_UNAPPROVED_ARTIFACT'].includes(code)) add(phase + '/failure.json', { code });
          }
          throw error;
        }
      }) === true;
    }
  }
  attempt('r-phase-receipts', () => {
    const rDirectory = join(runDirectory, stage);
    const codeOf = label => {
      try { return readJobExit(rDirectory, label); } catch { return null; }
    };
    add('r-phase-receipts.json', {
      stage, context, sha: checkout.head, expected: row.expected, jhApproved: phases.jh === true,
      discoveryNative: codeOf('discovery-native'), discovery: codeOf('discovery.tool'),
      execution: codeOf('execution.tool'), runner: codeOf('runner'), launcher: exits[stage + '.launcher'],
      reconciled: phases[stage] === true, manifestDetail: rManifestDetail,
    });
  });
  if (meta.job === 'red') attempt('red-diagnostic', () => {
    const rDirectory = join(runDirectory, stage);
    const proof = JSON.parse(regularBytes(join(runDirectory, 'r-red-discovery.json')));
    requireCi(proof.discovered === fullRow.expected && same(proof.projects, fullRow.projects) && proof.blocked === 3, 'E010_R_DIAG_RED');
    requireCi(regularBytes(join(rDirectory, 'discovery.stderr.log')).toString() === 'E010_SECRET\n' &&
      regularBytes(join(rDirectory, 'failure.txt')).toString() === 'E010_DISCOVERY_FAILED\n' &&
      regularBytes(join(runDirectory, stage + '.manifest-rejection.txt')).toString() === 'E010_SECRET discovery.json\n' &&
      !exists(join(rDirectory, 'manifest.json')) && !exists(join(rDirectory, 'execution.tool.exit')) &&
      !exists(join(rDirectory, 'execution.exit-unavailable.txt')), 'E010_R_DIAG_RED');
    const discoveryNativeExit = readJobExit(rDirectory, 'discovery-native');
    const discoveryExit = receipt(regularBytes(join(rDirectory, 'discovery.tool.exit')));
    const runnerExit = receipt(regularBytes(join(rDirectory, 'runner.exit')));
    requireCi(discoveryNativeExit === 0 && discoveryExit === 70 && runnerExit === 70 && phases.jh === true, 'E010_R_DIAG_RED');
    add('r-diagnostic.json', { phase: 'discovery', discovered: proof.discovered, expected: fullRow.expected,
      projects: proof.projects, blocked: proof.blocked, discoveryNativeExit, discoveryExit, runnerExit,
      launcherExit: exits[stage + '.launcher'], executionExit: null, reconciliation: null, jhApproved: true,
      discoveryCode: 'E010_SECRET', launcherCode: 'E010_DISCOVERY_FAILED',
      manifest: { name: stage + '/manifest.json', state: 'not-created', reason: 'E010_SECRET', rejectedFile: 'discovery.json' },
      transferExit: JSON.parse(files.get('sandbox.json').toString()).transferExit, context, sha: checkout.head });
  });
  if (meta.job === 'consumer' && outcome === 'success') attempt('r-full-discovery', () => {
    const directory = join(runDirectory, 'r-full-discovery');
    requireCi(readJobExit(directory, 'discovery-native') === 0, 'E010_CI_DISCOVERY_STATUS');
    const bytes = regularBytes(join(directory, 'discovery.json'));
    harness.scan(bytes);
    const report = JSON.parse(bytes);
    const tests = harness.playwrightTests(report, true);
    const proof = checkDiscovery(repo, fullRow, selection(fullRow), report, tests);
    add('r-full-discovery.json', { ...proof, expected: fullRow.expected, discoveryExit: 0, context, sha: checkout.head });
    add('r-full-inventory.json', { tests });
  });
  if (outcome === 'success') {
    if (!isolated || !mainMatches || !files.has('metadata.json') || !labels.every(label => exits[label] === 0) ||
        (row.layer !== 'build' && (phases[stage] !== true || (row.layer === 'R' && phases.jh !== true)))) {
      issues.push({ part: 'validation', code: 'E010_CI_REQUIRED_EVIDENCE' });
    }
  } else if (exits.validation === 0 && !supervisorFailed) {
    issues.push({ part: 'validation', code: 'E010_CI_EXECUTION_OUTCOME' });
  }
  add('status.json', { runId, stage, context, executionOutcome: outcome, validationExit: exits.validation,
    approved: outcome === 'success' && issues.length === 0, phases, issues });
  const manifest = { algorithm: 'sha256', excludes: ['manifest.json'],
    files: [...files].map(([file, bytes]) => fingerprint(file, bytes)).sort((a, b) => a.file.localeCompare(b.file)) };
  await writePublication(runDirectory, artifactName, files, manifest, env.GITHUB_OUTPUT, repo);
  for (const issue of issues) console.error(issue.code);
  if (issues.length) process.exitCode = 70;
}

async function writePublication(runDirectory, artifactName, files, manifest, output, repo) {
  // Tar receives only exact members written exclusively after validation.
  const directory = join(runDirectory, 'publication');
  mkdirSync(directory, { mode: 0o700 });
  const parents = new Set();
  for (const [file, bytes] of files) {
    const slash = file.indexOf('/');
    if (slash >= 0) parents.add(file.slice(0, slash));
  }
  for (const parent of parents) mkdirSync(join(directory, parent), { mode: 0o700 });
  for (const [file, bytes] of files) write(join(directory, file), bytes);
  writeJson(join(directory, 'manifest.json'), manifest);
  const tar = await ownedProcess('tar', ['-czf', '-', '-C', directory, '--', 'manifest.json', ...files.keys()],
    { env: { PATH: process.env.PATH, LANG: 'C', RUNNER_TRACKING_ID: process.env.RUNNER_TRACKING_ID } });
  requireCi(!interruption, 'E010_CI_INTERRUPTED');
  requireCi(tar.status === 0 && tar.stdout?.length > 0 && !tar.error, 'E010_CI_PACKAGE');
  const bundle = join(runDirectory, artifactName + '.tar.gz');
  write(bundle, tar.stdout);
  appendFileSync(output, 'bundle=' + relative(repo, bundle) + '\n');
}

if (mode !== '--discover-ci') for (const [signal, handler] of interruptHandlers) process.on(signal, handler);
try {
  const repo = realpathSync(process.env.GITHUB_WORKSPACE);
  const env = process.env;
  requireCi(env.GITHUB_ACTIONS === 'true' && process.cwd() === repo, 'E010_CI_ENVIRONMENT');
  requireCi(/^target\/feature010-evidence\/gha-[a-z0-9_-]{1,92}\/ci-metadata\.json$/.test(metadataPath ?? '') &&
    realpathSync(metadataPath) === resolve(metadataPath), 'E010_CI_LAYOUT');
  const meta = mode === '--collect-ci' ? JSON.parse(regularBytes(resolve(metadataPath))) : readJson(metadataPath);
  const fullRow = meta.matrix;
  requireCi(meta.ref === 'refs/heads/diagnostic/t066-r-manifest-512' && meta.job === 'consumer' &&
    fullRow.layer === 'R' && fullRow.expected === 168 && fullRow.stage === 'real-api' && fullRow.context === '/api',
    'E010_CI_MATRIX');
  if (meta.job === 'consumer') meta.matrix = { ...fullRow, focal: true, expected: browsers.length,
    projects: Object.fromEntries(Object.keys(fullRow.projects).map(project => [project, 1])) };
  const { matrix: row, stage, context, runId } = meta;
  requireCi(/^[a-z][a-z0-9_-]{0,63}$/.test(stage ?? '') && /^gha-[a-z0-9_-]{1,92}$/.test(runId ?? '') &&
    runId === ['gha', env.GITHUB_RUN_ID, env.GITHUB_RUN_ATTEMPT, env.GITHUB_JOB, stage].join('-') &&
    meta.feature === '010' && meta.featureDirectory === 'specs/010-jornada-consumidora' &&
    stage === row.stage && context === row.context && meta.checkout.head === env.GITHUB_SHA,
  'E010_CI_IDENTITY');
  const runDirectory = join(repo, 'target/feature010-evidence', runId);
  const evidence = join(runDirectory, stage);
  requireCi(resolve(metadataPath) === join(runDirectory, 'ci-metadata.json') &&
    meta.evidenceDirectory === relative(repo, evidence), 'E010_CI_LAYOUT');
  const root = join(repo, 'frontend');
  const script = join(root, 'tools/evidence.sh');
  const harness = await import(pathToFileURL(join(root, 'tools/reconcile.mjs')).href);
  const { playwrightTests, vitestTests, scan } = harness;
  const selected = selection(row);
  if (mode !== '--collect-ci') checkCheckout(repo, meta.checkout.head);

  if (mode === '--collect-ci') {
    requireCi(args.length === 0, 'E010_CI_USAGE');
    await collectPublication(repo, runDirectory, meta, selected, harness, env, fullRow);
  } else if (mode === '--discover-ci') {
    requireCi(selected && args.length === 1 && args[0] === evidence && realpathSync(evidence) === evidence,
      'E010_CI_DISCOVERY_LAYOUT');
    const spec = testCommand(row, selected, true);
    const expand = (value) => value.replaceAll('{evidence}', evidence);
    const discoveryEnv = { ...env, ...Object.fromEntries(Object.entries(spec.env ?? {}).map(([key, value]) => [key, expand(value)])) };
    await command(evidence, 'discovery-native', spec.executable, spec.args.map(expand), { cwd: root, env: discoveryEnv });
    const bytes = readFileSync(join(evidence, 'discovery.json'));
    const report = JSON.parse(bytes);
    try { scan(bytes); }
    catch (error) {
      if (meta.job === 'red' && error.message === 'E010_SECRET') {
        const tests = playwrightTests(report, true);
        const selection = checkDiscovery(repo, row, selected, report, tests);
        const blocked = tests.filter(test => {
          try { scan(Buffer.from(test.title)); return false; }
          catch (error) { if (error.message !== 'E010_SECRET') throw error; return true; }
        });
        requireCi(blocked.every(test => test.file === 'frontend/' + focusPath && new RegExp(focusTitle).test(test.title)),
          'E010_CI_DISCOVERY_SELECTION');
        writeJson(join(runDirectory, 'r-red-discovery.json'), { ...selection, blocked: blocked.length });
      }
      throw error;
    }
    requireCi(meta.job !== 'red', 'E010_R_DIAG_RED_NOT_REPRODUCED');
    const tests = playwrightTests(report, true);
    writeJson(join(evidence, 'selection-validated.json'), checkDiscovery(repo, row, selected, report, tests));
  } else {
    requireCi(args.length === 0, 'E010_CI_USAGE');
    // Claim this job before installing anything. Replays require a fresh checkout.
    mkdirSync(join(runDirectory, 'ci-execution'), { mode: 0o700 });
    validationDirectory = runDirectory;
    await command(runDirectory, 'npm-ci', 'npm', ['ci'], { cwd: root });
    checkCheckout(repo, meta.checkout.head);
    if (row.layer === 'build') {
      mkdirSync(evidence, { mode: 0o700 });
      await command(evidence, 'typecheck', 'npm', ['run', 'typecheck'], { cwd: root });
      for (const [label, contextPath] of [['root', ''], ['api', '/api']]) {
        await command(evidence, 'build-' + label, 'npm', ['run', 'build', '--', '--outDir', join(runDirectory, 'build-' + label)],
          { cwd: root, env: { ...env, VITE_API_CONTEXT: contextPath } });
      }
    } else {
      const coordinator = async (phase, plan, childEnv = env) => {
        checkCheckout(repo, meta.checkout.head);
        const planPath = join(runDirectory, phase + '.plan.json');
        writeJson(planPath, plan);
        await command(runDirectory, phase + '.launcher', 'bash', [script, planPath, runId, phase],
          { cwd: repo, env: childEnv, stdio: ['ignore', 'ignore', 'inherit'] });
      };
      const common = {
        criteria: meta.criteria,
        environment: { ...meta.environment, os: 'Ubuntu 24.04' },
        secretEnv: [],
      };
      let testEnv = env;
      if (row.layer === 'R') {
        const jh = await prepareJH(repo, runDirectory, row);
        common.environment.versions = { ...common.environment.versions, java: jh.javaVersion, maven: '3.9.16' };
        await coordinator('jh', { ...common, ...jh.plan, format: 'surefire', layer: 'J', context: 'none',
          variant: 'JH, raiz e /api, PT15M/PT2S', database: row.database, selection: [row.jh.selection] });
        const jhDirectory = join(runDirectory, 'jh');
        const gate = readJson(join(jhDirectory, 'reconciliation.json'));
        requireCi(readFileSync(join(jhDirectory, 'runner.exit'), 'utf8') === '0\n' &&
          gate.approved === true && gate.discovered === row.jh.expected && gate.reported === row.jh.expected, 'E010_CI_JH_GATE');
        requireCi(auditPhase(repo, jhDirectory, 'jh', meta, selected, harness,
          () => sourceFingerprints(repo), () => {}, label => readJobExit(runDirectory, label)), 'E010_CI_JH_GATE');
        testEnv = { ...env, CONSUMER010_TEST_CLASSPATH: jh.classpath };
        if (row.focal) {
          const directory = join(runDirectory, 'r-full-discovery');
          mkdirSync(directory, { mode: 0o700 });
          const spec = testCommand(fullRow, selection(fullRow), true);
          const expand = value => value.replaceAll('{evidence}', directory);
          const discoveryEnv = Object.fromEntries(Object.entries(spec.env).map(([key, value]) => [key, expand(value)]));
          await command(directory, 'discovery-native', spec.executable, spec.args.map(expand), { cwd: root, env: discoveryEnv });
          const bytes = regularBytes(join(directory, 'discovery.json'));
          scan(bytes);
          const report = JSON.parse(bytes);
          checkDiscovery(repo, fullRow, selection(fullRow), report, playwrightTests(report, true));
        }
      }
      if (selected.browser) {
        // System libraries must come from the runner environment. Install only browser binaries here.
        const cli = ['node_modules/@playwright/test/cli.js', 'install', ...browsers];
        await command(runDirectory, 'playwright-install', 'node', cli, { cwd: root });
      }
      await coordinator(stage, { ...common, format: row.format, layer: row.layer, context,
        variant: row.layer === 'R' ? row.ttls.join('/') + ' conforme fixture' : 'seleção conjunta',
        database: row.database ?? 'none', selection: row.selection,
        ...(selected.browser ? {} : { project: selected.projects[0] }),
        discovery: { executable: 'bash', cwd: '.', args: [script, '--discover-ci', metadataPath, '{evidence}'] },
        execute: testCommand(row, selected, false) }, testEnv);

      if (row.layer === 'R') {
        const tests = [...browserCases(readJson(join(evidence, 'result.json')))];
        const ready = tests.filter(test => test.results[0]?.annotations?.some(note => note.type === 'R_BACKEND_READY')).length;
        writeJson(join(runDirectory, 'fixture-readiness.json'), { expected: row.expected, ready });
        requireCi(tests.length === row.expected && ready === row.expected, 'E010_CI_FIXTURE_READINESS');
      }
    }
    checkCheckout(repo, meta.checkout.head);
  }
} catch (error) {
  const code = error instanceof CommandFailure ? error.message :
    /^E010_[A-Z_]+$/.test(error.message) ? error.message : 'E010_CI_PREPARATION';
  console.error(code);
  process.exitCode = error instanceof CommandFailure ? error.status : 70;
  if (validationDirectory) {
    try { write(join(validationDirectory, 'validation-failure.txt'), code + '\n'); }
    catch { console.error('E010_CI_DIAGNOSTIC'); }
  }
}
if (validationDirectory) {
  try { write(join(validationDirectory, 'validation.exit'), String(process.exitCode ?? 0) + '\n'); }
  catch {
    console.error('E010_CI_RECEIPT validation');
    if (!process.exitCode) process.exitCode = 70;
  }
}
if (mode !== '--discover-ci') for (const [signal, handler] of interruptHandlers) process.removeListener(signal, handler);
CI_NODE
fi

if [ "$#" -ne 3 ]; then
  printf '%s\n' 'E010_USAGE: expected plan, run id and stage' >&2
  exit 64
fi
tools010=$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
pathExit010=$?
if [ "$pathExit010" -ne 0 ]; then exit 70; fi
set +e
node "$tools010/reconcile.mjs" run "$1" "$2" "$3"
coordinatorExit010=$?
if ! [[ "$coordinatorExit010" =~ ^[0-9]+$ ]]; then
  printf '%s\n' 'E010_EXIT_UNAVAILABLE: launcher' >&2
  exit 70
fi
exit "$coordinatorExit010"
