import type { AnalysisContext } from '../context.js';
import { getDependency, type ManifestFacts } from '../manifests/manifests.js';
import { explain } from '../i18n/messages.js';
import type {
  Ambiguity,
  Confidence,
  DetectedFramework,
  Evidence,
  FrameworkId,
  FrameworkRole,
} from '../report/types.js';
import { joinPath, relativeTo } from '../source/paths.js';
import type { AppFiles } from './app-files.js';
import {
  EXCLUSIVE_ROLES,
  FRAMEWORK_NAMES,
  FRAMEWORK_RULES,
  ROLE_PRECEDENCE,
  type FrameworkRule,
  type Signal,
  type Strength,
} from './rules.js';

interface Match {
  strength: Strength;
  evidence: Evidence;
  fromDependency: boolean;
}

export interface Detection {
  frameworks: DetectedFramework[];
  primary: FrameworkId | null;
  ambiguities: Ambiguity[];
}

const CONFIDENCE_RANK: Record<Confidence, number> = { high: 3, medium: 2, low: 1 };

/** Code in these folders tests, mocks or demonstrates the application; it is not the application. */
const NOT_APPLICATION_CODE =
  /(^|\/)(test|tests|__tests__|spec|specs|e2e|cypress|playwright|mocks?|__mocks__|fixtures?|examples?|stories)\//;

/**
 * Confidence from the matched signals. A framework seen only through dependency declarations is
 * never more than `medium`: packages get installed and forgotten, and a dependency says nothing
 * about how a project is built or served.
 */
export function confidenceOf(matches: readonly Match[]): Confidence | null {
  const strong = matches.filter((m) => m.strength === 'strong').length;
  const supporting = matches.length - strong;
  let confidence: Confidence | null = null;
  if (strong >= 2 || (strong >= 1 && supporting >= 1)) confidence = 'high';
  else if (strong === 1 || supporting >= 2) confidence = 'medium';
  else if (supporting === 1) confidence = 'low';
  if (confidence === 'high' && matches.every((m) => m.fromDependency)) confidence = 'medium';
  return confidence;
}

async function evaluateSignal(
  signal: Signal,
  rule: FrameworkRule,
  context: AnalysisContext,
  manifests: ManifestFacts,
  files: AppFiles,
): Promise<Match | null> {
  const root = files.root;
  switch (signal.type) {
    case 'dependency': {
      for (const name of signal.names) {
        const found = getDependency(manifests, signal.ecosystem, name);
        if (found) {
          const detail = found.version ? `${found.name}@${found.version}` : found.name;
          // A server framework installed only for development (a mock API, a test server) does
          // not say that the application runs on it.
          const devOnlyServer = found.dev && rule.role === 'backend';
          return {
            strength: devOnlyServer ? 'supporting' : signal.strength,
            fromDependency: true,
            evidence: {
              kind: 'dependency',
              path: found.file,
              detail: found.dev ? `${detail} (dev)` : detail,
            },
          };
        }
      }
      return null;
    }
    case 'file': {
      const path = context.inventory.firstFile(root, signal.paths);
      return path
        ? { strength: signal.strength, fromDependency: false, evidence: { kind: 'file', path } }
        : null;
    }
    case 'directory': {
      for (const relative of signal.paths) {
        const path = joinPath(root, relative);
        if (context.inventory.directories.has(path)) {
          return {
            strength: signal.strength,
            fromDependency: false,
            evidence: { kind: 'directory', path },
          };
        }
      }
      return null;
    }
    case 'script': {
      const scripts = manifests.npm?.scripts ?? {};
      for (const [name, command] of Object.entries(scripts)) {
        if (signal.pattern.test(command)) {
          return {
            strength: signal.strength,
            fromDependency: false,
            evidence: {
              kind: 'script',
              path: manifests.npm?.file ?? 'package.json',
              detail: `${name}: ${command}`,
            },
          };
        }
      }
      return null;
    }
    case 'content': {
      for (const relative of signal.paths) {
        const path = joinPath(root, relative);
        const text = await context.readText(path);
        if (text !== null && signal.pattern.test(text)) {
          return {
            strength: signal.strength,
            fromDependency: false,
            evidence: { kind: 'content', path, detail: signal.label },
          };
        }
      }
      return null;
    }
    case 'code': {
      for (const path of files.source(signal.extensions)) {
        if (NOT_APPLICATION_CODE.test(relativeTo(path, root) ?? path)) continue;
        const text = await context.readText(path);
        if (text !== null && signal.pattern.test(text)) {
          return {
            strength: signal.strength,
            fromDependency: false,
            evidence: { kind: 'content', path, detail: signal.label },
          };
        }
      }
      return null;
    }
  }
}

async function evaluateRule(
  rule: FrameworkRule,
  context: AnalysisContext,
  manifests: ManifestFacts,
  files: AppFiles,
): Promise<DetectedFramework | null> {
  const matches: Match[] = [];
  for (const signal of rule.signals) {
    const match = await evaluateSignal(signal, rule, context, manifests, files);
    if (match) matches.push(match);
  }
  const confidence = confidenceOf(matches);
  if (confidence === null || confidence === 'low') return null;
  const versionSource = rule.version
    ? getDependency(manifests, rule.version.ecosystem, rule.version.name)
    : undefined;
  return {
    id: rule.id,
    name: rule.name,
    role: rule.role,
    confidence,
    version: versionSource?.version ? versionSource.version : null,
    evidence: matches.map((m) => m.evidence),
  };
}

export async function detectFrameworks(
  context: AnalysisContext,
  manifests: ManifestFacts,
  files: AppFiles,
): Promise<Detection> {
  const found: DetectedFramework[] = [];
  for (const rule of FRAMEWORK_RULES) {
    const detected = await evaluateRule(rule, context, manifests, files);
    if (detected) found.push(detected);
  }

  const superseded = new Set<FrameworkId>();
  for (const framework of found) {
    const rule = FRAMEWORK_RULES.find((r) => r.id === framework.id);
    for (const id of rule?.supersedes ?? []) superseded.add(id);
    const conditional = rule?.supersedesWith;
    if (conditional?.names.some((name) => getDependency(manifests, conditional.ecosystem, name))) {
      for (const id of conditional.ids) superseded.add(id);
    }
  }
  const frameworks = found.filter((f) => !superseded.has(f.id));

  // A page next to a build tool's configuration is the build's input, not a finished site.
  if (!frameworks.some((f) => f.role !== 'container')) {
    const page = context.inventory.firstFile(files.root, ['index.html', 'index.htm']);
    if (page) {
      frameworks.push({
        id: 'static-html',
        name: FRAMEWORK_NAMES['static-html'],
        role: 'static-site-generator',
        confidence: manifests.npm ? 'medium' : 'high',
        version: null,
        evidence: [{ kind: 'file', path: page }],
      });
    }
  }

  const ambiguities: Ambiguity[] = [];
  const winners = new Map<FrameworkRole, DetectedFramework | null>();
  for (const role of ROLE_PRECEDENCE) {
    const candidates = frameworks.filter((f) => f.role === role);
    if (candidates.length === 0) continue;
    if (candidates.length === 1 || !EXCLUSIVE_ROLES.has(role)) {
      winners.set(role, strongest(candidates));
      continue;
    }
    const high = candidates.filter((c) => c.confidence === 'high');
    if (high.length === 1 && high[0]) {
      winners.set(role, high[0]);
      continue;
    }
    winners.set(role, null);
    ambiguities.push({
      role,
      candidates: candidates.map((c) => c.id),
      explanation: explain('detect.ambiguous', {
        role,
        candidates: candidates.map((c) => c.name).join(', '),
      }),
    });
  }

  let primary: FrameworkId | null = null;
  for (const role of ROLE_PRECEDENCE) {
    if (!winners.has(role)) continue;
    primary = winners.get(role)?.id ?? null;
    break;
  }
  frameworks.sort(
    (a, b) =>
      ROLE_PRECEDENCE.indexOf(a.role) - ROLE_PRECEDENCE.indexOf(b.role) ||
      CONFIDENCE_RANK[b.confidence] - CONFIDENCE_RANK[a.confidence],
  );
  return { frameworks, primary, ambiguities };
}

function strongest(candidates: readonly DetectedFramework[]): DetectedFramework | null {
  let best: DetectedFramework | null = null;
  for (const candidate of candidates) {
    if (!best || CONFIDENCE_RANK[candidate.confidence] > CONFIDENCE_RANK[best.confidence])
      best = candidate;
  }
  return best;
}
