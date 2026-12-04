import { defineConfig } from 'vitest/config';

function project(name: 'unit' | 'integration') {
  return {
    test: {
      name,
      include: ['tests/' + name + '/**/*.test.ts'],
      environment: 'node',
      globals: false,
      isolate: true,
      clearMocks: true,
      restoreMocks: true,
      unstubEnvs: true,
      unstubGlobals: true,
      retry: 0,
    },
  };
}

export default defineConfig({
  test: {
    allowOnly: false,
    passWithNoTests: false,
    projects: [project('unit'), project('integration')],
  },
});
