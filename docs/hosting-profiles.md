# Hosting profiles

A hosting profile is a JSON description of what a hosting plan offers. Preflight compares the requirements it found in a project with a profile and reports, for each requirement, whether the plan meets it.

The built-in categories are `static`, `shared`, `php`, `node`, `python`, `container`, `managed` and `vps`. They describe what is typical for each kind of hosting and deliberately name no versions, prices or limits. `preflight profiles show <id>` prints one.

Custom profiles describe one specific plan, with its versions, extensions and limits. You write them, or a hosting provider publishes them for its plans. They follow [`hosting-profile.v1.json`](../packages/preflight/schemas/hosting-profile.v1.json).

## A missing section means "not stated"

Every section except `schemaVersion`, `id` and `name` is optional. When a profile does not mention something, Preflight reports the matching check as unknown and does not assume the plan lacks it. A profile that says only `"runtimes": { "php": { "supported": true, "versions": ["8.3"] } }` is valid; most checks against it will be unknown, and the result will say so.

## Example

```json
{
  "$schema": "https://raw.githubusercontent.com/NijeFila/preflight/v1/packages/preflight/schemas/hosting-profile.v1.json",
  "schemaVersion": 1,
  "id": "example-shared-php",
  "name": "Example shared PHP hosting",
  "category": "shared",
  "static": { "supported": true, "spaFallback": "htaccess" },
  "runtimes": {
    "php": {
      "supported": true,
      "versions": ["8.2", "8.3", "8.4"],
      "extensions": ["ctype", "curl", "mbstring", "pdo_mysql"]
    },
    "node": { "supported": false }
  },
  "processes": {
    "persistent": false,
    "websockets": false,
    "backgroundWorkers": false,
    "scheduledTasks": true
  },
  "containers": { "supported": false },
  "databases": { "engines": [{ "engine": "mysql", "versions": ["8.0"] }], "external": true },
  "access": { "ssh": true, "htaccess": true, "serverConfig": false },
  "deployment": { "methods": ["upload", "sftp", "zip"], "buildOnServer": false },
  "storage": { "diskMB": 10240, "maxFiles": 250000, "writable": true },
  "email": { "included": true }
}
```

More in [`examples/profiles`](../examples/profiles). Validate a file with `preflight profiles validate my-plan.json` or with `validateProfile()` from the library.

## Fields

| Field                                                         | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schemaVersion`                                               | Always `1` for this format.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `id`                                                          | Lowercase letters, digits, `.`, `_` and `-`, at most 64 characters. Shown in reports.                                                                                                                                                                                                                                                                                                                                                                                     |
| `name`, `description`                                         | Shown to people.                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `category`                                                    | One of the built-in categories, when the plan belongs to one.                                                                                                                                                                                                                                                                                                                                                                                                             |
| `static.supported`                                            | Plain files can be served.                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `static.spaFallback`                                          | How unknown paths can be answered with `index.html` for apps that route in the browser: `automatic` (always), `configurable` (a setting), `htaccess` (with an `.htaccess` rule the project provides) or `unsupported`.                                                                                                                                                                                                                                                    |
| `runtimes.<name>.supported`                                   | For `node`, `php`, `python`, `go`, `rust` and `ruby`.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `runtimes.<name>.versions`                                    | Version lines offered, such as `["8.2", "8.3"]` or `["20", "22"]`. Omit when the versions are not stated; a project's version constraint is then reported as something to verify. A host where any version can be installed (for example a VPS) should list the lines it supports. With `deployment.buildOnServer`, the build is checked against these versions too; when none fits, the result is compatible with changes: build locally or in CI and upload the output. |
| `runtimes.php.extensions`                                     | PHP extensions available. When present, the list is taken as complete.                                                                                                                                                                                                                                                                                                                                                                                                    |
| `processes.persistent`                                        | Long-running server processes are allowed (Node, Python, Go and similar servers).                                                                                                                                                                                                                                                                                                                                                                                         |
| `processes.websockets`, `backgroundWorkers`, `scheduledTasks` | WebSocket connections, queue workers and cron-style jobs.                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `containers.supported`, `containers.compose`                  | Container images can be run; Compose files are accepted.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `databases.engines`                                           | Databases included with the plan: `mysql`, `mariadb`, `postgresql`, `sqlite`, `mongodb`, `redis` or `sqlserver`, optionally with versions. MySQL and MariaDB count as interchangeable.                                                                                                                                                                                                                                                                                    |
| `databases.external`                                          | Databases hosted elsewhere can be used.                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `access`                                                      | `ssh`, `root`, `htaccess` (per-folder Apache rules) and `serverConfig` (rules in the web server configuration).                                                                                                                                                                                                                                                                                                                                                           |
| `deployment.methods`                                          | `upload`, `ftp`, `sftp`, `ssh`, `git`, `zip`, `container-image` or `api`.                                                                                                                                                                                                                                                                                                                                                                                                 |
| `deployment.buildOnServer`                                    | The platform runs the build itself.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `storage.diskMB`, `maxFiles`, `maxFileMB`, `writable`         | Space, file count, largest file, and whether the application may write files, which an SQLite database needs.                                                                                                                                                                                                                                                                                                                                                             |
| `resources.memoryMB`, `resources.cpus`                        | Informational; Preflight does not estimate memory or CPU needs.                                                                                                                                                                                                                                                                                                                                                                                                           |
| `domains.max`, `email.included`, `notes`                      | Informational.                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `x-…`                                                         | Any key starting with `x-` is yours, for example an internal plan code. Preflight ignores it. Other unknown keys are errors, so typos are caught.                                                                                                                                                                                                                                                                                                                         |

## How a result is decided

Each requirement gets one check with a status:

| Status          | Meaning                                                                                                                                                                                                                     |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| met             | The profile states what the requirement needs.                                                                                                                                                                              |
| unmet           | The profile states the opposite, for example `"persistent": false` for a Node server.                                                                                                                                       |
| change required | The plan can work after a change to the project, its configuration or how it is deployed, such as an `.htaccess` fallback rule, a Dockerfile or building before the upload. The check lists the change.                     |
| verify          | Probably fine, but the profile does not say enough to be sure, for example a PHP version when no version list is given. Ask the provider. Does not lower the verdict; a compatible verdict says how many points to confirm. |
| unknown         | The profile does not mention it.                                                                                                                                                                                            |

The verdict is the worst of these, in this order:

1. **Incompatible**: at least one requirement is unmet, and the analysis is at least fairly sure the project needs it.
2. **Insufficient information**: something that matters is unknown, the project was not recognized well enough, or an unmet requirement is only a possibility.
3. **Compatible with changes**: everything is met once the listed changes are made.
4. **Compatible**: everything checked is met.

Requirements carry a certainty: confirmed (seen directly), likely (follows from conventions) or possible (only hinted at). A possible requirement can lower a result to insufficient information but never makes a project incompatible on its own.

The recommendation in a report is the first built-in category, in the order static, shared, php, node, python, container, managed, vps, that is compatible. When none is, it is the first one that is compatible with changes, and when none is either, the report says that no category fits. The order runs roughly from the simplest hosting to the most work to run. Up to three other fitting categories are listed as alternatives.

## Writing a profile for a plan you sell

- State what you know and leave out what you do not. An empty or guessed field produces a wrong answer; a missing one produces an honest "unknown".
- Give version lines, not exact patch versions: `"8.3"`, not `"8.3.14"`.
- List PHP extensions only when the list is complete. A partial list makes Preflight report missing extensions that you actually have.
- Re-validate after every change: `preflight profiles validate plan.json`.
- Keep prices and marketing text out of the profile. They are not part of the format, and other tools may display profiles as they are.
