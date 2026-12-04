import type { CheckStatus, Severity, Verdict } from '@nijefila/preflight';
import type { IconName } from '../components/Icon';

/** Visual status: always shown as icon + text + colour together. */
export type Tone = 'go' | 'caution' | 'stop' | 'unknown' | 'note';

export const TONE_ICON: Readonly<Record<Tone, IconName>> = {
  go: 'check',
  caution: 'warning',
  stop: 'cross',
  unknown: 'question',
  note: 'info',
};

const RANK: Readonly<Record<Tone, number>> = { stop: 4, caution: 3, unknown: 2, note: 1, go: 0 };

export function worstTone(tones: Iterable<Tone>, fallback: Tone = 'go'): Tone {
  let worst: Tone | null = null;
  for (const tone of tones) if (worst === null || RANK[tone] > RANK[worst]) worst = tone;
  return worst ?? fallback;
}

export function checkTone(status: CheckStatus): Tone {
  switch (status) {
    case 'met':
      return 'go';
    case 'unmet':
      return 'stop';
    case 'unknown':
      return 'unknown';
    case 'change-required':
    case 'verify':
      return 'caution';
  }
}

export function verdictTone(verdict: Verdict): Tone {
  switch (verdict) {
    case 'compatible':
      return 'go';
    case 'compatible-with-changes':
      return 'caution';
    case 'incompatible':
      return 'stop';
    case 'insufficient-information':
      return 'unknown';
  }
}

export function severityTone(severity: Severity): Tone {
  if (severity === 'critical' || severity === 'high') return 'stop';
  if (severity === 'medium') return 'caution';
  return 'note';
}
