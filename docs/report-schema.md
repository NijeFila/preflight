# Report format

`analyze()`, `preflight check --format json`, the GitHub Action's `report-path` and the web app's JSON export all produce the same structure, described by [`report.v1.json`](../packages/preflight/schemas/report.v1.json) (JSON Schema 2020-12).

## Versioning

`schemaVersion` is `1`. It changes only for incompatible changes. New optional fields, message codes, finding rules, framework ids and hosting categories are added within version 1. Consumers should ignore properties they do not know, or validate with the schema file from the same package version that wrote the report.

## Structure

| Field             | Content                                                                                                                                                     |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tool`            | `{ "name": "preflight", "version": "1.0.0" }`                                                                                                               |
| `locale`          | Language of every `message`, `title`, `detail` and `fix`: `en` or `sr`.                                                                                     |
| `generatedAt`     | ISO 8601 time. Fixed with the `now` option for reproducible output.                                                                                         |
| `source`          | What was analyzed: `directory`, `archive`, `files` (picked in a browser) or `memory`, and its name.                                                         |
| `inventory`       | Files and bytes analyzed, whether the listing is `complete`, skipped folders (dependencies, version control, caches) and files left out because of a limit. |
| `project.kind`    | `single`, `monorepo`, `multiple`, `build-output`, `empty` or `unrecognized`.                                                                                |
| `apps`            | One entry per application found. See below.                                                                                                                 |
| `findings`        | Problems and risks, most severe first.                                                                                                                      |
| `compatibility`   | One result per deployable application, when a profile was given.                                                                                            |
| `recommendations` | The simplest built-in hosting category for each deployable application.                                                                                     |
| `limitations`     | What this analysis could not cover. Always includes the static-analysis and no-guarantee notes.                                                             |
| `summary`         | Highest severity, finding counts per severity, number of deployable applications.                                                                           |

### Applications

`root` is the application's folder relative to what was analyzed; `""` is the top. `role` is `application`, `static-site`, `build-output`, `library`, `workspace` (a monorepo root) or `unknown`; only the first three are deployable.

| Field          | Content                                                                                                                                                                                                  |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frameworks`   | Each with `confidence` (`high`, `medium`, `low`), the declared `version` and the `evidence` that matched. `primary` is the one that decides how the app is deployed.                                     |
| `ambiguities`  | Conflicting frameworks of the same role, when no signal decides between them.                                                                                                                            |
| `runtimes`     | Runtime, version range and `phase`: `build` (only needed to build) or `runtime` (needed on the server).                                                                                                  |
| `build`        | Whether a build is required, the command, the output folder and, when it already exists, a description of the output.                                                                                    |
| `server`       | `execution`: `none` (static files), `per-request` (classic PHP), `persistent` (a long-running process) or `unknown`; with `certainty`, start command and reasons.                                        |
| `static`       | Whether the app can be served as static files: `ready`, `after-build`, `after-changes`, `not-possible`, `unknown`; with blockers and the changes that would remove them.                                 |
| `routing`      | Whether unknown paths need a fallback to `index.html`, and the server routes found (API routes, route handlers, server actions, middleware, server-rendered pages, functions, incremental regeneration). |
| `services`     | Databases, caches, queues, e-mail, storage and backend platforms, with certainty and evidence.                                                                                                           |
| `environment`  | Names of environment variables the code reads and whether a prefix exposes them to browsers. Values are never read into the report.                                                                      |
| `background`   | Evidence of WebSockets, workers and scheduled tasks.                                                                                                                                                     |
| `container`    | Dockerfile, Compose file, base images and services.                                                                                                                                                      |
| `providers`    | Configuration for a specific platform (for example `vercel.json` or `netlify.toml`) that a different host would ignore.                                                                                  |
| `webRoot`      | The folder that has to be the public document root.                                                                                                                                                      |
| `requirements` | What hosting must provide, each with `kind`, `certainty` (`confirmed`, `likely`, `possible`), `phase`, the reason, and alternatives that would remove it.                                                |
| `missing`      | What prevented a more confident analysis, such as a missing manifest or build script.                                                                                                                    |

### Findings

`id` is a rule from [rules.md](rules.md). `severity` is `critical`, `high`, `medium`, `low` or `info`; `certainty` is `confirmed` (observed directly) or `heuristic` (a likely match). Up to 20 `locations` are listed with `path`, `line` and, for secrets, a `redacted` form such as `AKIA****************`; `occurrences` gives the full count. A secret value is never part of a report.

## Explanations and languages

Every human-readable statement is an object:

```json
{
  "code": "compat.runtime.version-unmet",
  "params": { "runtime": "php", "range": "^8.2", "available": "7.4, 8.1" },
  "message": "PHP ^8.2 is required; this hosting offers 7.4, 8.1."
}
```

`code` and `params` are stable; `message` is the rendering in the report's `locale`. `localizeReport(report, 'sr')` re-renders every message, finding title, detail and fix in place, without analyzing again. Integrations that show results in their own words can switch on `code` and use `params`.
