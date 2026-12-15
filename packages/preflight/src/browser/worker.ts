import { analyze } from '../analyze.js';
import type { HostingProfile } from '../compat/profile.js';
import { PreflightError, isPreflightError } from '../errors.js';
import type { Progress } from '../inventory/walk.js';
import type { Limits } from '../limits.js';
import {
  buildPackage,
  planPackage,
  type BuiltPackage,
  type PackagePlan,
} from '../package/package.js';
import type { Locale, Report } from '../report/types.js';
import type { ProjectSource } from '../source/source.js';
import {
  sourceFromDirectoryHandle,
  sourceFromFiles,
  sourceFromZip,
  type SelectedFiles,
} from './sources.js';

export type AnalysisInput =
  | { kind: 'files'; selection: SelectedFiles }
  | { kind: 'archive'; file: File }
  | { kind: 'directory-handle'; handle: FileSystemDirectoryHandle };

export interface WorkerAnalyzeOptions {
  limits?: Partial<Limits>;
  locale?: Locale;
  profile?: HostingProfile;
}

export interface WorkerPackageOptions {
  app?: string;
  include?: string[];
  locale?: Locale;
  name?: string;
}

type Request =
  | { type: 'analyze'; id: number; input: AnalysisInput; options: WorkerAnalyzeOptions }
  | { type: 'plan'; id: number; options: WorkerPackageOptions }
  | { type: 'build'; id: number; options: WorkerPackageOptions };

type Response =
  | { type: 'progress'; id: number; progress: Progress }
  | { type: 'report'; id: number; report: Report }
  | { type: 'plan'; id: number; plan: PackagePlan }
  | { type: 'built'; id: number; result: BuiltPackage }
  | { type: 'error'; id: number; code: string; message: string };

interface WorkerScope {
  postMessage(message: Response, transfer?: Transferable[]): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<Request>) => void): void;
}

const PROGRESS_INTERVAL_MS = 100;

/**
 * Runs inside a dedicated worker. Keeps the last analysed source in memory so a deployment
 * package can be made from it without asking for the files again.
 */
export function serveAnalysisWorker(
  scope: WorkerScope = globalThis as unknown as WorkerScope,
): void {
  // The last analysis, replaced as a whole so a package is always built from one project even
  // when a new analysis starts while it is being built.
  let last: { source: ProjectSource; report: Report; limits?: Partial<Limits> } | null = null;

  const fail = (id: number, error: unknown): void => {
    const code = isPreflightError(error) ? error.code : 'internal';
    const message = error instanceof Error ? error.message : String(error);
    scope.postMessage({ type: 'error', id, code, message });
  };

  scope.addEventListener('message', (event) => {
    const request = event.data;
    void (async () => {
      try {
        if (request.type === 'analyze') {
          const limits = request.options.limits;
          const opened =
            request.input.kind === 'files'
              ? sourceFromFiles(request.input.selection)
              : request.input.kind === 'archive'
                ? await sourceFromZip(
                    request.input.file,
                    request.input.file.name,
                    limits ? { limits } : {},
                  )
                : sourceFromDirectoryHandle(request.input.handle);
          let lastSent = 0;
          let lastPhase: Progress['phase'] | undefined;
          const result = await analyze(opened, {
            ...request.options,
            onProgress: (progress) => {
              const now = Date.now();
              if (
                progress.phase === lastPhase &&
                now - lastSent < PROGRESS_INTERVAL_MS &&
                (progress.total === undefined || progress.done < progress.total)
              )
                return;
              lastSent = now;
              lastPhase = progress.phase;
              scope.postMessage({ type: 'progress', id: request.id, progress });
            },
          });
          last = { source: opened, report: result, ...(limits ? { limits } : {}) };
          scope.postMessage({ type: 'report', id: request.id, report: result });
          return;
        }
        if (!last)
          throw new PreflightError('options-invalid', 'Analyze a project before packaging it.');
        const { source, report, limits } = last;
        const plan = await planPackage(source, report, {
          ...request.options,
          ...(limits ? { limits } : {}),
        });
        if (request.type === 'plan') {
          scope.postMessage({ type: 'plan', id: request.id, plan });
          return;
        }
        const built = await buildPackage(source, plan, report, {
          ...(request.options.locale ? { locale: request.options.locale } : {}),
          ...(request.options.name ? { name: request.options.name } : {}),
        });
        scope.postMessage({ type: 'built', id: request.id, result: built }, [
          built.zip.buffer as ArrayBuffer,
        ]);
      } catch (error) {
        fail(request.id, error);
      }
    })();
  });
}

export interface AnalyzeCallOptions extends WorkerAnalyzeOptions {
  onProgress?: (progress: Progress) => void;
  /** Aborting terminates the worker; the next call starts a fresh one. */
  signal?: AbortSignal;
}

/**
 * Main-thread side of the worker protocol. `createWorker` is called lazily and again after a
 * cancellation, because terminating the worker is the only way to stop work that is in progress.
 */
export class AnalysisClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private readonly pending = new Map<
    number,
    {
      resolve: (value: Response) => void;
      reject: (error: Error) => void;
      onProgress?: (p: Progress) => void;
    }
  >();

  constructor(private readonly createWorker: () => Worker) {}

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = this.createWorker();
    worker.addEventListener('message', (event: MessageEvent<Response>) => {
      const message = event.data;
      const entry = this.pending.get(message.id);
      if (!entry) return;
      if (message.type === 'progress') {
        entry.onProgress?.(message.progress);
        return;
      }
      this.pending.delete(message.id);
      if (message.type === 'error')
        entry.reject(new PreflightError(message.code as PreflightError['code'], message.message));
      else entry.resolve(message);
    });
    worker.addEventListener('error', (event) => {
      const error = new PreflightError(
        'input-unreadable',
        event.message || 'The analysis worker stopped unexpectedly.',
      );
      for (const entry of this.pending.values()) entry.reject(error);
      this.pending.clear();
      this.reset();
    });
    this.worker = worker;
    return worker;
  }

  private call(
    request: Request,
    onProgress?: (p: Progress) => void,
    signal?: AbortSignal,
  ): Promise<Response> {
    if (signal?.aborted)
      return Promise.reject(new PreflightError('aborted', 'The analysis was cancelled.'));
    const worker = this.ensureWorker();
    return new Promise<Response>((resolve, reject) => {
      const onAbort = (): void => this.reset();
      const cleanup = (): void => {
        this.pending.delete(request.id);
        signal?.removeEventListener('abort', onAbort);
      };
      const fail = (error: Error): void => {
        cleanup();
        reject(error);
      };
      this.pending.set(request.id, {
        resolve: (response) => {
          cleanup();
          resolve(response);
        },
        reject: fail,
        ...(onProgress ? { onProgress } : {}),
      });
      signal?.addEventListener('abort', onAbort, { once: true });
      try {
        worker.postMessage(request);
      } catch (error) {
        fail(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  async analyze(input: AnalysisInput, options: AnalyzeCallOptions = {}): Promise<Report> {
    const { onProgress, signal, ...rest } = options;
    const response = await this.call(
      { type: 'analyze', id: this.nextId++, input, options: rest },
      onProgress,
      signal,
    );
    if (response.type !== 'report')
      throw new PreflightError('input-unreadable', 'Unexpected worker response.');
    return response.report;
  }

  async planPackage(options: WorkerPackageOptions = {}): Promise<PackagePlan> {
    const response = await this.call({ type: 'plan', id: this.nextId++, options });
    if (response.type !== 'plan')
      throw new PreflightError('input-unreadable', 'Unexpected worker response.');
    return response.plan;
  }

  async buildPackage(
    options: WorkerPackageOptions = {},
    signal?: AbortSignal,
  ): Promise<BuiltPackage> {
    const response = await this.call(
      { type: 'build', id: this.nextId++, options },
      undefined,
      signal,
    );
    if (response.type !== 'built')
      throw new PreflightError('input-unreadable', 'Unexpected worker response.');
    return response.result;
  }

  /** Stops any work in progress. Pending calls are rejected; the analysed project is forgotten. */
  reset(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const entry of this.pending.values())
      entry.reject(new PreflightError('aborted', 'The analysis was cancelled.'));
    this.pending.clear();
  }
}
