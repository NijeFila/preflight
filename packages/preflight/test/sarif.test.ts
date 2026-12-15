import { describe, expect, it } from 'vitest';
import { analyze } from '../src/analyze.js';
import { renderSarif } from '../src/report/sarif.js';
import { createMemorySource } from '../src/source/memory.js';
import { analyzeFixture } from './helpers/fixtures.js';

interface Sarif {
  version: string;
  runs: {
    tool: {
      driver: {
        name: string;
        version: string;
        rules: {
          id: string;
          shortDescription: { text: string };
          helpUri: string;
          defaultConfiguration: { level: string };
          properties: { tags: string[]; precision: string; 'security-severity'?: string };
        }[];
      };
    };
    results: {
      ruleId: string;
      ruleIndex: number;
      level: string;
      message: { text: string };
      locations: {
        physicalLocation: {
          artifactLocation: { uri: string; uriBaseId: string };
          region?: { startLine: number };
        };
      }[];
    }[];
  }[];
}

const parse = (text: string): Sarif => JSON.parse(text) as Sarif;

describe('SARIF output', () => {
  it('describes each rule once and reports each location', async () => {
    const report = await analyzeFixture('static-broken');
    const sarif = parse(renderSarif(report));
    expect(sarif.version).toBe('2.1.0');
    const [run] = sarif.runs;
    expect(run?.tool.driver.name).toBe('Preflight');

    const ids = run?.tool.driver.rules.map((rule) => rule.id) ?? [];
    expect(new Set(ids).size).toBe(ids.length);
    expect([...new Set(report.findings.map((f) => f.id))].sort()).toEqual([...ids].sort());

    const broken = report.findings.find((f) => f.id === 'deploy.broken-reference');
    const results = run?.results.filter((r) => r.ruleId === 'deploy.broken-reference') ?? [];
    expect(results).toHaveLength(broken?.locations.length ?? -1);
    const first = broken?.locations[0];
    expect(results[0]?.locations[0]?.physicalLocation).toEqual({
      artifactLocation: { uri: first?.path, uriBaseId: '%SRCROOT%' },
      region: { startLine: first?.line },
    });
    for (const result of run?.results ?? [])
      expect(run?.tool.driver.rules[result.ruleIndex]?.id).toBe(result.ruleId);
  });

  it('maps severities to levels and rates security findings', async () => {
    const report = await analyze(
      createMemorySource({
        'index.html': '<title>x</title>',
        'config.js': 'const key = "-----BEGIN RSA PRIVATE KEY-----\\n' + 'A'.repeat(64) + '";',
        '.DS_Store': '\u0000',
      }),
    );
    const run = parse(renderSarif(report)).runs[0];
    const rule = (id: string) => run?.tool.driver.rules.find((r) => r.id === id);
    expect(rule('secret.private-key')).toMatchObject({
      defaultConfiguration: { level: 'error' },
      properties: { tags: ['security'], precision: 'high', 'security-severity': '9.5' },
    });
    expect(rule('secret.private-key')?.helpUri).toMatch(/docs\/rules\.md#/);
    const system = run?.results.find((r) => r.ruleId === 'exposure.dev-files');
    expect(system?.level).toBe('note');
  });

  it('places paths under a folder of the repository', async () => {
    const report = await analyzeFixture('static-broken');
    const run = parse(renderSarif(report, { root: 'sites/main/' })).runs[0];
    for (const result of run?.results ?? [])
      expect(result.locations[0]?.physicalLocation.artifactLocation.uri).toMatch(/^sites\/main\//);
  });

  it('points findings inside an archive at the archive', async () => {
    const report = await analyzeFixture('static-broken');
    report.source.kind = 'archive';
    const run = parse(renderSarif(report, { root: 'build/site.zip' })).runs[0];
    const result = run?.results.find((r) => r.ruleId === 'deploy.broken-reference');
    expect(result?.locations[0]?.physicalLocation).toEqual({
      artifactLocation: { uri: 'build/site.zip', uriBaseId: '%SRCROOT%' },
    });
    expect(result?.message.text).toMatch(/^index\.html:\d+: /);
  });

  it('writes the messages in the chosen language', async () => {
    const report = await analyzeFixture('static-broken');
    const run = parse(renderSarif(report, { locale: 'sr' })).runs[0];
    const rule = run?.tool.driver.rules.find((r) => r.id === 'deploy.broken-reference');
    expect(rule?.shortDescription.text).toBe('Stranice upućuju na fajlove koji ne postoje');
  });

  it('percent-encodes paths so they are valid URIs', async () => {
    const report = await analyze(
      createMemorySource({ 'index.html': '<title>x</title>', 'docs/100% #1 draft.html': '<p>x' }),
    );
    const run = parse(renderSarif(report, { root: 'my site' })).runs[0];
    const uris = run?.results.map((r) => r.locations[0]?.physicalLocation.artifactLocation.uri);
    expect(uris).toContain('my%20site/docs/100%25%20%231%20draft.html');
  });
});
