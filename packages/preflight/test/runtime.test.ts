import { describe, expect, it } from 'vitest';
import { analyze } from '../src/analyze.js';
import type { AppReport, Report } from '../src/report/types.js';
import { createMemorySource } from '../src/source/memory.js';
import { appAt } from './helpers/fixtures.js';

const json = (value: unknown): string => JSON.stringify(value);

async function run(files: Record<string, string>): Promise<Report> {
  return analyze(createMemorySource(files, 'project'));
}

async function app(files: Record<string, string>, root = ''): Promise<AppReport> {
  return appAt(await run(files), root);
}

const NEXT_EXPORT = {
  'package.json': json({ scripts: { build: 'next build' }, dependencies: { next: '^16.0.0' } }),
  'next.config.mjs': "export default { output: 'export' };",
  'app/page.tsx': 'export default function Page() { return null; }',
};

describe('frameworks and build tools', () => {
  it('builds a Vite project without a recognized UI framework', async () => {
    const result = await app({
      'package.json': json({
        scripts: { build: 'tsc && vite build' },
        devDependencies: { typescript: '^5.9.0', vite: '^7.1.0' },
      }),
      'index.html': '<div id="app"></div><script type="module" src="/src/main.ts"></script>',
      'src/main.ts': "document.querySelector('#app')!.textContent = 'Hello';",
    });
    expect(result.primary).toBe('vite');
    expect(result.build.required).toBe(true);
    expect(result.build.outputDir).toBe('dist');
    expect(result.static.status).toBe('after-build');
  });

  it('keeps Nuxt on a server when only some routes turn server rendering off', async () => {
    const result = await app({
      'package.json': json({ scripts: { build: 'nuxt build' }, dependencies: { nuxt: '^4.2.0' } }),
      'nuxt.config.ts':
        "export default defineNuxtConfig({ routeRules: { '/admin/**': { ssr: false } } });",
    });
    expect(result.server.execution).toBe('persistent');
  });

  it('treats Nuxt static presets as static output', async () => {
    const result = await app({
      'package.json': json({ scripts: { build: 'nuxt build' }, dependencies: { nuxt: '^4.2.0' } }),
      'nuxt.config.ts': "export default defineNuxtConfig({ nitro: { preset: 'netlify-static' } });",
    });
    expect(result.server.execution).toBe('none');
  });

  it('reads the output folder of SvelteKit adapter-node', async () => {
    const result = await app({
      'package.json': json({
        scripts: { build: 'vite build' },
        devDependencies: { '@sveltejs/kit': '^2.0.0', '@sveltejs/adapter-node': '^5.0.0' },
      }),
      'svelte.config.js':
        "import adapter from '@sveltejs/adapter-node';\nexport default { kit: { adapter: adapter({ out: 'dist' }) } };",
    });
    expect(result.build.outputDir).toBe('dist');
    expect(result.server.startCommand).toBe('node dist');
  });

  it('does not need an SPA fallback for a server-rendered React Router app', async () => {
    const result = await app({
      'package.json': json({
        scripts: { build: 'react-router build' },
        dependencies: { 'react-router': '^7.9.0' },
        devDependencies: { '@react-router/dev': '^7.9.0' },
      }),
      'react-router.config.ts': 'export default { ssr: true };',
    });
    expect(result.routing.spaFallback).toBe('not-required');
  });

  it('keeps Angular with server-side rendering as the primary framework', async () => {
    const result = await app({
      'package.json': json({
        scripts: { start: 'ng serve', build: 'ng build' },
        dependencies: { '@angular/core': '^20.0.0', '@angular/ssr': '^20.0.0', express: '^5.1.0' },
      }),
      'angular.json': json({
        projects: {
          shop: {
            projectType: 'application',
            architect: {
              build: {
                builder: '@angular/build:application',
                options: { outputPath: 'dist/shop', ssr: { entry: 'src/server.ts' } },
              },
            },
          },
        },
      }),
      'src/server.ts': "import express from 'express';\nconst app = express();\napp.listen(4000);",
    });
    expect(result.primary).toBe('angular');
    expect(result.server.startCommand).toBe('node dist/shop/server/server.mjs');
  });

  it.each([
    [
      'outputMode static',
      { outputPath: 'dist/shop', outputMode: 'static', ssr: { entry: 'src/server.ts' } },
    ],
    ['ssr turned off', { outputPath: 'dist/shop', ssr: false, prerender: true }],
  ])(
    'builds Angular with %s as static files although @angular/ssr is installed',
    async (_, options) => {
      const result = await app({
        'package.json': json({
          scripts: { build: 'ng build' },
          dependencies: {
            '@angular/core': '^20.0.0',
            '@angular/ssr': '^20.0.0',
            express: '^5.1.0',
          },
        }),
        'angular.json': json({
          projects: {
            shop: {
              projectType: 'application',
              architect: { build: { builder: '@angular/build:application', options } },
            },
          },
        }),
        'src/server.ts': "import express from 'express';\nexpress().listen(4000);",
      });
      expect(result.primary).toBe('angular');
      expect(result.server.execution).toBe('none');
      expect(result.build.outputDir).toBe('dist/shop/browser');
    },
  );

  it('does not take a development mock server for the application', async () => {
    const result = await app({
      'package.json': json({
        scripts: { build: 'vite build', mock: 'node mock/server.js' },
        dependencies: { react: '^19.2.0', 'react-dom': '^19.2.0' },
        devDependencies: { vite: '^7.1.0', express: '^5.1.0' },
      }),
      'index.html': '<script type="module" src="/src/main.jsx"></script>',
      'src/main.jsx': "import React from 'react';",
      'mock/server.js': "const app = require('express')();\napp.listen(3001);",
    });
    expect(result.primary).toBe('react');
    expect(result.server.execution).toBe('none');
  });

  it('reads the Angular browser folder setting and skips library projects', async () => {
    const result = await app({
      'package.json': json({ dependencies: { '@angular/core': '^20.0.0' } }),
      'angular.json': json({
        projects: {
          'ui-kit': {
            projectType: 'library',
            architect: { build: { builder: '@angular/build:ng-packagr' } },
          },
          web: {
            projectType: 'application',
            architect: {
              build: {
                builder: '@angular/build:application',
                options: { outputPath: { base: 'dist/web', browser: '' } },
              },
            },
          },
        },
      }),
    });
    expect(result.build.outputDir).toBe('dist/web');
  });
});

describe('application roots', () => {
  it('keeps the main app deployable next to a nested functions package', async () => {
    const report = await run({
      'package.json': json({
        scripts: { build: 'react-scripts build' },
        dependencies: { react: '^19.0.0', 'react-scripts': '5.0.1' },
      }),
      'src/index.js': "import React from 'react';",
      'functions/package.json': json({ dependencies: { 'firebase-functions': '^6.0.0' } }),
      'functions/index.js': 'exports.hello = () => {};',
    });
    expect(appAt(report).role).toBe('application');
    expect(report.project.monorepo).toBeNull();
  });

  it('treats a top folder that only runs nested client and server apps as their workspace', async () => {
    const report = await run({
      'package.json': json({
        scripts: { dev: 'concurrently "npm:client" "npm:server"' },
        devDependencies: { concurrently: '^9.0.0' },
      }),
      'package-lock.json': '{"lockfileVersion": 3}',
      '.nvmrc': '20',
      'client/package.json': json({
        scripts: { build: 'vite build' },
        dependencies: { react: '^19.2.0' },
        devDependencies: { vite: '^7.1.0' },
      }),
      'client/index.html': '<script type="module" src="/src/main.jsx"></script>',
      'server/package.json': json({ dependencies: { express: '^5.1.0' } }),
      'server/index.js': "require('express')().listen(process.env.PORT);",
    });
    expect(appAt(report).role).toBe('workspace');
    const server = appAt(report, 'server');
    expect(server.packageManager).toBe('npm');
    expect(server.runtimes.find((r) => r.runtime === 'node')?.range).toBe('20.x');
  });

  it('does not take a dev container for an application', async () => {
    const report = await run({
      'package.json': json({ dependencies: { '@angular/core': '^20.0.0' } }),
      'angular.json': json({ projects: {} }),
      '.devcontainer/Dockerfile': 'FROM mcr.microsoft.com/devcontainers/typescript-node',
    });
    expect(report.apps.map((a) => a.root)).toEqual(['']);
  });

  it('does not lend one app the lockfile and Node version of its sibling', async () => {
    const report = await run({
      'backend/package.json': json({ dependencies: { express: '^5.1.0' } }),
      'backend/server.js': "require('express')().listen(process.env.PORT);",
      'backend/.nvmrc': '16',
      'backend/pnpm-lock.yaml': "lockfileVersion: '9.0'",
      'frontend/package.json': json({
        scripts: { build: 'vite build' },
        dependencies: { react: '^19.2.0' },
        devDependencies: { vite: '^7.1.0' },
      }),
      'frontend/index.html': '<script type="module" src="/src/main.jsx"></script>',
    });
    const frontend = appAt(report, 'frontend');
    expect(frontend.packageManager).toBeNull();
    expect(frontend.runtimes.find((r) => r.runtime === 'node')?.range).toBe('>=20.19');
  });

  it('recognizes a pnpm workspace whose top has no package.json', async () => {
    const report = await run({
      'pnpm-workspace.yaml': 'packages:\n- "apps/*"\n',
      'pnpm-lock.yaml': "lockfileVersion: '9.0'",
      'apps/web/package.json': json({
        scripts: { build: 'vite build' },
        dependencies: { react: '^19.2.0' },
        devDependencies: { vite: '^7.1.0' },
      }),
      'apps/web/index.html': '<script type="module" src="/src/main.jsx"></script>',
      'apps/api/package.json': json({ dependencies: { express: '^5.1.0' } }),
      'apps/api/server.js': "require('express')().listen(process.env.PORT);",
    });
    expect(report.project.monorepo).toEqual({ tool: 'pnpm', workspaces: ['apps/*'] });
    expect(appAt(report).role).toBe('workspace');
    expect(appAt(report).missing).toEqual([]);
    expect(appAt(report, 'apps/web').packageManager).toBe('pnpm');
  });

  it('reads a workspace file with long runs of spaces quickly', async () => {
    const started = Date.now();
    await run({
      'pnpm-workspace.yaml': `packages:\n  - a${' '.repeat(100_000)}b\n`,
      'package.json': '{}',
    });
    expect(Date.now() - started).toBeLessThan(2000);
  }, 10_000);

  it("prefers a workspace member's own .nvmrc to the workspace's engines", async () => {
    const report = await run({
      'package.json': json({ workspaces: ['apps/*'], engines: { node: '>=18' } }),
      'apps/web/package.json': json({ dependencies: { express: '^5.1.0' } }),
      'apps/web/server.js': "require('express')().listen(process.env.PORT);",
      'apps/web/.nvmrc': '22.11.0',
    });
    expect(appAt(report, 'apps/web').runtimes.find((r) => r.runtime === 'node')).toMatchObject({
      range: '22.x',
      source: 'apps/web/.nvmrc',
    });
  });

  it('gives workspace members the Node version of the workspace', async () => {
    const report = await run({
      'package.json': json({ workspaces: ['apps/*'], engines: { node: '>=22' } }),
      'apps/api/package.json': json({ dependencies: { express: '^5.1.0' } }),
      'apps/api/server.js': "require('express')().listen(process.env.PORT);",
    });
    expect(appAt(report, 'apps/api').runtimes.find((r) => r.runtime === 'node')?.range).toBe(
      '>=22',
    );
  });
});

describe('Next.js server features', () => {
  it.each([
    [
      're-exported handlers',
      'const handler = NextAuth(options);\nexport { handler as GET, handler as POST };',
    ],
    ['destructured handlers', 'export const { GET, POST } = handlers;'],
    [
      'a GET handler reading its request',
      'export async function GET(req: NextRequest) {\n  return Response.json({ q: req.nextUrl.searchParams.get("q") });\n}',
    ],
  ])('finds %s', async (_, source) => {
    const result = await app({ ...NEXT_EXPORT, 'app/api/auth/route.ts': source });
    expect(result.routing.serverRoutes).toContainEqual(
      expect.objectContaining({ kind: 'route-handler', path: 'app/api/auth/route.ts' }),
    );
  });

  it.each([
    ['unclosed export lists', 'app/api/x/route.ts', 'export{'.repeat(40_000)],
    ['leading comments without a directive', 'lib/a.ts', `${'/**/'.repeat(40)}x`],
  ])(
    'reads a module with %s quickly',
    async (_, path, content) => {
      const started = Date.now();
      await app({ ...NEXT_EXPORT, [path]: content });
      expect(Date.now() - started).toBeLessThan(2000);
    },
    10_000,
  );

  it('finds a server action after leading comments', async () => {
    const result = await app({
      ...NEXT_EXPORT,
      'lib/actions.ts': "// Actions\n/* shared */\n'use server';\nexport async function save() {}",
    });
    expect(result.routing.serverRoutes).toContainEqual({
      kind: 'server-action',
      path: 'lib/actions.ts',
    });
  });

  it('finds server actions defined outside the app folder', async () => {
    const result = await app({
      ...NEXT_EXPORT,
      'src/lib/actions.ts': "'use server';\nexport async function save() {}",
    });
    expect(result.routing.serverRoutes).toContainEqual({
      kind: 'server-action',
      path: 'src/lib/actions.ts',
    });
  });
});

describe('routing', () => {
  it('lets explicit hash routing win over location hooks', async () => {
    const result = await app({
      'package.json': json({
        scripts: { build: 'vite build' },
        dependencies: { react: '^19.2.0', 'react-router-dom': '^7.9.0' },
        devDependencies: { vite: '^7.1.0' },
      }),
      'index.html': '<script type="module" src="/src/main.jsx"></script>',
      'src/main.jsx': "import { createHashRouter } from 'react-router-dom';",
      'src/Nav.jsx': "import { useLocation } from 'react-router-dom';\nuseLocation();",
    });
    expect(result.routing.spaFallback).toBe('not-required');
  });
});

describe('routing with more than one router', () => {
  it('asks for a fallback when a history router is used next to a hash router', async () => {
    const result = await app({
      'package.json': json({
        scripts: { build: 'vite build' },
        dependencies: { react: '^19.2.0', 'react-router-dom': '^7.9.0' },
        devDependencies: { vite: '^7.1.0' },
      }),
      'index.html': '<script type="module" src="/src/main.jsx"></script>',
      'src/main.jsx': "import { createBrowserRouter } from 'react-router-dom';",
      'src/electron/main.jsx': "import { createHashRouter } from 'react-router-dom';",
    });
    expect(result.routing.spaFallback).toBe('required');
  });
});

describe('PHP and Python', () => {
  it('reads PHP code that lives in public/', async () => {
    const result = await app({
      'composer.json': json({ require: { php: '>=8.2' } }),
      'public/index.php': "<?php require 'db.php';",
      'public/db.php': "<?php $db = new mysqli(getenv('DB_HOST'), 'app', getenv('DB_PASSWORD'));",
    });
    expect(result.services.map((s) => s.engine)).toContain('mysql');
    expect(result.environment.variables.map((v) => v.name)).toContain('DB_HOST');
  });

  it.each([
    [
      'a package',
      { 'myapp/__init__.py': 'from flask import Flask\napp = Flask(__name__)\n' },
      'gunicorn myapp:app',
    ],
    [
      'an app factory',
      {
        'myapp/__init__.py':
          'from flask import Flask\ndef create_app():\n    app = Flask(__name__)\n    return app\n',
      },
      'gunicorn "myapp:create_app()"',
    ],
    [
      'a wsgi.py entry point',
      {
        'myapp/__init__.py':
          'from flask import Flask\ndef create_app():\n    return Flask(__name__)\n',
        'wsgi.py': 'from myapp import create_app\napp = create_app()\n',
      },
      'gunicorn wsgi:app',
    ],
  ])('starts Flask from %s', async (_, files, command) => {
    const result = await app({ 'requirements.txt': 'flask==3.1.0\ngunicorn\n', ...files });
    expect(result.server.startCommand).toBe(command);
  });

  it('starts a FastAPI app factory with --factory', async () => {
    const result = await app({
      'requirements.txt': 'fastapi\nuvicorn\n',
      'main.py':
        'from fastapi import FastAPI\ndef create_app() -> FastAPI:\n    return FastAPI()\n',
    });
    expect(result.server.startCommand).toBe('uvicorn --factory main:create_app --host 0.0.0.0');
  });

  it('does not guess a start command for a package at the top of the project', async () => {
    const result = await app({
      'requirements.txt': 'flask\n',
      '__init__.py': 'from flask import Flask\napp = Flask(__name__)\n',
    });
    expect(result.server.startCommand).toBeNull();
  });

  it('starts FastAPI with the name of its app variable', async () => {
    const result = await app({
      'requirements.txt': 'fastapi\nuvicorn\n',
      'main.py': 'from fastapi import FastAPI\napi = FastAPI()\n',
    });
    expect(result.server.startCommand).toBe('uvicorn main:api --host 0.0.0.0');
  });

  it('reads every package from install_requires', async () => {
    const result = await app({
      'setup.py':
        "setup(name='svc', install_requires=['uvicorn[standard]>=0.30', 'fastapi', 'psycopg2-binary'])",
      'main.py': 'from fastapi import FastAPI\napp = FastAPI()\n',
    });
    expect(result.primary).toBe('fastapi');
    expect(result.services.map((s) => s.engine)).toContain('postgresql');
  });

  it('reads install_requires with comments that contain quotes', async () => {
    const result = await app({
      'setup.py':
        "setup(\n  name='svc',\n  install_requires=[\n    'flask',  # don't pin\n    'psycopg2-binary',\n  ],\n)\n",
      'app.py': 'from flask import Flask\napp = Flask(__name__)\n',
    });
    expect(result.primary).toBe('flask');
    expect(result.services.map((s) => s.engine)).toContain('postgresql');
  });

  it('reads pyproject.toml after a multi-line string with brackets', async () => {
    const result = await app({
      'pyproject.toml':
        '[project]\nname = "svc"\ndescription = """\n[not a table]\n"""\nrequires-python = ">=3.12"\ndependencies = ["django>=5.2"]\n',
      'manage.py': "os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'svc.settings')",
    });
    expect(result.primary).toBe('django');
    expect(result.runtimes.find((r) => r.runtime === 'python')?.range).toBe('>=3.12');
  });
});

describe('manifests and services', () => {
  it('reads Cargo dependencies declared with dotted keys', async () => {
    const result = await app({
      'Cargo.toml': '[package]\nname = "api"\n\n[dependencies]\naxum.workspace = true\n',
      'src/main.rs': 'let app = Router::new(); axum::serve(listener, app).await;',
    });
    expect(result.primary).toBe('axum');
  });

  it.each([
    ['bitnami/postgresql:17', 'postgresql'],
    ['postgres@sha256:0123456789abcdef', 'postgresql'],
    ['bitnami/mongodb:8.0', 'mongodb'],
    ['redis/redis-stack:latest', 'redis'],
  ])('recognizes the compose image %s', async (image, engine) => {
    const result = await app({
      Dockerfile: 'FROM node:22\nCMD ["node", "server.js"]',
      'compose.yaml': `services:\n  app:\n    build: .\n  db:\n    image: ${image}\n`,
    });
    expect(result.services.map((s) => s.engine)).toContain(engine);
  });
});
