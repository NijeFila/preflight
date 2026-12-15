import { explain } from '../i18n/messages.js';
import {
  dependenciesOf,
  getDependency,
  type Ecosystem,
  type ManifestFacts,
} from '../manifests/manifests.js';
import { readDotenv, readToml } from '../manifests/text.js';
import type {
  Certainty,
  EnvironmentVariable,
  Evidence,
  ProviderAssumption,
  ProviderId,
  Service,
  ServiceKind,
} from '../report/types.js';
import { baseName, joinPath } from '../source/paths.js';
import {
  JS_SOURCE_EXTENSIONS,
  relative,
  type Inspection,
  type InspectorInput,
} from './inspection.js';

type ServiceSpec = readonly [kind: ServiceKind, engine: string];

/** Packages that imply a specific backing service. Drivers, not ORMs: an ORM alone names no engine. */
const SERVICE_PACKAGES: Readonly<Record<Ecosystem, Readonly<Record<string, ServiceSpec>>>> = {
  npm: {
    mysql: ['database', 'mysql'],
    mysql2: ['database', 'mysql'],
    '@planetscale/database': ['database', 'mysql'],
    pg: ['database', 'postgresql'],
    postgres: ['database', 'postgresql'],
    'pg-promise': ['database', 'postgresql'],
    '@neondatabase/serverless': ['database', 'postgresql'],
    '@vercel/postgres': ['database', 'postgresql'],
    'better-sqlite3': ['database', 'sqlite'],
    sqlite3: ['database', 'sqlite'],
    '@libsql/client': ['database', 'sqlite'],
    mongodb: ['database', 'mongodb'],
    mongoose: ['database', 'mongodb'],
    mssql: ['database', 'sqlserver'],
    redis: ['cache', 'redis'],
    ioredis: ['cache', 'redis'],
    '@upstash/redis': ['cache', 'redis'],
    bull: ['queue', 'redis'],
    bullmq: ['queue', 'redis'],
    amqplib: ['queue', 'rabbitmq'],
    kafkajs: ['queue', 'kafka'],
    nodemailer: ['email', 'smtp'],
    '@aws-sdk/client-s3': ['object-storage', 's3'],
    '@elastic/elasticsearch': ['search', 'elasticsearch'],
    meilisearch: ['search', 'meilisearch'],
    '@supabase/supabase-js': ['backend-platform', 'supabase'],
    firebase: ['backend-platform', 'firebase'],
    'firebase-admin': ['backend-platform', 'firebase'],
  },
  composer: {
    'predis/predis': ['cache', 'redis'],
    'laravel/horizon': ['queue', 'redis'],
    'aws/aws-sdk-php': ['object-storage', 's3'],
    'league/flysystem-aws-s3-v3': ['object-storage', 's3'],
    'phpmailer/phpmailer': ['email', 'smtp'],
    'symfony/mailer': ['email', 'smtp'],
  },
  pypi: {
    psycopg2: ['database', 'postgresql'],
    'psycopg2-binary': ['database', 'postgresql'],
    psycopg: ['database', 'postgresql'],
    asyncpg: ['database', 'postgresql'],
    mysqlclient: ['database', 'mysql'],
    pymysql: ['database', 'mysql'],
    'mysql-connector-python': ['database', 'mysql'],
    aiomysql: ['database', 'mysql'],
    pymongo: ['database', 'mongodb'],
    motor: ['database', 'mongodb'],
    redis: ['cache', 'redis'],
    celery: ['queue', 'broker'],
    boto3: ['object-storage', 's3'],
    elasticsearch: ['search', 'elasticsearch'],
  },
  go: {
    'github.com/lib/pq': ['database', 'postgresql'],
    'github.com/jackc/pgx/v5': ['database', 'postgresql'],
    'github.com/jackc/pgx/v4': ['database', 'postgresql'],
    'gorm.io/driver/postgres': ['database', 'postgresql'],
    'github.com/go-sql-driver/mysql': ['database', 'mysql'],
    'gorm.io/driver/mysql': ['database', 'mysql'],
    'github.com/mattn/go-sqlite3': ['database', 'sqlite'],
    'modernc.org/sqlite': ['database', 'sqlite'],
    'go.mongodb.org/mongo-driver': ['database', 'mongodb'],
    'github.com/redis/go-redis/v9': ['cache', 'redis'],
    'github.com/go-redis/redis/v8': ['cache', 'redis'],
  },
  cargo: {
    'tokio-postgres': ['database', 'postgresql'],
    postgres: ['database', 'postgresql'],
    mysql_async: ['database', 'mysql'],
    mysql: ['database', 'mysql'],
    rusqlite: ['database', 'sqlite'],
    mongodb: ['database', 'mongodb'],
    redis: ['cache', 'redis'],
  },
  gem: {
    pg: ['database', 'postgresql'],
    mysql2: ['database', 'mysql'],
    trilogy: ['database', 'mysql'],
    sqlite3: ['database', 'sqlite'],
    mongoid: ['database', 'mongodb'],
    redis: ['cache', 'redis'],
    sidekiq: ['queue', 'redis'],
    'aws-sdk-s3': ['object-storage', 's3'],
  },
};

/** Connection-string schemes and the engines they name. */
const URL_SCHEMES: Readonly<Record<string, string>> = {
  postgres: 'postgresql',
  postgresql: 'postgresql',
  pgsql: 'postgresql',
  mysql: 'mysql',
  mariadb: 'mariadb',
  sqlite: 'sqlite',
  mongodb: 'mongodb',
  'mongodb+srv': 'mongodb',
  redis: 'redis',
  rediss: 'redis',
  sqlserver: 'sqlserver',
};

const LARAVEL_CONNECTIONS: Readonly<Record<string, string>> = {
  mysql: 'mysql',
  mariadb: 'mariadb',
  pgsql: 'postgresql',
  sqlite: 'sqlite',
  sqlsrv: 'sqlserver',
};

const DJANGO_ENGINES: Readonly<Record<string, string>> = {
  postgresql: 'postgresql',
  postgresql_psycopg2: 'postgresql',
  mysql: 'mysql',
  sqlite3: 'sqlite',
  oracle: 'oracle',
};

/** Image names, with any registry or vendor prefix, followed by a tag, a digest or nothing. */
const COMPOSE_IMAGES: readonly [RegExp, ServiceSpec][] = [
  [/^(?:.*\/)?(postgres(?:ql)?|postgis)([:@]|$)/, ['database', 'postgresql']],
  [/^(?:.*\/)?mysql([:@]|$)/, ['database', 'mysql']],
  [/^(?:.*\/)?mariadb([:@]|$)/, ['database', 'mariadb']],
  [/^(?:.*\/)?mongo(?:db)?([:@]|$)/, ['database', 'mongodb']],
  [/^(?:.*\/)?(redis|valkey|redis-stack(?:-server)?)([:@]|$)/, ['cache', 'redis']],
  [/^(?:.*\/)?memcached([:@]|$)/, ['cache', 'memcached']],
  [/^(?:.*\/)?rabbitmq([:@]|$)/, ['queue', 'rabbitmq']],
  [/^(?:.*\/)?(elasticsearch|opensearch)([:@]|$)/, ['search', 'elasticsearch']],
  [/^(?:.*\/)?meilisearch([:@]|$)/, ['search', 'meilisearch']],
  [/^(?:.*\/)?minio([:@]|$)/, ['object-storage', 's3']],
];

const PHP_DATABASE_CODE: readonly [RegExp, string][] = [
  [/\bmysqli_connect\s*\(|\bnew\s+mysqli\s*\(|["']mysql:(?:host|dbname|unix_socket)=/, 'mysql'],
  [/["']pgsql:(?:host|dbname)=|\bpg_connect\s*\(/, 'postgresql'],
  [/["']sqlite:/, 'sqlite'],
];

const RANK: Record<Certainty, number> = { confirmed: 3, likely: 2, possible: 1 };

class ServiceCollector {
  private readonly services = new Map<string, Service>();

  add(kind: ServiceKind, engine: string, certainty: Certainty, evidence: Evidence): void {
    const key = `${kind}:${engine}`;
    const existing = this.services.get(key);
    if (!existing) {
      this.services.set(key, { kind, engine, certainty, evidence: [evidence] });
      return;
    }
    if (RANK[certainty] > RANK[existing.certainty]) existing.certainty = certainty;
    if (existing.evidence.length < 5) existing.evidence.push(evidence);
  }

  list(): Service[] {
    // A broker-less Celery entry is only informative when no concrete queue backend was found.
    const all = [...this.services.values()];
    const hasConcreteQueue = all.some(
      (s) => s.kind === 'cache' || (s.kind === 'queue' && s.engine !== 'broker'),
    );
    return all.filter((s) => !(s.engine === 'broker' && hasConcreteQueue));
  }
}

export async function detectServices(
  input: InspectorInput,
  inspection: Inspection,
): Promise<Service[]> {
  const { context, manifests } = input;
  const services = new ServiceCollector();

  for (const ecosystem of Object.keys(SERVICE_PACKAGES) as Ecosystem[]) {
    for (const dependency of dependenciesOf(manifests, ecosystem)) {
      if (dependency.dev) continue;
      let spec = SERVICE_PACKAGES[ecosystem][dependency.name.toLowerCase()];
      if (spec?.[1] === 'broker') {
        const broker = dependency.extras?.find(
          (extra) => extra === 'redis' || extra === 'rabbitmq' || extra === 'sqs',
        );
        if (broker) spec = broker === 'redis' ? ['cache', 'redis'] : ['queue', broker];
      }
      if (spec) {
        services.add(spec[0], spec[1], 'likely', {
          kind: 'dependency',
          path: dependency.file,
          detail: dependency.name,
        });
      }
    }
  }

  await prismaProvider(input, services);
  await cargoDatabaseFeatures(input, services);

  for (const file of ['.env.example', '.env.sample', '.env.template', '.env.dist', '.env']) {
    const path = relative(input, file);
    const text = await context.readText(path);
    if (text === null) continue;
    const env = readDotenv(text);
    const connection = env.get('DB_CONNECTION');
    const engine = connection ? LARAVEL_CONNECTIONS[connection] : undefined;
    if (engine)
      services.add('database', engine, 'confirmed', {
        kind: 'setting',
        path,
        detail: `DB_CONNECTION=${connection}`,
      });
    for (const name of ['DATABASE_URL', 'REDIS_URL', 'MONGODB_URI', 'MONGO_URL']) {
      // Only the scheme is read; the rest of a connection string can contain credentials.
      const scheme = /^([a-z+]+):\/\//.exec(env.get(name) ?? '')?.[1];
      const named = scheme ? URL_SCHEMES[scheme] : undefined;
      if (named) {
        services.add(named === 'redis' ? 'cache' : 'database', named, 'confirmed', {
          kind: 'setting',
          path,
          detail: `${name}=${scheme}://…`,
        });
      }
    }
    if (env.has('MAIL_MAILER') && env.get('MAIL_MAILER') === 'smtp') {
      services.add('email', 'smtp', 'possible', {
        kind: 'setting',
        path,
        detail: 'MAIL_MAILER=smtp',
      });
    }
  }

  for (const path of input.files.source(['php']).slice(0, 200)) {
    const text = (await context.readText(path)) ?? '';
    for (const [pattern, engine] of PHP_DATABASE_CODE) {
      if (pattern.test(text))
        services.add('database', engine, 'likely', { kind: 'content', path, detail: engine });
    }
  }

  for (const path of input.files.source(['py']).filter((p) => baseName(p) === 'settings.py')) {
    const text = (await context.readText(path)) ?? '';
    for (const match of text.matchAll(
      /['"]ENGINE['"]\s*:\s*['"]django\.db\.backends\.(\w+)['"]/g,
    )) {
      const engine = DJANGO_ENGINES[match[1] ?? ''];
      if (engine)
        services.add('database', engine, 'confirmed', {
          kind: 'setting',
          path,
          detail: `ENGINE=${match[1] ?? ''}`,
        });
    }
  }

  if (manifests.compose) {
    for (const service of manifests.compose.services) {
      if (!service.image) continue;
      const spec = COMPOSE_IMAGES.find(([pattern]) => pattern.test(service.image ?? ''))?.[1];
      if (spec)
        services.add(spec[0], spec[1], 'likely', {
          kind: 'setting',
          path: manifests.compose.file,
          detail: `${service.name}: ${service.image}`,
        });
    }
  }

  const list = services.list();
  for (const service of list) {
    if (service.kind === 'database' && service.engine === 'sqlite') {
      inspection.writableStorage.push(...service.evidence.slice(0, 1));
    }
  }
  return list;
}

async function prismaProvider(input: InspectorInput, services: ServiceCollector): Promise<void> {
  if (
    !getDependency(input.manifests, 'npm', '@prisma/client') &&
    !getDependency(input.manifests, 'npm', 'prisma')
  )
    return;
  const path = input.context.inventory.firstFile(input.root, [
    'prisma/schema.prisma',
    'schema.prisma',
  ]);
  if (!path) return;
  const text = (await input.context.readText(path)) ?? '';
  const provider = /datasource\s+\w+\s*\{[^}]*provider\s*=\s*"(\w+)"/.exec(text)?.[1];
  const engine = provider
    ? provider === 'postgres'
      ? 'postgresql'
      : provider === 'mongodb'
        ? 'mongodb'
        : provider
    : undefined;
  if (engine)
    services.add('database', engine, 'confirmed', {
      kind: 'setting',
      path,
      detail: `provider = "${provider ?? ''}"`,
    });
}

async function cargoDatabaseFeatures(
  input: InspectorInput,
  services: ServiceCollector,
): Promise<void> {
  const cargo = input.manifests.cargo;
  if (!cargo) return;
  const text = await input.context.readText(cargo.file);
  if (text === null) return;
  const toml = readToml(text);
  for (const crate of ['sqlx', 'diesel', 'sea-orm', 'seaorm']) {
    const spec =
      toml.values.get(`dependencies.${crate}`) ?? toml.values.get(`dependencies.${crate}.features`);
    if (!spec) continue;
    for (const [feature, engine] of [
      ['postgres', 'postgresql'],
      ['mysql', 'mysql'],
      ['sqlite', 'sqlite'],
    ] as const) {
      if (spec.includes(feature))
        services.add('database', engine, 'likely', {
          kind: 'dependency',
          path: cargo.file,
          detail: `${crate} (${feature})`,
        });
    }
  }
}

const BACKGROUND_PACKAGES: Readonly<Record<string, keyof Inspection['background']>> = {
  ws: 'websockets',
  'socket.io': 'websockets',
  '@nestjs/websockets': 'websockets',
  '@fastify/websocket': 'websockets',
  'uWebSockets.js': 'websockets',
  channels: 'websockets',
  'flask-socketio': 'websockets',
  'python-socketio': 'websockets',
  bull: 'workers',
  bullmq: 'workers',
  'bee-queue': 'workers',
  agenda: 'workers',
  '@nestjs/bull': 'workers',
  '@nestjs/bullmq': 'workers',
  'pg-boss': 'workers',
  'graphile-worker': 'workers',
  celery: 'workers',
  rq: 'workers',
  dramatiq: 'workers',
  'node-cron': 'scheduledTasks',
  cron: 'scheduledTasks',
  'node-schedule': 'scheduledTasks',
  croner: 'scheduledTasks',
  '@nestjs/schedule': 'scheduledTasks',
  apscheduler: 'scheduledTasks',
  'django-celery-beat': 'scheduledTasks',
  sidekiq: 'workers',
  good_job: 'workers',
  solid_queue: 'workers',
  resque: 'workers',
  delayed_job: 'workers',
  'sidekiq-cron': 'scheduledTasks',
  whenever: 'scheduledTasks',
  clockwork: 'scheduledTasks',
};

export function detectBackgroundDependencies(
  manifests: ManifestFacts,
  inspection: Inspection,
): void {
  for (const ecosystem of ['npm', 'pypi', 'gem'] as const) {
    for (const dependency of dependenciesOf(manifests, ecosystem)) {
      const slot =
        BACKGROUND_PACKAGES[dependency.name] ?? BACKGROUND_PACKAGES[dependency.name.toLowerCase()];
      if (!slot || dependency.dev) continue;
      inspection.background[slot].push({
        kind: 'dependency',
        path: dependency.file,
        detail: dependency.name,
      });
    }
  }
}

const PUBLIC_PREFIXES = [
  'NEXT_PUBLIC_',
  'VITE_',
  'REACT_APP_',
  'NUXT_PUBLIC_',
  'PUBLIC_',
  'GATSBY_',
  'VUE_APP_',
  'EXPO_PUBLIC_',
];
const IGNORED_VARIABLES = new Set([
  'NODE_ENV',
  'PATH',
  'HOME',
  'PWD',
  'CI',
  'TZ',
  'MODE',
  'DEV',
  'PROD',
  'SSR',
  'BASE_URL',
  'TERM',
  'SHELL',
  'USER',
  'LANG',
]);
const ENV_FILES = [
  '.env.example',
  '.env.sample',
  '.env.template',
  '.env.dist',
  '.env.defaults',
  '.env',
  '.env.local',
  '.env.production',
];
const ENV_USAGE: readonly RegExp[] = [
  /process\.env\.([A-Z_][A-Z0-9_]*)/g,
  /process\.env\[\s*['"]([A-Z_][A-Z0-9_]*)['"]\s*\]/g,
  /import\.meta\.env\.([A-Z_][A-Z0-9_]*)/g,
  /\benv\(\s*['"]([A-Z_][A-Z0-9_]*)['"]/g,
  /\bgetenv\(\s*['"]([A-Z_][A-Z0-9_]*)['"]/g,
  /\$_ENV\[\s*['"]([A-Z_][A-Z0-9_]*)['"]\s*\]/g,
  /os\.environ(?:\.get)?[[(]\s*['"]([A-Z_][A-Z0-9_]*)['"]/g,
  /os\.getenv\(\s*['"]([A-Z_][A-Z0-9_]*)['"]/g,
  /os\.(?:Getenv|LookupEnv)\(\s*"([A-Z_][A-Z0-9_]*)"/g,
  /env::var\(\s*"([A-Z_][A-Z0-9_]*)"/g,
  /ENV(?:\.fetch\(|\[)\s*['"]([A-Z_][A-Z0-9_]*)['"]/g,
];
const MAX_VARIABLES = 100;

/** Names of the environment variables the project reads or documents. Values are never kept. */
export async function detectEnvironment(
  input: InspectorInput,
): Promise<{ variables: EnvironmentVariable[]; truncated: boolean }> {
  const found = new Map<string, Set<string>>();
  const note = (name: string, source: string): void => {
    if (IGNORED_VARIABLES.has(name)) return;
    const sources = found.get(name) ?? new Set<string>();
    sources.add(source);
    found.set(name, sources);
  };
  for (const file of ENV_FILES) {
    const path = relative(input, file);
    const text = await input.context.readText(path);
    if (text === null) continue;
    for (const name of readDotenv(text).keys()) note(name, path);
  }
  const sources = input.files
    .source([...JS_SOURCE_EXTENSIONS, 'vue', 'svelte', 'astro', 'php', 'py', 'go', 'rs', 'rb'])
    .slice(0, 600);
  for (const path of sources) {
    const text = await input.context.readText(path);
    if (text === null) continue;
    for (const pattern of ENV_USAGE) {
      for (const match of text.matchAll(pattern)) if (match[1]) note(match[1], path);
    }
  }
  const names = [...found.keys()].sort();
  const variables = names.slice(0, MAX_VARIABLES).map((name) => ({
    name,
    public: PUBLIC_PREFIXES.some((prefix) => name.startsWith(prefix)),
    sources: [...(found.get(name) ?? [])].slice(0, 5),
  }));
  return { variables, truncated: names.length > MAX_VARIABLES };
}

const PROVIDER_FILES: readonly [string, ProviderId][] = [
  ['vercel.json', 'vercel'],
  ['now.json', 'vercel'],
  ['netlify.toml', 'netlify'],
  ['wrangler.toml', 'cloudflare'],
  ['wrangler.json', 'cloudflare'],
  ['wrangler.jsonc', 'cloudflare'],
  ['firebase.json', 'firebase'],
  ['fly.toml', 'fly'],
  ['render.yaml', 'render'],
  ['railway.json', 'railway'],
  ['railway.toml', 'railway'],
  ['Procfile', 'heroku'],
  ['amplify.yml', 'aws-amplify'],
  ['serverless.yml', 'serverless-framework'],
  ['serverless.yaml', 'serverless-framework'],
];

const PROVIDER_PACKAGES: readonly [RegExp, ProviderId][] = [
  [/^@vercel\/(kv|postgres|blob|edge-config|functions)$/, 'vercel'],
  [/^@(sveltejs\/adapter|astrojs)-?\/?vercel$/, 'vercel'],
  [/^@netlify\/(functions|blobs|edge-functions)$/, 'netlify'],
  [/^@(sveltejs\/adapter|astrojs)-?\/?netlify$/, 'netlify'],
  [/^@cloudflare\/(next-on-pages|workers-types)$|^@opennextjs\/cloudflare$/, 'cloudflare'],
  [/^@(sveltejs\/adapter|astrojs)-?\/?cloudflare(-workers)?$/, 'cloudflare'],
  [/^firebase-functions$/, 'firebase'],
];

export async function detectProviders(input: InspectorInput): Promise<ProviderAssumption[]> {
  const byProvider = new Map<ProviderId, Evidence[]>();
  const add = (provider: ProviderId, evidence: Evidence): void => {
    const list = byProvider.get(provider) ?? [];
    list.push(evidence);
    byProvider.set(provider, list);
  };
  for (const [file, provider] of PROVIDER_FILES) {
    const path = relative(input, file);
    if (input.context.inventory.hasFile(path)) add(provider, { kind: 'file', path });
  }
  const appYaml = input.context.inventory.firstFile(input.root, ['app.yaml', 'app.yml']);
  if (appYaml && /^runtime\s*:/m.test((await input.context.readText(appYaml)) ?? ''))
    add('google-app-engine', { kind: 'file', path: appYaml });
  for (const dependency of dependenciesOf(input.manifests, 'npm')) {
    const provider = PROVIDER_PACKAGES.find(([pattern]) => pattern.test(dependency.name))?.[1];
    if (provider)
      add(provider, { kind: 'dependency', path: dependency.file, detail: dependency.name });
  }
  const workflows = [
    ...input.context.inventory.filesUnder(joinPath(input.root, '.github/workflows')),
  ];
  for (const workflow of workflows) {
    const text = (await input.context.readText(workflow.path)) ?? '';
    if (
      /actions\/deploy-pages|peaceiris\/actions-gh-pages|JamesIves\/github-pages-deploy-action/.test(
        text,
      )
    ) {
      add('github-pages', { kind: 'file', path: workflow.path });
    }
  }
  return [...byProvider.entries()].map(([provider, evidence]) => ({
    provider,
    evidence,
    explanation: explain(
      evidence.some((e) => e.kind === 'dependency') ? 'providers.services' : 'providers.config',
      { provider, files: evidence.map((e) => e.detail ?? e.path).join(', ') },
      evidence,
    ),
  }));
}
