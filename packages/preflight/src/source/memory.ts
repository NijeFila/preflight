import { PreflightError } from '../errors.js';
import { normalizeEntryPath } from './paths.js';
import type { ProjectSource } from './source.js';
import { createTreeSource, type TreeEntry } from './tree.js';

const encoder = new TextEncoder();

/**
 * A project held in memory, keyed by relative path. Useful for tests, for server-side
 * integrations that already hold uploaded files, and for analysing generated content.
 */
export function createMemorySource(
  files: Readonly<Record<string, string | Uint8Array>>,
  name = 'project',
): ProjectSource {
  const entries: TreeEntry<Uint8Array>[] = [];
  for (const [rawPath, content] of Object.entries(files)) {
    const normalized = normalizeEntryPath(rawPath);
    if (!normalized.ok || normalized.directory) {
      throw new PreflightError(
        'options-invalid',
        `"${rawPath}" is not a valid relative file path.`,
      );
    }
    const bytes = typeof content === 'string' ? encoder.encode(content) : content;
    entries.push({ path: normalized.path, kind: 'file', size: bytes.byteLength, handle: bytes });
  }
  return createTreeSource({
    kind: 'memory',
    name,
    entries,
    read: (bytes) => Promise.resolve(bytes),
  });
}
