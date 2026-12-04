export function renderRuleDocs(input: {
  findingRules: Readonly<Record<string, { category: string; severity: string; certainty: string }>>;
  frameworkRules: readonly unknown[];
  messages: Readonly<Record<string, string>>;
  formatMessage: (
    template: string,
    params: Record<string, string | number>,
    locale: 'en' | 'sr',
  ) => string;
  messageArguments: (template: string) => Map<string, string>;
}): string;
