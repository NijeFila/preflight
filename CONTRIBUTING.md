# Contributing

Thank you for helping. Bug reports, wrong verdicts, missing frameworks and translations are all useful.

## Reporting a problem

Open an issue with the Preflight version, how you ran it (web app, command line, action or library) and a small project that shows the problem. A minimal synthetic project is much easier to act on than a description; please remove anything private first. For security problems, follow [SECURITY.md](SECURITY.md) instead.

## Setting up

You need Node.js 22 or newer and pnpm 9.

```sh
pnpm install
pnpm test        # unit and integration tests
pnpm --filter @nijefila/preflight-web exec playwright install chromium
pnpm test:e2e    # builds the engine and runs the browser tests
pnpm check       # everything CI runs, except the browser tests
```

## Ground rules for the engine

- **Never execute project code.** No `eval`, no dynamic `import` of project files, no child processes, no network requests. Configuration files are read as text and matched with patterns. When a value cannot be read that way, report it as unknown.
- **Bound everything.** New reads go through `AnalysisContext.readText` or `readJson`, which apply the size limits. New loops over files check the abort signal.
- **Say how sure you are.** Requirements carry `confirmed`, `likely` or `possible`; findings carry `confirmed` or `heuristic`. Prefer an honest "unknown" to a guess.
- **Keep evidence.** Every detection and requirement should point to the file and detail it came from.
- **Never store secret values.** Only masked forms may leave the secret scanner.
- **Stay deterministic.** The same input must give the same report and the same package.

## Adding a framework or a rule

1. Add a small synthetic fixture under `fixtures/` and describe it in `fixtures/README.md`. Use placeholder values only (`change-me`), never real keys; tests that need credentials build them at run time.
2. Add the rule: a framework in `src/detect/rules.ts` (and an inspector in `src/runtime/` if it changes how the app is deployed), or a finding in `src/findings/rules.ts` and `src/findings/collect.ts`.
3. Add messages to `src/i18n/en.ts` and `src/i18n/sr.ts`. TypeScript fails when a key is missing in either.
4. Add tests, then run `pnpm docs:rules` to regenerate `docs/rules.md`; a test fails when it is out of date.

## Translations

Serbian messages use the Latin script and the ekavian standard. A test checks both. If you want to add a language, open an issue first.

## Pull requests

Keep changes focused, include tests, and run `pnpm check` before you push. If you change `packages/preflight` code that the action uses, run `pnpm --filter @nijefila/preflight-action build` and commit `action/dist`; CI fails when the bundle is out of date. By contributing you agree that your contribution is licensed under the Apache License 2.0.
