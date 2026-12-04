// Reporting only: do not mutate TestCase/TestResult or change test outcomes.
const fs = require('node:fs');
const path = require('node:path');
const { stripVTControlCharacters } = require('node:util');

function withoutCodeFrame(value) {
  return stripVTControlCharacters(String(value)).split('\n')
    .filter(line => !/^\s*>?\s*\d+\s*\|/.test(line) && !/^\s*\|/.test(line))
    .join('\n');
}
function errorForEmission(error) {
  if (!error) return undefined;
  return {
    ...(error.message !== undefined ? { message: withoutCodeFrame(error.message) } : {}),
    ...(error.value !== undefined ? { value: withoutCodeFrame(error.value) } : {}),
    ...(error.stack !== undefined ? { stack: withoutCodeFrame(error.stack) } : {}),
    ...(error.location ? { location: { ...error.location } } : {}),
    // snippet and errorContext are presentation material, not the failure itself.
  };
}
function automaticContext(attachment) {
  return attachment.name === 'error-context' && attachment.contentType === 'text/markdown' &&
    typeof attachment.path === 'string' && path.basename(attachment.path) === 'error-context.md' && !attachment.body;
}

const sessionReloadTitle = 'US3.1 reload mantém linhas, titular e avisos da aba sem Bearer e sem POST';
const sessionReloadEvidenceTitle = 'US3.1 reload mantém linhas, titular e avisos da aba sem credencial de autorização e sem POST';

function evidenceTitle(title, file) {
  if (process.env.GITHUB_JOB === 'red') return title;
  return file === 'browser-real/us3-session.spec.ts' && title === sessionReloadTitle ? sessionReloadEvidenceTitle : title;
}

class EvidenceReporter {
  constructor() { this.errors = []; this.output = []; this.omittedContexts = 0; }
  printsToStdio() { return true; } // Prevent Playwright from adding a verbose fallback reporter.
  onBegin(config, suite) { this.config = config; this.suite = suite; }
  onError(error) { this.errors.push(errorForEmission(error)); }
  onStdOut(chunk) { this.output.push({ stream: 'stdout', text: withoutCodeFrame(chunk.toString()) }); }
  onStdErr(chunk) { this.output.push({ stream: 'stderr', text: withoutCodeFrame(chunk.toString()) }); }
  location(location) {
    return location ? { ...location, file: path.relative(this.config.rootDir, location.file).split(path.sep).join('/') } : {};
  }
  result(result) {
    const omitted = result.attachments.filter(automaticContext).length;
    this.omittedContexts += omitted;
    return {
      workerIndex: result.workerIndex, parallelIndex: result.parallelIndex,
      status: result.status, duration: result.duration, retry: result.retry,
      startTime: result.startTime.toISOString(),
      error: errorForEmission(result.error), errors: result.errors.map(errorForEmission),
      stdout: result.stdout.map(value => ({ text: withoutCodeFrame(value.toString()) })),
      stderr: result.stderr.map(value => ({ text: withoutCodeFrame(value.toString()) })),
      annotations: result.annotations,
      omittedAutomaticErrorContexts: omitted,
      // Unexpected attachments remain visible and are rejected by the unchanged parser.
      attachments: result.attachments.filter(a => !automaticContext(a)).map(a => ({
        name: a.name, contentType: a.contentType, path: a.path, body: a.body?.toString('base64'),
      })),
    };
  }
  suiteForEmission(suite, project) {
    return {
      title: suite.title, ...this.location(suite.location),
      suites: suite.suites.map(child => this.suiteForEmission(child, project)),
      specs: suite.tests.map(test => ({
        id: test.id, title: evidenceTitle(test.title, this.location(test.location).file),
        tags: test.tags.map(tag => tag.replace(/^@/, '')),
        ...this.location(test.location), ok: test.ok(),
        tests: [{ id: test.id, projectName: project.name, timeout: test.timeout, expectedStatus: test.expectedStatus,
          annotations: test.annotations, status: test.outcome(), results: test.results.map(r => this.result(r)) }],
      })),
    };
  }
  merge(target, source) {
    for (const spec of source.specs) {
      const existing = target.specs.find(s => s.title === spec.title && s.file === spec.file && s.line === spec.line && s.column === spec.column);
      if (existing) existing.tests.push(...spec.tests); else target.specs.push(spec);
    }
    for (const suite of source.suites) {
      const existing = target.suites.find(s => s.title === suite.title && s.file === suite.file && s.line === suite.line);
      if (existing) this.merge(existing, suite); else target.suites.push(suite);
    }
  }
  onEnd(result) {
    const suites = [];
    for (const projectSuite of this.suite.suites) for (const fileSuite of projectSuite.suites) {
      const emitted = this.suiteForEmission(fileSuite, projectSuite.project());
      const existing = suites.find(s => s.file === emitted.file);
      if (existing) this.merge(existing, emitted); else suites.push(emitted);
    }
    const report = {
      config: { rootDir: this.config.rootDir, projects: this.config.projects.map(p => ({
        name: p.name, testDir: p.testDir, retries: p.retries, repeatEach: p.repeatEach, timeout: p.timeout, metadata: p.metadata,
      })) },
      suites, errors: this.errors, output: this.output,
      stats: { startTime: result.startTime.toISOString(), duration: result.duration, status: result.status },
      emission: { codeFrames: 'omitted before persistence', omittedAutomaticErrorContexts: this.omittedContexts,
        temporaryArtifacts: 'Playwright preserveOutput never; previous evidence is untouched' },
    };
    if (!process.env.PLAYWRIGHT_JSON_OUTPUT_NAME) throw new Error('E010_REPORT_OUTPUT_REQUIRED');
    fs.writeFileSync(process.env.PLAYWRIGHT_JSON_OUTPUT_NAME, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
    process.stdout.write('E010_PLAYWRIGHT_REPORT_EMITTED\n');
    // Do not return a status override: the execution exit remains Playwright's own.
  }
}
module.exports = EvidenceReporter;
module.exports.withoutCodeFrame = withoutCodeFrame;
module.exports.errorForEmission = errorForEmission;
