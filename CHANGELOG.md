# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [semantic versioning](https://semver.org/).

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

[1.0.0]: https://github.com/NijeFila/preflight/releases/tag/v1.0.0
