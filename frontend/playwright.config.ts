import { defineConfig } from '@playwright/test';

const apiContext = process.env.CONSUMER_API_CONTEXT ?? '';
if (apiContext !== '' && apiContext !== '/api') {
  throw new Error('CONSUMER_API_CONTEXT deve ser vazio ou /api.');
}
if (process.env.VITE_API_CONTEXT !== undefined && process.env.VITE_API_CONTEXT !== apiContext) {
  throw new Error('CONSUMER_API_CONTEXT e VITE_API_CONTEXT devem coincidir.');
}

let base: URL;
try {
  base = new URL(process.env.CONSUMER_BASE_URL ?? 'http://127.0.0.1:5173');
} catch {
  throw new Error('CONSUMER_BASE_URL deve ser uma origem HTTP em 127.0.0.1.');
}
if (
  base.protocol !== 'http:' || base.hostname !== '127.0.0.1' ||
  base.username !== '' || base.password !== '' ||
  base.pathname !== '/' || base.search !== '' || base.hash !== ''
) {
  throw new Error('CONSUMER_BASE_URL deve conter somente uma origem HTTP em 127.0.0.1.');
}

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  forbidOnly: true,
  retries: 0,
  workers: 1,
  outputDir: 'test-results',
  reporter: 'list',
  metadata: { apiContext },
  use: {
    baseURL: base.origin,
    viewport: { width: 1280, height: 720 },
    headless: true,
    trace: 'off',
    video: 'off',
    screenshot: 'off',
    serviceWorkers: 'block',
  },
  projects: (['chromium', 'firefox', 'webkit'] as const).flatMap((browserName) => [
    {
      name: 'controlled-' + browserName,
      testDir: './tests/browser-controlled',
      testMatch: '**/*.spec.ts',
      use: { browserName },
    },
    {
      name: 'real-' + browserName,
      testDir: './tests/browser-real',
      testMatch: '**/*.spec.ts',
      use: { browserName },
    },
  ]),
  // Apenas Vite; Java/H2 real dependerá do gate JH e do harness posterior.
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port ' + (base.port || '80') + ' --strictPort',
    url: base.origin,
    reuseExistingServer: false,
    env: { VITE_API_CONTEXT: apiContext },
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
