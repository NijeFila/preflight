import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (path: string): string =>
  fileURLToPath(new URL(`./packages/preflight/src/${path}`, import.meta.url));

export default defineConfig({
  resolve: {
    // Tests run against the sources, so they do not depend on a previous build.
    alias: [
      { find: /^@nijefila\/preflight$/, replacement: src('index.ts') },
      { find: /^@nijefila\/preflight\/cli$/, replacement: src('cli/run.ts') },
      { find: /^@nijefila\/preflight\/(node|browser)$/, replacement: src('$1/index.ts') },
    ],
  },
  test: {
    include: [
      'packages/*/test/**/*.test.ts',
      'action/test/**/*.test.ts',
      'apps/*/test/**/*.test.ts',
    ],
    testTimeout: 20_000,
  },
});
