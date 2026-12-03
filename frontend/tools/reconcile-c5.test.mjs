import test from 'node:test';
import assert from 'node:assert/strict';
import { c5Discovery, reconcileC5, reconcile } from './reconcile.mjs';

function fixture(project = 'unit', owner = false) {
  const files = owner ? ['tests/integration/us5-checkout.test.ts'] :
    ['us5-checkout', 'us3-session', 'us4-identity'].map(n => `tests/${project}/${n}.test.ts`);
  const pattern = owner ? ' I07 changed stored composition context owner invalidates preflight$' : 'F5-|@focus|@cp5';
  const middle = ['--config', 'vitest.config.ts', '--project', project, ...files];
  const command = args => ({ executable: process.execPath, cwd: 'frontend', args: ['node_modules/vitest/vitest.mjs', ...args] });
  const plan = { format: 'vitest', project, selectionProfile: owner ? 'F5-I07-owner' : 'C5', selection: files,
    discovery: command(['list', ...middle, '--no-static-parse', '--json={evidence}/discovery.json', '--testNamePattern', pattern]),
    execute: command(['run', ...middle, '--reporter=default', '--reporter=json', '--outputFile.json={evidence}/result.json', '--testNamePattern', pattern]) };
  const item = (file, title) => ({ file: 'frontend/' + file, project, title });
  const full = owner ? [
    item(files[0], 'F5-I checkout / root US5.1 I07 changed stored composition context owner invalidates preflight'),
    item(files[0], 'F5-I checkout / api US5.1 I07 changed stored composition context owner invalidates preflight'),
    item(files[0], 'F5-I checkout / root US5.1 I07 changed stored composition context revision invalidates preflight'),
  ] : [item(files[0], 'F5-U technical response'), item(files[1], 'US3.1 @focus neutral'),
    item(files[2], 'US4.1 @focus neutral'), item(files[2], 'US4.3 @cp5 neutral'),
    item(files[1], 'US3.4 @joint6 reserved'), item(files[2], 'US4.9 @joint6 reserved')];
  const discovered = owner ? full.slice(0, 2) : full.slice(0, 4);
  const actual = full.map((t, i) => ({ ...t, status: i < discovered.length ? 'passed' : 'skipped' }));
  return { plan, full, discovered, actual };
}
const check = f => reconcileC5(f.discovered, f.actual, f.full, f.plan);
for (const [project, owner] of [['unit', false], ['integration', false], ['integration', true]]) {
  test(`${owner ? 'I07' : 'C5'} ${project} preserves native identities and excludes only known skipped cases`, () => {
    const f = fixture(project, owner), before = JSON.stringify(f.actual), result = check(f);
    assert.equal(result.approved, true); assert.equal(result.reported, f.discovered.length);
    assert.equal(result.nativeReported, f.full.length); assert.equal(result.excluded.length, f.full.length - f.discovered.length);
    assert.equal(JSON.stringify(f.actual), before); assert.equal(reconcile(f.discovered, f.actual).approved, false);
    const all = c5Discovery(f.plan); assert.ok(all.args.includes('--json={evidence}/discovery-all.json'));
    assert.equal(all.args.includes('--testNamePattern'), false);
  });
}
const mutations = {
  'failed selected': f => { f.actual[0].status = 'failed'; },
  'skipped selected': f => { f.actual[0].status = 'skipped'; },
  'missing selected': f => { f.actual.shift(); },
  'missing deferred': f => { f.actual.pop(); },
  'executed deferred': f => { f.actual.at(-1).status = 'passed'; },
  'failed deferred': f => { f.actual.at(-1).status = 'failed'; },
  'duplicate selected': f => { f.actual.push(f.actual[0]); },
  'duplicate deferred': f => { f.actual.push(f.actual.at(-1)); },
  'unknown extra': f => { f.actual.push({ ...f.actual.at(-1), title: 'unknown @joint6' }); },
  'wrong project': f => { f.actual.at(-1).project = 'other'; },
};
for (const owner of [false, true]) for (const [name, mutate] of Object.entries(mutations)) {
  test(`${owner ? 'I07' : 'C5'} rejects ${name}`, () => {
    const f = fixture('integration', owner); mutate(f); assert.equal(check(f).approved, false);
  });
}
for (const [name, mutate] of Object.entries({
  'broader execution filter': f => { f.plan.execute.args[f.plan.execute.args.length - 1] = '.*'; },
  'broader discovery filter': f => { f.plan.discovery.args[f.plan.discovery.args.length - 1] = '.*'; },
  'different files': f => { f.plan.selection = ['tests/unit/other.test.ts']; },
  'unsupported profile': f => { f.plan.selectionProfile = 'other'; },
  'missing full discovery': f => { f.full = undefined; },
  'ambiguous tag': f => { f.full[1].title += ' @joint6'; },
  'missing selected discovery': f => { f.discovered.pop(); },
  'duplicate full discovery': f => { f.full.push(f.full[0]); },
  'unknown full file': f => { f.full.push({ ...f.full[0], file: 'frontend/tests/unit/other.test.ts' }); },
})) test(`C5 refuses ${name}`, () => {
  const f = fixture(); mutate(f); assert.throws(() => check(f), /E010_(?:SELECTION|DUPLICATE|PROJECT_SELECTION)/);
});
