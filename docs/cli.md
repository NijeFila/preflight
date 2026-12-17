# Command line

```
preflight <command> [path] [options]
```

`path` is a project folder or a `.zip` archive. It defaults to the current folder. The command line needs Node.js 22 or newer and makes no network requests.

## Commands

### `check`

Analyzes the project and prints a report.

```sh
preflight check                              # current folder, text output
preflight check site.zip --target static     # also check against static hosting
preflight check . --profile host.json --format json --output report.json
preflight check . --app apps/web --lang sr   # one app of a monorepo, Serbian messages
```

| Option                        | Meaning                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--target <category>`         | Check against a built-in hosting category: `static`, `shared`, `php`, `node`, `python`, `container`, `managed` or `vps`.                                                                                                                                                                                                                              |
| `--profile <file>`            | Check against a [hosting profile](hosting-profiles.md). Use either `--target` or `--profile`.                                                                                                                                                                                                                                                         |
| `--app <folder>`              | Limit the compatibility check to one application, given as its folder relative to the project (`.` is the top).                                                                                                                                                                                                                                       |
| `--format <format>`           | `text` (default), `json`, `markdown`, `html` or `sarif`. JSON follows the [report schema](report-schema.md); the HTML file is self-contained and loads nothing. SARIF 2.1.0 is for code scanning tools, with paths relative to the project folder.                                                                                                    |
| `--output <file>`             | Write the report to a file instead of standard output.                                                                                                                                                                                                                                                                                                |
| `--fail-on <severity>`        | Exit with 1 when a finding has this severity or a higher one: `critical`, `high` (default), `medium`, `low`, `info` or `none`.                                                                                                                                                                                                                        |
| `--fail-on-verdict <verdict>` | Exit with 1 when a compatibility result is this bad or worse: `incompatible` (default), `insufficient-information`, `compatible-with-changes` or `none`.                                                                                                                                                                                              |
| `--fail-on-incomplete`        | Exit with 1 when part of the project could not be analyzed: a file, size or depth limit was reached, a folder, file or archive entry could not be read, or a text file was too large to inspect fully. Use it when a check must not pass on a partial analysis; `--no-fail-on-incomplete` turns it off when `preflight.json` sets `failOnIncomplete`. |
| `--lang <en\|sr>`             | Language of all messages. Default `en`.                                                                                                                                                                                                                                                                                                               |
| `--verbose`                   | Show passing checks and more finding locations.                                                                                                                                                                                                                                                                                                       |
| `--no-color`                  | Plain text output. Color is also off when output is not a terminal or `NO_COLOR` is set.                                                                                                                                                                                                                                                              |
| `--max-files <n>`             | Stop listing after this many files (default 20,000). Dependency and cache folders do not count.                                                                                                                                                                                                                                                       |
| `--max-size <mb>`             | Leave out files once the total reaches this size in MB (default 300).                                                                                                                                                                                                                                                                                 |
| `--config <file>`             | Read options from this file instead of `preflight.json` in the project.                                                                                                                                                                                                                                                                               |

### `package`

Writes a deployment ZIP of a static build and a manifest next to it.

```sh
preflight package dist
preflight package . --output site.zip           # finds the build folder of the project
preflight package dist --include assets/app.js.map
```

The archive holds the files of the build folder. Environment files, credentials, version control data and files in which a secret was found are always left out. Source maps, logs, backups, database exports, earlier deployment packages, operating system and editor files are left out by default; `--include <path>` puts one back and can be repeated. The path can be relative to the build folder or to the project, and a path that matches nothing that can be put back is reported as a warning. `.htaccess`, `_redirects`, `_headers`, `.well-known/`, `CNAME` and `.nojekyll` are kept.

When the output is written inside the folder being packaged, as with `preflight package .` for a site without a build step, the archive and its manifest are left out of later packages.

Files are checked for credentials whatever their size; above the text limit they are read in parts, except images, fonts, archives and other formats that hold no text. The package is built from the files as they were checked: a file that changes in between is refused, and the package has to be made again.

The ZIP is deterministic: the same files give the same bytes and the same SHA-256, whatever the time or machine. The manifest (`<name>.manifest.json`) lists every file with its size and SHA-256, the excluded files with the reason, the archive hash and the warnings. It is written beside the archive, not into it, so it is not published with the site.

`package` refuses projects that need a server at request time, builds that do not exist yet (Preflight does not run builds) and analyses that hit a limit. It exits with 1 in those cases.

### `prompt`

Prints instructions for an AI coding assistant, based on the analysis.

```sh
preflight prompt . --template static-build
preflight prompt . --template fix-compatibility --target static --lang sr
preflight prompt . --template security-fixes --output fixes.md
```

Templates: `static-build`, `static-export`, `fix-compatibility`, `php-deploy`, `runtime-deploy`, `security-fixes` and `ci-workflow`. A template that does not fit the project stops with exit code 1 and an explanation; `fix-compatibility` needs `--target` or `--profile`. `--output <file>` writes the instructions to a file. Values taken from the project appear on one line inside code spans and are labelled as data, so text in the repository cannot pose as an instruction. Secret values never appear.

### `profiles`

```sh
preflight profiles                       # list the built-in categories
preflight profiles show php              # print one as JSON, a starting point for your own
preflight profiles validate host.json    # check a profile file; exit 1 with every problem listed
```

`--version` (`-v`) prints the version. It is not combined with a command, so `preflight check -v` is a usage error rather than a check that silently passes; use `--verbose` for more detail.

## Exit codes

| Code | Meaning                                                                                                                                                         |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0    | The analysis ran and no threshold was reached.                                                                                                                  |
| 1    | A threshold was reached (`check`), no package could be made (`package`), the template does not apply (`prompt`), or a profile is invalid (`profiles validate`). |
| 2    | Usage or configuration error: unknown option or value, missing or invalid profile or configuration file.                                                        |
| 3    | The project could not be analyzed (missing path, unreadable or unsafe archive), an output file could not be written, or an unexpected error occurred.           |

## Configuration file

`check`, `package` and `prompt` read `preflight.json` from the project folder when it exists. Command-line options take precedence.

```json
{
  "target": "static",
  "lang": "en",
  "failOn": "medium",
  "failOnVerdict": "compatible-with-changes",
  "failOnIncomplete": true,
  "app": "apps/web",
  "ignore": [{ "id": "seo.noindex", "path": "staging/" }, { "id": "exposure.source-map" }],
  "limits": { "maxFiles": 50000 }
}
```

| Key                                      | Meaning                                                                                                                                |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `target`, `profile`                      | Same as the options. `profile` is a path relative to the project and must stay inside it, also when symbolic links are followed.       |
| `app`, `lang`, `failOn`, `failOnVerdict` | Same as `--app`, `--lang`, `--fail-on` and `--fail-on-verdict`.                                                                        |
| `failOnIncomplete`                       | `true` or `false`; `true` is the same as `--fail-on-incomplete`.                                                                       |
| `ignore`                                 | Findings to drop: a rule `id` from [rules.md](rules.md), optionally scoped to a file or directory with `path`.                         |
| `limits`                                 | Any of `maxArchiveBytes`, `maxTotalBytes`, `maxFiles`, `maxTextFileBytes`, `maxDepth`, `maxCompressionRatio` (positive whole numbers). |

The file is read as JSON. It is never executed, and nothing else from the project is used to configure Preflight.

A path-scoped ignore drops a grouped finding only when every occurrence is recorded and every location matches an ignore for that rule. Directory paths match their contents, so `staging`, `staging/` or `./staging` matches `staging/index.html`, but not `staging-copy/index.html`. Findings with occurrences beyond the recorded locations are retained; omit `path` to ignore the rule everywhere.
