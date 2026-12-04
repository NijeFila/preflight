import type { HostingCategory, HostingProfile } from './profile.js';

/**
 * Generic profiles for each hosting category. They describe what the category typically offers,
 * not any provider's product: versions and resource limits are deliberately left out, so checks
 * that depend on them come back as "verify with your provider". Real offers should be described
 * with their own profiles.
 */
export const BUILTIN_PROFILES: Readonly<Record<HostingCategory, HostingProfile>> = {
  static: {
    schemaVersion: 1,
    id: 'static',
    name: 'Static hosting',
    category: 'static',
    description: 'Serves prebuilt HTML, CSS, JavaScript and media files. No server-side code.',
    static: { supported: true, spaFallback: 'configurable' },
    runtimes: {
      node: { supported: false },
      php: { supported: false },
      python: { supported: false },
      go: { supported: false },
      rust: { supported: false },
      ruby: { supported: false },
    },
    processes: {
      persistent: false,
      websockets: false,
      backgroundWorkers: false,
      scheduledTasks: false,
    },
    containers: { supported: false },
    databases: { engines: [], external: true },
    access: { ssh: false, root: false, htaccess: false, serverConfig: false },
    deployment: { methods: ['upload', 'zip'], buildOnServer: false },
    storage: { writable: false },
  },
  shared: {
    schemaVersion: 1,
    id: 'shared',
    name: 'Traditional shared hosting',
    category: 'shared',
    description:
      'A control panel account on a shared web server: PHP, MySQL or MariaDB, email and cron, without long-running processes.',
    static: { supported: true, spaFallback: 'htaccess' },
    runtimes: {
      node: { supported: false },
      php: { supported: true },
      python: { supported: false },
      go: { supported: false },
      rust: { supported: false },
      ruby: { supported: false },
    },
    processes: {
      persistent: false,
      websockets: false,
      backgroundWorkers: false,
      scheduledTasks: true,
    },
    containers: { supported: false },
    databases: {
      engines: [{ engine: 'mysql' }, { engine: 'mariadb' }, { engine: 'sqlite' }],
      external: true,
    },
    access: { htaccess: true, root: false, serverConfig: false },
    deployment: { methods: ['upload', 'ftp', 'sftp', 'zip'], buildOnServer: false },
    storage: { writable: true },
    email: { included: true },
  },
  php: {
    schemaVersion: 1,
    id: 'php',
    name: 'PHP application hosting',
    category: 'php',
    description:
      'Managed PHP platform for frameworks such as Laravel and Symfony: SSH, Composer, Git deployment, cron and queue workers.',
    static: { supported: true, spaFallback: 'htaccess' },
    runtimes: {
      node: { supported: false },
      php: { supported: true },
      python: { supported: false },
      go: { supported: false },
      rust: { supported: false },
      ruby: { supported: false },
    },
    processes: {
      persistent: false,
      websockets: false,
      backgroundWorkers: true,
      scheduledTasks: true,
    },
    containers: { supported: false },
    databases: {
      engines: [
        { engine: 'mysql' },
        { engine: 'mariadb' },
        { engine: 'postgresql' },
        { engine: 'sqlite' },
        { engine: 'redis' },
      ],
      external: true,
    },
    access: { ssh: true, htaccess: true, root: false, serverConfig: false },
    deployment: { methods: ['git', 'ssh', 'sftp', 'zip'], buildOnServer: true },
    storage: { writable: true },
  },
  node: {
    schemaVersion: 1,
    id: 'node',
    name: 'Node.js application hosting',
    category: 'node',
    description:
      'Runs a long-lived Node.js process behind the platform’s web server, with builds on deploy.',
    static: { supported: true, spaFallback: 'configurable' },
    runtimes: {
      node: { supported: true },
      php: { supported: false },
      python: { supported: false },
      go: { supported: false },
      rust: { supported: false },
      ruby: { supported: false },
    },
    processes: {
      persistent: true,
      websockets: true,
      backgroundWorkers: true,
      scheduledTasks: true,
    },
    containers: { supported: false },
    databases: { engines: [], external: true },
    access: { ssh: true, htaccess: false, root: false, serverConfig: false },
    deployment: { methods: ['git', 'zip', 'api'], buildOnServer: true },
    storage: { writable: true },
  },
  python: {
    schemaVersion: 1,
    id: 'python',
    name: 'Python application hosting',
    category: 'python',
    description: 'Runs a WSGI or ASGI application (Django, Flask, FastAPI) as a managed process.',
    static: { supported: true, spaFallback: 'configurable' },
    runtimes: {
      node: { supported: false },
      php: { supported: false },
      python: { supported: true },
      go: { supported: false },
      rust: { supported: false },
      ruby: { supported: false },
    },
    processes: {
      persistent: true,
      websockets: true,
      backgroundWorkers: true,
      scheduledTasks: true,
    },
    containers: { supported: false },
    databases: { engines: [], external: true },
    access: { ssh: true, htaccess: false, root: false, serverConfig: false },
    deployment: { methods: ['git', 'zip', 'api'], buildOnServer: true },
    storage: { writable: true },
  },
  container: {
    schemaVersion: 1,
    id: 'container',
    name: 'Container hosting',
    category: 'container',
    description:
      'Runs the container image you build; any language works if it is packaged in the image.',
    static: { supported: true, spaFallback: 'configurable' },
    runtimes: {},
    processes: {
      persistent: true,
      websockets: true,
      backgroundWorkers: true,
      scheduledTasks: true,
    },
    containers: { supported: true, compose: false },
    databases: { engines: [], external: true },
    access: { root: false, htaccess: false, serverConfig: false },
    deployment: { methods: ['container-image', 'git'], buildOnServer: true },
    storage: { writable: true },
  },
  managed: {
    schemaVersion: 1,
    id: 'managed',
    name: 'Managed server',
    category: 'managed',
    description:
      'A virtual or dedicated server that the provider sets up, secures, updates and backs up for you.',
    static: { supported: true, spaFallback: 'configurable' },
    runtimes: {
      node: { supported: true },
      php: { supported: true },
      python: { supported: true },
      go: { supported: true },
      rust: { supported: true },
      ruby: { supported: true },
    },
    processes: {
      persistent: true,
      websockets: true,
      backgroundWorkers: true,
      scheduledTasks: true,
    },
    containers: { supported: true, compose: true },
    databases: {
      engines: [
        { engine: 'mysql' },
        { engine: 'mariadb' },
        { engine: 'postgresql' },
        { engine: 'sqlite' },
        { engine: 'mongodb' },
        { engine: 'redis' },
      ],
      external: true,
    },
    access: { ssh: true, htaccess: true, serverConfig: true },
    deployment: { methods: ['git', 'ssh', 'sftp', 'zip', 'container-image'], buildOnServer: true },
    storage: { writable: true },
  },
  vps: {
    schemaVersion: 1,
    id: 'vps',
    name: 'Unmanaged VPS',
    category: 'vps',
    description:
      'A virtual server with full root access. Anything can run on it, and you install, secure and maintain all of it.',
    static: { supported: true, spaFallback: 'configurable' },
    runtimes: {
      node: { supported: true },
      php: { supported: true },
      python: { supported: true },
      go: { supported: true },
      rust: { supported: true },
      ruby: { supported: true },
    },
    processes: {
      persistent: true,
      websockets: true,
      backgroundWorkers: true,
      scheduledTasks: true,
    },
    containers: { supported: true, compose: true },
    databases: {
      engines: [
        { engine: 'mysql' },
        { engine: 'mariadb' },
        { engine: 'postgresql' },
        { engine: 'sqlite' },
        { engine: 'mongodb' },
        { engine: 'redis' },
      ],
      external: true,
    },
    access: { ssh: true, root: true, htaccess: true, serverConfig: true },
    deployment: { methods: ['git', 'ssh', 'sftp', 'zip', 'container-image'], buildOnServer: true },
    storage: { writable: true },
  },
};

/** Categories from the simplest to operate to the most demanding; used to pick a recommendation. */
export const CATEGORY_ORDER: readonly HostingCategory[] = [
  'static',
  'shared',
  'php',
  'node',
  'python',
  'container',
  'managed',
  'vps',
];

/** True for a built-in category profile, whose name and description have translations. */
export function isBuiltinProfile(profile: { id: string; name: string }): boolean {
  return (
    (BUILTIN_PROFILES as Record<string, HostingProfile | undefined>)[profile.id]?.name ===
    profile.name
  );
}

export function builtinProfile(category: HostingCategory): HostingProfile {
  return structuredClone(BUILTIN_PROFILES[category]);
}
