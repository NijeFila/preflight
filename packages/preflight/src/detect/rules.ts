import type { Ecosystem } from '../manifests/manifests.js';
import type { FrameworkId, FrameworkRole } from '../report/types.js';

/**
 * `strong` signals are specific to one framework (its own package, its config file). `supporting`
 * signals are consistent with it but also appear elsewhere (a `pages/` directory, a script name).
 */
export type Strength = 'strong' | 'supporting';

export type Signal =
  | { type: 'dependency'; ecosystem: Ecosystem; names: readonly string[]; strength: Strength }
  | { type: 'file'; paths: readonly string[]; strength: Strength }
  | { type: 'directory'; paths: readonly string[]; strength: Strength }
  | { type: 'script'; pattern: RegExp; strength: Strength }
  | {
      type: 'content';
      paths: readonly string[];
      pattern: RegExp;
      label: string;
      strength: Strength;
    }
  | {
      type: 'code';
      extensions: readonly string[];
      pattern: RegExp;
      label: string;
      strength: Strength;
    };

export interface FrameworkRule {
  id: FrameworkId;
  name: string;
  role: FrameworkRole;
  signals: readonly Signal[];
  /** Frameworks this one builds on; they are not reported separately when this one is found. */
  supersedes?: readonly FrameworkId[];
  /** Frameworks this one replaces only when one of the given packages is a dependency. */
  supersedesWith?: { ecosystem: Ecosystem; names: readonly string[]; ids: readonly FrameworkId[] };
  /** Dependency whose declared version is reported as the framework version. */
  version?: { ecosystem: Ecosystem; name: string };
}

const dep = (
  ecosystem: Ecosystem,
  names: string | string[],
  strength: Strength = 'strong',
): Signal => ({
  type: 'dependency',
  ecosystem,
  names: Array.isArray(names) ? names : [names],
  strength,
});
const file = (paths: string | string[], strength: Strength = 'strong'): Signal => ({
  type: 'file',
  paths: Array.isArray(paths) ? paths : [paths],
  strength,
});
const dir = (paths: string | string[], strength: Strength = 'supporting'): Signal => ({
  type: 'directory',
  paths: Array.isArray(paths) ? paths : [paths],
  strength,
});
const script = (pattern: RegExp, strength: Strength = 'supporting'): Signal => ({
  type: 'script',
  pattern,
  strength,
});
const content = (
  paths: string | string[],
  pattern: RegExp,
  label: string,
  strength: Strength = 'strong',
): Signal => ({
  type: 'content',
  paths: Array.isArray(paths) ? paths : [paths],
  pattern,
  label,
  strength,
});
const code = (
  extensions: string[],
  pattern: RegExp,
  label: string,
  strength: Strength = 'supporting',
): Signal => ({
  type: 'code',
  extensions,
  pattern,
  label,
  strength,
});

const configFiles = (base: string, extensions: string[]): string[] =>
  extensions.map((ext) => `${base}.${ext}`);
const JS = ['js', 'mjs', 'cjs', 'ts', 'mts', 'cts'];
const JS_SOURCE = ['js', 'mjs', 'cjs', 'ts', 'mts', 'cts', 'jsx', 'tsx'];

export const FRAMEWORK_RULES: readonly FrameworkRule[] = [
  {
    id: 'nextjs',
    name: 'Next.js',
    role: 'meta-framework',
    signals: [
      dep('npm', 'next'),
      file(configFiles('next.config', JS)),
      script(/\bnext\s+(build|dev|start|export)\b/),
      dir(['app', 'src/app', 'pages', 'src/pages']),
    ],
    supersedes: ['react', 'node-http'],
    version: { ecosystem: 'npm', name: 'next' },
  },
  {
    id: 'nuxt',
    name: 'Nuxt',
    role: 'meta-framework',
    signals: [
      dep('npm', ['nuxt', 'nuxt3']),
      file(configFiles('nuxt.config', JS)),
      script(/\bnuxi?\s+(build|dev|generate|preview)\b/),
    ],
    supersedes: ['vue', 'vite'],
    version: { ecosystem: 'npm', name: 'nuxt' },
  },
  {
    id: 'sveltekit',
    name: 'SvelteKit',
    role: 'meta-framework',
    signals: [
      dep('npm', '@sveltejs/kit'),
      content(
        configFiles('svelte.config', JS),
        /@sveltejs\/(kit|adapter-)/,
        'svelte.config imports SvelteKit',
      ),
      dir('src/routes'),
    ],
    supersedes: ['svelte', 'vite'],
    version: { ecosystem: 'npm', name: '@sveltejs/kit' },
  },
  {
    id: 'astro',
    name: 'Astro',
    role: 'meta-framework',
    signals: [dep('npm', 'astro'), file(configFiles('astro.config', JS)), dir('src/pages')],
    supersedes: ['react', 'vue', 'svelte', 'vite'],
    version: { ecosystem: 'npm', name: 'astro' },
  },
  {
    id: 'gatsby',
    name: 'Gatsby',
    role: 'meta-framework',
    signals: [
      dep('npm', 'gatsby'),
      file(configFiles('gatsby-config', JS)),
      script(/\bgatsby\s+(build|develop)\b/),
    ],
    supersedes: ['react'],
    version: { ecosystem: 'npm', name: 'gatsby' },
  },
  {
    id: 'react-router',
    name: 'React Router',
    role: 'meta-framework',
    signals: [
      dep('npm', '@react-router/dev'),
      file(configFiles('react-router.config', JS)),
      script(/\breact-router\s+(build|dev)\b/),
    ],
    supersedes: ['react', 'vite', 'node-http'],
    version: { ecosystem: 'npm', name: '@react-router/dev' },
  },
  {
    id: 'remix',
    name: 'Remix',
    role: 'meta-framework',
    signals: [
      dep('npm', ['@remix-run/dev', '@remix-run/react']),
      file(configFiles('remix.config', JS)),
      content(
        configFiles('vite.config', JS),
        /@remix-run\/dev/,
        'vite.config uses the Remix plugin',
      ),
      script(/\bremix\s+(vite:)?(build|dev)\b/),
    ],
    supersedes: ['react', 'vite', 'node-http'],
    version: { ecosystem: 'npm', name: '@remix-run/react' },
  },
  {
    id: 'angular',
    name: 'Angular',
    role: 'frontend',
    signals: [dep('npm', '@angular/core'), file('angular.json'), script(/\bng\s+(build|serve)\b/)],
    // Angular's server-side rendering runs on an Express server that the project itself contains.
    supersedesWith: {
      ecosystem: 'npm',
      names: ['@angular/ssr', '@nguniversal/express-engine'],
      ids: ['express', 'node-http'],
    },
    version: { ecosystem: 'npm', name: '@angular/core' },
  },
  {
    id: 'react',
    name: 'React',
    role: 'frontend',
    signals: [
      dep('npm', 'react'),
      dep('npm', 'react-dom', 'supporting'),
      code(
        ['jsx', 'tsx', 'js', 'ts'],
        /from\s+['"]react['"]|require\(\s*['"]react['"]\s*\)/,
        'imports react',
      ),
    ],
    version: { ecosystem: 'npm', name: 'react' },
  },
  {
    id: 'vue',
    name: 'Vue',
    role: 'frontend',
    signals: [
      dep('npm', 'vue'),
      dep('npm', ['@vitejs/plugin-vue', '@vue/cli-service'], 'supporting'),
      code(['vue'], /<template[\s>]/, 'single-file components'),
    ],
    version: { ecosystem: 'npm', name: 'vue' },
  },
  {
    id: 'svelte',
    name: 'Svelte',
    role: 'frontend',
    signals: [
      dep('npm', 'svelte'),
      dep('npm', '@sveltejs/vite-plugin-svelte', 'supporting'),
      code(['svelte'], /\S/, 'Svelte components'),
    ],
    version: { ecosystem: 'npm', name: 'svelte' },
  },
  {
    id: 'vite',
    name: 'Vite',
    role: 'build-tool',
    signals: [
      dep('npm', 'vite'),
      file(configFiles('vite.config', JS)),
      script(/(^|[\s&;])vite(\s+build)?(\s|$)/),
    ],
    version: { ecosystem: 'npm', name: 'vite' },
  },
  {
    id: 'create-react-app',
    name: 'Create React App',
    role: 'build-tool',
    signals: [dep('npm', 'react-scripts'), script(/\breact-scripts\s+build\b/)],
    version: { ecosystem: 'npm', name: 'react-scripts' },
  },
  {
    id: 'vue-cli',
    name: 'Vue CLI',
    role: 'build-tool',
    signals: [
      dep('npm', '@vue/cli-service'),
      file('vue.config.js', 'supporting'),
      script(/\bvue-cli-service\s+build\b/),
    ],
    version: { ecosystem: 'npm', name: '@vue/cli-service' },
  },
  {
    id: 'hugo',
    name: 'Hugo',
    role: 'static-site-generator',
    signals: [
      file(['hugo.toml', 'hugo.yaml', 'hugo.yml', 'hugo.json']),
      file(['config.toml', 'config.yaml', 'config.yml'], 'supporting'),
      dir('archetypes'),
      dir('layouts'),
      dir('themes'),
    ],
  },
  {
    id: 'jekyll',
    name: 'Jekyll',
    role: 'static-site-generator',
    signals: [
      dep('gem', ['jekyll', 'github-pages']),
      file('_config.yml', 'supporting'),
      dir(['_posts', '_layouts']),
    ],
    version: { ecosystem: 'gem', name: 'jekyll' },
  },
  {
    id: 'eleventy',
    name: 'Eleventy',
    role: 'static-site-generator',
    signals: [
      dep('npm', '@11ty/eleventy'),
      file([
        '.eleventy.js',
        '.eleventy.cjs',
        ...configFiles('eleventy.config', ['js', 'mjs', 'cjs', 'ts']),
      ]),
      script(/\beleventy\b/),
    ],
    version: { ecosystem: 'npm', name: '@11ty/eleventy' },
  },
  {
    id: 'docusaurus',
    name: 'Docusaurus',
    role: 'static-site-generator',
    signals: [
      dep('npm', '@docusaurus/core'),
      file(configFiles('docusaurus.config', JS)),
      script(/\bdocusaurus\s+(build|start)\b/),
    ],
    supersedes: ['react'],
    version: { ecosystem: 'npm', name: '@docusaurus/core' },
  },
  {
    id: 'vitepress',
    name: 'VitePress',
    role: 'static-site-generator',
    signals: [
      dep('npm', 'vitepress'),
      dir(['.vitepress', 'docs/.vitepress', 'src/.vitepress'], 'strong'),
      script(/\bvitepress\s+(build|dev)\b/),
    ],
    supersedes: ['vue', 'vite'],
    version: { ecosystem: 'npm', name: 'vitepress' },
  },
  {
    id: 'wordpress',
    name: 'WordPress',
    role: 'cms',
    signals: [
      file('wp-includes/version.php'),
      file(['wp-config.php', 'wp-config-sample.php']),
      dir(['wp-content', 'wp-admin']),
      file('wp-login.php', 'supporting'),
    ],
    supersedes: ['php'],
  },
  {
    id: 'laravel',
    name: 'Laravel',
    role: 'backend',
    signals: [
      dep('composer', 'laravel/framework'),
      file('artisan'),
      file('bootstrap/app.php', 'supporting'),
    ],
    supersedes: ['php', 'symfony'],
    version: { ecosystem: 'composer', name: 'laravel/framework' },
  },
  {
    id: 'symfony',
    name: 'Symfony',
    role: 'backend',
    signals: [
      dep('composer', 'symfony/framework-bundle'),
      file('config/bundles.php'),
      file(['bin/console', 'symfony.lock'], 'supporting'),
    ],
    supersedes: ['php'],
    version: { ecosystem: 'composer', name: 'symfony/framework-bundle' },
  },
  {
    id: 'php',
    name: 'PHP',
    role: 'language',
    signals: [
      file(['index.php', 'public/index.php']),
      file('composer.json', 'supporting'),
      code(['php'], /<\?php/, 'PHP source files'),
    ],
  },
  {
    id: 'nestjs',
    name: 'NestJS',
    role: 'backend',
    signals: [
      dep('npm', '@nestjs/core'),
      file('nest-cli.json'),
      code(JS_SOURCE, /NestFactory\.create/, 'NestFactory bootstrap'),
    ],
    supersedes: ['express', 'fastify', 'node-http'],
    version: { ecosystem: 'npm', name: '@nestjs/core' },
  },
  {
    id: 'express',
    name: 'Express',
    role: 'backend',
    signals: [
      dep('npm', 'express'),
      code(JS_SOURCE, /\bexpress\s*\(\s*\)/, 'creates an Express app', 'strong'),
    ],
    supersedes: ['node-http'],
    version: { ecosystem: 'npm', name: 'express' },
  },
  {
    id: 'fastify',
    name: 'Fastify',
    role: 'backend',
    signals: [
      dep('npm', 'fastify'),
      code(JS_SOURCE, /\b[Ff]astify\s*\(/, 'creates a Fastify server', 'strong'),
    ],
    supersedes: ['node-http'],
    version: { ecosystem: 'npm', name: 'fastify' },
  },
  {
    id: 'koa',
    name: 'Koa',
    role: 'backend',
    signals: [dep('npm', 'koa'), code(JS_SOURCE, /new\s+Koa\s*\(/, 'creates a Koa app', 'strong')],
    supersedes: ['node-http'],
    version: { ecosystem: 'npm', name: 'koa' },
  },
  {
    id: 'hono',
    name: 'Hono',
    role: 'backend',
    signals: [
      dep('npm', 'hono'),
      code(JS_SOURCE, /new\s+Hono\s*\(/, 'creates a Hono app', 'strong'),
    ],
    supersedes: ['node-http'],
    version: { ecosystem: 'npm', name: 'hono' },
  },
  {
    id: 'node-http',
    name: 'Node.js HTTP server',
    role: 'backend',
    signals: [
      code(
        JS_SOURCE,
        /\b(?:http|https)\.createServer\s*\(|\bcreateServer\s*\(\s*(?:async\s*)?\(?\s*req/,
        'starts an HTTP server',
        'strong',
      ),
      script(/^node\s+\S+/),
    ],
  },
  {
    id: 'django',
    name: 'Django',
    role: 'backend',
    signals: [
      dep('pypi', 'django'),
      content('manage.py', /DJANGO_SETTINGS_MODULE/, 'manage.py sets DJANGO_SETTINGS_MODULE'),
    ],
    supersedes: ['python'],
    version: { ecosystem: 'pypi', name: 'django' },
  },
  {
    id: 'flask',
    name: 'Flask',
    role: 'backend',
    signals: [
      dep('pypi', 'flask'),
      code(['py'], /\bFlask\s*\(\s*__name__/, 'creates a Flask app', 'strong'),
    ],
    supersedes: ['python'],
    version: { ecosystem: 'pypi', name: 'flask' },
  },
  {
    id: 'fastapi',
    name: 'FastAPI',
    role: 'backend',
    signals: [
      dep('pypi', 'fastapi'),
      code(['py'], /\bFastAPI\s*\(/, 'creates a FastAPI app', 'strong'),
    ],
    supersedes: ['python'],
    version: { ecosystem: 'pypi', name: 'fastapi' },
  },
  {
    id: 'python',
    name: 'Python',
    role: 'language',
    signals: [
      file(['pyproject.toml', 'requirements.txt', 'Pipfile', 'setup.py']),
      code(['py'], /\S/, 'Python source files'),
    ],
  },
  {
    id: 'rails',
    name: 'Ruby on Rails',
    role: 'backend',
    signals: [
      dep('gem', 'rails'),
      file(['bin/rails', 'config/application.rb']),
      file('config.ru', 'supporting'),
    ],
    version: { ecosystem: 'gem', name: 'rails' },
  },
  {
    id: 'gin',
    name: 'Gin',
    role: 'backend',
    signals: [
      dep('go', 'github.com/gin-gonic/gin'),
      code(['go'], /\bgin\.(Default|New)\(\)/, 'creates a Gin router'),
    ],
    supersedes: ['go-http'],
  },
  {
    id: 'echo',
    name: 'Echo',
    role: 'backend',
    signals: [
      dep('go', ['github.com/labstack/echo/v4', 'github.com/labstack/echo']),
      code(['go'], /\becho\.New\(\)/, 'creates an Echo server'),
    ],
    supersedes: ['go-http'],
  },
  {
    id: 'fiber',
    name: 'Fiber',
    role: 'backend',
    signals: [
      dep('go', ['github.com/gofiber/fiber/v2', 'github.com/gofiber/fiber/v3']),
      code(['go'], /\bfiber\.New\(/, 'creates a Fiber app'),
    ],
    supersedes: ['go-http'],
  },
  {
    id: 'chi',
    name: 'chi',
    role: 'backend',
    signals: [
      dep('go', ['github.com/go-chi/chi/v5', 'github.com/go-chi/chi']),
      code(['go'], /\bchi\.NewRouter\(\)/, 'creates a chi router'),
    ],
    supersedes: ['go-http'],
  },
  {
    id: 'go-http',
    name: 'Go HTTP server',
    role: 'backend',
    signals: [
      code(['go'], /\bListenAndServe(TLS)?\(/, 'calls ListenAndServe', 'strong'),
      file('go.mod', 'supporting'),
    ],
  },
  {
    id: 'actix-web',
    name: 'Actix Web',
    role: 'backend',
    signals: [dep('cargo', 'actix-web'), code(['rs'], /HttpServer::new/, 'starts an Actix server')],
  },
  {
    id: 'axum',
    name: 'Axum',
    role: 'backend',
    signals: [
      dep('cargo', 'axum'),
      code(['rs'], /axum::serve|Router::new\(\)/, 'builds an Axum router'),
    ],
  },
  {
    id: 'rocket',
    name: 'Rocket',
    role: 'backend',
    signals: [
      dep('cargo', 'rocket'),
      code(['rs'], /#\[launch\]|rocket::build\(\)/, 'launches Rocket'),
    ],
  },
  {
    id: 'warp',
    name: 'warp',
    role: 'backend',
    signals: [dep('cargo', 'warp'), code(['rs'], /warp::serve/, 'serves with warp')],
  },
  {
    id: 'docker',
    name: 'Docker',
    role: 'container',
    signals: [
      file(['Dockerfile', 'Containerfile', 'dockerfile']),
      file(
        ['compose.yaml', 'compose.yml', 'docker-compose.yml', 'docker-compose.yaml'],
        'supporting',
      ),
    ],
  },
];

export const FRAMEWORK_NAMES: Readonly<Record<FrameworkId, string>> = Object.fromEntries([
  ...FRAMEWORK_RULES.map((rule) => [rule.id, rule.name]),
  ['static-html', 'Static HTML'],
]) as Record<FrameworkId, string>;

/** Order in which roles decide the primary framework of an application. */
export const ROLE_PRECEDENCE: readonly FrameworkRole[] = [
  'cms',
  'meta-framework',
  'static-site-generator',
  'backend',
  'frontend',
  'language',
  'container',
  'build-tool',
];

/** Roles where two detected frameworks contradict each other instead of complementing. */
export const EXCLUSIVE_ROLES: ReadonlySet<FrameworkRole> = new Set([
  'cms',
  'meta-framework',
  'static-site-generator',
  'backend',
  'frontend',
  'build-tool',
]);
