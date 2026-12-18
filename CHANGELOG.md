# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [semantic versioning](https://semver.org/).

## [Unreleased]

### Changed

- The package is on npm as `@nijefila/preflight`. A release tag publishes it from GitHub Actions with npm provenance (`.github/workflows/npm-publish.yml`); no npm token is stored.

## [1.2.0] - 2026-12-18

### Added

- `check --fail-on-incomplete`, `failOnIncomplete` in `preflight.json` and the action's `fail-on-incomplete` input fail a run when part of the project could not be analyzed: a file, size or depth limit was reached, a folder, file or archive entry could not be read, or a text file was too large to inspect fully. `--no-fail-on-incomplete` overrides `preflight.json`. Nothing changes without them.
- The action's `complete` output says whether the whole project was analyzed.
- API: `planPackage` sets `sha256` on each planned file it read; `@nijefila/preflight/cli` exports `analysisGaps()` and `leastCompatible()`, and `thresholdReached()` takes `failOnIncomplete` as a fourth argument.

### Changed

- Files larger than the text limit are scanned for credentials in parts instead of being skipped, in the analysis and in deployment packages, unless their format holds no text (images, fonts, archives and the like). Large binary files are no longer counted as text files that were not inspected, and the package warning about files too large to check is gone, since they are checked.
- `buildPackage` refuses a file whose content changed after `planPackage` checked it, not only one whose size changed.
- The action's `verdict` output is the verdict of the application that fits the hosting least, not of the first application. `recommended-category` still describes the first deployable application.
- A compatible verdict says how many points are left to confirm with the provider.
- The credential scan keeps one file's text in memory at a time instead of every file's until the analysis ends, and each file is read once.

### Fixed

- SQLite databases are no longer checked like database servers: a profile without a `databases` section no longer makes an SQLite application "insufficient information", and one that forbids writing files no longer reports a missing SQLite service. The writable storage check covers what SQLite needs.
- A build on the hosting's build servers is checked against the project's runtime version. When no offered version matches, the check asks for the build to run locally or in CI, instead of saying that it can run during deployment.

## [1.1.0] - 2026-12-15

### Added

- SARIF 2.1.0 output for code scanning: `check --format sarif`, the action's `sarif-path` input and output, and `renderSarif()` in the engine.
- Detection of React Router (framework mode), Remix, Docusaurus, VitePress and Ruby on Rails, with their build output, server needs and services. Rails projects also get their background job gems, Action Cable, Active Storage and `.ruby-version` read.
- `prompt --output <file>`.
- Deployment packages warn about files left out because of a possible credential and about text files too large to check, and leave out earlier packages saved into the folder.
- `planPackage()` accepts `exclude` and lists `include` paths that matched nothing in `plan.unmatched`.
- A folder that cannot be opened is reported as a limitation (`unreadable-directory`) and the analysis continues.

### Changed

- The action's `fail-on`, `fail-on-verdict` and `language` inputs no longer have defaults of their own, so `preflight.json` can set them; without either, the defaults stay `high`, `incompatible` and `en`.
- Action annotations are capped at 10 per level, the limit GitHub shows for a step, and the reason the step fails comes first.
- `-v` and `--version` work only without a command, so `preflight check -v` is a usage error instead of a check that passes without running.
- `prompt` exits with 1 and an explanation when the template does not apply to the project.
- A missing `--config` or `--profile` file exits with 2; an output file that cannot be written exits with 3 and a short message.
- Google API keys, as used for Maps and Firebase in web pages, are reported as browser keys to restrict (`secret.browser-key`) rather than as leaked secrets.
- Files with only a heuristic secret match can be put back into a package with `include`; confirmed credentials still cannot. A package whose `index.html` would be left out is refused.
- `.envrc`, `.dev.vars`, `.git-credentials`, `.pgpass`, `.my.cnf`, `.aws/`, `.ssh/`, `.gnupg/` and PKCS #12 bundles are always left out of packages.
- The GitHub Pages deployment runs for release tags only, not when the `v1` tag moves.
- API: `openDirectory().read()` refuses paths that were not listed first; `normalizeEntryPath` reports names with control characters as `control-character`; `loadConfig` reports a missing explicit file as `options-invalid`; `PackagePlan` has an optional `unmatched` and `ExclusionReason` a `deployment-package` value; the `@nijefila/preflight/cli` helpers add `confineToProject` and `optionPath`.
- The action's `path` input must stay inside the workspace also through symbolic links, and `report-path` and `sarif-path` cannot be written through a link whose target does not exist yet.
- `prompt --template fix-compatibility` without `--target` or `--profile` is a usage error (2).

### Fixed

- Detection: applications next to a nested folder (such as Firebase functions) are no longer treated as a monorepo or given a sibling's lockfile and Node.js version; pnpm workspaces without a top `package.json` are recognized; workspace members use the workspace's `engines.node`; `.devcontainer` and `.github` are not applications.
- Frameworks: Vite projects without a UI framework are built; Nuxt `routeRules` with `ssr: false` and `-static` presets are read correctly; Angular with server-side rendering is not reported as Express, library projects are skipped and `outputPath.browser` is honoured; server frameworks used only in development or in test and mock folders do not make an app a server; SvelteKit `adapter-node` `out` is read; an explicit hash router wins over `useLocation`.
- Next.js: route handlers exported as `export { handler as POST }` or `export const { GET, POST } = handlers`, GET handlers that read the request under another name, and Server Actions outside `app/` are found.
- PHP code in `public/` is read; Flask and FastAPI start commands use the app variable, an app factory or `wsgi.py`/`asgi.py`; `install_requires` with extras, TOML multi-line strings, Cargo dotted keys and Compose images such as `bitnami/postgresql` or pinned digests are read.
- Secret scanning: fewer false alarms (PEM headers without a key, AWS's documented example key, translations and validation rules taken for passwords, files mistaken for minified bundles) and fewer misses (names such as `JWT_SECRET` and `adminPassword`, connection strings with an empty user or a driver suffix, UTF-16 files). Files with many matches are scanned in milliseconds instead of minutes.
- Built pages: no broken-reference reports for references into skipped folders or with a project site's base path; `srcset` is read as browsers read it; query strings are not shown; SVG titles do not count as the page title; error pages may be `noindex`.
- Compatibility: a hosting profile without long-running processes makes a server application incompatible; an unknown runtime, an unstated `buildOnServer` or an unlisted external database no longer give wrong verdicts; `>3.8` ranges for Python and Composer include the 3.8 line.
- Profiles: keys named like object built-ins are reported as unknown, text limits count characters as the schema does, and the schema allows `x-` keys in nested objects.
- Advisor: answers are pruned in question order, unanswered questions count as "I don't know", and an unknown back end gives a tentative recommendation.
- AI instructions quote every project value and use the prompt's language throughout; Markdown reports keep project text from adding headings or splitting tables.
- Messages: `#` in argument values, Serbian totals for 21, 31, … files, and singular forms for one item.
- Archives: an archive whose end record hides entries is refused, `./C:/` paths are refused, entries with control characters are skipped and reported, and Unicode-equivalent names count as colliding. Deployment ZIPs are written only with names the reader accepts.
- Folders: only listed files can be read, names with control characters are skipped, and an archive given as a symbolic link opens.
- Command line: `--app`, `--include` and ignore paths accept `.`, `./` and trailing slashes; the reason a package is refused is shown in the chosen language; the profile in `preflight.json` cannot reach outside the project through symbolic links.
- Action: annotations for ZIP inputs no longer point at files that are not in the repository, errors name the input that is wrong, `report-path` cannot be written through a link that leaves the workspace, and failures other than invalid inputs exit with 3.
- Web app: a package built while another analysis started contains the files of the project it was made for; dropped folders skip the same folders as the analysis and stop at the file limit.
- Reports show the build command alone for builds without an output folder.
- Scanning stays fast on crafted files: private key headers followed by name-value pairs, unclosed tags, comments, titles and `url(` in pages and stylesheets, repeated connection string prefixes, Next.js export lists, YAML and `go.mod` files could take minutes or never finish.
- Private keys built from concatenated string literals are found; route paths and form field names such as `forgotPassword: '/forgot-password'` are not taken for passwords; Gemini API keys are reported as secrets.
- Angular with `outputMode: 'static'` or `ssr: false` is static even when `@angular/ssr` is installed; FastAPI app factories start with `uvicorn --factory`; a workspace member's own `.nvmrc` wins over the workspace's `engines.node`; a top folder that only runs nested client and server apps shares its lockfile and Node.js version with them; a history router next to a hash router still needs a fallback; comments in `install_requires` no longer hide the list.
- A missing folder counts as a site's base path only when at least two files are reached through it, so a single reference into a missing folder is reported again.
- An archive whose central directory does not end at the end record is refused, so extractors cannot see different entries than the analysis.
- SARIF paths are percent-encoded; Markdown list items that start with `#`, `-`, `+` or a number stay plain text; Serbian keeps the count for 21, 31, … PHP extensions; dropped folders past the depth limit are reported; the action says when `lang` in `preflight.json` is invalid.

## [1.0.2] - 2026-12-05

### Fixed

- Use plural forms for file counts in the compatibility messages (Serbian and English).
- Describe omitted runtime `versions` in hosting profiles as "not stated", which is how the evaluator treats them (a version constraint is reported as something to verify).

## [1.0.1] - 2026-12-04

### Changed

- Keep analysis phases visible for small projects, with completion feedback and immediate cancellation. The analysis engine runs at full speed.
- Render deployment file lists when opened to reduce work for large projects.

### Fixed

- Exclude detected credentials from deployment packages independently of shortened or ignored report findings.
- Honor Python and Composer runtime version exclusions and keep unrelated findings visible when applying scoped ignores.
- Analyze prototype-named folders and valid filenames beginning with `..`; check browser file sizes before reading changed files.
- Apply explicit CLI and Action hosting options over configured defaults and reject invalid configuration types.
- Clean up worker requests and abort listeners, and preserve phase changes and final scan counts.
- Include the selected hosting check in saved reports, match manifest archive names to downloads, and update cached manifests when the language changes.
- Include license notices in distributed artifacts, fix browser test setup, and retain CI failure traces.

## [1.0.0] - 2026-12-04

First public release.

### Added

- Analysis engine (`@nijefila/preflight`): application discovery in single projects and monorepos, detection of about 40 frameworks and tools with evidence and confidence, build and request-time runtime analysis, hosting requirements with certainty, readiness findings with masked secrets, and English and Serbian messages.
- Hosting compatibility against eight built-in categories and custom hosting profiles, with a versioned profile schema.
- Hosting advisor questionnaire for people without a project.
- Instructions for AI coding assistants from seven templates, in English and Serbian.
- Deterministic deployment packages for static sites, with a SHA-256 manifest.
- Versioned report schema, Markdown and self-contained HTML reports.
- Node.js adapter for folders and ZIP archives, with bounded and safe archive reading.
- Browser adapter with a Web Worker client, cancellation and progress.
- Command line: `check`, `package`, `prompt` and `profiles`.
- GitHub Action with annotations, job summary and outputs.
- Web app with folder, ZIP and build-folder input.

[Unreleased]: https://github.com/NijeFila/preflight/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/NijeFila/preflight/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/NijeFila/preflight/compare/v1.0.2...v1.1.0
[1.0.2]: https://github.com/NijeFila/preflight/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/NijeFila/preflight/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/NijeFila/preflight/releases/tag/v1.0.0
