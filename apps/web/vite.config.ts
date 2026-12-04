import preact from '@preact/preset-vite';
import { readFile } from 'node:fs/promises';
import { defineConfig, type Plugin } from 'vite';

// The dev server injects CSS through <style> elements, which the page's Content-Security-Policy
// forbids. The policy is enforced in the production build and removed only while developing.
const removeCspInDev: Plugin = {
  name: 'preflight:remove-csp-in-dev',
  apply: 'serve',
  transformIndexHtml: (html) =>
    html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\s*/, ''),
};

const distributionNotices: Plugin = {
  name: 'preflight:distribution-notices',
  apply: 'build',
  async generateBundle() {
    const notices = await Promise.all(
      ['LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md'].map(async (fileName) => ({
        type: 'asset' as const,
        fileName,
        source: await readFile(new URL(`../../${fileName}`, import.meta.url), 'utf8'),
      })),
    );
    for (const notice of notices) this.emitFile(notice);
  },
};

export default defineConfig({
  base: './',
  plugins: [preact(), removeCspInDev, distributionNotices],
  worker: { format: 'es' },
  build: {
    outDir: 'dist',
    target: 'es2023',
    // Inlined assets become data: URLs, which font-src 'self' would block.
    assetsInlineLimit: 0,
  },
  preview: { port: 4173, strictPort: true },
});
