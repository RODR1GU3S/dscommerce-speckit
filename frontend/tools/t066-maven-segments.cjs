const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');

const archive = 'apache-maven-3.9.16-bin.zip';
const host = 'repo.maven.apache.org';
const checksum = '5af3b743dd8b876b5c45da33b676251e5f1687712644abb4ee519ca56e1d89ce';
const tools = ['mktemp', 'mkdir', 'wget', 'sha256sum', 'unzip', 'mv'];
const network = ['ok', 'dns', 'connect', 'tls', 'http', 'transfer', 'other'];
const isExit = value => Number.isInteger(value) && value >= 0 && value <= 255;

function run(command, args, options) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options });
  return { exit: result.status ?? (result.error?.code === 'EACCES' ? 126 : 70),
    out: result.stdout ?? '', err: result.stderr ?? '' };
}

function info(file) {
  const s = fs.statSync(file, { throwIfNoEntry: false });
  if (!s) return null;
  return { uid: s.uid, gid: s.gid, mode: (s.mode & 0o777).toString(8) };
}

function downloadReason(result, http) {
  if (result.exit === 0) return 'ok';
  if (/unable to resolve|name or service not known|temporary failure in name resolution/i.test(result.err)) return 'dns';
  if (result.exit === 5 || /certificate|TLS connection/i.test(result.err)) return 'tls';
  if (result.exit === 8 || http >= 400) return 'http';
  if (result.exit === 4 && /failed:|unable to connect/i.test(result.err)) return 'connect';
  return result.exit === 4 || !!http ? 'transfer' : 'other';
}

function observe(tool, args) {
  assert(tools.includes(tool));
  const result = run('/usr/bin/' + tool, args, { stdio: ['inherit', 'pipe', 'pipe'] });
  const row = { tool, exit: result.exit };
  if (tool === 'wget') {
    const output = args[args.indexOf('-O') + 1];
    const stat = fs.statSync(output, { throwIfNoEntry: false });
    const responses = [...result.err.matchAll(/(?:HTTP\/[\d.]+[ \t]+|awaiting response\.\.\.[ \t]+)([1-5]\d\d)\b/g)];
    row.http = responses.length ? Number(responses.at(-1)[1]) : null;
    row.network = downloadReason(result, row.http);
    row.bytes = stat?.isFile() ? stat.size : null;
  }
  if (tool === 'unzip') row.destination = info(args[args.indexOf('-d') + 1]);
  fs.appendFileSync(process.env.T066_SEGMENT_TRACE, JSON.stringify(row) + '\n');
  process.stdout.write(result.out);
  process.stderr.write(result.err);
  return row.exit;
}

function checkSegments(rows) {
  let previous = -1;
  for (const row of rows) {
    const index = tools.indexOf(row.tool);
    assert(index > previous && isExit(row.exit));
    previous = index;
    const keys = ['exit', 'tool'];
    if (row.tool === 'wget') {
      keys.push('bytes', 'http', 'network');
      assert(row.http === null || Number.isInteger(row.http) && row.http >= 100 && row.http <= 599);
      assert(row.bytes === null || Number.isSafeInteger(row.bytes) && row.bytes >= 0);
      assert(network.includes(row.network));
    }
    if (row.tool === 'unzip') {
      keys.push('destination');
      const d = row.destination;
      if (d !== null) {
        assert.deepEqual(Object.keys(d).sort(), ['gid', 'mode', 'uid']);
        assert(d.uid === 2000 && d.gid === 2000 && /^[0-7]{3,4}$/.test(d.mode));
      }
    }
    assert.deepEqual(Object.keys(row).sort(), keys.sort());
  }
}

function measure({ home, workspace, emit, describe }) {
  const properties = Object.fromEntries(fs.readFileSync(path.join(workspace, '.mvn/wrapper/maven-wrapper.properties'), 'utf8')
    .trim().split(/\r?\n/).map(line => line.split('=')));
  const url = 'https://' + host + '/maven2/org/apache/maven/apache-maven/3.9.16/' + archive;
  assert.equal(properties.distributionUrl, url);
  assert.equal(properties.distributionSha256Sum, checksum);
  for (const name of ['MAVEN_USER_HOME', 'MVNW_REPOURL', 'MVNW_USERNAME', 'MVNW_PASSWORD']) {
    assert.equal(process.env[name], undefined);
  }
  const instrumentation = fs.mkdtempSync(path.join(workspace, 'target/t066-wrapper-'));
  const trace = path.join(instrumentation, 'trace');
  const delegator = path.join(instrumentation, 'delegate');
  const candidateTools = tools.filter(tool => fs.existsSync('/usr/bin/' + tool));
  try {
    fs.writeFileSync(trace, '', { mode: 0o600 });
    fs.writeFileSync(delegator, '#!/bin/sh\nexec node "$GITHUB_WORKSPACE/frontend/tools/t066-maven-segments.cjs" "${0##*/}" "$@"\n',
      { mode: 0o700 });
    for (const tool of candidateTools) fs.symlinkSync(delegator, path.join(instrumentation, tool));
    const dns = run('/usr/bin/getent', ['ahosts', host]).exit;
    // Only enable the Wrapper's ordinary verbose mode. Never publish its output.
    const result = run('./mvnw', ['--version'], { cwd: workspace, env: {
      ...process.env, LC_ALL: 'C', MVNW_VERBOSE: 'true', PATH: instrumentation + ':' + process.env.PATH,
      T066_SEGMENT_TRACE: trace,
    } });
    const rows = fs.readFileSync(trace, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
    checkSegments(rows);
    const cache = path.join(home, '.m2', 'wrapper', 'dists', 'apache-maven-3.9.16');
    let hash = 0;
    for (const char of url) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
    const executable = path.join(cache, hash.toString(16), 'bin', 'mvn');
    const binary = describe(executable, path.relative(home, executable));
    const namedDenial = !!binary && result.exit === 126 && result.err.includes(executable) &&
      /permission denied/i.test(result.err);
    const version = /^Apache Maven 3\.9\.16(?:\s|$)/m.test(result.out) ? '3.9.16' : null;
    const failingCommand = rows.find(row => row.exit !== 0)?.tool ??
      (result.exit === 0 ? null : binary ? 'mvn' : 'wrapper');
    emit({ op: home.startsWith('/tmp/') ? 'maven-red' : 'maven-green',
      exit: result.exit, version, binary, namedDenial, failingCommand, dns,
      mavenUserHome: '$HOME/.m2', checksum, tools: candidateTools, operations: rows });
    const complete = rows.map(row => row.tool).join(',') === tools.join(',') && rows.every(row => row.exit === 0) &&
      rows[2].bytes > 0;
    if (result.exit !== 0) return result.exit;
    return complete && version && binary && !binary.mount.noexec &&
      (Number.parseInt(binary.mode, 8) & 0o100) !== 0 ? 0 : 70;
  } finally {
    for (const tool of candidateTools) {
      const link = path.join(instrumentation, tool);
      if (fs.existsSync(link)) fs.unlinkSync(link);
    }
    for (const file of [delegator, trace]) if (fs.existsSync(file)) fs.unlinkSync(file);
    fs.rmdirSync(instrumentation);
  }
}

function validate(row, validFile) {
  assert.deepEqual(Object.keys(row).sort(), [
    'binary', 'checksum', 'dns', 'exit', 'failingCommand', 'mavenUserHome', 'namedDenial',
    'op', 'operations', 'tools', 'version',
  ]);
  validFile(row.binary);
  assert(row.version === null || row.version === '3.9.16');
  assert(typeof row.namedDenial === 'boolean' && isExit(row.dns));
  assert(row.checksum === checksum && row.mavenUserHome === '$HOME/.m2');
  assert(Array.isArray(row.tools) && row.tools.length <= tools.length && new Set(row.tools).size === row.tools.length &&
    row.tools.every(tool => tools.includes(tool)));
  checkSegments(row.operations);
  assert(row.failingCommand === (row.operations.find(operation => operation.exit !== 0)?.tool ??
    (row.exit === 0 ? null : row.binary ? 'mvn' : 'wrapper')));
}

function mount(file) {
  const records = fs.readFileSync('/proc/self/mountinfo', 'utf8').trim().split('\n');
  const layers = records.map(line => {
    const [left, right] = line.split(' - ');
    const fields = left.split(' ');
    return { target: fields[4], flags: fields[5].split(','), fs: right.split(' ')[0] };
  }).filter(row => row.target === file || row.target === '/' || file.startsWith(row.target + '/'));
  const selected = layers.sort((a,b) => b.target.length - a.target.length)[0];
  assert(selected);
  return { fs: selected.fs, noexec: selected.flags.includes('noexec'),
    nosuid: selected.flags.includes('nosuid'), nodev: selected.flags.includes('nodev'), writable: selected.flags.includes('rw') };
}

function describe(file, label) {
  const stat = fs.lstatSync(file, {throwIfNoEntry:false});
  if (!stat) return null;
  assert(!stat.isSymbolicLink() && fs.realpathSync(file) === file);
  return { path: label, uid: stat.uid, gid: stat.gid, mode: (stat.mode & 0o777).toString(8), mount: mount(file) };
}

function validateMount(m) {
  assert.deepEqual(Object.keys(m).sort(), ['fs','nodev','noexec','nosuid','writable']);
  assert(['ext4','xfs','overlay','btrfs','tmpfs'].includes(m.fs));
  for (const flag of ['nodev','noexec','nosuid','writable']) assert.equal(typeof m[flag], 'boolean');
}

function validateFile(f, home = false) {
  if (f === null && !home) return;
  assert.deepEqual(Object.keys(f).sort(), ['gid','mode','mount','path','uid']);
  assert(home ? f.path === 'volume/target/feature010-home' : /^\.m2\/wrapper\/dists\/apache-maven-3\.9\.16\/[a-f0-9]{1,8}\/bin\/mvn$/.test(f.path));
  assert(f.uid === 2000 && f.gid === 2000 && /^[0-7]{3}$/.test(f.mode));
  validateMount(f.mount);
  if (home) assert(f.mode === '700' && !f.mount.noexec && f.mount.writable);
}

function validateApi(proof) {
  assert.deepEqual(Object.keys(proof).sort(), ['home','maven','tmp']);
  validateFile(proof.home, true);
  validateMount(proof.tmp);
  assert(proof.tmp.noexec && proof.tmp.nodev && proof.tmp.nosuid);
  assert.equal(proof.maven.op, 'maven-green');
  validate(proof.maven, f => validateFile(f));
}

function api(receipt) {
  const workspace = fs.realpathSync(process.env.GITHUB_WORKSPACE);
  const home = process.env.HOME;
  assert(home === path.join(workspace, 'target/feature010-home') && process.getuid() === 2000 && process.getgid() === 2000);
  assert(/^target\/feature010-evidence\/gha-[a-z0-9_-]{1,92}\/maven-segments\.json$/.test(path.relative(workspace, receipt)));
  const directory = path.dirname(receipt);
  assert.equal(fs.realpathSync(directory), directory);
  const homeProof = describe(home, 'volume/target/feature010-home');
  validateFile(homeProof, true);
  const tmp = mount('/tmp');
  assert(tmp.noexec && tmp.nodev && tmp.nosuid);
  const exit = measure({ home, workspace, describe, emit(maven) {
    const proof = { home: homeProof, tmp, maven };
    validateApi(proof);
    fs.writeFileSync(receipt, JSON.stringify(proof) + '\n', { flag: 'wx', mode: 0o600 });
    if (maven.version) process.stdout.write('Apache Maven ' + maven.version + '\n');
  }});
  return exit;
}

if (require.main === module) {
  try { process.exitCode = process.argv[2] === 'measure-api' ? api(process.argv[3]) : observe(process.argv[2], process.argv.slice(3)); }
  catch { console.error('E010_MAVEN_SEGMENT'); process.exitCode = 70; }
}
module.exports = { measure, validate, validateApi, tools };
