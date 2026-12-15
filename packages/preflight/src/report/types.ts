import type { Omission, SkippedDirectory } from '../inventory/inventory.js';
import type { SourceKind } from '../source/source.js';

/**
 * Bumped only for incompatible changes to the report structure. Additive changes (new optional
 * fields, new codes, new rule ids) keep the version.
 */
export const REPORT_SCHEMA_VERSION = 1;

export type Locale = 'en' | 'sr';
export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';
/** How sure the engine is about a detected framework. */
export type Confidence = 'high' | 'medium' | 'low';
/** How sure the engine is about a requirement: seen directly, inferred from conventions, or merely hinted at. */
export type Certainty = 'confirmed' | 'likely' | 'possible';
export type Params = Readonly<Record<string, string | number>>;

export type FrameworkId =
  | 'nextjs'
  | 'nuxt'
  | 'sveltekit'
  | 'astro'
  | 'gatsby'
  | 'react-router'
  | 'remix'
  | 'angular'
  | 'react'
  | 'vue'
  | 'svelte'
  | 'vite'
  | 'create-react-app'
  | 'vue-cli'
  | 'hugo'
  | 'jekyll'
  | 'eleventy'
  | 'docusaurus'
  | 'vitepress'
  | 'wordpress'
  | 'laravel'
  | 'symfony'
  | 'php'
  | 'express'
  | 'fastify'
  | 'koa'
  | 'hono'
  | 'nestjs'
  | 'node-http'
  | 'django'
  | 'flask'
  | 'fastapi'
  | 'python'
  | 'rails'
  | 'gin'
  | 'echo'
  | 'fiber'
  | 'chi'
  | 'go-http'
  | 'actix-web'
  | 'axum'
  | 'rocket'
  | 'warp'
  | 'docker'
  | 'static-html';

export type FrameworkRole =
  | 'cms'
  | 'meta-framework'
  | 'static-site-generator'
  | 'backend'
  | 'frontend'
  | 'build-tool'
  | 'language'
  | 'container';

export type RuntimeName = 'node' | 'php' | 'python' | 'go' | 'rust' | 'ruby' | 'hugo';

export type DatabaseEngine =
  'mysql' | 'mariadb' | 'postgresql' | 'sqlite' | 'mongodb' | 'redis' | 'sqlserver';

export interface Evidence {
  kind: 'dependency' | 'file' | 'directory' | 'script' | 'content' | 'setting';
  /** File or directory the evidence comes from, relative to the analysed root. */
  path: string;
  /** Short technical detail such as `next@^15.1.0` or `output: 'export'`. Never a secret value. */
  detail?: string;
}

/** A localized statement with the stable code and parameters it was rendered from. */
export interface Explanation {
  code: string;
  params: Params;
  message: string;
  evidence?: Evidence[];
}

export interface DetectedFramework {
  id: FrameworkId;
  name: string;
  role: FrameworkRole;
  confidence: Confidence;
  /** Version constraint as declared by the project, when there is one. */
  version: string | null;
  evidence: Evidence[];
}

export interface Ambiguity {
  role: FrameworkRole;
  candidates: FrameworkId[];
  explanation: Explanation;
}

export type AppRole =
  'application' | 'library' | 'workspace' | 'build-output' | 'static-site' | 'unknown';

export interface Artifact {
  path: string;
  files: number;
  bytes: number;
  hasIndexHtml: boolean;
  /** The tool that most likely produced it, judged from file layout and generator markers. */
  generator: FrameworkId | null;
}

export interface BuildInfo {
  /** null when it cannot be told whether a build step is needed. */
  required: boolean | null;
  command: string | null;
  /** Directory the build writes deployable files to, relative to the source root. */
  outputDir: string | null;
  artifact: Artifact | null;
}

export type ServerExecution = 'none' | 'per-request' | 'persistent' | 'unknown';

export interface ServerInfo {
  /**
   * What has to run on the server while the site is in use: nothing (static files), a runtime
   * started per request (classic PHP), or a long-running process.
   */
  execution: ServerExecution;
  certainty: Certainty;
  startCommand: string | null;
  reasons: Explanation[];
}

export type StaticStatus = 'ready' | 'after-build' | 'after-changes' | 'not-possible' | 'unknown';

export interface StaticInfo {
  status: StaticStatus;
  changes: Explanation[];
  blockers: Explanation[];
}

export interface RuntimeVersion {
  runtime: RuntimeName;
  /** Version constraint, e.g. `>=20.9`, `^8.2`, `>=3.11`. null when only the runtime is known. */
  range: string | null;
  phase: 'build' | 'runtime';
  source: string;
}

export type ServiceKind =
  'database' | 'cache' | 'queue' | 'search' | 'email' | 'object-storage' | 'backend-platform';

export interface Service {
  kind: ServiceKind;
  /** Engine or product, e.g. `postgresql`, `redis`, `smtp`, `s3`, `supabase`. */
  engine: string;
  certainty: Certainty;
  evidence: Evidence[];
}

export interface EnvironmentVariable {
  name: string;
  /** Embedded into browser code at build time by its prefix (`VITE_`, `NEXT_PUBLIC_`, ...). */
  public: boolean;
  sources: string[];
}

export type ServerRouteKind =
  | 'api-route'
  | 'route-handler'
  | 'server-action'
  | 'middleware'
  | 'server-rendered-page'
  | 'server-function'
  | 'incremental-regeneration';

export interface ServerRoute {
  kind: ServerRouteKind;
  path: string;
  detail?: string;
}

export interface RoutingInfo {
  /** Whether unknown paths must be answered with index.html for client-side routing to work. */
  spaFallback: 'required' | 'configured' | 'not-required' | 'unknown';
  serverRoutes: ServerRoute[];
}

export interface BackgroundWork {
  websockets: Evidence[];
  workers: Evidence[];
  scheduledTasks: Evidence[];
}

export type ProviderId =
  | 'vercel'
  | 'netlify'
  | 'cloudflare'
  | 'firebase'
  | 'fly'
  | 'render'
  | 'railway'
  | 'heroku'
  | 'google-app-engine'
  | 'aws-amplify'
  | 'serverless-framework'
  | 'github-pages';

export interface ProviderAssumption {
  provider: ProviderId;
  evidence: Evidence[];
  explanation: Explanation;
}

export type RequirementKind =
  | 'static-files'
  | 'build-step'
  | 'runtime'
  | 'persistent-process'
  | 'database'
  | 'php-extension'
  | 'websockets'
  | 'background-workers'
  | 'scheduled-tasks'
  | 'container'
  | 'spa-fallback'
  | 'url-rewrites'
  | 'writable-storage'
  | 'disk-space'
  | 'file-count';

export interface Requirement {
  /** Stable within a report, e.g. `persistent-process:node` or `database:postgresql`. */
  id: string;
  kind: RequirementKind;
  certainty: Certainty;
  phase: 'build' | 'runtime';
  runtime?: RuntimeName;
  range?: string;
  engine?: string;
  extension?: string;
  /** Bytes for `disk-space`, a count for `file-count`. */
  amount?: number;
  reason: Explanation;
  /** Changes to the project that would remove this requirement. */
  alternatives: Explanation[];
}

export interface AppReport {
  /** Directory of the application relative to the source root; '' is the root itself. */
  root: string;
  name: string | null;
  role: AppRole;
  frameworks: DetectedFramework[];
  primary: FrameworkId | null;
  ambiguities: Ambiguity[];
  packageManager: string | null;
  runtimes: RuntimeVersion[];
  build: BuildInfo;
  server: ServerInfo;
  static: StaticInfo;
  routing: RoutingInfo;
  services: Service[];
  environment: { variables: EnvironmentVariable[]; truncated: boolean };
  background: BackgroundWork;
  container: {
    dockerfile: string | null;
    compose: string | null;
    baseImages: string[];
    services: string[];
  } | null;
  providers: ProviderAssumption[];
  /** Directory that has to be the public document root, relative to the source root. */
  webRoot: string | null;
  requirements: Requirement[];
  /** What is missing for a confident analysis, such as a package manifest or an entry point. */
  missing: Explanation[];
}

export type FindingCategory = 'security' | 'deployment' | 'seo' | 'project';

export interface FindingLocation {
  path: string;
  line?: number;
  /** A masked form of a detected secret, e.g. `AKIA****************`. Never the value itself. */
  redacted?: string;
}

export interface Finding {
  /** Rule id, e.g. `secret.private-key`. */
  id: string;
  severity: Severity;
  /** `confirmed`: the condition was observed directly. `heuristic`: it is likely but not proven. */
  certainty: 'confirmed' | 'heuristic';
  category: FindingCategory;
  app: string | null;
  locations: FindingLocation[];
  /** Number of matching locations; `locations` is capped. */
  occurrences: number;
  params: Params;
  title: string;
  detail: string;
  fix: string;
}

export type Verdict =
  'compatible' | 'compatible-with-changes' | 'incompatible' | 'insufficient-information';

export type CheckStatus = 'met' | 'unmet' | 'change-required' | 'verify' | 'unknown';

export interface CompatibilityCheck {
  requirement: string;
  status: CheckStatus;
  reason: Explanation;
  changes: Explanation[];
}

export interface CompatibilityResult {
  app: string;
  profile: { id: string; name: string; category: string | null };
  verdict: Verdict;
  summary: Explanation;
  checks: CompatibilityCheck[];
}

export interface CategoryRecommendation {
  app: string;
  /** Simplest built-in hosting category that fits, or null when none does or too little is known. */
  category: string | null;
  verdict: Verdict | null;
  alternatives: string[];
  explanation: Explanation;
}

export type ProjectKind =
  'single' | 'monorepo' | 'multiple' | 'build-output' | 'empty' | 'unrecognized';

export interface Report {
  schemaVersion: typeof REPORT_SCHEMA_VERSION;
  tool: { name: 'preflight'; version: string };
  locale: Locale;
  generatedAt: string;
  source: { kind: SourceKind; name: string };
  inventory: {
    files: number;
    bytes: number;
    complete: boolean;
    skippedDirectories: SkippedDirectory[];
    omissions: Omission[];
  };
  project: {
    kind: ProjectKind;
    monorepo: { tool: string | null; workspaces: string[] } | null;
  };
  apps: AppReport[];
  findings: Finding[];
  compatibility: CompatibilityResult[];
  recommendations: CategoryRecommendation[];
  limitations: Explanation[];
  summary: {
    highestSeverity: Severity | null;
    findings: Record<Severity, number>;
    deployableApps: number;
  };
}
