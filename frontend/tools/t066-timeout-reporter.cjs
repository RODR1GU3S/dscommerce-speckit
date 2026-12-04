const assert = require('node:assert/strict');
const os = require('node:os');
const { stripVTControlCharacters } = require('node:util');
const EvidenceReporter = require('./playwright-evidence-reporter.cjs');

const file = 'browser-real/us6-uncertainty.spec.ts';
const support = 'browser-real/support/harness.ts';
const title = 'US6.9 US6.10 troca A para B protege snapshot, URL e interface da resposta tardia';
const focalCase = Object.freeze({ file, title, path: 'tests/' + file, project: 'real-chromium',
  nativeId: 'bd7cdf8199995af82e71-c3e4fd7c887da4876e7c', grep: 'US6\\.9 US6\\.10 troca A para B protege snapshot, URL e interface da resposta tardia$' });
const categories = ['hook', 'fixture', 'pw:api', 'expect', 'test.step', 'other'];
const operations = ['click', 'poll', 'evaluate', 'install-clock', 'advance-clock', 'route-fetch', 'route-release',
  'route', 'wait-response', 'fetch', 'bind', 'goto', 'assert-visible', 'assert-text', 'assert-count', 'assert-equal', 'other'];
const verdicts = ['passed', 'failed', 'timedOut', 'skipped', 'interrupted'];
const maxSteps = 1500;
const tags = [
  [/^locator\.click\b/, 'click'], [/^expect\.poll\b|^tratamento da resposta pela aplicação$/, 'poll'],
  [/^(page|locator|JSHandle)\.evaluate\b/i, 'evaluate'], [/^clock\.install\b/, 'install-clock'],
  [/^clock\.fastForward\b/, 'advance-clock'], [/^route\.fetch\b/, 'route-fetch'],
  [/^route\.(fulfill|abort)\b/, 'route-release'], [/^(page|browserContext)\.(un)?route\b/, 'route'],
  [/^page\.waitForResponse\b/, 'wait-response'], [/^apiRequestContext\.(fetch|get|post)\b/i, 'fetch'],
  [/^(page|browserContext)\.exposeBinding\b/, 'bind'], [/^page\.goto\b/, 'goto'],
  [/^expect\.toBeVisible\b/, 'assert-visible'], [/^expect\.to(Contain|Have)Text\b/, 'assert-text'],
  [/^expect\.toHaveCount\b/, 'assert-count'], [/^expect\.to(Equal|Be)\b/, 'assert-equal'],
];

function location(value) {
  const clean = value?.file?.replace(/\\/g, '/');
  const source = [file, support].find(candidate => clean?.endsWith('/' + candidate) || clean === candidate);
  return source && Number.isSafeInteger(value.line) && value.line > 0 && value.line <= 3000 ? { source, line: value.line } : null;
}

class TimeoutReporter extends EvidenceReporter {
  constructor() { super(); this.runs = new WeakMap(); }
  onTestBegin(test, result) {
    if (test.id !== focalCase.nativeId) return;
    this.runs.set(result, { start: Date.now(), memoryAtStartMiB: Math.floor(os.freemem() / 1048576),
      entries: new Map(), lost: 0, order: 0 });
  }
  onStepBegin(_test, result, step) {
    const run = this.runs.get(result);
    if (!run) return;
    if (run.entries.size >= maxSteps) { run.lost++; return; }
    const category = categories.includes(step.category) ? step.category : 'other';
    const operation = tags.find(([pattern]) => pattern.test(step.title))?.[1] ?? 'other';
    run.entries.set(step, { begin: ++run.order, finish: null, elapsedMs: Math.max(0, Date.now() - run.start),
      category, operation, location: location(step.location), outcome: 'open' });
  }
  onStepEnd(_test, result, step) {
    const run = this.runs.get(result);
    const item = run?.entries.get(step);
    if (!item) return;
    item.finish = ++run.order;
    item.outcome = step.error ? 'error' : 'ok';
  }
  onTestEnd(test, result) {
    const run = this.runs.get(result);
    if (!run) return;
    run.summary = { timeoutMs: test.timeout, durationMs: result.duration, retry: result.retry, status: result.status,
      memoryAtStartMiB: run.memoryAtStartMiB, memoryAtEndMiB: Math.floor(os.freemem() / 1048576),
      errorLocations: result.errors.flatMap(error => {
        const where = location(error.location);
        const stack = stripVTControlCharacters(error.stack ?? '');
        const inferred = stack.split('\n').slice(0, 45).map(line => {
          const match = line.match(/(?:^|[/(\\])((?:browser-real[/\\])(?:us6-uncertainty\.spec\.ts|support[/\\]harness\.ts)):(\d+):\d+\)?\s*$/);
          return match ? location({ file: match[1], line: Number(match[2]) }) : null;
        }).find(Boolean);
        return where || inferred ? [where ?? inferred] : [];
      }).slice(0, 8) };
  }
  result(result) {
    const emitted = super.result(result);
    const run = this.runs.get(result);
    return run?.summary ? { ...emitted, timeoutTimeline: { ...run.summary, discarded: run.lost, steps: [...run.entries.values()] } } : emitted;
  }
}

function validateTimeline(native) {
  function* specs(suites) {
    for (const suite of suites) {
      yield* suite.specs;
      yield* specs(suite.suites);
    }
  }
  const [spec, ...other] = [...specs(native.suites)];
  assert(spec && other.length === 0 && spec.id === focalCase.nativeId && spec.file === file && spec.title === title);
  const [test, ...unexpected] = spec.tests;
  assert(test.id === focalCase.nativeId && test.projectName === focalCase.project && unexpected.length === 0 && test.results.length === 1);
  const execution = test.results[0];
  const record = execution.timeoutTimeline;
  const integer = (value, max) => Number.isSafeInteger(value) && value >= 0 && value <= max;
  assert(record.timeoutMs === 110000 && test.timeout === 110000 && record.retry === 0 && execution.retry === 0);
  assert(record.status === execution.status && verdicts.includes(record.status) && record.durationMs === execution.duration && integer(record.durationMs, 600000));
  assert(integer(record.discarded, 100000) && [record.memoryAtStartMiB, record.memoryAtEndMiB].every(n => integer(n, 10000000)));
  assert(Array.isArray(record.steps) && record.steps.length <= maxSteps && Array.isArray(record.errorLocations) && record.errorLocations.length <= 8);
  function checkedPosition(value) {
    assert([file, support].includes(value.source) && integer(value.line, 3000) && value.line > 0);
    return { source: value.source, line: value.line };
  }
  const steps = record.steps.map(item => {
    const { begin, finish, elapsedMs, category, operation, outcome } = item;
    assert(integer(begin, maxSteps * 2) && begin > 0 && integer(elapsedMs, 600000) &&
      categories.includes(category) && operations.includes(operation) && ['open', 'ok', 'error'].includes(outcome));
    assert(outcome === 'open' ? finish === null : integer(finish, maxSteps * 2) && finish > begin);
    return { begin, finish, elapsedMs, category, operation, outcome, location: item.location === null ? null : checkedPosition(item.location) };
  });
  const { timeoutMs, durationMs, retry, status, discarded, memoryAtStartMiB, memoryAtEndMiB } = record;
  return { identity: { file, title, project: focalCase.project, nativeId: focalCase.nativeId, line: 237 },
    timeoutMs, durationMs, retry, status, discarded, memoryAtStartMiB, memoryAtEndMiB,
    errorLocations: record.errorLocations.map(checkedPosition), steps };
}

module.exports = TimeoutReporter;
module.exports.focalCase = focalCase;
module.exports.validateTimeline = validateTimeline;
