/**
 * Credential patterns. Provider tokens have a fixed, documented shape, so a match is treated as
 * confirmed; generic assignments (`password = "..."`) are heuristic. Matched values never leave
 * this module: callers receive a masked form built only from the pattern's constant prefix.
 */
export interface SecretPattern {
  id: string;
  /** Human-readable kind, e.g. "GitHub token". Not localized: these are product names. */
  label: string;
  pattern: RegExp;
  /** Constant prefix that is safe to show in a masked value. */
  prefix: string;
  certainty: 'confirmed' | 'heuristic';
  severity: 'critical' | 'high' | 'medium' | 'low';
}

export const TOKEN_PATTERNS: readonly SecretPattern[] = [
  {
    id: 'aws-access-key',
    label: 'AWS access key ID',
    pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
    prefix: 'AKIA',
    certainty: 'confirmed',
    severity: 'high',
  },
  {
    id: 'github-token',
    label: 'GitHub token',
    pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b/g,
    prefix: 'gh',
    certainty: 'confirmed',
    severity: 'high',
  },
  {
    id: 'github-pat',
    label: 'GitHub fine-grained token',
    pattern: /\bgithub_pat_[A-Za-z0-9_]{60,}\b/g,
    prefix: 'github_pat_',
    certainty: 'confirmed',
    severity: 'high',
  },
  {
    id: 'gitlab-token',
    label: 'GitLab token',
    pattern: /\bglpat-[A-Za-z0-9_-]{20,}\b/g,
    prefix: 'glpat-',
    certainty: 'confirmed',
    severity: 'high',
  },
  {
    id: 'slack-token',
    label: 'Slack token',
    pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
    prefix: 'xox',
    certainty: 'confirmed',
    severity: 'high',
  },
  {
    id: 'slack-webhook',
    label: 'Slack webhook URL',
    pattern: /https:\/\/hooks\.slack\.com\/services\/T[A-Z0-9]+\/B[A-Z0-9]+\/[A-Za-z0-9]+/g,
    prefix: 'https://hooks.slack.com/services/',
    certainty: 'confirmed',
    severity: 'medium',
  },
  {
    id: 'stripe-live-key',
    label: 'Stripe live secret key',
    pattern: /\b(?:sk|rk)_live_[A-Za-z0-9]{20,}\b/g,
    prefix: 'sk_live_',
    certainty: 'confirmed',
    severity: 'critical',
  },
  {
    id: 'stripe-test-key',
    label: 'Stripe test secret key',
    pattern: /\b(?:sk|rk)_test_[A-Za-z0-9]{20,}\b/g,
    prefix: 'sk_test_',
    certainty: 'confirmed',
    severity: 'low',
  },
  {
    id: 'openai-key',
    label: 'OpenAI API key',
    pattern: /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}T3BlbkFJ[A-Za-z0-9_-]{20,}\b/g,
    prefix: 'sk-',
    certainty: 'confirmed',
    severity: 'high',
  },
  {
    id: 'anthropic-key',
    label: 'Anthropic API key',
    pattern: /\bsk-ant-[a-z]+\d{2}-[A-Za-z0-9_-]{80,}\b/g,
    prefix: 'sk-ant-',
    certainty: 'confirmed',
    severity: 'high',
  },
  {
    id: 'npm-token',
    label: 'npm access token',
    pattern: /\bnpm_[A-Za-z0-9]{36}\b/g,
    prefix: 'npm_',
    certainty: 'confirmed',
    severity: 'high',
  },
  {
    id: 'sendgrid-key',
    label: 'SendGrid API key',
    pattern: /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g,
    prefix: 'SG.',
    certainty: 'confirmed',
    severity: 'high',
  },
];

/**
 * Keys that browser code is meant to contain, such as Google Maps and Firebase keys. They are
 * protected by restricting where and for which APIs they work, not by secrecy, so they are
 * reported separately and do not keep files out of deployment packages.
 */
export const BROWSER_KEY_PATTERNS: readonly SecretPattern[] = [
  {
    id: 'google-api-key',
    label: 'Google API key',
    pattern: /\bAIza[0-9A-Za-z_-]{35}(?![A-Za-z0-9_-])/g,
    prefix: 'AIza',
    certainty: 'heuristic',
    severity: 'medium',
  },
];

const BROWSER_KEY_VALUES = BROWSER_KEY_PATTERNS.map(
  (entry) => new RegExp(`^(?:${entry.pattern.source})$`),
);

/** True when a whole value is a key meant for browsers, such as a Firebase `apiKey`. */
export function isBrowserKey(value: string): boolean {
  return BROWSER_KEY_VALUES.some((pattern) => pattern.test(value));
}

/** Values in documentation, such as AWS's `AKIAIOSFODNN7EXAMPLE`, are not credentials. */
export function isDocumentedExample(token: string): boolean {
  return token.includes('EXAMPLE');
}

/**
 * A PEM private key: the BEGIN line (group 1), optional header lines, then the start of a base64
 * body. Line breaks may be real or written as `\n` inside a string. A BEGIN line on its own, as in
 * libraries that assemble PEM text, is not a key.
 */
export const PRIVATE_KEY =
  /(-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY(?: BLOCK)?-----)(?:\s|\\[rn])+(?:[A-Za-z-]+: [^\r\n\\]*(?:\s|\\[rn])+)*[A-Za-z0-9+/]{40}/g;
/** Scheme (group 1), with an optional driver such as `+pymysql`, user (2) and password (3). */
export const CONNECTION_STRING =
  /\b(postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?)(?:\+[a-z0-9]+)?:\/\/([^:\s/@'"`]*):([^@\s'"`]+)@/g;
/** A secret-like name (group 1), possibly with a prefix such as `JWT_` or `admin`, and its value (2). */
export const ASSIGNMENT =
  /(?<![A-Za-z0-9_-])([A-Za-z0-9_-]*?(?:password|passwd|db_pass|secret(?:[_-]?access)?(?:[_-]?key)?|api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret))\b["']?\s*[:=]>?\s*["']([^"'\s]{8,})["']/gi;
export const NPMRC_TOKEN = /_authToken\s*=\s*([^\s$][^\s]*)/g;

const PLACEHOLDER =
  /^(?:x+|\*+|\.+|-+|0+|changeme|change[-_]?me|placeholder|example|sample|secret|password|passw0rd|test|testing|dummy|null|none|undefined|todo|fixme|your[-_].*|my[-_].*|<.*>|\{.*\}|\[.*\]|.*_here|!changeme!|.*example.*|.*\$\{.*|%env\(.*|process\.env.*|env\(.*)$/i;

/** True for values that are obviously not real credentials. */
export function isPlaceholder(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0) return true;
  if (PLACEHOLDER.test(trimmed)) return true;
  if (/^(.)\1+$/.test(trimmed)) return true;
  return false;
}

/**
 * True when an assigned value looks like a credential rather than a word or a rule: translations
 * such as "Passwort" and validation rules such as `required|min:8` are not.
 */
export function looksLikeSecretValue(value: string): boolean {
  if (value.includes('|')) return false;
  return /\d/.test(value) || /[^\p{L}\p{N}]/u.test(value) || value.length >= 20;
}

export function mask(prefix: string, matchLength: number): string {
  return `${prefix}${'*'.repeat(Math.min(Math.max(matchLength - prefix.length, 4), 16))}`;
}

export function lineOf(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

/**
 * Line numbers for many positions in one text. The line starts are found once, on first use, and
 * each lookup is a binary search, so a file with many matches is still read in linear time.
 */
export function lineLocator(text: string): (index: number) => number {
  let starts: number[] | null = null;
  return (index) => {
    if (starts === null) {
      starts = [0];
      for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
    }
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if ((starts[mid] ?? 0) <= index) low = mid;
      else high = mid - 1;
    }
    return low + 1;
  };
}

const SECRET_NAME = /(SECRET|PASSWORD|PASSWD|PRIVATE|TOKEN|API_KEY|APIKEY|ACCESS_KEY|CREDENTIAL)/i;
const PUBLIC_BY_DESIGN = /(PUBLISHABLE|PUBLIC_KEY|ANON_KEY|SITE_KEY|_PUBLIC_TOKEN$)/i;

/** Names of variables whose value looks like a credential, from a dotenv-style file. */
export function secretLikeVariables(env: ReadonlyMap<string, string>): string[] {
  return [...env.entries()]
    .filter(
      ([name, value]) =>
        SECRET_NAME.test(name) && !PUBLIC_BY_DESIGN.test(name) && !isPlaceholder(value),
    )
    .map(([name]) => name);
}

/** A variable exposed to browser code by its prefix whose name suggests it holds a secret. */
export function isLeakyPublicVariable(name: string): boolean {
  return SECRET_NAME.test(name) && !PUBLIC_BY_DESIGN.test(name);
}

/** Files that hold hashes and checksums that would only produce noise. */
export const SECRET_SCAN_EXCLUDED =
  /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lock|composer\.lock|poetry\.lock|uv\.lock|Pipfile\.lock|Cargo\.lock|go\.sum|Gemfile\.lock)$/;
