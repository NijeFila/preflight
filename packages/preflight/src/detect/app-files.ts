import type { Inventory } from '../inventory/inventory.js';
import { depthOf, extensionOf, relativeTo } from '../source/paths.js';

/** Directories holding build output or published assets rather than source code. */
const NON_SOURCE_SEGMENT =
  /^(dist|build|out|\.output|_site|public|static|storage|bower_components|assets)$/;
const MAX_SOURCE_FILE_BYTES = 512 * 1024;
const MAX_FILES_PER_EXTENSION = 400;

/**
 * The files that belong to one application root, i.e. excluding nested roots. Source-code lookups
 * skip output folders, minified files and very large files, which are generated rather than
 * written.
 */
export class AppFiles {
  readonly all: readonly string[];
  private readonly byExtension = new Map<string, string[]>();

  constructor(
    readonly root: string,
    inventory: Inventory,
    nestedRoots: readonly string[],
  ) {
    const all: string[] = [];
    for (const file of inventory.files.values()) {
      const relative = relativeTo(file.path, root);
      if (relative === null) continue;
      if (nestedRoots.some((nested) => relativeTo(file.path, nested) !== null)) continue;
      all.push(file.path);
      if (file.size > MAX_SOURCE_FILE_BYTES || /\.min\.[a-z]+$/.test(file.path)) continue;
      const segments = relative.split('/').slice(0, -1);
      const extension = extensionOf(file.path);
      // PHP in public/ is the site's code, served from the web root, not a published asset.
      const servedCode = extension === 'php' && segments[0] === 'public';
      if (!servedCode && segments.some((segment) => NON_SOURCE_SEGMENT.test(segment))) continue;
      const list = this.byExtension.get(extension);
      if (list) list.push(file.path);
      else this.byExtension.set(extension, [file.path]);
    }
    for (const list of this.byExtension.values()) {
      list.sort((a, b) => depthOf(a) - depthOf(b) || a.localeCompare(b));
      list.splice(MAX_FILES_PER_EXTENSION);
    }
    this.all = all;
  }

  /** Source files with the given extensions, shallowest first, capped per extension. */
  source(extensions: readonly string[]): string[] {
    return extensions.flatMap((extension) => this.byExtension.get(extension) ?? []);
  }

  /** Source files under a directory relative to the app root. */
  sourceUnder(directory: string, extensions: readonly string[]): string[] {
    const absolute = this.root === '' ? directory : `${this.root}/${directory}`;
    return this.source(extensions).filter((path) => relativeTo(path, absolute) !== null);
  }
}
