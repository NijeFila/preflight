# @nijefila/preflight

Local, rule-based analysis of web projects: which frameworks a project uses, what it needs from hosting at build time and at request time, whether a hosting plan fits, and what to fix before deploying. It reads files only. It never installs dependencies, runs builds or executes project code, and it makes no network requests.

```sh
npm install @nijefila/preflight
```

```ts
import { analyze, BUILTIN_PROFILES } from '@nijefila/preflight';
import { openPath } from '@nijefila/preflight/node';

const source = await openPath('./my-site'); // a folder or a .zip file
const report = await analyze(source, { profile: BUILTIN_PROFILES.shared, locale: 'en' });
await source.close?.();
```

The package also contains the `preflight` command:

```sh
npx preflight check . --target static
```

Entry points: `@nijefila/preflight` (engine, no Node.js APIs), `@nijefila/preflight/node` (folders and ZIP files on disk), `@nijefila/preflight/browser` (picked files, Web Worker client) and `@nijefila/preflight/cli`. JSON Schemas for reports and hosting profiles are in `schemas/`.

Documentation: <https://github.com/NijeFila/preflight#readme>. License: Apache-2.0.
