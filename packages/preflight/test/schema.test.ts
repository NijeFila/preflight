import { readdirSync, readFileSync } from 'node:fs';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';
import { BUILTIN_PROFILES } from '../src/compat/builtin.js';
import { validateProfile } from '../src/compat/profile.js';
import { localizeReport } from '../src/report/localize.js';
import { analyzeFixture } from './helpers/fixtures.js';

const read = (path: string): unknown =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const ajv = new Ajv2020({
  strict: true,
  allowUnionTypes: true,
  allErrors: true,
  formats: { 'date-time': /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/ },
});
const validateReport = ajv.compile(read('../schemas/report.v1.json') as object);
const validateProfileSchema = ajv.compile(read('../schemas/hosting-profile.v1.json') as object);
const FIXTURE_NAMES = readdirSync(new URL('../../../fixtures/', import.meta.url), {
  withFileTypes: true,
})
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);
const EXAMPLES = new URL('../../../examples/profiles/', import.meta.url);

describe('report schema', () => {
  it.each(FIXTURE_NAMES)('describes the report for %s', async (name) => {
    const report = await analyzeFixture(name, { profile: BUILTIN_PROFILES.shared });
    expect(validateReport(report), ajv.errorsText(validateReport.errors)).toBe(true);
    const serbian = localizeReport(structuredClone(report), 'sr');
    expect(validateReport(serbian), ajv.errorsText(validateReport.errors)).toBe(true);
  });
});

describe('hosting profile schema', () => {
  it('allows x- keys at every level, as the validator does', () => {
    const profile = {
      schemaVersion: 1,
      id: 'a',
      name: 'A',
      'x-plan': 'S1',
      runtimes: { php: { supported: true, 'x-note': 'FPM' } },
      static: { supported: true, 'x-cdn': true },
    };
    expect(validateProfile(profile).ok).toBe(true);
    expect(validateProfileSchema(profile), ajv.errorsText(validateProfileSchema.errors)).toBe(true);
  });

  it('accepts the built-in profiles', () => {
    for (const profile of Object.values(BUILTIN_PROFILES)) {
      expect(validateProfileSchema(profile), ajv.errorsText(validateProfileSchema.errors)).toBe(
        true,
      );
    }
  });

  it.each(readdirSync(EXAMPLES))('accepts the example %s with both validators', (file) => {
    const profile = JSON.parse(readFileSync(new URL(file, EXAMPLES), 'utf8')) as unknown;
    expect(validateProfileSchema(profile), ajv.errorsText(validateProfileSchema.errors)).toBe(true);
    expect(validateProfile(profile).ok).toBe(true);
  });

  const INVALID: [string, unknown][] = [
    ['missing name', { schemaVersion: 1, id: 'a' }],
    ['wrong schema version', { schemaVersion: 2, id: 'a', name: 'A' }],
    ['upper-case id', { schemaVersion: 1, id: 'Plan A', name: 'A' }],
    ['unknown field', { schemaVersion: 1, id: 'a', name: 'A', priceEUR: 3 }],
    ['blank name', { schemaVersion: 1, id: 'a', name: '   ' }],
    [
      'version that is not a version line',
      {
        schemaVersion: 1,
        id: 'a',
        name: 'A',
        runtimes: { php: { supported: true, versions: ['8.x'] } },
      },
    ],
    [
      'supported as text',
      { schemaVersion: 1, id: 'a', name: 'A', runtimes: { node: { supported: 'yes' } } },
    ],
    [
      'unknown database',
      { schemaVersion: 1, id: 'a', name: 'A', databases: { engines: [{ engine: 'oracle' }] } },
    ],
    ['fractional file count', { schemaVersion: 1, id: 'a', name: 'A', storage: { maxFiles: 1.5 } }],
    ['negative disk', { schemaVersion: 1, id: 'a', name: 'A', storage: { diskMB: -1 } }],
    [
      'unknown deployment method',
      { schemaVersion: 1, id: 'a', name: 'A', deployment: { methods: ['telnet'] } },
    ],
    [
      'static without supported',
      { schemaVersion: 1, id: 'a', name: 'A', static: { spaFallback: 'automatic' } },
    ],
  ];

  it.each(INVALID)('rejects a profile with %s in both validators', (_, profile) => {
    expect(validateProfileSchema(profile)).toBe(false);
    expect(validateProfile(profile).ok).toBe(false);
  });
});
