import type { Progress } from '@nijefila/preflight';

export const ANALYSIS_PHASES: readonly Progress['phase'][] = [
  'reading',
  'analyzing',
  'scanning',
  'finishing',
];

const PHASE_DURATION_MS = 240;

function pause(duration: number, signal: AbortSignal): Promise<void> {
  if (duration <= 0 || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, duration);
    signal.addEventListener('abort', done, { once: true });
  });
}

/** Keeps completed phases readable without delaying the analysis itself. */
export function presentProgress(onProgress: (progress: Progress) => void, signal: AbortSignal) {
  const latest = new Map<Progress['phase'], Progress>();
  let displayed: Progress['phase'] = 'reading';
  let queued = 0;
  let displayedAt = performance.now();
  let transitions = Promise.resolve();

  const remaining = (): number => PHASE_DURATION_MS - (performance.now() - displayedAt);

  return {
    update: (progress: Progress): void => {
      if (signal.aborted) return;
      latest.set(progress.phase, progress);
      const target = ANALYSIS_PHASES.indexOf(progress.phase);
      while (queued < target) {
        const phase = ANALYSIS_PHASES[++queued];
        if (!phase) break;
        transitions = transitions.then(async () => {
          await pause(remaining(), signal);
          if (signal.aborted) return;
          displayed = phase;
          displayedAt = performance.now();
          onProgress(latest.get(phase) ?? { phase, done: 0 });
        });
      }
      if (displayed === progress.phase) onProgress(progress);
    },
    async finish(): Promise<void> {
      await transitions;
      await pause(remaining(), signal);
    },
  };
}
