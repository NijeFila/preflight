export { analyze, type AnalyzeOptions } from './analyze.js';
export { PreflightError, isPreflightError, type PreflightErrorCode } from './errors.js';
export { DEFAULT_LIMITS, resolveLimits, type Limits } from './limits.js';
export type { Progress } from './inventory/walk.js';
export type {
  ProjectSource,
  SourceEntry,
  SourceIssue,
  SourceKind,
  EntryKind,
} from './source/source.js';
export { createMemorySource } from './source/memory.js';
export { createTreeSource, type TreeEntry, type TreeSourceOptions } from './source/tree.js';
export { normalizeEntryPath } from './source/paths.js';
export {
  openZipArchive,
  type RandomAccessReader,
  type OpenZipOptions,
} from './archive/zip-reader.js';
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
export {
  BUILTIN_PROFILES,
  CATEGORY_ORDER,
  builtinProfile,
  isBuiltinProfile,
} from './compat/builtin.js';
export {
  evaluateApp,
  evaluateCompatibility,
  recommendCategories,
  isDeployable,
} from './compat/evaluate.js';
export { FINDING_RULES, type FindingId, type FindingRule } from './findings/rules.js';
export { localizeReport } from './report/localize.js';
export {
  translate,
  messageIn,
  hasMessage,
  isLocale,
  LOCALES,
  type MessageKey,
} from './i18n/messages.js';
export { formatBytes } from './i18n/format.js';
export { VERSION } from './version.js';
export * from './report/types.js';
export {
  QUESTIONS,
  nextQuestion,
  relevantQuestions,
  pruneAnswers,
  recommendHosting,
  type Answers,
  type AdvisorQuestion,
  type QuestionId,
  type Recommendation,
} from './advisor/advisor.js';
export {
  PROMPT_TEMPLATES,
  generatePrompt,
  promptTemplates,
  type GeneratedPrompt,
  type PromptOptions,
  type PromptTemplateId,
  type TemplateAvailability,
} from './prompts/prompts.js';
export {
  planPackage,
  buildPackage,
  sha256,
  type PackagePlan,
  type PlannedFile,
  type ExcludedEntry,
  type ExclusionReason,
  type BuiltPackage,
  type DeploymentManifest,
} from './package/package.js';
export { renderHtml, renderMarkdown } from './report/render.js';
export { renderSarif, type SarifOptions } from './report/sarif.js';
export { writeZip, type ZipInput } from './archive/zip-writer.js';
