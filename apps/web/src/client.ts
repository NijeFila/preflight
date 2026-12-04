import { AnalysisClient } from '@nijefila/preflight/browser';

/**
 * One worker for the whole page. It keeps the last analysed project so a deployment package can
 * be made from it; cancelling terminates it and the next call starts a fresh one.
 */
export const client = new AnalysisClient(
  () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
);
