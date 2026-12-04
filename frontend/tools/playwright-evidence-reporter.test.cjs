const test = require('node:test');
const assert = require('node:assert/strict');
const Reporter = require('./playwright-evidence-reporter.cjs');

test('failure emission preserves diagnosis and location without code frames or source snippets', () => {
  const original = { message: 'Error: expected field missing\n  158 | preparation();\n> 159 | password = REFERENCE\n      | ^\nCall log: field not found',
    stack: 'Error: expected field missing\n at openLogin (/repo/spec.ts:156:3)',
    snippet: 'source frame', location: { file: '/repo/spec.ts', line: 156, column: 3 } };
  const snapshot = structuredClone(original), emitted = Reporter.errorForEmission(original);
  assert.equal(emitted.message, 'Error: expected field missing\nCall log: field not found');
  assert.deepEqual(emitted.location, original.location);
  assert.equal(emitted.stack, original.stack);
  assert.equal('snippet' in emitted, false);
  assert.deepEqual(original, snapshot);
});
test('failure status, retry, annotation and unexpected attachment remain unchanged', () => {
  const reporter = new Reporter();
  const original = { workerIndex: 0, parallelIndex: 0, status: 'failed', duration: 10, retry: 0, startTime: new Date(0),
    error: { message: 'fixed failure' }, errors: [{ message: 'fixed failure' }], stdout: [], stderr: [],
    annotations: [{ type: 'input-boundary', description: 'neutral-boundary' }],
    attachments: [{ name: 'error-context', contentType: 'text/markdown', path: '/new-stage/error-context.md' },
      { name: 'unexpected', contentType: 'text/plain', path: '/new-stage/other.txt' }] };
  const snapshot = structuredClone(original), emitted = reporter.result(original);
  assert.equal(emitted.status, 'failed'); assert.equal(emitted.retry, 0);
  assert.deepEqual(emitted.annotations, original.annotations);
  assert.equal(emitted.omittedAutomaticErrorContexts, 1);
  assert.equal(emitted.attachments.length, 1); assert.equal(emitted.attachments[0].name, 'unexpected');
  assert.deepEqual(original, snapshot);
});
