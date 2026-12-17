# Architecture

Preflight is a static analyzer. Everything it reports comes from reading files and matching them against fixed rules. It never installs dependencies, never runs a build, never imports or evaluates a configuration file and never makes a network request.

## Layout

```
packages/preflight      the engine and its adapters (published as @nijefila/preflight)
  src/source            the ProjectSource interface, path normalization, in-memory and tree sources
  src/archive           bounded ZIP reader, deterministic ZIP writer, CRC-32
  src/inventory         the file walk and the inventory it produces
  src/manifests         readers for package.json, composer.json, pyproject.toml, go.mod, Cargo.toml, Gemfile, Dockerfile, compose files, .env files
  src/detect            application roots, framework rules and detection
  src/runtime           per-framework inspectors: build, server, routing, services, versions, requirements
  src/compat            hosting profiles, built-in categories, version ranges, the evaluator
  src/findings          finding rules, secret patterns, HTML and CSS checks
  src/advisor           the hosting questionnaire
  src/prompts           AI assistant instructions
  src/package           deployment package planning and building
  src/report            report types, localization, Markdown and HTML rendering
  src/i18n              message catalogs (English and Serbian) and the message formatter
  src/node              folder and ZIP sources for Node.js
  src/browser           sources for picked and dropped files, the Web Worker protocol
  src/cli               the command line
apps/web                the web app (Preact, Vite), served as static files
action                  the GitHub Action, bundled into action/dist/index.js
fixtures                small synthetic projects used by the tests
```

## How an analysis runs

1. **Inventory.** `walkSource` lists the source breadth-first. Dependency folders (`node_modules`, `vendor`), version control data, build caches, virtual environments and archive metadata are recorded as skipped and not entered. The walk stops at the file, size and depth limits and records what it left out. Nothing is read yet.
2. **Application roots.** Folders with a manifest (`package.json`, `composer.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `Gemfile`, `Dockerfile`) or with pages (`index.html`, `index.php`) are candidate roots. Workspace definitions mark monorepos. A single wrapping folder, common in ZIP files, is looked through.
3. **Detection.** For each root, every framework rule is evaluated. A rule is a list of signals (a dependency, a file, a folder, a package script, a pattern in a known file, a pattern in source code), each strong or supporting. The matches give a confidence, and the evidence is kept. Rules can supersede others (Next.js supersedes React), and conflicting frameworks of the same role become an ambiguity instead of a guess.
4. **Inspection.** The primary framework's inspector reads its configuration as text and works out the build command, output folder, what runs at request time, routing, services, environment variable names, background work and runtime versions. Configuration files are matched with patterns; they are never executed, so values computed at run time stay unknown and are reported as such.
5. **Requirements.** The inspection becomes a list of hosting requirements, each with a certainty and, where possible, alternatives that would remove it (a static export instead of a Node server).
6. **Findings.** The finding rules scan file contents within the text size limit: secret patterns, exposed files, debug settings, references in built HTML and CSS, routing and SEO checks. Secret matches are reduced to a masked prefix before they are stored.
7. **Compatibility.** When a profile is given, each requirement is checked against it. The built-in categories are always checked to make the recommendation.
8. **Report.** Every statement is an explanation with a code, parameters and a message in the requested language.

`analyze` checks the abort signal between steps and inside long loops, and reports progress.

## Safety limits

Project files are untrusted input. The engine treats them that way:

- **No execution.** No `eval`, no dynamic `import` of project files, no child processes, no network.
- **Bounded reading.** File count, total size, depth and per-file text size are limited. Files above the text limit are listed but not inspected, except by the credential scan, which reads files of any size in parts, one file at a time, unless their format holds no text, such as images, fonts and archives. Binary files are detected and not scanned.
- **ZIP archives.** The central directory is validated before anything is read. Archives above the size limit, with more than ten entries per allowed file, with entries that would leave the archive folder (`../`, absolute paths, drive letters), with duplicate names after normalization or with overlapping data are refused. Symbolic links, encrypted entries, unknown compression methods and names with control characters are listed as issues and never read. The central directory is read to its end, and an archive whose end record counts a different number of entries is refused, so no entry can be hidden from the analysis. Entries are inflated in small slices and stopped as soon as they exceed their declared size; entries with an extreme compression ratio are not read at all. CRC-32 is verified. ZIP64 and both UTF-8 and CP437 file names are supported.
- **Folders.** Symbolic links are not followed. Files are opened with `O_NOFOLLOW` where the platform has it, only files that were listed can be read, and reads are bounded by the size seen in the listing. A folder that cannot be opened is left out and reported, and the analysis continues with the rest.
- **Output.** Secret values never enter the report. Project text that ends up in workflow commands, HTML or AI instructions is escaped or quoted for that destination.

## Determinism

The same files produce the same report (apart from the timestamp) and the same deployment ZIP, byte for byte: entries are sorted, timestamps are fixed to 1980-01-01, and already-compressed formats are stored rather than compressed again.

## Languages

Messages live in `src/i18n/en.ts` (the source catalog) and `src/i18n/sr.ts`, which TypeScript requires to have exactly the same keys. The formatter supports a small part of ICU MessageFormat: arguments, `plural` (with Serbian one/few/other forms from `Intl.PluralRules`), `select`, a `size` type for byte counts and a `ref` type that inserts another message. Tests check that both catalogs use the same arguments and that every message renders.

## Browser

The web app runs the engine in a dedicated worker. Files are read from the `File` objects the person picked, on demand; ZIP files are read in slices with `Blob.slice`. The worker always posts phase changes and throttles updates within a phase. The interface keeps each reported phase visible for at least 240 ms, so small projects have readable feedback; the engine continues at full speed. Cancelling stops both queued interface updates and the worker. The worker keeps the last project in memory for packaging. Package planning scans output files for credentials independently of the displayed report. The app is served as static files with a content security policy that allows no network connections.

## Command line and GitHub Action

Both use the Node.js adapter and share the configuration, threshold and ignore handling in `src/cli/run.ts`. The action is bundled with esbuild into one file so the runner needs no install step; CI rebuilds it and fails when the committed bundle differs from the sources.
