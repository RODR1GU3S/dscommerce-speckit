import { afterEach } from 'vitest';

afterEach(({ task }) => {
  if (task.name === 'detaches and deeply freezes the exact identity and price observation without retaining credentials') {
    throw new Error('E010_DIAG_INDUCED_AFTER_CASE');
  }
});
