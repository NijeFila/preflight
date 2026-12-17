# Library API

```sh
npm install @nijefila/preflight
```

The package is ESM only and has one runtime dependency, [fflate](https://github.com/101arrowz/fflate), for ZIP decompression. It has four entry points:

| Import                        | For                                                                                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `@nijefila/preflight`         | The engine: analysis, compatibility, advisor, prompts, packaging, rendering. No Node.js APIs; runs in browsers, workers and Node.js. |
| `@nijefila/preflight/node`    | Opening folders and ZIP files on disk.                                                                                               |
| `@nijefila/preflight/browser` | Files picked or dropped in a browser, and a Web Worker client.                                                                       |
| `@nijefila/preflight/cli`     | The command line as a function, and the helpers the GitHub Action shares with it.                                                    |

The JSON Schemas are exported as `@nijefila/preflight/schemas/report.v1.json` and `@nijefila/preflight/schemas/hosting-profile.v1.json`.

## Analyzing a project

```ts
import { analyze } from '@nijefila/preflight';
import { openPath } from '@nijefila/preflight/node';

const source = await openPath('./site.zip', { limits: { maxFiles: 50_000 } });
try {
  const report = await analyze(source, {
    locale: 'sr',
    profile: myProfile, // optional: adds report.compatibility
    signal: controller.signal, // optional: cancel with an AbortController
    onProgress: (p) => console.log(p.phase, p.done, p.total),
  });
} finally {
  await source.close?.();
}
```

`analyze(source, options)` returns a [report](report-schema.md). Options:

| Option       | Meaning                                                                                       |
| ------------ | --------------------------------------------------------------------------------------------- |
| `limits`     | Partial `Limits`; see below.                                                                  |
| `profile`    | A `HostingProfile`. Each deployable application is checked against it.                        |
| `locale`     | `'en'` (default) or `'sr'`.                                                                   |
| `signal`     | `AbortSignal`. Aborting rejects with `PreflightError` code `aborted`.                         |
| `onProgress` | Called with `{ phase: 'reading' \| 'analyzing' \| 'scanning' \| 'finishing', done, total? }`. |
| `now`        | A fixed `Date` for `generatedAt`, for reproducible reports.                                   |

The same input gives the same report, apart from `generatedAt`.

### Sources

A `ProjectSource` is a read-only file tree: `list(directory)` returns entries with `name`, `kind` (`file`, `directory`, `symlink`, `other`) and `size`, and `read(path)` returns bytes. Paths use `/` and are relative; `''` is the top. Preflight only ever calls these two methods.

| Function                                   | Source                                                                                                               |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `openDirectory(path)` (`/node`)            | A folder. Symbolic links are listed but not followed.                                                                |
| `openArchive(path, { limits })` (`/node`)  | A ZIP file, read in place.                                                                                           |
| `openPath(path, { limits })` (`/node`)     | Either, depending on what `path` is.                                                                                 |
| `openZipArchive(reader, { name, limits })` | A ZIP from any `RandomAccessReader` (`{ size, read(offset, length) }`), such as an object store or an upload buffer. |
| `createMemorySource(files, name)`          | `{ 'index.html': '<!doctype html>…', 'img/a.png': bytes }`.                                                          |
| `createTreeSource(options)`                | A custom source from a flat list of entries and a read function.                                                     |

### Limits

| Limit                 | Default | Meaning                                                                                                                                                                                 |
| --------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `maxArchiveBytes`     | 100 MB  | Largest ZIP file accepted.                                                                                                                                                              |
| `maxTotalBytes`       | 300 MB  | Total size of files taken into the analysis (expanded size for archives).                                                                                                               |
| `maxFiles`            | 20,000  | Files taken into the analysis. Dependency, version control and cache folders are skipped and do not count.                                                                              |
| `maxTextFileBytes`    | 2 MB    | Larger files are listed but not inspected, except by the credential scan, which reads files of any size in parts unless their format holds no text, such as images, fonts and archives. |
| `maxDepth`            | 32      | Deepest folder nesting followed.                                                                                                                                                        |
| `maxCompressionRatio` | 200     | Archive entries over 1 MB that expand more than this are not read.                                                                                                                      |

An archive with more than ten times `maxFiles` entries is refused. When the total size, file count or depth limit is reached, the analysis continues with what it has, `report.inventory.complete` is `false`, and the report lists what was left out.

### Errors

Failures are `PreflightError` instances with a `code`: `aborted`, `input-not-found`, `input-unreadable`, `input-empty`, `archive-too-large`, `archive-malformed`, `archive-unsafe` (path traversal, absolute paths, duplicate or overlapping entries, an entry larger than declared), `archive-unsupported`, `profile-invalid` or `options-invalid`. Use `isPreflightError(error)` to check.

## Hosting compatibility

```ts
import {
  BUILTIN_PROFILES,
  evaluateCompatibility,
  parseProfile,
  validateProfile,
} from '@nijefila/preflight';

const result = validateProfile(JSON.parse(text)); // { ok: true, profile } or { ok: false, issues: [{ path, message }] }
const profile = parseProfile(JSON.parse(text)); // the same, throwing PreflightError('profile-invalid')

const results = evaluateCompatibility(report, BUILTIN_PROFILES.static); // no new analysis needed
```

`evaluateApp(app, profile)` checks one application; `recommendCategories(report)` gives the simplest built-in category per application; `isDeployable(app)` tells applications from libraries and workspace roots. See [hosting-profiles.md](hosting-profiles.md).

## Hosting advisor

```ts
import { nextQuestion, pruneAnswers, recommendHosting, type Answers } from '@nijefila/preflight';

let answers: Answers = {};
for (let q = nextQuestion(answers); q; q = nextQuestion(answers)) {
  answers = { ...answers, [q.id]: await ask(q.id, q.options) }; // every question offers 'unknown'
}
const recommendation = recommendHosting(answers);
// { category, confidence: 'clear' | 'tentative' | 'insufficient', reasons, alternatives,
//   requirements: { known, estimates, unknowns }, nextSteps }
```

Question and option texts are the messages `advisor.q.<id>`, `advisor.h.<id>` (help, for some questions) and `advisor.o.<id>.<option>`. After changing an earlier answer, call `pruneAnswers` to drop answers to questions that no longer apply. The advisor names categories and requirements; it never invents memory, CPU or traffic figures.

## AI assistant instructions

```ts
import { generatePrompt, promptTemplates } from '@nijefila/preflight';

promptTemplates(report, { app: '', locale: 'en', profile }); // [{ id, available, reason }]
const { title, text } = generatePrompt(report, {
  template: 'fix-compatibility',
  profile,
  locale: 'sr',
});
```

Templates: `static-build`, `static-export`, `fix-compatibility`, `php-deploy`, `runtime-deploy`, `security-fixes`, `ci-workflow`. The text is built only from the report. Project values are put on one line in code spans and the prompt tells the assistant to treat repository content as data. Secret values are never included because the report does not contain them.

## Deployment packages

```ts
import { buildPackage, planPackage } from '@nijefila/preflight';

const plan = await planPackage(source, report, { include: ['assets/app.js.map'] });
if (plan.blocked) throw new Error(plan.blocked.message);
const { zip, sha256, manifest } = await buildPackage(source, plan, report, { locale: 'en' });
```

`planPackage` lists what would be included and excluded and why, with warnings. `include` paths may be relative to the build folder or to the project; the ones that match nothing that can be put back are listed in `plan.unmatched`. `exclude` leaves out project files, such as an earlier package written into the folder. It scans the selected output files for credentials, so exclusions do not depend on shortened or ignored report findings, and records the SHA-256 of each file it read in `plan.files[].sha256`. `buildPackage` reads the files again, refuses one whose size or digest changed since the plan was made, and writes a deterministic ZIP. See [cli.md](cli.md#package) for the exclusion rules.

## Rendering and languages

- `renderMarkdown(report, { locale, maxFindings })`: Markdown summary, as used for job summaries.
- `renderHtml(report, { locale })`: self-contained HTML with escaped content and a content security policy that blocks scripts and requests.
- `renderSarif(report, { locale, root })`: SARIF 2.1.0 for code scanning, one result for each finding location. `root` is the analyzed folder's path in the repository; for a ZIP archive, the archive's path, which the results then point at.
- `localizeReport(report, locale)`: re-renders every message of a report in place.
- `translate(locale, key, params)` and `messageIn(explanation, locale)`: single messages.

## In a browser

```ts
import {
  AnalysisClient,
  filesFromInput,
  readDrop,
  recommendedLimits,
} from '@nijefila/preflight/browser';

const client = new AnalysisClient(
  () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
);
// worker.ts: import { serveAnalysisWorker } from '@nijefila/preflight/browser'; serveAnalysisWorker();

const report = await client.analyze(
  { kind: 'archive', file }, // or { kind: 'files', selection: filesFromInput(input.files) }
  { limits: recommendedLimits(), onProgress, signal }, // or { kind: 'directory-handle', handle }
);
const plan = await client.planPackage({ include: [] });
const built = await client.buildPackage({});
```

The worker keeps the last analyzed project so a package can be built without asking for the files again. Aborting the signal terminates the worker, which is the only reliable way to stop work in progress; the next call starts a new one. `readDrop(event.dataTransfer, signal, limits)` must be called synchronously in the `drop` handler; it skips the same folders as the analysis and stops collecting files once `maxFiles` is passed. `recommendedLimits()` lowers the limits on phones and devices that report little memory.

## Command line as a function

```ts
import { run } from '@nijefila/preflight/cli';

const code = await run(['check', '.', '--format', 'json'], {
  stdout,
  stderr,
  color: false,
  cwd: process.cwd(),
});
```

The same module exports the helpers the GitHub Action uses. `thresholdReached(report, failOn, failOnVerdict, failOnIncomplete)` returns why a check fails, or `null`. `analysisGaps(report)` lists what kept the analysis from covering the whole project, such as `max-files` or `unreadable`, and is empty for a complete analysis.
