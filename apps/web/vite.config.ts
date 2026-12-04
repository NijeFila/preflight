import preact from '@preact/preset-vite';
import { defineConfig, type Plugin } from 'vite';

// The dev server injects CSS through <style> elements, which the page's Content-Security-Policy
// forbids. The policy is enforced in the production build and removed only while developing.
const removeCspInDev: Plugin = {
  name: 'preflight:remove-csp-in-dev',
  apply: 'serve',
  transformIndexHtml: (html) =>
    html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\s*/, ''),
};

export default defineConfig({
  base: './',
  plugins: [preact(), removeCspInDev],
  worker: { format: 'es' },
  build: {
    outDir: 'dist',
    target: 'es2023',
    // Inlined assets become data: URLs, which font-src 'self' would block.
    assetsInlineLimit: 0,
  },
  preview: { port: 4173, strictPort: true },
});
