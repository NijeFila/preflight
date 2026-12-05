# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [semantic versioning](https://semver.org/).

## [Unreleased]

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

[Unreleased]: https://github.com/NijeFila/preflight/compare/v1.0.2...HEAD
[1.0.2]: https://github.com/NijeFila/preflight/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/NijeFila/preflight/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/NijeFila/preflight/releases/tag/v1.0.0
