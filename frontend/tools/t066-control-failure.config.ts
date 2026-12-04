import { defineConfig } from 'vitest/config';
import base from '../vitest.config';

const unit = base.test?.projects?.[0];
if (!unit || typeof unit !== 'object' || typeof unit === 'function' || unit.test?.name !== 'unit') {
  throw new Error('E010_DIAG_UNIT_PROJECT');
}

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    projects: [{ ...unit, test: { ...unit.test, setupFiles: ['./tools/t066-control-failure.mjs'] } }],
  },
});
