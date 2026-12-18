# Preflight

Preflight tells you what kind of hosting a website needs and whether an existing web project is ready to deploy. It reads the project's files and reports what it found, with the evidence for each conclusion. It never installs dependencies, never runs a build and never executes project code.

It runs where your files are: in the browser, in a terminal or in a GitHub Actions job. Nothing is uploaded.

![Preflight analysis of a Next.js project checked against static hosting](docs/screenshots/analysis-summary.png)

## What it does

If you have no project yet, the hosting advisor asks a few questions, each of which you can answer with "I don't know", and suggests a hosting category. It keeps what follows from your answers apart from your estimates and from what is still unknown.

If you have a project, point Preflight at its folder, a ZIP archive of it, or a build folder such as `dist`, `build` or `out`. It finds each application inside, recognizes about 45 frameworks and tools, and works out what has to run at build time and what has to run on the server while the site is in use. From that it lists the hosting requirements and checks them against a hosting category or a hosting profile, which is a JSON description of a real plan. Every check says why it passed or failed and what change would fix it.

The same analysis looks for things that go wrong at deployment: secrets in the code (always shown masked), files that should not be published, debug settings left on, broken references, client-side routing without a server rule, and basic SEO problems. Each finding says whether it was observed directly or is only a likely match.

Two things come out of a finished analysis. For static sites, a deployment ZIP with a fixed byte layout and a manifest of SHA-256 hashes, with environment files, credentials and development files left out. For most projects, instructions for an AI coding assistant from seven task templates (static build, static export, compatibility fixes, PHP deployment, server deployment, security fixes, CI workflow). They are built from the analysis, and text taken from the project is quoted and marked as data so it does not read as an instruction.

The interface and all messages are available in English and Serbian.

## Use it

### In the browser

Build the engine with `pnpm --filter @nijefila/preflight build`, then the web app with `pnpm --filter @nijefila/preflight-web build`, and serve `apps/web/dist`. You can also open the hosted copy at <https://nijefila.github.io/preflight/>. Analysis runs in a Web Worker on your device. The page has no backend, sets no cookies and has no analytics; its content security policy blocks network requests.

### In a terminal

Node.js 22 or newer is required. Install it from npm:

```sh
npm install --global @nijefila/preflight
```

Each [GitHub release](https://github.com/NijeFila/preflight/releases) also carries the package as a tarball with its SHA-256 checksum. From 1.2.0 on, npm versions are published by a GitHub workflow with npm provenance: on npm, the page of each version links to the commit and the workflow run that built it.

```sh
preflight check .                       # analyze the current folder
preflight check site.zip --target static
preflight check . --profile my-host.json --format json --output report.json
preflight package dist/                 # deployment ZIP + manifest for a static build
preflight prompt . --template php-deploy --lang sr
```

`check` exits with 1 when a finding of severity `high` or worse is found or when the project is incompatible with the target; both thresholds can be changed. See [docs/cli.md](docs/cli.md).

### In GitHub Actions

```yaml
on: pull_request
permissions:
  contents: read
jobs:
  preflight:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: NijeFila/preflight@v1
        with:
          target: static
          fail-on: high
```

The action needs no token or secret and sends nothing anywhere. Findings appear as annotations and in the job summary, and can be written as SARIF for code scanning. See [docs/github-action.md](docs/github-action.md).

### As a library

```ts
import { analyze, BUILTIN_PROFILES } from '@nijefila/preflight';
import { openPath } from '@nijefila/preflight/node';

const report = await analyze(await openPath('./my-site'), { profile: BUILTIN_PROFILES.shared });
console.log(report.recommendations, report.findings);
```

The core has no Node.js dependencies and works in browsers and workers. See [docs/api.md](docs/api.md).

## What it recognizes

Next.js, Nuxt, SvelteKit, Astro, Gatsby, React Router, Remix, Angular, React, Vue, Svelte, Vite, Create React App, Vue CLI, Hugo, Jekyll, Eleventy, Docusaurus, VitePress, WordPress, Laravel, Symfony, plain PHP, Express, Fastify, Koa, Hono, NestJS, Django, Flask, FastAPI, Ruby on Rails, Gin, Echo, Fiber, chi, Actix Web, Axum, Rocket, warp, plain Node.js, Go and Python servers, Dockerfiles and Compose files, monorepos (pnpm, npm, Yarn, Bun, Cargo and Go workspaces, Turborepo, Nx, Lerna, Rush) and plain static sites. The signals behind each detection and every finding rule are listed in [docs/rules.md](docs/rules.md).

## What it cannot tell you

Preflight reads files. It cannot confirm that a project builds, that it works, or that it is secure. Code that builds paths or settings at run time can hide a requirement from it, and a finding can be a false alarm; uncertain results are labelled as such. Hosting profiles describe what a provider states, and the provider has the final word. Use the report as a checklist to work through.

## Documentation

- [Architecture](docs/architecture.md): how an analysis runs and how the safety limits work
- [Library API](docs/api.md)
- [Command line](docs/cli.md)
- [GitHub Action](docs/github-action.md)
- [Hosting profiles](docs/hosting-profiles.md) and the [profile schema](packages/preflight/schemas/hosting-profile.v1.json)
- [Report format](docs/report-schema.md) and the [report schema](packages/preflight/schemas/report.v1.json)
- [Rules](docs/rules.md)
- [Integrating Preflight into a hosting service](docs/integration.md)

## Development

```sh
pnpm install
pnpm test          # unit and integration tests
pnpm test:e2e      # browser tests of the web app (Playwright)
pnpm check         # lint, formatting, type checks, tests and builds
```

The repository is a pnpm workspace: `packages/preflight` (engine, Node and browser adapters, CLI), `apps/web` (web app), `action` (GitHub Action) and `fixtures` (small synthetic projects used by the tests). See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE). Third-party components are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Report security problems as described in [SECURITY.md](SECURITY.md).
