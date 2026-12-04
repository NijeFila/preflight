import { describe, expect, it, vi } from 'vitest';
import { AnalysisClient, serveAnalysisWorker, type AnalysisInput } from '../src/browser/worker.js';
import { analyze } from '../src/analyze.js';
import { createMemorySource } from '../src/source/memory.js';

class TestWorker extends EventTarget {
  readonly postMessage = vi.fn<(request: { id: number }) => void>();
  readonly terminate = vi.fn<() => void>();

  respond(response: { type: string; id: number; [key: string]: unknown }): void {
    this.dispatchEvent(new MessageEvent('message', { data: response }));
  }
}

const input: AnalysisInput = { kind: 'files', selection: { name: 'site', files: [], skipped: [] } };

describe('analysis worker client', () => {
  it('removes a completed call abort listener before another call starts', async () => {
    const worker = new TestWorker();
    const client = new AnalysisClient(() => worker as unknown as Worker);
    const controller = new AbortController();
    const report = await analyze(createMemorySource({ 'index.html': '<h1>Site</h1>' }));
    const first = client.analyze(input, { signal: controller.signal });
    worker.respond({ type: 'report', id: 1, report });
    await expect(first).resolves.toBe(report);

    const second = client.planPackage();
    controller.abort();
    expect(worker.terminate).not.toHaveBeenCalled();
    worker.respond({ type: 'plan', id: 2, plan: { files: [] } });
    await expect(second).resolves.toEqual({ files: [] });
    client.reset();
  });

  it('cleans up a call when posting it to the worker fails', async () => {
    const worker = new TestWorker();
    worker.postMessage.mockImplementationOnce(() => {
      throw new DOMException('Cannot clone input.', 'DataCloneError');
    });
    const client = new AnalysisClient(() => worker as unknown as Worker);
    const controller = new AbortController();
    await expect(client.analyze(input, { signal: controller.signal })).rejects.toMatchObject({
      name: 'DataCloneError',
    });
    controller.abort();
    expect(worker.terminate).not.toHaveBeenCalled();
    client.reset();
  });

  it('rejects every pending call when cancelled and starts a new worker next time', async () => {
    const workers = [new TestWorker(), new TestWorker()];
    const createWorker = vi.fn(
      () => workers[createWorker.mock.calls.length - 1] as unknown as Worker,
    );
    const client = new AnalysisClient(createWorker);
    const controller = new AbortController();
    const first = client.analyze(input, { signal: controller.signal });
    const other = client.planPackage();
    const firstRejection = expect(first).rejects.toMatchObject({ code: 'aborted' });
    const otherRejection = expect(other).rejects.toMatchObject({ code: 'aborted' });
    controller.abort();
    await Promise.all([firstRejection, otherRejection]);
    expect(workers[0]?.terminate).toHaveBeenCalledOnce();

    const next = client.planPackage();
    workers[1]?.respond({ type: 'plan', id: 3, plan: { files: [] } });
    await expect(next).resolves.toEqual({ files: [] });
    expect(createWorker).toHaveBeenCalledTimes(2);
    client.reset();
  });
});

describe('analysis worker progress', () => {
  it('reports every phase even when a small project finishes within the throttle interval', async () => {
    const requests: { listener?: (event: MessageEvent) => void } = {};
    const phases: string[] = [];
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => {
      finish = resolve;
    });
    serveAnalysisWorker({
      addEventListener(_type, listener) {
        requests.listener = listener;
      },
      postMessage(message) {
        if (message.type === 'progress') phases.push(message.progress.phase);
        if (message.type === 'report' || message.type === 'error') finish();
      },
    });
    requests.listener?.(
      new MessageEvent('message', {
        data: {
          type: 'analyze',
          id: 1,
          options: {},
          input: {
            kind: 'files',
            selection: {
              name: 'site',
              skipped: [],
              files: [{ path: 'index.html', file: new Blob(['<h1>Site</h1>']) }],
            },
          },
        },
      }),
    );
    await finished;
    expect([...new Set(phases)]).toEqual(['reading', 'analyzing', 'scanning', 'finishing']);
  });
});
