import test from 'node:test';
import assert from 'node:assert/strict';
import { f4Discovery, reconcileF4, reconcile } from './reconcile.mjs';

function fixture(project = 'unit') {
  const file = `tests/${project}/us4-identity.test.ts`;
  const middle = ['--config', 'vitest.config.ts', '--project', project, file];
  const filter = ['--testNamePattern', '@focus'];
  const command = args => ({ executable: process.execPath, cwd: 'frontend', args: ['node_modules/vitest/vitest.mjs', ...args] });
  const plan = { format: 'vitest', project, selection: [file],
    discovery: command(['list', ...middle, '--no-static-parse', '--json={evidence}/discovery.json', ...filter]),
    execute: command(['run', ...middle, '--reporter=default', '--reporter=json', '--outputFile.json={evidence}/result.json', ...filter]) };
  const item = (tag, i) => ({ file: 'frontend/' + file, project, title: `US4.4 ${tag} neutral-${i}` });
  const discovered = [item('@focus', 1), item('@focus', 2)];
  const full = [...discovered, item('@cp5', 3), item('@joint6', 4)];
  const actual = full.map(t => ({ ...t, status: t.title.includes('@focus') ? 'passed' : 'skipped' }));
  return { discovered, full, actual, plan };
}
const check = f => reconcileF4(f.discovered, f.actual, f.full, f.plan);
for (const project of ['unit', 'integration']) test(`F4 ${project} preserves native records and excludes only reserved skipped identities`, () => {
  const f = fixture(project), before = JSON.stringify(f.actual), result = check(f);
  assert.equal(result.approved, true); assert.equal(result.discovered, 2); assert.equal(result.reported, 2);
  assert.equal(result.nativeReported, 4); assert.equal(result.excluded.length, 2); assert.equal(result.counts.passed, 2);
  assert.equal(JSON.stringify(f.actual), before); assert.equal(reconcile(f.discovered, f.actual).approved, false);
  assert.deepEqual(result.excluded.map(t => t.reason), ['F4 @focus excludes @cp5', 'F4 @focus excludes @joint6']);
  const all = f4Discovery(f.plan); assert.ok(all.args.includes('--json={evidence}/discovery-all.json'));
  assert.equal(all.args.includes('@focus'), false); assert.ok(f.plan.discovery.args.includes('@focus'));
});
const mutations = {
  'failed focus': f => { f.actual[0].status = 'failed'; },
  'skipped focus': f => { f.actual[0].status = 'skipped'; },
  'missing focus': f => { f.actual.shift(); },
  'missing reserved': f => { f.actual.pop(); },
  'executed cp5': f => { f.actual[2].status = 'passed'; },
  'failed joint6': f => { f.actual[3].status = 'failed'; },
  'duplicate focus': f => { f.actual.push(f.actual[0]); },
  'duplicate reserved': f => { f.actual.push(f.actual[3]); },
  'unknown extra': f => { f.actual.push({ ...f.actual[3], title: 'unknown @joint6' }); },
  'other project': f => { f.actual[3].project = 'other'; },
  'other file': f => { f.actual[3].file = 'frontend/tests/other.ts'; },
  'broader filter': f => { f.plan.execute.args[f.plan.execute.args.length - 1] = '@focus|@cp5'; },
  'different selection': f => { f.plan.selection = ['tests/unit/other.test.ts']; },
  'no full discovery': f => { f.full = undefined; },
};
for (const [name, mutate] of Object.entries(mutations)) test(`F4 refuses ${name}`, () => {
  const f = fixture(); mutate(f); assert.equal(check(f).approved, false);
});
test('F4 refuses ambiguous tags, unknown stages, duplicate discovery and missing selected discovery', () => {
  for (const tag of [' @joint6', ' @unknown']) { const f = fixture(); f.full[0].title += tag; assert.throws(() => check(f), /E010_SELECTION/); }
  const f = fixture(); f.full[3].title = 'US4.4 @other neutral'; assert.throws(() => check(f), /E010_SELECTION/);
  const g = fixture(); g.full.push(g.full[0]); assert.throws(() => check(g), /E010_DUPLICATE/);
  const h = fixture(); h.discovered.pop(); assert.throws(() => check(h), /E010_SELECTION/);
});
