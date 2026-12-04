import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { scan, f3Discovery, reconcileF3, reconcile, vitestTests } from './reconcile.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function planFor(project = 'integration') {
  const file = `tests/${project}/us3-session.test.ts`;
  const middle = ['--config', 'vitest.config.ts', '--project', project, file];
  const filter = ['--testNamePattern', '@focus'];
  const command = (args) => ({ executable: process.execPath, cwd: 'frontend', args: ['node_modules/vitest/vitest.mjs', ...args] });
  return { format: 'vitest', project, selection: [file],
    discovery: command(['list', ...middle, '--no-static-parse', '--json={evidence}/discovery.json', ...filter]),
    execute: command(['run', ...middle, '--reporter=default', '--reporter=json', '--outputFile.json={evidence}/result.json', ...filter]) };
}
function fixture(project = 'integration', focuses = 26, joints = 30) {
  const file = `frontend/tests/${project}/us3-session.test.ts`;
  const item = (tag, i) => ({ file, project, title: `F3 ${project} > US3.1 ${tag} case-${i}` });
  const discovered = Array.from({ length: focuses }, (_, i) => item('@focus', i));
  const deferred = Array.from({ length: joints }, (_, i) => item('@joint6', i));
  const full = [...discovered, ...deferred];
  const actual = full.map((t) => ({ ...t, status: t.title.includes('@focus') ? 'passed' : 'skipped' }));
  return { discovered, deferred, full, actual, plan: planFor(project) };
}
function check(f) { return reconcileF3(f.discovered, f.actual, f.full, f.plan); }

if (process.argv[2] === '--fixture') {
  const [phase, directory, mode] = process.argv.slice(3);
  const t = { file: 'T030-harness-control', title: 'neutral control', project: 'infra' };
  if (phase === 'discover') fs.writeFileSync(path.join(directory, 'discovery.json'), JSON.stringify({ tests: [t] }));
  else if (mode !== 'missing') {
    fs.writeFileSync(path.join(directory, 'result.json'), JSON.stringify({ tests: [{ ...t, status: mode === 'failed' ? 'failed' : 'passed' }] }));
    if (mode === 'failed') process.exitCode = 23;
  }
} else {
  test('S01 scanner reproduction and title correction preserve parameters and protection', () => {
    const source = fs.readFileSync(path.join(root, 'frontend/tests/unit/us3-session.test.ts'), 'utf8');
    const template = source.match(/\('([^']*S01[^']*)', \(field\)/)[1];
    assert.ok(template.includes('field [%s] instead'));
    const old = template.replace('[%s]', '%s');
    assert.throws(() => scan(Buffer.from(old.replace('%s', 'bearer'))), /E010_SECRET/);
    for (const field of ['bearer', 'password', 'passwordRepresentation', 'authorization', 'headers', 'loginPayload']) {
      assert.doesNotThrow(() => scan(Buffer.from(template.replace('%s', field))));
    }
    // Construct canaries only in memory; assertion errors expose no values.
    let rejected = false;
    try { scan(Buffer.from(['Bearer', 'synthetic-sensitive-value'].join(' '))); } catch { rejected = true; }
    assert.equal(rejected, true);
    rejected = false;
    try { scan(Buffer.from(['eyJcanary', 'payload', 'signature'].join('.'))); } catch { rejected = true; }
    assert.equal(rejected, true);
  });
  for (const [project, focal, joint] of [['integration', 26, 30], ['unit', 65, 23]]) {
    test(`observed F3 ${project}: native counts, exclusions and bytes preserved`, () => {
      const f = fixture(project, focal, joint);
      const raw = JSON.stringify({ numTotalTests: f.actual.length, success: true, testResults: [{
        name: path.join(root, f.actual[0].file), status: 'passed', assertionResults: f.actual.map((t) => ({
          ancestorTitles: [t.title.split(' > ')[0]], title: t.title.split(' > ')[1], status: t.status,
        })),
      }] });
      const before = Buffer.from(raw);
      const parsed = vitestTests(JSON.parse(raw), false, project);
      assert.deepEqual(parsed, f.actual);
      f.actual = parsed;
      const summary = check(f);
      assert.equal(summary.approved, true);
      assert.equal(summary.discovered, focal); assert.equal(summary.reported, focal);
      assert.equal(summary.nativeReported, focal + joint);
      assert.equal(summary.counts.passed, focal); assert.equal(summary.counts.skipped, 0);
      assert.equal(summary.excluded.length, joint);
      assert.ok(summary.excluded.every((t) => t.status === 'skipped' && t.reason === 'F3 @focus excludes @joint6'));
      assert.deepEqual(Buffer.from(raw), before);
      assert.equal(reconcile(f.discovered, f.actual).approved, false);
      const badCount = JSON.parse(raw); badCount.numTotalTests--;
      assert.throws(() => vitestTests(badCount, false, project), /E010_VITEST_COUNT/);
    });
  }
  const mutations = {
    'joint with cp5': (f) => { f.actual.at(-1).title += ' @cp5'; f.full.at(-1).title += ' @cp5'; },
    'joint with unknown tag': (f) => { f.actual.at(-1).title += ' @other'; f.full.at(-1).title += ' @other'; },
    'focus skipped': (f) => { f.actual[0].status = 'skipped'; },
    'focus failed': (f) => { f.actual[0].status = 'failed'; },
    'joint executed': (f) => { f.actual.at(-1).status = 'passed'; },
    'joint failed': (f) => { f.actual.at(-1).status = 'failed'; },
    'unknown extra': (f) => { f.actual.push({ ...f.actual.at(-1), title: 'unknown @joint6' }); },
    'untagged extra': (f) => { f.actual.push({ ...f.actual.at(-1), title: 'unknown' }); },
    'missing focal': (f) => { f.actual.shift(); },
    'duplicate focal': (f) => { f.actual.push(f.actual[0]); },
    'duplicate excluded': (f) => { f.actual.push(f.actual.at(-1)); },
    'other file': (f) => { f.actual.at(-1).file = 'frontend/tests/unit/unknown.ts'; },
    'other project': (f) => { f.actual.at(-1).project = 'unit'; },
    'no full discovery': (f) => { f.full = undefined; },
    'other format': (f) => { f.plan.format = 'normalized'; },
    'other selection': (f) => { f.plan.selection = ['tests/integration/other.test.ts']; },
    'other pattern': (f) => { f.plan.execute.args[f.plan.execute.args.length - 1] = '@joint6'; },
    'no discovery filter': (f) => { f.plan.discovery.args.splice(-2); },
  };
  for (const [name, mutate] of Object.entries(mutations)) test(`reject ${name}`, () => {
    const f = fixture(); mutate(f); assert.equal(check(f).approved, false);
  });
  test('reject both tags, duplicate full inventory and mismatched selected discovery', () => {
    const f = fixture(); f.full[0].title += ' @joint6';
    assert.throws(() => check(f), /E010_SELECTION/);
    const g = fixture(); g.full.push(g.full[0]); assert.throws(() => check(g), /E010_DUPLICATE/);
    const h = fixture(); h.full.shift(); assert.throws(() => check(h), /E010_SELECTION/);
  });
  test('all-list command removes only name filter and uses separate output', () => {
    const p = planFor(); const c = f3Discovery(p);
    assert.equal(c.args.includes('@focus'), false);
    assert.ok(c.args.includes('--json={evidence}/discovery-all.json'));
    assert.ok(p.discovery.args.includes('@focus'));
    assert.ok(p.discovery.args.includes('--json={evidence}/discovery.json'));
  });
  for (const [mode, expected] of [['passed', 0], ['failed', 1], ['missing', 70]]) test(`runner archive control ${mode}`, () => {
    const run = 'T030-native-' + randomUUID();
    const dir = path.join(root, 'target/feature010-evidence', run);
    fs.mkdirSync(dir, { recursive: true });
    const command = (phase) => ({ executable: process.execPath, cwd: 'frontend', args: [fileURLToPath(import.meta.url), '--fixture', phase, '{evidence}', mode] });
    const plan = { format: 'normalized', layer: 'infra', context: 'none', variant: 'T030 harness control', database: 'none',
      environment: { os: process.platform, versions: { node: process.version } }, secretEnv: [], selection: ['T030-control'],
      criteria: ['frontend/tools/reconcile.mjs'], discovery: command('discover'), execute: command('execute') };
    const planPath = path.join(dir, 'control.plan.json'); fs.writeFileSync(planPath, JSON.stringify(plan));
    const invoke = () => spawnSync(process.execPath, ['frontend/tools/reconcile.mjs', 'run', planPath, run, 'control'], { cwd: root, encoding: 'utf8' });
    const result = invoke(); assert.equal(result.status, expected, result.stderr);
    const stage = path.join(dir, 'control');
    const read = (f) => fs.readFileSync(path.join(stage, f));
    assert.equal(Number(read('runner.exit')), expected);
    assert.equal(Number(read('discovery.tool.exit')), 0);
    assert.equal(Number(read('execution.tool.exit')), mode === 'failed' ? 23 : 0);
    const manifest = JSON.parse(read('manifest.json'));
    for (const item of manifest.files) {
      const bytes = read(item.file); assert.equal(bytes.length, item.size);
      assert.equal(createHash('sha256').update(bytes).digest('hex'), item.sha256);
    }
    if (mode !== 'missing') {
      const raw = read('result.json'); const normalized = JSON.parse(read('results.json'));
      assert.deepEqual(JSON.parse(raw), normalized);
      assert.equal(JSON.parse(read('reconciliation.json')).approved, mode === 'passed');
      assert.equal(invoke().status, 70); assert.deepEqual(read('result.json'), raw);
    } else assert.equal(fs.existsSync(path.join(stage, 'reconciliation.json')), false);
  });
}
