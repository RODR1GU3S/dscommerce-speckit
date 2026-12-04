import { writeFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';

export default class CancellationWitness {
  #started = 0;

  onTestCaseReady(testCase) {
    if (testCase.project.name === 'unit' && testCase.module.moduleId.replaceAll('\\', '/').endsWith('/tests/unit/attempt-preparation.test.ts')) {
      this.#started++;
    }
  }

  async onTestRunEnd(_modules, errors, reason) {
    if (this.#started !== 16 || errors.length !== 0 || reason !== 'passed') throw new Error('E010_DIAG_CANCEL_WITNESS');
    writeFileSync(process.env.FEATURE010_DIAG_MARKER, 'T066_UNIT_REPORTER_ACTIVE 16\n', { flag: 'wx', mode: 0o600 });
    await wait(150_000);
    throw new Error('E010_DIAG_CANCEL_WINDOW_EXPIRED');
  }
}
