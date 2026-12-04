export { analyze, type AnalyzeOptions } from './analyze.js';
export { PreflightError, isPreflightError, type PreflightErrorCode } from './errors.js';
export { DEFAULT_LIMITS, resolveLimits, type Limits } from './limits.js';
export type { Progress } from './inventory/walk.js';
export type { ProjectSource, SourceEntry, SourceIssue, SourceKind, EntryKind } from './source/source.js';
export { createMemorySource } from './source/memory.js';
export { createTreeSource, type TreeEntry, type TreeSourceOptions } from './source/tree.js';
export { normalizeEntryPath } from './source/paths.js';
export { openZipArchive, type RandomAccessReader, type OpenZipOptions } from './archive/zip-reader.js';
export {
  validateProfile,
  parseProfile,
  HOSTING_CATEGORIES,
  PROFILE_SCHEMA_VERSION,
  type HostingProfile,
  type HostingCategory,
  type ProfileIssue,
  type RuntimeSupport,
  type PhpSupport,
} from './compat/profile.js';
export { BUILTIN_PROFILES, CATEGORY_ORDER, builtinProfile } from './compat/builtin.js';
export { evaluateApp, evaluateCompatibility, recommendCategories, isDeployable } from './compat/evaluate.js';
export { FINDING_RULES, type FindingId, type FindingRule } from './findings/rules.js';
export { localizeReport } from './report/localize.js';
export { translate, isLocale, LOCALES, type MessageKey } from './i18n/messages.js';
export { VERSION } from './version.js';
export * from './report/types.js';
