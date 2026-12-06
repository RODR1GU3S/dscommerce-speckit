import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// Same projects, application and test options; only evidence emission differs.
export default defineConfig({
  ...base,
  preserveOutput: 'never',
  reporter: './tools/playwright-evidence-reporter.cjs',
});
