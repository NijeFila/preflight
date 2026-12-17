# GitHub Action

The action runs the same analysis as the command line on the runner. It reads files from the checked-out workspace, needs no token or secret, and sends nothing to any service.

```yaml
name: Preflight
on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  preflight:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - uses: NijeFila/preflight@v1
        with:
          path: .
          target: static
          fail-on: high
```

`@v1` follows the latest 1.x release. To guarantee the exact code you reviewed, pin the full commit SHA of a release instead, for example `NijeFila/preflight@<commit-sha> # v1.1.0`.

## Inputs

| Input                | Default        | Meaning                                                                                                                                                                                             |
| -------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `path`               | `.`            | Project folder or ZIP archive, relative to the workspace. Must stay inside it.                                                                                                                      |
| `target`             |                | Built-in hosting category: `static`, `shared`, `php`, `node`, `python`, `container`, `managed` or `vps`.                                                                                            |
| `profile`            |                | Hosting profile JSON file, relative to the workspace. Use either `target` or `profile`.                                                                                                             |
| `app`                |                | Only this application, as a folder relative to `path`.                                                                                                                                              |
| `fail-on`            | `high`         | Fail when a finding has this severity or a higher one. `none` never fails on findings.                                                                                                              |
| `fail-on-verdict`    | `incompatible` | Fail when compatibility is this bad or worse. `none` never fails on compatibility.                                                                                                                  |
| `fail-on-incomplete` | `false`        | Fail when part of the project could not be analyzed: a file, size or depth limit was reached, a folder, file or archive entry could not be read, or a text file was too large to inspect fully.     |
| `language`           | `en`           | `en` or `sr`.                                                                                                                                                                                       |
| `annotations`        | `true`         | Add findings as annotations: `critical` and `high` as errors, `medium` as warnings, `low` and `info` as notices. At most 10 of each, the limit GitHub shows for a step; the most severe come first. |
| `summary`            | `true`         | Write the report as Markdown to the job summary.                                                                                                                                                    |
| `report-path`        |                | Write the full JSON report to this file inside the workspace, for example to upload it as an artifact.                                                                                              |
| `sarif-path`         |                | Write the findings as SARIF to this file inside the workspace, with paths relative to the repository, for [code scanning](#code-scanning).                                                          |

A `preflight.json` in the project folder is read as with the command line ([cli.md](cli.md#configuration-file)); inputs take precedence. The defaults of `fail-on`, `fail-on-verdict`, `fail-on-incomplete` and `language` apply only when neither the workflow nor `preflight.json` sets them.

When `path` is a ZIP archive, annotations are not attached to files, which are not in the repository; the path inside the archive is shown in the title.

## Outputs

| Output                 | Value                                                                                                                                     |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `passed`               | `true` or `false`.                                                                                                                        |
| `complete`             | `true` when the whole project was analyzed, `false` when something was left out (see `fail-on-incomplete`).                               |
| `highest-severity`     | `critical`, `high`, `medium`, `low`, `info` or `none`.                                                                                    |
| `findings`             | Number of findings.                                                                                                                       |
| `verdict`              | Compatibility verdict of the application that fits least, when `target` or `profile` is set. With `app`, the verdict of that application. |
| `recommended-category` | Simplest built-in category that fits the first deployable application.                                                                    |
| `report-path`          | Absolute path of the JSON report, when `report-path` is set.                                                                              |
| `sarif-path`           | Absolute path of the SARIF file, when `sarif-path` is set.                                                                                |

## Code scanning

With `sarif-path`, findings can also be shown as code scanning alerts in the repository's Security tab and on pull requests. Uploading needs the `security-events: write` permission, and the upload step should run even when Preflight fails the job:

```yaml
permissions:
  contents: read
  security-events: write

steps:
  - uses: actions/checkout@v7
    with:
      persist-credentials: false
  - uses: NijeFila/preflight@v1
    with:
      sarif-path: preflight.sarif
  - uses: github/codeql-action/upload-sarif@v4
    if: ${{ !cancelled() }}
    with:
      sarif_file: preflight.sarif
      category: preflight
```

## Exit status

The step fails when a threshold is reached (exit code 1), when an input or `preflight.json` is invalid (2), or when the project cannot be analyzed or the report cannot be written (3). The reason is the first annotation of the step.

## Security notes

- Run it on `pull_request`, not `pull_request_target`. The action only reads files, so it needs nothing that `pull_request` does not provide, and `permissions: contents: read` is enough.
- Project files are never executed, imported or installed. `preflight.json` is read as JSON only, and paths in it cannot leave the project folder. `profile`, `report-path` and `sarif-path` cannot leave the workspace, also through symbolic links.
- Text from the project (file names, finding details) is escaped before it is written as a workflow command, so a crafted file name cannot start a new command.
- Detected secrets appear masked in annotations, the summary and the JSON report.
- The action runs on Node.js 24 from a single bundled file, `action/dist/index.js`, which is built from the sources in this repository. CI rebuilds it and fails when the committed file differs.
