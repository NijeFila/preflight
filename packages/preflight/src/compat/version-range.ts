/**
 * Version constraints from different ecosystems reduced to intervals, so a constraint such as
 * `^8.2`, `>=3.11,<4` or `>=20.9` can be compared with the version lines a host offers ("8.3",
 * "22"). Only the comparison "is there a version in both" is supported; that is all hosting
 * compatibility needs.
 */
export type RangeFlavor = 'npm' | 'composer' | 'pep440';

interface Interval {
  low: number;
  high: number;
}

const INFINITY = Number.POSITIVE_INFINITY;
const encode = (major: number, minor: number, patch: number): number =>
  major * 1e8 + minor * 1e4 + patch;

interface Partial {
  parts: number[];
  wildcard: boolean;
}

function parseVersion(text: string): Partial | null {
  const clean = text.trim().replace(/^v/i, '');
  if (clean === '*' || clean.toLowerCase() === 'x' || clean === '')
    return { parts: [], wildcard: true };
  const match = /^(\d+)(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(?:[-+][0-9A-Za-z.-]*)?$/.exec(clean);
  if (!match) return null;
  const parts: number[] = [];
  let wildcard = false;
  for (const piece of [match[1], match[2], match[3]]) {
    if (piece === undefined) break;
    if (/^[xX*]$/.test(piece)) {
      wildcard = true;
      break;
    }
    parts.push(Number.parseInt(piece, 10));
  }
  return { parts, wildcard };
}

function low(version: Partial): number {
  return encode(version.parts[0] ?? 0, version.parts[1] ?? 0, version.parts[2] ?? 0);
}

/** The first version after everything `version` covers: `8.2` → 8.3.0, `8` → 9.0.0, `8.2.1` → 8.2.2. */
function nextAfter(version: Partial): number {
  const [major = 0, minor = 0, patch = 0] = version.parts;
  if (version.parts.length === 0) return INFINITY;
  if (version.parts.length === 1) return encode(major + 1, 0, 0);
  if (version.parts.length === 2) return encode(major, minor + 1, 0);
  return encode(major, minor, patch + 1);
}

function comparator(token: string, flavor: RangeFlavor): Interval | null {
  const match = /^(\^|~=|~|>=|<=|>|<|===|==|=|!=)?\s*(.+)$/.exec(token.trim());
  if (!match?.[2]) return null;
  const operator = match[1] ?? '';
  const version = parseVersion(match[2]);
  if (!version) return null;
  if (version.parts.length === 0) return { low: 0, high: INFINITY };
  const [major = 0, minor = 0] = version.parts;

  switch (operator) {
    case '':
    case '=':
    case '==':
    case '===':
      return { low: low(version), high: nextAfter(version) };
    case '>=':
      return { low: low(version), high: INFINITY };
    case '>':
      // npm reads `>3.8` as `>=3.9.0`; PEP 440 and Composer as anything above 3.8.0.
      return { low: flavor === 'npm' ? nextAfter(version) : low(version) + 1, high: INFINITY };
    case '<=':
      return { low: 0, high: nextAfter(version) };
    case '<':
      return { low: 0, high: low(version) };
    case '^': {
      if (major > 0 || version.parts.length === 1)
        return { low: low(version), high: encode(major + 1, 0, 0) };
      if (minor > 0 || version.parts.length === 2)
        return { low: low(version), high: encode(0, minor + 1, 0) };
      return { low: low(version), high: nextAfter(version) };
    }
    case '~':
      // Composer's `~8.2` means >=8.2 <9.0; npm's means >=8.2.0 <8.3.0.
      if (flavor === 'composer' && version.parts.length === 2)
        return { low: low(version), high: encode(major + 1, 0, 0) };
      if (version.parts.length === 1) return { low: low(version), high: encode(major + 1, 0, 0) };
      return { low: low(version), high: encode(major, minor + 1, 0) };
    case '~=': {
      // PEP 440 compatible release: drop the last component and allow anything below it.
      const kept = version.parts.slice(0, -1);
      if (kept.length === 0) return null;
      return { low: low(version), high: nextAfter({ parts: kept, wildcard: false }) };
    }
    default:
      return null;
  }
}

function intersect(a: Interval, b: Interval): Interval | null {
  const result = { low: Math.max(a.low, b.low), high: Math.min(a.high, b.high) };
  return result.low < result.high ? result : null;
}

function comparatorIntervals(token: string, flavor: RangeFlavor): Interval[] | null {
  const exclusion = /^!=\s*(.+)$/.exec(token);
  if (!exclusion) {
    const interval = comparator(token, flavor);
    return interval ? [interval] : null;
  }
  if (flavor === 'npm') return null;
  const version = parseVersion(exclusion[1] ?? '');
  if (!version) return null;
  const end = version.wildcard
    ? nextAfter(version)
    : encode(version.parts[0] ?? 0, version.parts[1] ?? 0, (version.parts[2] ?? 0) + 1);
  return [
    { low: 0, high: low(version) },
    { low: end, high: INFINITY },
  ].filter((interval) => interval.low < interval.high);
}

/** Parses a constraint into a union of intervals, or null when it cannot be understood. */
export function parseRange(range: string, flavor: RangeFlavor): Interval[] | null {
  const alternatives = range.split(/\s*\|\|?\s*/);
  const union: Interval[] = [];
  for (const alternative of alternatives) {
    const hyphen = /^\s*(\S+)\s+-\s+(\S+)\s*$/.exec(alternative);
    const tokens = hyphen
      ? [`>=${hyphen[1] ?? ''}`, `<=${hyphen[2] ?? ''}`]
      : alternative
          .split(flavor === 'pep440' ? /\s*,\s*/ : /\s*,\s*|\s+(?![\d*xX])/)
          .map((token) => token.trim())
          .filter((token) => token !== '');
    let intervals: Interval[] = [{ low: 0, high: INFINITY }];
    for (const token of tokens) {
      const next = comparatorIntervals(token, flavor);
      if (!next) return null;
      intervals = intervals.flatMap((current) =>
        next.flatMap((candidate) => {
          const intersection = intersect(current, candidate);
          return intersection ? [intersection] : [];
        }),
      );
    }
    union.push(...intervals);
  }
  return union;
}

/**
 * The host version lines (e.g. `["8.1", "8.2", "8.3"]`) that satisfy `range`. A line matches
 * when any release on it does, so `>=8.2.5` matches "8.2". Returns null when the range cannot be
 * parsed.
 */
export function matchingVersions(
  range: string,
  available: readonly string[],
  flavor: RangeFlavor,
): string[] | null {
  const intervals = parseRange(range, flavor);
  if (!intervals) return null;
  return available.filter((line) => {
    const version = parseVersion(line);
    if (!version) return false;
    const lineInterval = { low: low(version), high: nextAfter(version) };
    return intervals.some((interval) => intersect(interval, lineInterval) !== null);
  });
}

export function flavorFor(runtime: string): RangeFlavor {
  if (runtime === 'php') return 'composer';
  if (runtime === 'python') return 'pep440';
  return 'npm';
}
