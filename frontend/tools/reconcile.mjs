// Evidence infrastructure only. No dependency installation, retry or service lifecycle.
// Commands and selectors come from a reviewed, non-secret JSON plan (see quickstart).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import TimeoutReporter from './t066-timeout-reporter.cjs';

const repo = fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const evidenceRoot = path.join(repo, 'target/feature010-evidence');
const statuses = new Set(['passed', 'failed', 'error', 'skipped', 'interrupted']);
let secrets = [];
let step;
let plan;
let suffix;

function require010(value, code) {
  if (!value) throw new Error(code);
}
function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}
function inside(parent, file) {
  const relative = path.relative(parent, file);
  return relative !== '' && !relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative);
}
function noLinks(file) {
  let current = path.resolve(file);
  while (current !== path.dirname(current)) {
    if (fs.existsSync(current)) require010(!fs.lstatSync(current).isSymbolicLink(), 'E010_SYMLINK');
    current = path.dirname(current);
  }
}
function repoFile(file) {
  const absolute = path.resolve(repo, file);
  require010(inside(repo, absolute), 'E010_PATH');
  noLinks(absolute);
  require010(fs.statSync(absolute).isFile(), 'E010_FILE');
  return absolute;
}
function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}
function scan(bytes) {
  const text = bytes.toString('utf8');
  // Defense in depth, not a proof of absence of arbitrary unlabeled secrets.
  // Exact known values stay in memory; even their digests are never emitted.
  require010(!secrets.some((secret) => text.includes(secret) || text.includes(JSON.stringify(secret).slice(1, -1))), 'E010_SECRET');
  require010(!/\bBearer\s+[A-Za-z0-9._~+\/-]+=*|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/i.test(text), 'E010_SECRET');
  require010(!/["']?(?:password|passwd|authorization|access[_-]?token|refresh[_-]?token|jwt[_-]?secret|passwordRepresentation)["']?\s*[:=]\s*["']?[^\s"',}\]]+/i.test(text), 'E010_SECRET');
  require010(!/<property\b[^>]*\bname\s*=\s*["'](?:password|passwd|authorization|.*token|.*secret|passwordRepresentation)["']/i.test(text), 'E010_SECRET');
  require010(!/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\u0000/.test(text), 'E010_SECRET');
}
function write(file, bytes) {
  noLinks(file);
  const content = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  scan(content);
  const fd = fs.openSync(file, 'wx', 0o600);
  try {
    fs.writeFileSync(fd, content);
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
}
function json(file, value) {
  write(file, JSON.stringify(value, null, 2) + '\n');
}
function substitute(value) {
  return value.replaceAll('{evidence}', step).replaceAll('{repo}', repo).replaceAll('{suffix}', suffix);
}
function commandSpec(command) {
  require010(command && typeof command.executable === 'string' && Array.isArray(command.args) && command.args.every((x) => typeof x === 'string'), 'E010_COMMAND');
  const cwd = path.resolve(repo, command.cwd ?? 'frontend');
  require010(cwd === repo || inside(repo, cwd), 'E010_CWD');
  noLinks(cwd);
  const flags = command.args.join(' ');
  require010(!/--(?:retries|retry)(?:=|\s+)[1-9]|rerunFailingTestsCount=[1-9]|--passWithNoTests|--pass-with-no-tests/.test(flags), 'E010_RETRY_OR_EMPTY_OVERRIDE');
  const env = { ...process.env };
  for (const [key, value] of Object.entries(command.env ?? {})) {
    require010(typeof value === 'string', 'E010_ENV');
    env[key] = substitute(value);
  }
  return { executable: substitute(command.executable), args: command.args.map(substitute), cwd, env };
}
function invoke(command, name) {
  const spec = commandSpec(command);
  // No shell expansion or console forwarding. Capture in memory before scanning/writing.
  const result = spawnSync(spec.executable, spec.args, {
    cwd: spec.cwd, env: spec.env, encoding: null, maxBuffer: 64 * 1024 * 1024,
    windowsHide: true, shell: false,
  });
  const toolExit = result.status; // First instruction after the native invocation.
  if (Number.isInteger(toolExit)) write(path.join(step, name + '.tool.exit'), String(toolExit) + '\n');
  else write(path.join(step, name + '.exit-unavailable.txt'), 'E010_EXIT_UNAVAILABLE\n');
  write(path.join(step, name + '.stdout.log'), result.stdout ?? Buffer.alloc(0));
  write(path.join(step, name + '.stderr.log'), result.stderr ?? Buffer.alloc(0));
  require010(Number.isInteger(toolExit), 'E010_EXIT_UNAVAILABLE');
  require010(!result.error && !result.signal, 'E010_PROCESS');
  return toolExit;
}

function fileIdentity(file, root = path.join(repo, 'frontend')) {
  require010(typeof file === 'string', 'E010_IDENTITY_PATH');
  const absolute = path.isAbsolute(file) ? file : path.resolve(root, file);
  require010(inside(repo, absolute), 'E010_IDENTITY_PATH');
  return path.relative(repo, absolute).split(path.sep).join('/');
}
function identity(test) {
  require010(test && typeof test.file === 'string' && typeof test.title === 'string' && typeof test.project === 'string', 'E010_IDENTITY');
  require010(test.file.length > 0 && test.title.length > 0 && test.project.length > 0, 'E010_IDENTITY');
  // Parameter values must already be rendered in the title, with neutral vector IDs.
  return { file: test.file.replaceAll('\\', '/'), title: test.title, project: test.project };
}
function key(test) { return JSON.stringify(identity(test)); }
function unique(tests) {
  const keys = tests.map(key);
  require010(keys.length > 0, 'E010_EMPTY_DISCOVERY');
  require010(new Set(keys).size === keys.length, 'E010_DUPLICATE');
  return keys;
}
function playwrightTests(report, discovery) {
  require010(Array.isArray(report.suites) && !(report.errors?.length), 'E010_PLAYWRIGHT_REPORT');
  require010(typeof report.config?.rootDir === 'string' && Array.isArray(report.config.projects), 'E010_PLAYWRIGHT_CONFIG');
  require010(report.config.projects.every((project) => project.retries === 0 && project.repeatEach === 1), 'E010_RETRY_OR_REPEAT');
  const tests = [];
  function visit(suite, parents = []) {
    const titles = suite.title ? [...parents, suite.title] : parents;
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        require010(typeof test.projectName === 'string', 'E010_PROJECT');
        const item = identity({ file: fileIdentity(spec.file, report.config.rootDir), title: [...titles, spec.title].join(' > '), project: test.projectName });
        if (!discovery) {
          require010(Array.isArray(test.results) && test.results.length === 1, 'E010_RETRY_OR_INTERRUPTION');
          const result = test.results[0];
          require010((result.retry ?? 0) === 0 && !(result.attachments?.length), 'E010_RETRY_OR_ATTACHMENT');
          item.status = ({ passed: 'passed', failed: 'failed', timedOut: 'error', skipped: 'skipped', interrupted: 'interrupted' })[result.status];
          require010(statuses.has(item.status), 'E010_STATUS');
        }
        tests.push(item);
      }
    }
    for (const child of suite.suites ?? []) visit(child, titles);
  }
  for (const suite of report.suites) visit(suite);
  return tests;
}
function vitestTests(report, discovery, project = plan?.project) {
  if (discovery) {
    require010(Array.isArray(report), 'E010_VITEST_DISCOVERY');
    return report.map((test) => identity({ file: fileIdentity(test.file), title: test.name, project: test.projectName ?? project }));
  }
  require010(Array.isArray(report.testResults) && (report.numRuntimeErrorTestSuites ?? 0) === 0, 'E010_VITEST_REPORT');
  const tests = report.testResults.flatMap((suite) => {
    require010(Array.isArray(suite.assertionResults), 'E010_VITEST_REPORT');
    require010(suite.status !== 'failed' || suite.assertionResults.some((test) => test.status === 'failed'), 'E010_SUITE_ERROR');
    return suite.assertionResults.map((test) => {
      const status = ({ passed: 'passed', failed: 'failed', pending: 'skipped', skipped: 'skipped', todo: 'skipped', disabled: 'skipped' })[test.status];
      require010(statuses.has(status), 'E010_STATUS');
      require010(Array.isArray(test.ancestorTitles) && typeof test.title === 'string', 'E010_VITEST_TITLE');
      return { ...identity({ file: fileIdentity(suite.name), title: [...test.ancestorTitles, test.title].join(' > '), project }), status };
    });
  });
  require010(report.numTotalTests === tests.length && (!tests.every((test) => test.status === 'passed') || report.success === true), 'E010_VITEST_COUNT');
  return tests;
}

// Strict small XML reader for Surefire documents. No DTD, external entities or recovery.
// Only testcase attributes/statuses are exported; properties and failure bodies stay out of summary.
function xmlTree(text) {
  require010(!/<!DOCTYPE|<!ENTITY/i.test(text), 'E010_XML_DTD');
  const root = { tag: 'document', children: [], attrs: {} };
  const stack = [root];
  const decode = (value) => value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, entity) => {
    if (entity.startsWith('#')) return String.fromCodePoint(entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1)));
    return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[entity];
  });
  const token = /<\?[^]*?\?>|<!--[^]*?-->|<!\[CDATA\[[^]*?\]\]>|<[^>"']*(?:(?:"[^"]*"|'[^']*')[^>"']*)*>|[^<]+/g;
  let end = 0;
  for (const match of text.matchAll(token)) {
    require010(match.index === end, 'E010_XML');
    end += match[0].length;
    const value = match[0];
    if (!value.startsWith('<')) {
      require010(stack.length > 1 || !value.trim(), 'E010_XML');
      continue;
    }
    if (value.startsWith('<?') || value.startsWith('<!--') || value.startsWith('<![CDATA[')) continue;
    if (value.startsWith('</')) {
      require010(stack.length > 1 && stack.pop().tag === value.slice(2, -1).trim(), 'E010_XML');
      continue;
    }
    const start = /^<([\w:.-]+)([^]*?)\/?\s*>$/.exec(value);
    require010(start, 'E010_XML');
    const attrs = {};
    const rest = start[2].replace(/([\w:.-]+)\s*=\s*("[^"]*"|'[^']*')/g, (_, name, quoted) => {
      require010(!Object.hasOwn(attrs, name), 'E010_XML');
      require010(!/&(?!#x[0-9a-f]+;|#\d+;|amp;|lt;|gt;|quot;|apos;)/i.test(quoted), 'E010_XML_ENTITY');
      attrs[name] = decode(quoted.slice(1, -1));
      return '';
    });
    require010(!rest.trim(), 'E010_XML');
    const node = { tag: start[1], attrs, children: [] };
    stack.at(-1).children.push(node);
    if (!/\/\s*>$/.test(value)) stack.push(node);
  }
  require010(end === text.length && stack.length === 1 && root.children.length === 1 && root.children[0].tag === 'testsuite', 'E010_XML');
  return root.children[0];
}
function surefireTests(text, runSuffix = suffix, classSuffix = plan?.surefireClassSuffix) {
  const suite = xmlTree(text);
  const cases = suite.children.filter((child) => child.tag === 'testcase');
  require010(Number(suite.attrs.tests) === cases.length, 'E010_XML_COUNT');
  const tests = cases.map((test) => {
    const states = test.children.filter((child) => ['failure', 'error', 'skipped', 'rerunFailure', 'flakyFailure', 'flakyError', 'rerunError'].includes(child.tag));
    require010(states.length <= 1 && states.every((child) => ['failure', 'error', 'skipped'].includes(child.tag)), 'E010_RETRY_OR_STATUS');
    let className = test.attrs.classname;
    if (classSuffix === 'parentheses') {
      const tail = '(' + runSuffix + ')';
      require010(typeof className === 'string' && className.endsWith(tail), 'E010_CLASS_SUFFIX');
      className = className.slice(0, -tail.length);
    } else require010(classSuffix === 'none', 'E010_CLASS_SUFFIX_UNCONFIRMED');
    return { ...identity({ file: className, title: test.attrs.name, project: 'surefire' }), status: ({ failure: 'failed', error: 'error', skipped: 'skipped' })[states[0]?.tag] ?? 'passed' };
  });
  for (const [attr, state] of [['failures', 'failed'], ['errors', 'error'], ['skipped', 'skipped']]) {
    require010(Number(suite.attrs[attr] ?? 0) === tests.filter((test) => test.status === state).length, 'E010_XML_COUNT');
  }
  return tests;
}

function parseReport(file, discovery = false) {
  noLinks(file);
  const bytes = fs.readFileSync(file);
  scan(bytes); // Always before copying or hashing a report.
  if (plan.format === 'surefire' && !discovery) return surefireTests(bytes.toString('utf8'));
  const report = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
  if (plan.format === 'vitest') return vitestTests(report, discovery);
  if (plan.format === 'playwright') {
    const tests = playwrightTests(report, discovery);
    if (plan.diagnosticR !== undefined) validateDiagnosticRReport(report, tests, discovery);
    return tests;
  }
  require010(Array.isArray(report.tests), 'E010_NORMALIZED_REPORT');
  return report.tests.map((test) => {
    const item = identity(test);
    if (!discovery) {
      require010(statuses.has(test.status), 'E010_STATUS');
      item.status = test.status;
    }
    return item;
  });
}
function reconcile(discovered, actual) {
  const expected = unique(discovered);
  const actualKeys = actual.map(key);
  const seen = new Set(actualKeys);
  const missing = expected.filter((id) => !seen.has(id));
  const wanted = new Set(expected);
  const unexpected = actualKeys.filter((id) => !wanted.has(id));
  const duplicates = actualKeys.filter((id, index) => actualKeys.indexOf(id) !== index);
  const counts = Object.fromEntries([...statuses].map((status) => [status, actual.filter((test) => test.status === status).length]));
  return { discovered: expected.length, reported: actual.length, counts, missing, unexpected, duplicates,
    approved: actual.length > 0 && !missing.length && !unexpected.length && !duplicates.length && actual.every((test) => test.status === 'passed') };
}
// F3 only: selected discovery remains authoritative. A second, unfiltered list
// proves the identities of deferred tests; it never executes them.
function f3Discovery(plan) {
  const file = 'tests/' + plan.project + '/us3-session.test.ts';
  if (plan.format !== 'vitest' || !['unit', 'integration'].includes(plan.project) ||
      JSON.stringify(plan.selection) !== JSON.stringify([file])) return;
  const common = ['node_modules/vitest/vitest.mjs'];
  const middle = ['--config', 'vitest.config.ts', '--project', plan.project, file];
  const filter = ['--testNamePattern', '@focus'];
  const discovery = [...common, 'list', ...middle, '--no-static-parse', '--json={evidence}/discovery.json', ...filter];
  const execute = [...common, 'run', ...middle, '--reporter=default', '--reporter=json', '--outputFile.json={evidence}/result.json', ...filter];
  if (plan.discovery?.cwd !== 'frontend' || plan.execute?.cwd !== 'frontend' ||
      plan.discovery.executable !== plan.execute.executable ||
      JSON.stringify(plan.discovery.args) !== JSON.stringify(discovery) ||
      JSON.stringify(plan.execute.args) !== JSON.stringify(execute)) return;
  return { ...plan.discovery, args: discovery.slice(0, -2).map((arg) =>
    arg === '--json={evidence}/discovery.json' ? '--json={evidence}/discovery-all.json' : arg), stdoutJson: false };
}
function reconcileF3(discovered, actual, full, plan) {
  if (!full || !f3Discovery(plan)) return reconcile(discovered, actual);
  unique(full);
  const file = 'frontend/tests/' + plan.project + '/us3-session.test.ts';
  require010(full.every((test) => test.file === file && test.project === plan.project), 'E010_PROJECT_SELECTION');
  const hasTag = (test, tag) => test.title.split(/\s+/).includes(tag);
  require010(!full.some((test) => hasTag(test, '@focus') && hasTag(test, '@joint6')), 'E010_SELECTION');
  const focal = full.filter((test) => hasTag(test, '@focus'));
  require010(JSON.stringify(focal.map(key).sort()) === JSON.stringify(discovered.map(key).sort()), 'E010_SELECTION');
  const known = new Set(full.map(key));
  const wanted = new Set(discovered.map(key));
  const excluded = actual.filter((test) => !wanted.has(key(test)) && known.has(key(test)) &&
    JSON.stringify(test.title.match(/@[A-Za-z0-9_]+/g)) === JSON.stringify(['@joint6']) && test.status === 'skipped');
  const excludedKeys = new Set(excluded.map(key));
  const selected = actual.filter((test) => !excludedKeys.has(key(test)));
  const summary = reconcile(discovered, selected);
  // Duplicate deferred identities are still defects, even though outside counts.
  summary.duplicates = reconcile(discovered, actual).duplicates;
  summary.approved &&= summary.duplicates.length === 0;
  return { ...summary, nativeReported: actual.length,
    excluded: excluded.map((test) => ({ ...test, reason: 'F3 @focus excludes @joint6' })) };
}
// Exact F4 @focus only. Discover the whole file independently and retain the
// native report: only known, singly tagged, skipped later-stage cases may be
// excluded from C4 counts. A failure, missing record, extra or duplicate refuses
// approval, including defects among the reserved cases.
function f4Discovery(plan) {
  const file = 'tests/' + plan.project + '/us4-identity.test.ts';
  if (plan.format !== 'vitest' || !['unit', 'integration'].includes(plan.project) ||
      JSON.stringify(plan.selection) !== JSON.stringify([file])) return;
  const middle = ['--config', 'vitest.config.ts', '--project', plan.project, file];
  const filter = ['--testNamePattern', '@focus'];
  const discovery = ['node_modules/vitest/vitest.mjs', 'list', ...middle, '--no-static-parse', '--json={evidence}/discovery.json', ...filter];
  const execute = ['node_modules/vitest/vitest.mjs', 'run', ...middle, '--reporter=default', '--reporter=json', '--outputFile.json={evidence}/result.json', ...filter];
  if (plan.discovery?.cwd !== 'frontend' || plan.execute?.cwd !== 'frontend' ||
      plan.discovery.executable !== plan.execute.executable ||
      JSON.stringify(plan.discovery.args) !== JSON.stringify(discovery) ||
      JSON.stringify(plan.execute.args) !== JSON.stringify(execute)) return;
  return { ...plan.discovery, args: discovery.slice(0, -2).map(arg =>
    arg === '--json={evidence}/discovery.json' ? '--json={evidence}/discovery-all.json' : arg), stdoutJson: false };
}
function reconcileF4(discovered, actual, full, plan) {
  if (!full || !f4Discovery(plan)) return reconcile(discovered, actual);
  unique(full);
  const file = 'frontend/tests/' + plan.project + '/us4-identity.test.ts';
  require010(full.every(test => test.file === file && test.project === plan.project), 'E010_PROJECT_SELECTION');
  const tags = test => test.title.match(/@[A-Za-z0-9_]+/g) ?? [];
  require010(full.every(test => tags(test).length === 1 && ['@focus', '@cp5', '@joint6'].includes(tags(test)[0])), 'E010_SELECTION');
  const focal = full.filter(test => tags(test)[0] === '@focus');
  require010(JSON.stringify(focal.map(key).sort()) === JSON.stringify(discovered.map(key).sort()), 'E010_SELECTION');
  const known = new Set(full.map(key)), wanted = new Set(discovered.map(key));
  const excluded = actual.filter(test => known.has(key(test)) && !wanted.has(key(test)) && test.status === 'skipped' &&
    tags(test).length === 1 && ['@cp5', '@joint6'].includes(tags(test)[0]));
  const excludedKeys = new Set(excluded.map(key));
  const summary = reconcile(discovered, actual.filter(test => !excludedKeys.has(key(test))));
  const native = reconcile(full, actual);
  summary.missing = [...new Set([...summary.missing, ...native.missing])];
  summary.unexpected = [...new Set([...summary.unexpected, ...native.unexpected])];
  summary.duplicates = native.duplicates;
  summary.approved &&= !summary.missing.length && !summary.unexpected.length && !summary.duplicates.length;
  return { ...summary, nativeReported: actual.length,
    excluded: excluded.map(test => ({ ...test, reason: 'F4 @focus excludes ' + tags(test)[0] })) };
}
// C5 combines F5 complete with F3 @focus and F4 @focus/@cp5 in one
// invocation. Vitest also reports unselected tests as skipped. Independently
// discover all identities; never filter native failures or unknown records.
function c5Policy(configuration) {
  if (configuration.selectionProfile === undefined) return;
  const owner = configuration.selectionProfile === 'F5-I07-owner';
  require010(owner || configuration.selectionProfile === 'C5', 'E010_SELECTION');
  require010(configuration.format === 'vitest' && ['unit', 'integration'].includes(configuration.project) &&
    (!owner || configuration.project === 'integration'), 'E010_PROJECT_SELECTION');
  const files = owner ? ['tests/integration/us5-checkout.test.ts'] :
    ['us5-checkout', 'us3-session', 'us4-identity'].map(name => 'tests/' + configuration.project + '/' + name + '.test.ts');
  const pattern = owner ? ' I07 changed stored composition context owner invalidates preflight$' : 'F5-|@focus|@cp5';
  require010(JSON.stringify(configuration.selection) === JSON.stringify(files), 'E010_SELECTION');
  const middle = ['--config', 'vitest.config.ts', '--project', configuration.project, ...files];
  const filter = ['--testNamePattern', pattern];
  const discovery = ['node_modules/vitest/vitest.mjs', 'list', ...middle, '--no-static-parse', '--json={evidence}/discovery.json', ...filter];
  const execute = ['node_modules/vitest/vitest.mjs', 'run', ...middle, '--reporter=default', '--reporter=json', '--outputFile.json={evidence}/result.json', ...filter];
  require010(configuration.discovery?.cwd === 'frontend' && configuration.execute?.cwd === 'frontend' &&
    configuration.discovery.executable === configuration.execute.executable &&
    JSON.stringify(configuration.discovery.args) === JSON.stringify(discovery) &&
    JSON.stringify(configuration.execute.args) === JSON.stringify(execute), 'E010_SELECTION');
  return { owner, files, pattern, discovery };
}
function c5Discovery(configuration) {
  const policy = c5Policy(configuration);
  if (!policy) return;
  return { ...configuration.discovery, args: policy.discovery.slice(0, -2).map(arg =>
    arg === '--json={evidence}/discovery.json' ? '--json={evidence}/discovery-all.json' : arg), stdoutJson: false };
}
function reconcileC5(discovered, actual, full, configuration) {
  const policy = c5Policy(configuration);
  if (!policy) return reconcile(discovered, actual);
  require010(Array.isArray(full) && full.length > 0, 'E010_SELECTION');
  unique(full); unique(discovered);
  const files = policy.files.map(file => 'frontend/' + file);
  require010(full.every(t => files.includes(t.file) && t.project === configuration.project) &&
    files.every(file => full.some(t => t.file === file)), 'E010_PROJECT_SELECTION');
  const tags = t => t.title.match(/@[A-Za-z0-9_]+/g) ?? [];
  const wanted = t => {
    if (policy.owner) {
      require010(tags(t).length === 0, 'E010_SELECTION');
      return new RegExp(policy.pattern).test(t.title);
    }
    if (t.file.endsWith('/us5-checkout.test.ts')) {
      require010(tags(t).length === 0 && t.title.includes('F5-'), 'E010_SELECTION');
      return true;
    }
    const allowed = t.file.endsWith('/us3-session.test.ts') ? ['@focus', '@joint6'] : ['@focus', '@cp5', '@joint6'];
    require010(tags(t).length === 1 && allowed.includes(tags(t)[0]), 'E010_SELECTION');
    return tags(t)[0] !== '@joint6';
  };
  const selected = full.filter(wanted);
  require010(selected.length > 0 && JSON.stringify(selected.map(key).sort()) === JSON.stringify(discovered.map(key).sort()), 'E010_SELECTION');
  const known = new Set(full.map(key)), selectedKeys = new Set(selected.map(key));
  const excluded = actual.filter(t => known.has(key(t)) && !selectedKeys.has(key(t)) && t.status === 'skipped');
  const excludedKeys = new Set(excluded.map(key));
  const summary = reconcile(discovered, actual.filter(t => !excludedKeys.has(key(t))));
  const native = reconcile(full, actual);
  summary.missing = [...new Set([...summary.missing, ...native.missing])];
  summary.unexpected = [...new Set([...summary.unexpected, ...native.unexpected])];
  summary.duplicates = native.duplicates;
  summary.approved &&= !summary.missing.length && !summary.unexpected.length && !summary.duplicates.length;
  return { ...summary, nativeReported: actual.length,
    excluded: excluded.map(t => ({ ...t, reason: policy.owner ? 'I07 owner focal: known unselected skipped case' : 'C5 excludes @joint6' })) };
}
const { focalCase } = TimeoutReporter;
const diagnosticRPlan = Object.freeze({
  scope: 'diagnostic-r-focal', functionalSha: 'a7ffb6b8a8b93f8223cb1a99dd631e6d526088b0',
  nativeId: focalCase.nativeId, file: 'frontend/' + focalCase.path, title: focalCase.title,
  project: focalCase.project, context: '/api', expected: 1, timeoutMs: 110000, retry: 0, jhExpected: 9,
});

function validateDiagnosticRPlan(configuration, stage, runId, env) {
  if (configuration.diagnosticR === undefined) return;
  require010(isDeepStrictEqual(configuration.diagnosticR, diagnosticRPlan) &&
    configuration.format === 'playwright' && configuration.layer === 'R' && configuration.context === diagnosticRPlan.context &&
    isDeepStrictEqual(configuration.selection, ['tests/browser-real']) && stage === 'real-api' &&
    env.GITHUB_ACTIONS === 'true' && env.GITHUB_JOB === 'consumer' &&
    /^[1-9][0-9]*$/.test(env.GITHUB_RUN_ID) && /^[1-9][0-9]*$/.test(env.GITHUB_RUN_ATTEMPT) &&
    runId === ['gha', env.GITHUB_RUN_ID, env.GITHUB_RUN_ATTEMPT, env.GITHUB_JOB, stage].join('-'), 'E010_DIAGNOSTIC_R_PLAN');
}

function validateDiagnosticRReport(report, tests, discovery) {
  function* specs(suites) {
    for (const suite of suites) {
      yield* suite.specs ?? [];
      yield* specs(suite.suites ?? []);
    }
  }
  const cases = [...specs(report.suites)];
  const expected = diagnosticRPlan;
  const [spec] = cases;
  const project = report.config.projects.find(item => item.name === expected.project);
  require010(tests.length === expected.expected && cases.length === expected.expected && spec.tests.length === expected.expected &&
    tests[0].file === expected.file && tests[0].title.replaceAll('\\', '/') === focalCase.file + ' > ' + expected.title &&
    tests[0].project === expected.project && spec.file === focalCase.file && spec.title === expected.title &&
    spec.id === expected.nativeId && spec.tests[0].id === expected.nativeId &&
    project?.metadata?.apiContext === expected.context && project.retries === expected.retry, 'E010_DIAGNOSTIC_R_IDENTITY');
  const result = spec.tests[0];
  require010(discovery ? result.results.length === 0 : result.timeout === expected.timeoutMs &&
    result.results.length === expected.expected && result.results[0].retry === expected.retry, 'E010_DIAGNOSTIC_R_EXECUTION');
}

function diagnosticRSummary(summary) {
  return { ...summary, scope: diagnosticRPlan.scope, jointRApproved: false };
}

function validateSelection(inventory) {
  // parseReport has already required the single authorized native identity.
  if (plan.diagnosticR !== undefined) return;

  const projects = [...new Set(inventory.map((test) => test.project))].sort();
  let expected;
  if (plan.format === 'vitest') expected = [plan.project];
  if (plan.format === 'playwright') {
    const prefix = plan.layer === 'B' ? 'controlled-' : 'real-';
    expected = ['chromium', 'firefox', 'webkit'].map((browser) => prefix + browser).sort();
  }
  if (plan.format === 'surefire') expected = ['surefire'];
  if (expected) require010(JSON.stringify(projects) === JSON.stringify(expected), 'E010_PROJECT_SELECTION');
}
function git(args, label) {
  const result = spawnSync('git', ['-c', 'core.autocrlf=true', ...args], { cwd: repo, encoding: 'utf8', windowsHide: true });
  const gitExit = result.status;
  require010(Number.isInteger(gitExit), 'E010_GIT_EXIT');
  write(path.join(step, label + '.tool.exit'), String(gitExit) + '\n');
  require010(!result.error && gitExit === 0, 'E010_GIT');
  // ls-files -z uses NUL as a protocol delimiter, never as part of a Git path.
  // Scan each path separately; keep rejecting NUL in logs/reports and other output.
  if (args[0] === 'ls-files' && args.includes('-z')) {
    for (const file of result.stdout.split('\0')) scan(Buffer.from(file));
  } else scan(Buffer.from(result.stdout));
  return result.stdout.trimEnd();
}
function sourceInventory(label) {
  const tracked = git(['ls-files', '-z'], label + '-git-files');
  const untracked = git(['ls-files', '--others', '--exclude-standard', '-z'], label + '-git-new');
  const files = [...new Set([...tracked.split('\0'), ...untracked.split('\0'), '.specify/feature.json'])].filter(Boolean).sort();
  return files.map((file) => {
    const absolute = repoFile(file);
    // Identity of source files, not captured secrets, vectors, tokens or their derivatives.
    const bytes = fs.readFileSync(absolute);
    return { file, size: bytes.length, sha256: digest(bytes) };
  });
}
function reportFiles() {
  if (plan.format !== 'surefire') return [path.join(step, 'result.json')];
  const directory = path.join(repo, 'target/surefire-reports');
  noLinks(directory);
  return fs.existsSync(directory) ? fs.readdirSync(directory)
    .filter((name) => name.endsWith('-' + suffix + '.xml') || name.endsWith('-' + suffix + '.txt') || name.endsWith('-' + suffix + '-output.txt'))
    .sort().map((name) => path.join(directory, name)) : [];
}
function archive() {
  const files = reportFiles();
  require010(files.length > 0, 'E010_REPORT_MISSING');
  const actual = [];
  for (const file of files) {
    noLinks(file);
    const bytes = fs.readFileSync(file);
    scan(bytes);
    if (plan.format === 'surefire') {
      write(path.join(step, 'reports', path.basename(file)), bytes);
      if (file.endsWith('.xml')) actual.push(...surefireTests(bytes.toString('utf8')));
    } else actual.push(...parseReport(file));
  }
  require010(actual.length > 0, 'E010_REPORT_EMPTY');
  return actual;
}
function manifest(exit) {
  require010(!fs.existsSync(path.join(step, 'runner.exit')), 'E010_RUNNER_EXIT_PREEXISTS');
  const files = [];
  function visit(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      require010(!entry.isSymbolicLink(), 'E010_SYMLINK');
      if (entry.isDirectory()) visit(file);
      else {
        require010(entry.isFile(), 'E010_FILE');
        require010(/\.(?:json|xml|txt|log|exit)$/.test(entry.name), 'E010_UNAPPROVED_ARTIFACT');
        const bytes = fs.readFileSync(file);
        scan(bytes);
        files.push({ file: path.relative(step, file).split(path.sep).join('/'), size: bytes.length, sha256: digest(bytes) });
      }
    }
  }
  visit(step);
  // The approval marker is published last. Its exact, fixed bytes are included here;
  // writing/scanning the other evidence must succeed before runner.exit can be zero.
  const exitBytes = Buffer.from(String(exit) + '\n');
  files.push({ file: 'runner.exit', size: exitBytes.length, sha256: digest(exitBytes) });
  json(path.join(step, 'manifest.json'), { algorithm: 'sha256', excludes: ['manifest.json'], files });
  const pendingExit = path.join(step, '.runner-exit.pending');
  write(pendingExit, exitBytes);
  noLinks(path.join(step, 'runner.exit'));
  fs.renameSync(pendingExit, path.join(step, 'runner.exit'));
}

function run(planPath, runId, stage) {
  require010(/^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(runId ?? '') && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(stage ?? ''), 'E010_RUN_ID');
  noLinks(evidenceRoot);
  fs.mkdirSync(evidenceRoot, { recursive: true });
  const runDirectory = path.join(evidenceRoot, runId);
  noLinks(runDirectory);
  fs.mkdirSync(runDirectory, { recursive: true });
  step = path.join(runDirectory, stage);
  // Atomic exclusive ownership: existing stages, including failed ones, are never reused.
  fs.mkdirSync(step, { mode: 0o700 });
  fs.mkdirSync(path.join(step, 'reports'), { mode: 0o700 });
  suffix = runId + '-' + stage;
  let exit = 70;
  try {
    plan = readJson(path.resolve(planPath));
    require010(Array.isArray(plan.secretEnv) && plan.secretEnv.every((name) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name)), 'E010_SECRET_CONFIGURATION');
    secrets = plan.secretEnv.map((name) => {
      require010(typeof process.env[name] === 'string' && process.env[name].length > 0, 'E010_SECRET_UNAVAILABLE');
      return process.env[name];
    });
    require010(['normalized', 'vitest', 'playwright', 'surefire'].includes(plan.format), 'E010_FORMAT');
    require010(['U', 'I', 'B', 'R', 'J', 'infra'].includes(plan.layer) && ['root', '/api', 'none'].includes(plan.context), 'E010_CONTEXT');
    require010(({ vitest: ['U', 'I'], playwright: ['B', 'R'], surefire: ['J'], normalized: ['infra'] })[plan.format].includes(plan.layer), 'E010_LAYER');
    require010(Array.isArray(plan.selection) && plan.selection.length > 0 && Array.isArray(plan.criteria) && plan.criteria.length > 0, 'E010_SELECTION');
    require010(plan.environment && typeof plan.environment.os === 'string' && plan.environment.os.length > 0 && plan.environment.versions && Object.keys(plan.environment.versions).length > 0 && typeof plan.variant === 'string' && typeof plan.database === 'string', 'E010_ENVIRONMENT');
    if (plan.format === 'vitest') require010(plan.project === (plan.layer === 'U' ? 'unit' : 'integration'), 'E010_PROJECT');
    validateDiagnosticRPlan(plan, stage, runId, process.env);
    scan(Buffer.from(JSON.stringify(plan)));
    json(path.join(step, 'plan.json'), plan);
    for (const file of plan.criteria) repoFile(file);
    const before = sourceInventory('before');
    const revision = git(['rev-parse', 'HEAD'], 'git-head');
    if (plan.diagnosticR !== undefined) {
      const parent = spawnSync('git', ['merge-base', '--is-ancestor', diagnosticRPlan.functionalSha, revision], { cwd: repo, stdio: 'ignore' });
      require010(revision === process.env.GITHUB_SHA && revision !== diagnosticRPlan.functionalSha &&
        !parent.error && parent.status === 0, 'E010_DIAGNOSTIC_R_SHA');
      const jhDirectory = path.join(runDirectory, 'jh');
      noLinks(jhDirectory);
      const jh = readJson(path.join(jhDirectory, 'reconciliation.json'));
      const jhIdentity = readJson(path.join(jhDirectory, 'identity.json'));
      require010(fs.readFileSync(path.join(jhDirectory, 'runner.exit'), 'utf8') === '0\n' && jhIdentity.head === revision &&
        jh.approved === true && jh.discovered === diagnosticRPlan.jhExpected && jh.reported === diagnosticRPlan.jhExpected &&
        jh.counts.passed === diagnosticRPlan.jhExpected, 'E010_DIAGNOSTIC_R_JH');
    }
    json(path.join(step, 'identity.json'), {
      root: repo, branch: git(['branch', '--show-current'], 'git-branch'), head: revision,
      main: git(['rev-parse', 'main'], 'git-main'), status: git(['status', '--short', '--untracked-files=all'], 'git-status'),
      selection: readJson(repoFile('.specify/feature.json')), sources: before,
      platform: { os: os.platform(), release: os.release(), arch: os.arch(), node: process.version },
      environment: plan.environment, context: plan.context, database: plan.database, variant: plan.variant,
      startedAt: new Date().toISOString(), suffix,
    });
    const c5FullDiscovery = c5Discovery(plan);
    const discoveryExit = invoke(plan.discovery, 'discovery');
    require010(discoveryExit === 0, 'E010_DISCOVERY_FAILED');
    const inventoryPath = path.join(step, plan.discovery.stdoutJson ? 'discovery.stdout.log' : 'discovery.json');
    const inventory = parseReport(inventoryPath, true);
    unique(inventory);
    validateSelection(inventory);
    json(path.join(step, 'inventory.json'), { tests: inventory });
    let fullInventory;
    const fullDiscovery = c5FullDiscovery ?? f3Discovery(plan) ?? f4Discovery(plan);
    if (fullDiscovery) {
      require010(invoke(fullDiscovery, 'discovery-all') === 0, 'E010_DISCOVERY_FAILED');
      fullInventory = parseReport(path.join(step, 'discovery-all.json'), true);
      unique(fullInventory);
      validateSelection(fullInventory);
      json(path.join(step, 'inventory-all.json'), { tests: fullInventory });
    }
    if (plan.format === 'surefire') {
      require010(plan.surefireSuffixConfirmed === true && ['none', 'parentheses'].includes(plan.surefireClassSuffix) && plan.surefirePluginEvidence && plan.execute.args.includes('-Dsurefire.reportNameSuffix={suffix}'), 'E010_SUREFIRE_SUFFIX');
      const proof = repoFile(plan.surefirePluginEvidence);
      const bytes = fs.readFileSync(proof);
      scan(bytes);
      write(path.join(step, 'surefire-plugin-proof.txt'), bytes);
      require010(reportFiles().length === 0, 'E010_REPORT_PREEXISTS');
    } else require010(!fs.existsSync(path.join(step, 'result.json')), 'E010_REPORT_PREEXISTS');
    let toolExit;
    let invocationFailure;
    try { toolExit = invoke(plan.execute, 'execution'); } catch (error) { invocationFailure = error; }
    // Archive now, also on test failure, before any next tool invocation.
    const actual = archive();
    json(path.join(step, 'results.json'), { tests: actual });
    const summary = c5FullDiscovery ? reconcileC5(inventory, actual, fullInventory, plan)
      : f4Discovery(plan) ? reconcileF4(inventory, actual, fullInventory, plan)
      : reconcileF3(inventory, actual, fullInventory, plan);
    json(path.join(step, 'reconciliation.json'), plan.diagnosticR === undefined ? summary : diagnosticRSummary(summary));
    if (invocationFailure) throw invocationFailure;
    const after = sourceInventory('after');
    json(path.join(step, 'sources-after.json'), after);
    require010(JSON.stringify(before) === JSON.stringify(after) && revision === git(['rev-parse', 'HEAD'], 'git-head-after'), 'E010_SOURCES_CHANGED');
    exit = toolExit === 0 && summary.approved ? 0 : 1;
  } catch (error) {
    const code = /^E010_[A-Z_]+$/.test(error.message) ? error.message : 'E010_PREPARATION_OR_ARCHIVE';
    try { write(path.join(step, 'failure.txt'), code + '\n'); } catch { /* report only fixed diagnostic below */ }
    process.stderr.write(code + '\n');
    exit = 70;
  }
  try {
    manifest(exit);
  } catch {
    // A failed archive/manifest can never leave an apparent runner approval.
    try {
      const exitFile = path.join(step, 'runner.exit');
      noLinks(exitFile);
      fs.writeFileSync(exitFile, '70\n', { mode: 0o600 });
    } catch { /* parent still gets 70 */ }
    process.stderr.write('E010_ARCHIVE_BLOCKED\n');
    exit = 70;
  }
  return exit;
}

// Importing exposes pure reconciliation for later infrastructure exercises without running tools.
export { diagnosticRPlan, validateDiagnosticRPlan, validateDiagnosticRReport, diagnosticRSummary, scan, f3Discovery, reconcileF3, f4Discovery, reconcileF4, c5Discovery, reconcileC5, reconcile, vitestTests, playwrightTests, surefireTests };
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    require010(process.argv[2] === 'run' && process.argv.length === 6, 'E010_USAGE');
    process.exitCode = run(...process.argv.slice(3));
  } catch {
    process.stderr.write('E010_SETUP: no reusable evidence directory or invalid invocation\n');
    process.exitCode = 70;
  }
}
