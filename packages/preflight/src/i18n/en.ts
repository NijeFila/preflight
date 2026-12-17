import { enAdvisor } from './en-advisor.js';
import { enPrompts } from './en-prompts.js';

/**
 * English messages: the source catalog. Every other catalog must provide the same keys, which
 * the `Catalog` type enforces. Syntax: `{name}`, `{n, plural, ...}`, `{x, select, ...}`,
 * `{bytes, size}` and `{id, ref, prefix}` (see format.ts).
 */
const core = {
  'runtime.node': 'Node.js',
  'runtime.php': 'PHP',
  'runtime.python': 'Python',
  'runtime.go': 'Go',
  'runtime.rust': 'Rust',
  'runtime.ruby': 'Ruby',
  'runtime.hugo': 'Hugo',
  'engine.mysql': 'MySQL',
  'engine.mariadb': 'MariaDB',
  'engine.postgresql': 'PostgreSQL',
  'engine.sqlite': 'SQLite',
  'engine.mongodb': 'MongoDB',
  'engine.redis': 'Redis',
  'engine.sqlserver': 'SQL Server',
  'provider.vercel': 'Vercel',
  'provider.netlify': 'Netlify',
  'provider.cloudflare': 'Cloudflare',
  'provider.firebase': 'Firebase',
  'provider.fly': 'Fly.io',
  'provider.render': 'Render',
  'provider.railway': 'Railway',
  'provider.heroku': 'Heroku-style platforms (Procfile)',
  'provider.google-app-engine': 'Google App Engine',
  'provider.aws-amplify': 'AWS Amplify',
  'provider.serverless-framework': 'the Serverless Framework',
  'provider.github-pages': 'GitHub Pages',

  'category.static': 'Static hosting',
  'category.shared': 'Traditional shared hosting',
  'category.php': 'PHP application hosting',
  'category.node': 'Node.js application hosting',
  'category.python': 'Python application hosting',
  'category.container': 'Container hosting',
  'category.managed': 'Managed server',
  'category.vps': 'Unmanaged VPS',
  'category.static.description':
    'Serves ready-made HTML, CSS, JavaScript and images. Nothing runs on the server, so it is fast, cheap and needs no maintenance.',
  'category.shared.description':
    'A hosting account with a control panel: PHP, MySQL databases, e-mail and several websites. Suits WordPress and most small sites.',
  'category.php.description':
    'Hosting tuned for PHP applications such as Laravel and Symfony, with SSH, Composer, Git deployment, scheduled tasks and queue workers.',
  'category.node.description':
    'Runs a Node.js server continuously, for apps built with Express, Next.js, Nuxt, NestJS and similar.',
  'category.python.description':
    'Runs a Python web application (Django, Flask, FastAPI) continuously.',
  'category.container.description':
    'Runs your application from a container image, whatever language it is written in.',
  'category.managed.description':
    'A server of your own that the provider installs, secures, updates and backs up. For larger sites when you do not want to administer a server.',
  'category.vps.description':
    'A virtual server with full control. Anything can run on it, but you install, secure and maintain everything yourself.',

  'detect.ambiguous':
    'Conflicting evidence for the {role, select, frontend {front-end framework} backend {back-end framework} meta-framework {full-stack framework} static-site-generator {site generator} build-tool {build tool} cms {content management system} other {framework}}: {candidates}. Preflight cannot tell which one the project uses.',

  'next.server.export':
    "Static export is configured (output: 'export'): `next build` writes plain files and no server runs in production.",
  'next.server.standalone':
    "The project is configured for a standalone Node.js server (output: 'standalone').",
  'next.server.features':
    '{count, plural, one {One feature runs} other {# features run}} on the server at request time, so the site needs a running Node.js server.',
  'next.server.default':
    'Without static export, Next.js is deployed with `next start`, which is a Node.js server. No request-time features were found, so a static export may be possible.',
  'next.blocker.api-route': 'API route {path} runs on the server for every request.',
  'next.blocker.route-handler': 'Route handler {path} handles {detail} requests at request time.',
  'next.blocker.server-action': 'Server Actions in {path} run on the server when they are called.',
  'next.blocker.middleware': 'Middleware {path} runs on the server before requests.',
  'next.blocker.server-rendered-page':
    '{path} is rendered on the server for each request (request-time APIs, getServerSideProps or i18n routing).',
  'next.blocker.server-function': 'A custom server is started from package.json ({detail}).',
  'next.blocker.incremental-regeneration':
    '{path} uses revalidation (ISR), which needs a server to regenerate pages.',
  'next.change.enable-export':
    "Set `output: 'export'` in next.config so the build produces static files.",
  'next.change.images-unoptimized':
    'The project uses next/image. Set `images.unoptimized` to `true` or use a custom image loader, because a static export has no image optimization server.',
  'next.change.generate-static-params':
    'Add generateStaticParams to the dynamic route {path} so all its pages are generated at build time.',
  'next.change.config-routing':
    '`{feature}` in next.config does not apply to a static export; recreate these rules in the hosting configuration.',
  'next.change.output-computed':
    'The `output` setting in next.config is computed when the build runs; check which value production uses.',

  'nuxt.server.generate':
    'The site is generated ahead of time (`nuxt generate`, SPA mode or a static preset); no server runs in production.',
  'nuxt.server.routes':
    '{count, plural, one {One server route} other {# server routes}} in server/ need the Nuxt server at request time.',
  'nuxt.server.default':
    '`nuxt build` produces a Node.js server. No server routes were found, so `nuxt generate` may produce a static site instead.',
  'nuxt.blocker.server-route': 'Server route {path} runs on the server.',
  'nuxt.change.generate': 'Build with `nuxt generate` to produce static files.',

  'spa.server.none':
    'The build produces static files (HTML, JavaScript, CSS); no server-side code runs in production.',
  'angular.server.ssr': 'Server-side rendering is enabled, so the app runs as a Node.js server.',
  'angular.change.static-output':
    'Disable server-side rendering or use the static output mode to deploy static files.',
  'sveltekit.server.static':
    'adapter-static is configured; the site is prerendered to static files.',
  'sveltekit.server.node': 'adapter-node is configured; the app runs as a Node.js server.',
  'sveltekit.server.adapter':
    'The configured adapter is adapter-{adapter}, which targets a specific platform.',
  'sveltekit.change.adapter':
    'adapter-{adapter} targets one platform; use adapter-node or adapter-static for other hosting.',
  'sveltekit.change.adapter-static': 'Switch to @sveltejs/adapter-static to deploy static files.',
  'sveltekit.change.prerender':
    'Add `export const prerender = true` to the root +layout so every page is prerendered, or configure a fallback page.',
  'sveltekit.blocker.endpoint':
    'Endpoint {path} accepts data at request time and cannot be prerendered.',
  'sveltekit.blocker.server-file': '{path} runs on the server.',
  'astro.server.static': 'Astro builds static pages by default; no server runs in production.',
  'astro.server.on-demand':
    'Some pages are rendered on demand (adapter: {adapter}), which needs a server.',
  'astro.blocker.on-demand': '{path} opts out of prerendering (`prerender = false`).',
  'astro.blocker.server-output': "`output: 'server'` renders every page on demand.",
  'gatsby.server.static': 'Gatsby builds static pages; no server runs in production.',
  'gatsby.server.features':
    '{count, plural, one {One feature needs} other {# features need}} a server at request time.',
  'gatsby.blocker.function': 'Gatsby Function {path} runs on the server.',
  'gatsby.blocker.ssr': '{path} uses getServerData (server-side rendering).',
  'gatsby.blocker.dsg': '{path} defers page generation to request time (DSG).',
  'react-router.server.spa':
    'SPA mode (`ssr: false`) is set; the build writes static files and no server runs in production.',
  'react-router.server.ssr': '{framework} renders pages on a Node.js server at request time.',
  'react-router.blocker.server-export':
    '{path} exports a loader or an action, which runs on the server for every request.',
  'react-router.blocker.spa-export':
    '{path} exports a loader or an action, which SPA mode does not allow; use clientLoader and clientAction instead.',
  'react-router.change.spa-mode':
    'Set `ssr: false` in {config} to build a single-page app that needs no server.',
  'react-router.change.remix-vite':
    'Move to the Remix Vite plugin and set `ssr: false` (SPA mode) to build static files.',
  'ssg.server.none': 'The site generator writes static files; no server runs in production.',
  'static.server.none': 'These are finished files; they can be uploaded as they are.',

  'wordpress.server': 'WordPress runs on PHP with a MySQL or MariaDB database.',
  'wordpress.blocker.dynamic': 'WordPress generates pages with PHP on every request.',
  'laravel.server': 'Laravel runs on PHP; public/index.php handles every request.',
  'symfony.server': 'Symfony runs on PHP; public/index.php handles every request.',
  'php.server': 'The site runs PHP scripts on every request.',
  'php.blocker.dynamic': 'Pages are generated by PHP on every request.',
  'node.server': '{framework} runs as a long-running Node.js process.',
  'python.server': '{framework} runs as a long-running Python process (WSGI or ASGI).',
  'python.server.generic': 'The Python code appears to start a web server.',
  'compiled.server': '{framework} compiles to a program that runs as a long-running process.',
  'rails.server': 'Rails runs as a long-running Ruby process (Puma or another Rack server).',
  'container.server': 'The application is described only by its container image.',
  'server.blocker.process':
    'The application is a server program; it cannot be turned into static files.',
  'library.not-deployable':
    'This package is a library used by other packages; it is not deployed on its own.',
  'workspace.not-deployable':
    'This is the root of a monorepo. The applications inside it are analyzed separately.',

  'missing.build-script': 'package.json has no build script, so the build command is unknown.',
  'missing.start-command':
    'No start script or main file was found, so the command that starts the server is unknown.',
  'missing.python-entry':
    'No WSGI/ASGI entry point or Procfile was found, so the start command is unknown.',
  'missing.laravel-entry':
    'artisan or public/index.php is missing; the Laravel application looks incomplete.',
  'missing.wordpress-core':
    'Only part of WordPress is here (a theme or plugin); it needs a complete WordPress installation to run.',
  'missing.unreadable-manifest': '{path} could not be read or parsed.',
  'missing.package-json':
    '{count, plural, one {One source file was} other {# source files were}} found without a package.json, so dependencies and build commands are unknown.',
  'missing.nothing-recognized':
    'No package manifest, entry page or framework configuration was found.',
  'missing.lockfile':
    '{file} has no lockfile next to it, so an install on the server may pick different dependency versions.',

  'requirement.static-files': 'Hosting that serves static files.',
  'requirement.build-step':
    'A build step before deployment: {command}{runtime, select, - {} other { ({runtime, ref, runtime})}}.',
  'requirement.persistent-process':
    'A long-running {runtime, select, - {server} other {{runtime, ref, runtime}}} process.',
  'requirement.runtime-php':
    '{range, select, - {PHP (the project declares no version constraint).} other {PHP {range}.}}',
  'requirement.php-extension': 'PHP extension {name}.',
  'requirement.database': 'A {engine, ref, engine} database.',
  'requirement.websockets': 'WebSocket connections ({detail}).',
  'requirement.background-workers': 'Background worker processes ({detail}).',
  'requirement.scheduled-tasks': 'Scheduled tasks ({detail}).',
  'requirement.container': 'A platform that runs container images.',
  'requirement.spa-fallback':
    'Unknown paths must return index.html, because routing happens in the browser.',
  'requirement.spa-fallback-configured':
    'Unknown paths must return index.html; the project already contains a rule for this.',
  'requirement.url-rewrites': 'URL rewriting (for example .htaccess RewriteRule).',
  'requirement.writable-storage': 'Writable, persistent disk space for uploads or data files.',
  'requirement.disk-space': 'At least {bytes, size} of disk space for {path}.',
  'requirement.disk-space-root': 'At least {bytes, size} of disk space for the project files.',
  'requirement.file-count': 'Room for {count, plural, one {one file} other {# files}} ({path}).',
  'requirement.file-count-root': 'Room for {count, plural, one {one file} other {# files}}.',

  'compat.static.met': 'Static files are served.',
  'compat.static.unmet': 'This hosting does not serve static files.',
  'compat.static.unknown': 'The profile does not say whether static files are served.',
  'compat.build.local':
    'This hosting does not build projects: run {command} on your computer or in CI and upload the result.',
  'compat.build.on-server': 'The build ({command}) can run during deployment.',
  'compat.build.local-version':
    'The build needs {runtime, ref, runtime} {range}, but the build servers offer {available}.',
  'compat.change.build-locally':
    'Run {command} on your computer or in CI with a matching version and upload the result.',
  'compat.build.unknown':
    'The profile does not say whether builds run during deployment; you can always run {command} on your computer or in CI and upload the result.',
  'compat.runtime.any-version':
    '{runtime, ref, runtime} is available; the project declares no version constraint.',
  'compat.runtime.verify-version':
    '{runtime, ref, runtime} is available, but the profile lists no versions. Confirm that a version matching {range} is offered.',
  'compat.runtime.unparsed-range':
    'The version constraint {range} for {runtime, ref, runtime} could not be interpreted; check it manually.',
  'compat.runtime.version-met':
    '{runtime, ref, runtime} {range} is satisfied by version {matching}.',
  'compat.runtime.version-unmet':
    '{runtime, ref, runtime} {range} is required; this hosting offers {available}.',
  'compat.runtime.unsupported': '{runtime, ref, runtime} is not available on this hosting.',
  'compat.runtime.unknown':
    'The profile does not say whether {runtime, ref, runtime} is available.',
  'compat.process.unsupported':
    'This hosting does not run long-running {runtime, select, - {server} other {{runtime, ref, runtime}}} processes.',
  'compat.process.unknown': 'The profile does not say whether long-running processes are allowed.',
  'compat.process.unknown-runtime':
    'The language the server runs on is not known, so it cannot be checked against this hosting.',
  'compat.process.container': "Runs as a container built from the project's Dockerfile.",
  'compat.process.containerize': 'Possible once the application is packaged as a container image.',
  'compat.process.static-alternative':
    'This hosting cannot run a {runtime, select, - {server} other {{runtime, ref, runtime}}} process, but the project can be changed to produce static files.',
  'compat.change.dockerfile': 'Add a Dockerfile that builds and starts the application.',
  'compat.database.met': '{engine, ref, engine} is available.',
  'compat.database.compatible':
    '{engine, ref, engine} is not listed, but {equivalent, ref, engine} is offered and works for most applications.',
  'compat.database.separate':
    'Databases are not part of this hosting; plan a separate {engine, ref, engine} service.',
  'compat.database.sqlite': 'SQLite keeps data in a file and needs only writable disk space.',
  'compat.database.external':
    '{engine, ref, engine} is not offered here; the application would need an external {engine, ref, engine} service.',
  'compat.change.external-database':
    'Use a managed {engine, ref, engine} service and pass its connection details as environment variables.',
  'compat.database.unmet': '{engine, ref, engine} is not available.',
  'compat.database.unlisted':
    '{engine, ref, engine} is not listed, and the profile does not say whether a database hosted elsewhere can be used.',
  'compat.database.unknown': 'The profile does not list the available databases.',
  'compat.websockets.met': 'WebSocket connections are supported.',
  'compat.websockets.unmet': 'WebSocket connections are not supported.',
  'compat.websockets.unknown':
    'The profile does not say whether WebSocket connections are supported.',
  'compat.background-workers.met': 'Background worker processes can run.',
  'compat.background-workers.unmet': 'Background worker processes cannot run here.',
  'compat.background-workers.unknown':
    'The profile does not say whether background workers can run.',
  'compat.background-workers.cron':
    'Permanent worker processes are not available, but scheduled tasks are: the queue can be processed by a scheduled job.',
  'compat.change.worker-from-cron':
    'Process the queue from a scheduled task (a worker command with a time limit, started every minute) instead of a permanent worker.',
  'compat.scheduled-tasks.met': 'Scheduled tasks (cron) are available.',
  'compat.scheduled-tasks.unmet': 'Scheduled tasks are not available.',
  'compat.scheduled-tasks.unknown':
    'The profile does not say whether scheduled tasks are available.',
  'compat.container.met': 'Container images can run.',
  'compat.container.unmet': 'Containers are not supported.',
  'compat.container.unknown': 'The profile does not say whether containers are supported.',
  'compat.spa.automatic': 'The hosting answers unknown paths with index.html automatically.',
  'compat.spa.configurable': 'Set the hosting to answer unknown paths with index.html.',
  'compat.spa.htaccess-present': "The project's .htaccess rule handles browser-side routes.",
  'compat.spa.htaccess': 'Browser-side routes need a fallback rule in .htaccess.',
  'compat.change.spa-htaccess':
    'Add an .htaccess file to the uploaded folder that rewrites unknown paths to /index.html.',
  'compat.spa.unsupported': 'The hosting cannot serve index.html for unknown paths.',
  'compat.change.hash-routing':
    'Switch the router to hash-based URLs (/#/page) or prerender every route.',
  'compat.spa.unknown': 'The profile does not say how unknown paths are handled.',
  'compat.rewrites.htaccess': '.htaccess rewrite rules are supported.',
  'compat.rewrites.server-config':
    'Rewrites have to be set in the web server configuration instead of .htaccess.',
  'compat.change.server-rewrites':
    'Translate the .htaccess rules into the web server configuration (for example nginx try_files).',
  'compat.rewrites.unmet': 'URL rewriting is not available.',
  'compat.rewrites.unknown': 'The profile does not say whether URL rewriting is available.',
  'compat.storage.met': 'Writable disk space is available.',
  'compat.storage.unmet': 'The application cannot write files on this hosting.',
  'compat.storage.verify':
    'Confirm that the application can write files that persist between deployments.',
  'compat.disk.met': 'Needs about {needed} MB of the {limit} MB disk quota.',
  'compat.disk.unmet': 'Needs about {needed} MB, more than the {limit} MB quota.',
  'compat.files.met':
    '{count, plural, one {# file fits} other {# files fit}} within the limit of {limit}.',
  'compat.files.unmet':
    '{count, plural, one {# file exceeds} other {# files exceed}} the limit of {limit}.',
  'compat.extensions.met':
    '{count, plural, one {The required PHP extension is} other {All # required PHP extensions are}} available.',
  'compat.extensions.unmet': 'Missing PHP extensions: {names}.',
  'compat.extensions.verify': 'Confirm that these PHP extensions are enabled: {names}.',
  'compat.verdict.compatible':
    'Compatible with {builtin, select, yes {{profile, ref, category}} other {{profile}}}, based on the available evidence.{verify, plural, =0 {} one { Confirm one point with the provider.} other { Confirm # points with the provider.}}',
  'compat.verdict.compatible-with-changes':
    'Compatible with {builtin, select, yes {{profile, ref, category}} other {{profile}}} after {changes, plural, one {one change} other {# changes}}.',
  'compat.verdict.incompatible':
    'Not compatible with {builtin, select, yes {{profile, ref, category}} other {{profile}}}: {unmet, plural, one {one requirement is} other {# requirements are}} not met.',
  'compat.verdict.insufficient-information':
    'There is not enough information to decide whether the project fits {builtin, select, yes {{profile, ref, category}} other {{profile}}}.',

  'recommend.compatible': '{category, ref, category} fits this project.',
  'recommend.with-changes': '{category, ref, category} fits after the listed changes.',
  'recommend.none': 'None of the general hosting categories fits with the information available.',

  'providers.config':
    'Configuration for {provider, ref, provider} ({files}) applies only on that platform.',
  'providers.services':
    'The project uses {provider, ref, provider} services ({files}); elsewhere they work only with network access and credentials.',

  'limitation.static-analysis':
    'Preflight read the files without installing dependencies, building or running anything. It cannot confirm that the project builds or works.',
  'limitation.no-guarantee':
    'The security checks look for common mistakes only. Finding nothing is not a security guarantee.',
  'limitation.max-files':
    'The file limit was reached; at least {files, plural, one {one more file was} other {# more files were}} not analyzed.',
  'limitation.max-total-bytes':
    '{files, plural, one {One file} other {# files}} ({bytes, size}) were left out because the total size limit was reached.',
  'limitation.max-depth':
    '{files, plural, one {One folder was} other {# folders were}} nested too deeply and not analyzed.',
  'limitation.text-too-large':
    '{count, plural, one {One text file is} other {# text files are}} larger than {limit, size} and {count, plural, one {was} other {were}} not inspected.',
  'limitation.unreadable': '{count, plural, one {One file} other {# files}} could not be read.',
  'limitation.unsafe-entries':
    '{count, plural, one {One archive entry} other {# archive entries}} expanded beyond the declared size and {count, plural, one {was} other {were}} skipped.',
  'limitation.unreadable-directory':
    '{files, plural, one {One folder} other {# folders}} could not be opened and {files, plural, one {was} other {were}} left out.',
  'limitation.max-roots':
    'The project contains more applications than Preflight analyzes at once; only the first 40 are included.',

  'package.blocked.no-app': 'There is no static application with build output to package.',
  'package.blocked.server':
    'This application needs a server at request time, so it cannot be uploaded as a folder of files. Packaging is only for static output.',
  'package.blocked.no-output':
    'The build output {output} does not exist or has no index.html. Run the build first; Preflight does not build projects.',
  'package.blocked.incomplete':
    'The analysis did not include every file (a limit was reached), so a complete package cannot be guaranteed.',
  'package.blocked.too-large': 'The output is larger than the packaging limits.',
  'package.blocked.index-excluded':
    '{path} was left out because a credential was found in it, so the package would not work. Remove the credential from the source and build again.',
  'package.warning.not-built-here':
    'Preflight packages the files as they are and does not build anything. Make sure the build is current.',
  'package.warning.inferred-output':
    'The output folder was inferred, not taken from a known framework convention. Check the file list before uploading.',
  'package.warning.spa-fallback':
    'The app routes in the browser. The hosting must answer unknown paths with index.html, or direct links will return 404.',
  'package.warning.static-blockers':
    'Some features need a server at request time and will not work from these files.',
  'package.warning.localhost':
    'The output contains addresses pointing to localhost; requests to them will fail for visitors.',
  'package.warning.dotfiles':
    'These hidden files are included because they may be needed: {files}. Remove them if they are not.',
  'package.warning.secret-exclusions':
    '{count, plural, one {One file was} other {# files were}} left out because a credential was found: {files}. The site may not work without {count, plural, one {it} other {them}}. Remove the credential and build again; if a match is a false alarm and marked optional, put the file back.',
  'package.warning.unscanned':
    'Too large to check for credentials, so check these by hand: {files}.',
  'package.note.static-only':
    'This package contains static files only and was not built by Preflight.',
  'package.note.server-validation':
    'The hosting platform that receives this package should validate it again on its side.',
  'exclusion.version-control': 'version control data',
  'exclusion.environment-file': 'environment file',
  'exclusion.credential': 'credential or key file',
  'exclusion.secret-finding': 'contains a detected secret',
  'exclusion.source-map': 'source map',
  'exclusion.system-file': 'operating system file',
  'exclusion.backup': 'backup or temporary copy',
  'exclusion.log': 'log file',
  'exclusion.dependencies': 'installed dependencies',
  'exclusion.editor': 'editor settings',
  'exclusion.deployment-package': 'earlier deployment package',
  'exclusion.database-dump': 'database export',
  'exclusion.development-config': 'development configuration',
  'exclusion.symlink': 'symbolic link or special file',

  'report.title': 'Preflight report: {name}',
  'report.summary':
    '{files, plural, one {# file} other {# files}} ({size}) analyzed; {apps, plural, =0 {no deployable application} one {one deployable application} other {# deployable applications}}.',
  'report.generated': 'Generated {date} by Preflight {version}.',
  'report.applications': 'Applications',
  'report.server': 'On the server',
  'report.build': 'Build: {command}, output in {output}',
  'report.build-label': 'Build',
  'report.build-command': 'Build: {command}',
  'report.recommended': 'Suggested hosting',
  'report.requirements': 'Requirements',
  'report.findings': 'Findings',
  'report.no-findings': 'No findings. This does not prove that the project is free of problems.',
  'report.more-findings':
    '{count, plural, one {One more finding is} other {# more findings are}} in the full report.',
  'report.severity': 'Severity',
  'report.finding': 'Finding',
  'report.where': 'Where',
  'report.fix': 'What to do',
  'report.limitations': 'Limits of this analysis',
  'role.application': 'application',
  'role.library': 'library',
  'role.workspace': 'monorepo root',
  'role.build-output': 'production build',
  'role.static-site': 'static site',
  'role.unknown': 'not recognized',

  'finding.secret.private-key.title': 'Private key in the project',
  'finding.secret.private-key.detail':
    '{count, plural, one {A private key was} other {# private keys were}} found, first in {path}. Anyone who gets these files can use the key.',
  'finding.secret.private-key.fix':
    'Remove the key from the project and from version control history, then replace it: create a new key and revoke the old one.',
  'finding.secret.token.title': '{kind} in the project',
  'finding.secret.token.detail':
    'A value in the format of a {kind} appears {count, plural, one {once} other {# times}}, first in {path}. The value is not shown in this report.',
  'finding.secret.token.fix':
    'Revoke the credential with its provider, remove it from the code and load it from an environment variable or a secret store.',
  'finding.secret.connection-string.title': 'Password in a connection string',
  'finding.secret.connection-string.detail':
    'A database or service address with an embedded password appears {count, plural, one {once} other {# times}}, first in {path}.',
  'finding.secret.connection-string.fix':
    'Move the connection string to an environment variable and change the password.',
  'finding.secret.assignment.title': 'Possible hard-coded secret',
  'finding.secret.assignment.detail':
    'A value assigned to a name such as "{name}" looks like a real secret ({count, plural, one {one place} other {# places}}, first in {path}). This is a pattern match and may be a false alarm.',
  'finding.secret.assignment.fix':
    'Check the value. If it is real, move it to an environment variable and replace it.',
  'finding.secret.env-file.title': 'Environment file among the files',
  'finding.secret.env-file.detail':
    '{path} holds environment settings{secrets, plural, =0 {.} one {, including a value for {names}.} other {, including values for {names}.}} Such files are often uploaded by mistake; in a public folder anyone can download them.',
  'finding.secret.env-file.fix':
    'Keep .env files out of uploads and version control (list them in .gitignore) and set the values in the hosting control panel.',
  'finding.secret.public-variable.title': 'Secret-looking variable exposed to browsers',
  'finding.secret.public-variable.detail':
    '{name} has a prefix that copies its value into browser code at build time, but the name suggests a secret.',
  'finding.secret.public-variable.fix':
    'Rename it without the public prefix and read it only in server code, or confirm the value is meant to be public.',
  'finding.secret.browser-key.title': '{kind} in the project',
  'finding.secret.browser-key.detail':
    'A {kind} appears {count, plural, one {once} other {# times}}, first in {path}. Keys used in web pages, for example for Maps or Firebase, are public by design and are protected only by their restrictions. Keys for server APIs must stay secret.',
  'finding.secret.browser-key.fix':
    'If the key is used in the browser, restrict it to your sites and to the APIs it needs. If it is used on a server, revoke it and load a new one from an environment variable.',
  'finding.exposure.vcs-metadata.title': 'Version control folder in a public folder',
  'finding.exposure.vcs-metadata.detail':
    '{path} would be published. It can expose the whole source history, including credentials that were deleted later.',
  'finding.exposure.vcs-metadata.fix': 'Leave version control folders out of the upload.',
  'finding.exposure.database-dump.title': 'Database export among the files',
  'finding.exposure.database-dump.detail':
    '{count, plural, one {One file looks} other {# files look}} like a database export, first: {path}. In a public folder anyone can download it.',
  'finding.exposure.database-dump.fix':
    'Move database exports out of the project folder before deploying.',
  'finding.exposure.backup-file.title': 'Backup or temporary copy in a public folder',
  'finding.exposure.backup-file.detail':
    '{count, plural, one {One file} other {# files}} would be served as plain downloads, first: {path}. Copies of PHP files reveal their source code and settings.',
  'finding.exposure.backup-file.fix': 'Delete backups and temporary copies from the public folder.',
  'finding.exposure.phpinfo.title': 'phpinfo() page',
  'finding.exposure.phpinfo.detail':
    '{path} calls phpinfo(), which shows the server configuration and environment variables to anyone who opens it.',
  'finding.exposure.phpinfo.fix': 'Delete the file before deploying.',
  'finding.exposure.log-file.title': 'Log files in a public folder',
  'finding.exposure.log-file.detail':
    '{count, plural, one {One log file} other {# log files}}, first: {path}. Logs often contain internal paths, e-mail addresses or tokens.',
  'finding.exposure.log-file.fix': 'Keep logs outside the public folder and out of the upload.',
  'finding.exposure.source-map.title': 'Source maps in the build',
  'finding.exposure.source-map.detail':
    '{count, plural, one {One source map} other {# source maps}} would be published, first: {path}. They let anyone read the original source code.',
  'finding.exposure.source-map.fix':
    'Turn off production source maps or upload them only to your error-tracking service. This is a trade-off, not always a problem.',
  'finding.exposure.dev-files.title': 'Development files in the upload',
  'finding.exposure.dev-files.detail':
    "{count, plural, one {One file or folder} other {# files or folders}} used only on a developer's computer, first: {path}.",
  'finding.exposure.dev-files.fix':
    'Leave editor folders and system files such as .DS_Store out of the upload.',
  'finding.config.debug-enabled.title': 'Debug mode is on',
  'finding.config.debug-enabled.detail':
    '{setting} is set in {path}. When an error occurs, debug output can show code, settings and secrets to visitors.',
  'finding.config.debug-enabled.fix':
    "Turn debug mode off in production and set it through the server's environment.",
  'finding.archive.symlink.title': 'Symbolic links in the archive',
  'finding.archive.symlink.detail':
    '{count, plural, one {One symbolic link} other {# symbolic links}}, first: {path}. Links were not followed. Hosting platforms often reject archives with links, because links can point outside the upload folder.',
  'finding.archive.symlink.fix':
    'Replace links with the files they point to before you create the archive.',
  'finding.archive.unreadable-entry.title': 'Archive entries that could not be read',
  'finding.archive.unreadable-entry.detail':
    '{reason, select, invalid-name {{count, plural, one {One entry has a name} other {# entries have names}} with control characters} other {{count, plural, one {One entry is encrypted or uses} other {# entries are encrypted or use}} an unsupported compression method}} and {count, plural, one {was} other {were}} not analyzed, first: {path}.',
  'finding.archive.unreadable-entry.fix':
    '{reason, select, invalid-name {Rename these files or leave them out of the archive; names with control characters cannot be uploaded reliably.} other {Create the archive again without a password and with standard ZIP compression.}}',
  'finding.archive.compression-bomb.title': 'Entry with suspicious compression',
  'finding.archive.compression-bomb.detail':
    '{path} expands far more than ordinary files do, or beyond its declared size. It was skipped to protect this device.',
  'finding.archive.compression-bomb.fix':
    'If the file is legitimate, analyze the folder instead of the archive or store the file without compression.',
  'finding.archive.case-collision.title': 'File names that differ only in letter case',
  'finding.archive.case-collision.detail':
    '{path} has a twin whose name differs only in upper or lower case. On Windows and macOS one overwrites the other.',
  'finding.archive.case-collision.fix': 'Rename one of the two files.',
  'finding.deploy.missing-entry.title': 'Entry point not found',
  'finding.deploy.missing-entry.detail':
    '{entry} is referenced or expected, but the file does not exist.',
  'finding.deploy.missing-entry.fix': 'Restore the file or correct the reference before deploying.',
  'finding.deploy.build-required.title': 'No build output yet',
  'finding.deploy.build-required.detail':
    'The files to upload are produced by `{command}` in {output}, which does not exist yet.',
  'finding.deploy.build-required.fix': 'Run `{command}` and upload the contents of {output}.',
  'finding.deploy.static-export-conflict.title': 'Static build will fail',
  'finding.deploy.static-export-conflict.detail':
    'The project is set up for static output, but {count, plural, one {one part needs} other {# parts need}} a server at request time, first: {path}.',
  'finding.deploy.static-export-conflict.fix':
    'Remove or replace the server-only features listed for the application, or deploy to hosting that runs the server.',
  'finding.deploy.broken-reference.title': 'Pages reference missing files',
  'finding.deploy.broken-reference.detail':
    '{count, plural, one {One reference points} other {# references point}} to files that are not there, first: {reference} in {path}.',
  'finding.deploy.broken-reference.fix': 'Add the missing files or correct the paths.',
  'finding.deploy.case-mismatch.title': 'Letter case of a file name does not match',
  'finding.deploy.case-mismatch.detail':
    '{path} refers to {reference}, but the file is {actual}. This works on Windows and macOS and fails on Linux servers.',
  'finding.deploy.case-mismatch.fix':
    'Use exactly the same upper and lower case in the reference and in the file name.',
  'finding.deploy.localhost-url.title': 'Address pointing to localhost',
  'finding.deploy.localhost-url.detail':
    '{url} appears in {path}. For visitors it points at their own computer, so these requests fail.',
  'finding.deploy.localhost-url.fix':
    'Use the real address before building, for example through a build-time environment variable.',
  'finding.deploy.mixed-content.title': 'Files loaded over HTTP',
  'finding.deploy.mixed-content.detail':
    '{count, plural, one {One file is} other {# files are}} loaded with http://, first in {path}. Browsers block them on HTTPS pages.',
  'finding.deploy.mixed-content.fix': 'Load them over https:// or from your own domain.',
  'finding.deploy.fixed-port.title': 'Fixed server port',
  'finding.deploy.fixed-port.detail':
    'The server listens on port {port} ({path}) and does not read the PORT environment variable. Many platforms assign the port themselves.',
  'finding.deploy.fixed-port.fix':
    'Listen on the port given in the PORT environment variable and use {port} only as a fallback.',
  'finding.deploy.document-root.title': 'The document root has to be the public folder',
  'finding.deploy.document-root.detail':
    'Only {webRoot} may be reachable from the web. If the whole project is uploaded into the public web folder, .env and the source code can be downloaded.',
  'finding.deploy.document-root.fix':
    "Point the domain's document root at {webRoot}. If the control panel does not allow it, ask your host how.",
  'finding.deploy.spa-fallback.title': 'Browser-side routes need a fallback',
  'finding.deploy.spa-fallback.detail':
    'The app changes the address in the browser. Opening such an address directly or reloading the page returns 404 unless the server answers with index.html.',
  'finding.deploy.spa-fallback.fix':
    "Add a fallback rule (for example an .htaccess rewrite to /index.html) or turn on your hosting's SPA option.",
  'finding.deploy.large-file.title': 'Very large file',
  'finding.deploy.large-file.detail':
    '{path} is {size} MB{count, plural, =1 {} other { (# large files in total)}}. Uploads and some platforms limit file size.',
  'finding.deploy.large-file.fix':
    "Serve large media from a storage or video service, or check your host's limits.",
  'finding.deploy.provider-config.title': 'Settings for one specific platform',
  'finding.deploy.provider-config.detail':
    '{files} configure {provider, ref, provider}. Redirects, headers and functions defined there are ignored by other hosting.',
  'finding.deploy.provider-config.fix':
    "If you deploy elsewhere, recreate these settings with that host's tools.",
  'finding.deploy.dependencies-included.title': 'Installed dependencies included',
  'finding.deploy.dependencies-included.detail':
    '{path} contains installed packages. They make the upload much larger and are normally installed on the server or bundled by the build.',
  'finding.deploy.dependencies-included.fix': 'Leave node_modules out of the archive or upload.',
  'finding.seo.missing-title.title': 'Pages without a title',
  'finding.seo.missing-title.detail': '{missing} of {pages} pages have no <title>.',
  'finding.seo.missing-title.fix': 'Give every page a descriptive title.',
  'finding.seo.missing-description.title': 'Pages without a description',
  'finding.seo.missing-description.detail':
    '{missing} of {pages} pages have no meta description, so search engines choose a snippet themselves.',
  'finding.seo.missing-description.fix': 'Add a short meta description to each page.',
  'finding.seo.missing-lang.title': 'Page language not declared',
  'finding.seo.missing-lang.detail':
    '{missing} of {pages} pages have no lang attribute on <html>; screen readers and search engines rely on it.',
  'finding.seo.missing-lang.fix': 'Add lang="…" to the <html> element.',
  'finding.seo.missing-viewport.title': 'No viewport setting',
  'finding.seo.missing-viewport.detail':
    '{missing} of {pages} pages have no viewport meta tag, so phones show them as shrunken desktop pages.',
  'finding.seo.missing-viewport.fix':
    'Add <meta name="viewport" content="width=device-width, initial-scale=1">.',
  'finding.seo.noindex.title': 'Pages hidden from search engines',
  'finding.seo.noindex.detail':
    '{count, plural, one {One page contains} other {# pages contain}} a robots noindex tag, first: {path}. It is often left over from a test setup.',
  'finding.seo.noindex.fix':
    'Remove the noindex tag if these pages should appear in search results.',
  'finding.seo.missing-robots-sitemap.title': 'No robots.txt or sitemap',
  'finding.seo.missing-robots-sitemap.detail':
    'Missing: {missing}. They are optional but help search engines find every page.',
  'finding.seo.missing-robots-sitemap.fix': 'Add the missing files if the site should be indexed.',
  'finding.source.symlink.title': 'Symbolic links were not followed',
  'finding.source.symlink.detail':
    '{count, plural, one {One symbolic link} other {# symbolic links}}, first: {path}. The files they point to were not analyzed.',
  'finding.source.symlink.fix': 'Check whether the linked files have to be part of the deployment.',
} as const;

export const en = { ...core, ...enAdvisor, ...enPrompts } as const;
