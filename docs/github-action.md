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

`@v1` follows the latest 1.x release. To guarantee the exact code you reviewed, pin the full commit SHA of a release instead, for example `NijeFila/preflight@<commit-sha> # v1.0.0`.

## Inputs

| Input             | Default        | Meaning                                                                                                                      |
| ----------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `path`            | `.`            | Project folder or ZIP archive, relative to the workspace. Must stay inside it.                                               |
| `target`          |                | Built-in hosting category: `static`, `shared`, `php`, `node`, `python`, `container`, `managed` or `vps`.                     |
| `profile`         |                | Hosting profile JSON file, relative to the workspace. Use either `target` or `profile`.                                      |
| `app`             |                | Only this application, as a folder relative to `path`.                                                                       |
| `fail-on`         | `high`         | Fail when a finding has this severity or a higher one. `none` never fails on findings.                                       |
| `fail-on-verdict` | `incompatible` | Fail when compatibility is this bad or worse. `none` never fails on compatibility.                                           |
| `language`        | `en`           | `en` or `sr`.                                                                                                                |
| `annotations`     | `true`         | Add findings as annotations: `critical` and `high` as errors, `medium` as warnings, `low` and `info` as notices. At most 50. |
| `summary`         | `true`         | Write the report as Markdown to the job summary.                                                                             |
| `report-path`     |                | Write the full JSON report to this file inside the workspace, for example to upload it as an artifact.                       |

A `preflight.json` in the project folder is read as with the command line ([cli.md](cli.md#configuration-file)); inputs take precedence.

## Outputs

| Output                 | Value                                                                               |
| ---------------------- | ----------------------------------------------------------------------------------- |
| `passed`               | `true` or `false`.                                                                  |
| `highest-severity`     | `critical`, `high`, `medium`, `low`, `info` or `none`.                              |
| `findings`             | Number of findings.                                                                 |
| `verdict`              | Compatibility verdict for the first application, when `target` or `profile` is set. |
| `recommended-category` | Simplest built-in category that fits the first deployable application.              |
| `report-path`          | Absolute path of the JSON report, when `report-path` is set.                        |

## Exit status

The step fails when a threshold is reached (exit code 1), when an input is invalid (2) or when the project cannot be analyzed (3).

## Security notes

- Run it on `pull_request`, not `pull_request_target`. The action only reads files, so it needs nothing that `pull_request` does not provide, and `permissions: contents: read` is enough.
- Project files are never executed, imported or installed. `preflight.json` is read as JSON only, and paths in it cannot leave the project folder.
- Text from the project (file names, finding details) is escaped before it is written as a workflow command, so a crafted file name cannot start a new command.
- Detected secrets appear masked in annotations, the summary and the JSON report.
- The action runs on Node.js 24 from a single bundled file, `action/dist/index.js`, which is built from the sources in this repository. CI rebuilds it and fails when the committed file differs.
