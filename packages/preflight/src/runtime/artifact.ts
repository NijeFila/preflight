import type { AnalysisContext } from '../context.js';
import { readPage } from '../findings/html.js';
import type { Artifact, FrameworkId } from '../report/types.js';
import { baseName, relativeTo } from '../source/paths.js';

const HASHED_ASSET = /[.-][A-Za-z0-9_-]{8,}\.(?:m?js|css)$/;

/** Values of `<meta name="generator">` and the tool each names. */
const GENERATOR_META: readonly [RegExp, FrameworkId][] = [
  [/^Hugo\b/i, 'hugo'],
  [/^Jekyll\b/i, 'jekyll'],
  [/^Eleventy\b/i, 'eleventy'],
  [/^Astro\b/i, 'astro'],
  [/^Gatsby\b/i, 'gatsby'],
  [/^Docusaurus\b/i, 'docusaurus'],
  [/^VitePress\b/i, 'vitepress'],
  [/^WordPress\b/i, 'wordpress'],
];

/**
 * Describes a directory of deployable files and guesses which tool produced it from the file
 * layout and generator markers. Returns null when the directory holds no files.
 */
export async function describeArtifact(
  context: AnalysisContext,
  directory: string,
): Promise<Artifact | null> {
  let files = 0;
  let bytes = 0;
  const names: string[] = [];
  for (const file of context.inventory.filesUnder(directory)) {
    files++;
    bytes += file.size;
    if (names.length < 2000) names.push(relativeTo(file.path, directory) ?? file.path);
  }
  if (files === 0) return null;
  const indexPath = context.inventory.firstFile(directory, ['index.html', 'index.htm']);
  return {
    path: directory,
    files,
    bytes,
    hasIndexHtml: indexPath !== undefined,
    generator: await guessGenerator(context, names, indexPath),
  };
}

async function guessGenerator(
  context: AnalysisContext,
  names: readonly string[],
  indexPath: string | undefined,
): Promise<FrameworkId | null> {
  const has = (prefix: string): boolean => names.some((name) => name.startsWith(prefix));
  if (has('_next/')) return 'nextjs';
  if (has('_astro/')) return 'astro';
  if (has('_app/immutable/')) return 'sveltekit';
  if (has('_nuxt/')) return 'nuxt';
  if (has('page-data/')) return 'gatsby';

  const index = indexPath ? await context.readText(indexPath) : null;
  if (index) {
    const generator = readPage(index).generator;
    for (const [pattern, id] of GENERATOR_META) if (generator && pattern.test(generator)) return id;
    if (/<app-root[\s>]|\bng-version=/.test(index)) return 'angular';
  }
  if (names.some((name) => /^assets\/index-[A-Za-z0-9_-]{8,}\.js$/.test(name))) return 'vite';
  if (names.some((name) => /^static\/js\/main\.[a-f0-9]{8,}\.js$/.test(name)))
    return 'create-react-app';
  if (names.some((name) => /^js\/chunk-vendors\.[a-f0-9]{8,}\.js$/.test(name))) return 'vue-cli';
  if (names.some((name) => /^main-[A-Z0-9]{8,}\.js$/.test(name))) return 'angular';
  return null;
}

/** True when a directory looks like generated output: hashed asset names or a known generator. */
export function looksBuilt(artifact: Artifact | null, inventoryNames: readonly string[]): boolean {
  if (!artifact) return false;
  return (
    artifact.generator !== null || inventoryNames.some((name) => HASHED_ASSET.test(baseName(name)))
  );
}

export function fileNamesUnder(context: AnalysisContext, directory: string, cap = 2000): string[] {
  const names: string[] = [];
  for (const file of context.inventory.filesUnder(directory)) {
    names.push(file.path);
    if (names.length >= cap) break;
  }
  return names;
}
