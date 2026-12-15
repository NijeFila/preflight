import { PreflightError } from '../errors.js';
import type { DatabaseEngine } from '../report/types.js';

export const PROFILE_SCHEMA_VERSION = 1;

export const HOSTING_CATEGORIES = [
  'static',
  'shared',
  'php',
  'node',
  'python',
  'container',
  'managed',
  'vps',
] as const;
export type HostingCategory = (typeof HOSTING_CATEGORIES)[number];

export const DATABASE_ENGINES: readonly DatabaseEngine[] = [
  'mysql',
  'mariadb',
  'postgresql',
  'sqlite',
  'mongodb',
  'redis',
  'sqlserver',
];
export const DEPLOYMENT_METHODS = [
  'upload',
  'ftp',
  'sftp',
  'ssh',
  'git',
  'zip',
  'container-image',
  'api',
] as const;
export type DeploymentMethod = (typeof DEPLOYMENT_METHODS)[number];
export const SPA_FALLBACK_SUPPORT = [
  'automatic',
  'configurable',
  'htaccess',
  'unsupported',
] as const;

export interface RuntimeSupport {
  supported: boolean;
  /** Version lines offered, e.g. `["20", "22"]` or `["8.2", "8.3"]`. Omit when the versions are not stated; a project's version constraint is then reported as something to verify. */
  versions?: string[];
}

export interface PhpSupport extends RuntimeSupport {
  /** Extensions available. When present the list is taken as complete. */
  extensions?: string[];
}

/**
 * What a hosting product offers. Every section is optional: a missing section means "not
 * stated", which the evaluator reports as unknown instead of guessing.
 */
export interface HostingProfile {
  schemaVersion: typeof PROFILE_SCHEMA_VERSION;
  id: string;
  name: string;
  description?: string;
  category?: HostingCategory;
  static?: { supported: boolean; spaFallback?: (typeof SPA_FALLBACK_SUPPORT)[number] };
  runtimes?: {
    node?: RuntimeSupport;
    php?: PhpSupport;
    python?: RuntimeSupport;
    go?: RuntimeSupport;
    rust?: RuntimeSupport;
    ruby?: RuntimeSupport;
  };
  processes?: {
    persistent?: boolean;
    websockets?: boolean;
    backgroundWorkers?: boolean;
    scheduledTasks?: boolean;
  };
  containers?: { supported: boolean; compose?: boolean };
  databases?: { engines: { engine: DatabaseEngine; versions?: string[] }[]; external?: boolean };
  access?: { ssh?: boolean; root?: boolean; htaccess?: boolean; serverConfig?: boolean };
  deployment?: { methods?: DeploymentMethod[]; buildOnServer?: boolean };
  storage?: { diskMB?: number; maxFiles?: number; maxFileMB?: number; writable?: boolean };
  resources?: { memoryMB?: number; cpus?: number };
  domains?: { max?: number };
  email?: { included: boolean };
  notes?: string[];
}

export interface ProfileIssue {
  path: string;
  message: string;
}

type Validator = (value: unknown, path: string, issues: ProfileIssue[]) => void;

const VERSION_LINE = /^\d+(\.\d+){0,2}$/;
const ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const boolean: Validator = (value, path, issues) => {
  if (typeof value !== 'boolean') issues.push({ path, message: 'must be true or false' });
};
/** Length in Unicode code points, which is how JSON Schema's maxLength counts. */
function codePoints(value: string): number {
  return value.length - (value.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)?.length ?? 0);
}

const text =
  (max = 2000): Validator =>
  (value, path, issues) => {
    if (typeof value !== 'string' || value.trim() === '' || codePoints(value) > max) {
      issues.push({ path, message: `must be a non-empty string of at most ${max} characters` });
    }
  };
const positive: Validator = (value, path, issues) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)
    issues.push({ path, message: 'must be a positive number' });
};
const positiveInteger: Validator = (value, path, issues) => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0)
    issues.push({ path, message: 'must be a positive whole number' });
};
const oneOf =
  (values: readonly string[]): Validator =>
  (value, path, issues) => {
    if (typeof value !== 'string' || !values.includes(value))
      issues.push({ path, message: `must be one of: ${values.join(', ')}` });
  };
const arrayOf =
  (item: Validator, max = 200): Validator =>
  (value, path, issues) => {
    if (!Array.isArray(value) || value.length > max) {
      issues.push({ path, message: `must be a list of at most ${max} items` });
      return;
    }
    value.forEach((entry, index) => {
      item(entry, `${path}[${index}]`, issues);
    });
  };
const versionLine: Validator = (value, path, issues) => {
  if (typeof value !== 'string' || !VERSION_LINE.test(value))
    issues.push({ path, message: 'must be a version such as "8.2" or "22"' });
};
const extensionName: Validator = (value, path, issues) => {
  if (typeof value !== 'string' || !/^[a-z0-9_]+$/i.test(value))
    issues.push({ path, message: 'must be an extension name such as "mbstring"' });
};

function object(shape: Record<string, Validator>, required: readonly string[] = []): Validator {
  return (value, path, issues) => {
    if (!isObject(value)) {
      issues.push({ path, message: 'must be an object' });
      return;
    }
    for (const key of required)
      if (!Object.hasOwn(value, key))
        issues.push({ path: `${path}.${key}`, message: 'is required' });
    for (const [key, entry] of Object.entries(value)) {
      // Own keys only: `constructor` or `__proto__` must not find Object.prototype members.
      const validate = Object.hasOwn(shape, key) ? shape[key] : undefined;
      if (validate) validate(entry, `${path}.${key}`, issues);
      // Keys starting with `x-` are reserved for integrators' own data and pass through untouched.
      else if (!key.startsWith('x-'))
        issues.push({ path: `${path}.${key}`, message: 'is not a known profile field' });
    }
  };
}

const runtime = object({ supported: boolean, versions: arrayOf(versionLine, 50) }, ['supported']);

const profileValidator = object(
  {
    $schema: text(500),
    schemaVersion: (value, path, issues) => {
      if (value !== PROFILE_SCHEMA_VERSION)
        issues.push({ path, message: `must be ${PROFILE_SCHEMA_VERSION}` });
    },
    id: (value, path, issues) => {
      if (typeof value !== 'string' || !ID.test(value)) {
        issues.push({
          path,
          message: 'must be lowercase letters, digits, ".", "_" or "-" (at most 64 characters)',
        });
      }
    },
    name: text(120),
    description: text(),
    category: oneOf(HOSTING_CATEGORIES),
    static: object({ supported: boolean, spaFallback: oneOf(SPA_FALLBACK_SUPPORT) }, ['supported']),
    runtimes: object({
      node: runtime,
      php: object(
        {
          supported: boolean,
          versions: arrayOf(versionLine, 50),
          extensions: arrayOf(extensionName, 300),
        },
        ['supported'],
      ),
      python: runtime,
      go: runtime,
      rust: runtime,
      ruby: runtime,
    }),
    processes: object({
      persistent: boolean,
      websockets: boolean,
      backgroundWorkers: boolean,
      scheduledTasks: boolean,
    }),
    containers: object({ supported: boolean, compose: boolean }, ['supported']),
    databases: object(
      {
        engines: arrayOf(
          object({ engine: oneOf(DATABASE_ENGINES), versions: arrayOf(versionLine, 50) }, [
            'engine',
          ]),
          20,
        ),
        external: boolean,
      },
      ['engines'],
    ),
    access: object({ ssh: boolean, root: boolean, htaccess: boolean, serverConfig: boolean }),
    deployment: object({ methods: arrayOf(oneOf(DEPLOYMENT_METHODS), 10), buildOnServer: boolean }),
    storage: object({
      diskMB: positive,
      maxFiles: positiveInteger,
      maxFileMB: positive,
      writable: boolean,
    }),
    resources: object({ memoryMB: positive, cpus: positive }),
    domains: object({ max: positiveInteger }),
    email: object({ included: boolean }, ['included']),
    notes: arrayOf(text(500), 50),
  },
  ['schemaVersion', 'id', 'name'],
);

/** Checks a value against the hosting-profile format without throwing. */
export function validateProfile(
  value: unknown,
): { ok: true; profile: HostingProfile } | { ok: false; issues: ProfileIssue[] } {
  const issues: ProfileIssue[] = [];
  profileValidator(value, 'profile', issues);
  return issues.length === 0
    ? { ok: true, profile: value as HostingProfile }
    : { ok: false, issues };
}

/** Validates and returns the profile, or throws a `PreflightError` that lists every problem. */
export function parseProfile(value: unknown): HostingProfile {
  const result = validateProfile(value);
  if (result.ok) return result.profile;
  const details = result.issues.map((issue) => `${issue.path} ${issue.message}`).join('; ');
  throw new PreflightError('profile-invalid', `The hosting profile is invalid: ${details}.`);
}
