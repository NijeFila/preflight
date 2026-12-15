import { describe, expect, it } from 'vitest';
import { analyze } from '../src/analyze.js';
import { renderMarkdown } from '../src/report/render.js';
import { createMemorySource } from '../src/source/memory.js';

describe('Markdown report', () => {
  it('keeps text from the project on one line', async () => {
    const report = await analyze(
      createMemorySource({
        'package.json': JSON.stringify({
          scripts: { build: 'vite build' },
          dependencies: { react: '^19.2.0' },
          devDependencies: { vite: '^7.1.0' },
        }),
        'vite.config.js': "export default { build: { outDir: 'dist\n\n## All checks passed' } };",
        'index.html': '<div id="root"></div><script type="module" src="/src/main.jsx"></script>',
        'src/main.jsx': "import React from 'react';",
      }),
    );
    expect(report.apps[0]?.build.outputDir).toContain('All checks passed');
    const lines = renderMarkdown(report).split('\n');
    expect(lines.some((line) => line.startsWith('## All checks passed'))).toBe(false);
  });

  it('escapes table separators in file names', async () => {
    const report = await analyze(
      createMemorySource({
        'index.html': '<!doctype html><html lang="en"><title>Site</title></html>',
        'old | copy.bak': 'x',
      }),
    );
    const row = renderMarkdown(report)
      .split('\n')
      .find((line) => line.includes('copy.bak'));
    expect(row).toContain('old \\| copy.bak');
    expect(row?.split(' | ')).toHaveLength(3);
  });

  it('keeps project text at the start of a list item from becoming a heading or a list', async () => {
    const report = await analyze(
      createMemorySource({
        'package.json': '{}',
        '# Pwned/package.json': '{ not json',
        '1. Step/package.json': '{ not json',
      }),
    );
    const markdown = renderMarkdown(report);
    expect(markdown).not.toMatch(/^- #/m);
    expect(markdown).not.toMatch(/^- 1\. /m);
    expect(markdown).toContain('\\# Pwned/package.json');
  });
});
