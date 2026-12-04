import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderRuleDocs } from '../../../scripts/rule-docs.mjs';
import { FRAMEWORK_RULES } from '../src/detect/rules.js';
import { FINDING_RULES } from '../src/findings/rules.js';
import { en } from '../src/i18n/en.js';
import { formatMessage, messageArguments } from '../src/i18n/format.js';

describe('generated documentation', () => {
  it('docs/rules.md matches the rule tables (run `pnpm docs:rules` after changing a rule)', () => {
    const expected = renderRuleDocs({
      findingRules: FINDING_RULES,
      frameworkRules: FRAMEWORK_RULES,
      messages: en,
      formatMessage,
      messageArguments,
    });
    const actual = readFileSync(new URL('../../../docs/rules.md', import.meta.url), 'utf8');
    expect(actual).toBe(expected);
  });
});
