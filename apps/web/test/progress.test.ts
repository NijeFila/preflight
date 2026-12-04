import type { Progress } from '@nijefila/preflight';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANALYSIS_PHASES, presentProgress } from '../src/lib/progress';

afterEach(() => vi.useRealTimers());

describe('analysis progress presentation', () => {
  it('keeps each phase readable even when a small project finishes immediately', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    const update = vi.fn<(progress: Progress) => void>();
    const progress = presentProgress(update, new AbortController().signal);
    for (const phase of ANALYSIS_PHASES) progress.update({ phase, done: 1 });
    const finished = vi.fn();
    const completion = progress.finish().then(finished);

    expect(update.mock.calls.map(([event]) => event.phase)).toEqual(['reading']);
    await vi.advanceTimersByTimeAsync(239);
    expect(update).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(update.mock.lastCall?.[0].phase).toBe('analyzing');
    await vi.advanceTimersByTimeAsync(240);
    expect(update.mock.lastCall?.[0].phase).toBe('scanning');
    await vi.advanceTimersByTimeAsync(240);
    expect(update.mock.lastCall?.[0].phase).toBe('finishing');
    expect(finished).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(240);
    await completion;
    expect(finished).toHaveBeenCalledTimes(1);
  });

  it('uses the latest counts and never advances beyond the observed phase', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    const update = vi.fn<(progress: Progress) => void>();
    const progress = presentProgress(update, new AbortController().signal);
    progress.update({ phase: 'analyzing', done: 0 });
    progress.update({ phase: 'scanning', done: 1, total: 50 });
    progress.update({ phase: 'scanning', done: 30, total: 50 });
    await vi.advanceTimersByTimeAsync(480);
    expect(update.mock.lastCall?.[0]).toEqual({ phase: 'scanning', done: 30, total: 50 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('adds no presentation delay to phases that already took long enough', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    const update = vi.fn<(progress: Progress) => void>();
    const progress = presentProgress(update, new AbortController().signal);
    for (const phase of ANALYSIS_PHASES) {
      progress.update({ phase, done: 0 });
      await vi.advanceTimersByTimeAsync(500);
      expect(update.mock.lastCall?.[0].phase).toBe(phase);
    }
    await progress.finish();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancels queued updates and completion waits immediately', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    const controller = new AbortController();
    const update = vi.fn<(progress: Progress) => void>();
    const progress = presentProgress(update, controller.signal);
    progress.update({ phase: 'finishing', done: 0 });
    const completion = progress.finish();
    await vi.advanceTimersByTimeAsync(10);
    controller.abort();
    await completion;
    progress.update({ phase: 'scanning', done: 1 });
    expect(update).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
