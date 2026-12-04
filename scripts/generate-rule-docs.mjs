import { writeFile } from 'node:fs/promises';
import { FRAMEWORK_RULES } from '../packages/preflight/dist/detect/rules.js';
import { FINDING_RULES } from '../packages/preflight/dist/findings/rules.js';
import { formatMessage, messageArguments } from '../packages/preflight/dist/i18n/format.js';
import { en } from '../packages/preflight/dist/i18n/en.js';
import { renderRuleDocs } from './rule-docs.mjs';

const markdown = renderRuleDocs({
  findingRules: FINDING_RULES,
  frameworkRules: FRAMEWORK_RULES,
  messages: en,
  formatMessage,
  messageArguments,
});
await writeFile(new URL('../docs/rules.md', import.meta.url), markdown);
console.log('docs/rules.md written');
