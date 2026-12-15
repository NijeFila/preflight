import {
  DEFAULT_LIMITS,
  formatBytes,
  isPreflightError,
  PreflightError,
  type Limits,
  type Progress,
  type Report,
} from '@nijefila/preflight';
import {
  filesFromInput,
  readDrop,
  recommendedLimits,
  type AnalysisInput,
} from '@nijefila/preflight/browser';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { client } from '../client';
import { Icon } from '../components/Icon';
import { useI18n, type UiKey } from '../i18n';
import { ANALYSIS_PHASES, presentProgress } from '../lib/progress';
import { useView } from '../lib/view';
import { Results } from './results/Results';

type Phase =
  | { kind: 'input'; error: string | null; cancelled: boolean }
  | { kind: 'working'; progress: Progress | null; controller: AbortController }
  | { kind: 'results'; report: Report };

/** Produces what to analyze; null means nothing usable was selected. */
type Prepare = (signal: AbortSignal) => Promise<AnalysisInput | null>;

const KNOWN_ERRORS = new Set([
  'input-not-found',
  'input-unreadable',
  'input-empty',
  'archive-too-large',
  'archive-malformed',
  'archive-unsafe',
  'archive-unsupported',
]);

function errorCode(error: unknown): string {
  return isPreflightError(error) && KNOWN_ERRORS.has(error.code) ? error.code : 'generic';
}

export function Analyze() {
  const [phase, setPhase] = useState<Phase>({ kind: 'input', error: null, cancelled: false });
  const limits = useMemo(() => recommendedLimits(), []);
  const active = useRef<AbortController | null>(null);

  // Leaving the page stops work in progress.
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
      client.reset();
    },
    [],
  );

  // `prepare` is called synchronously: a drop's data is only readable inside its event handler.
  const start = (prepare: Prepare): void => {
    const controller = new AbortController();
    active.current?.abort();
    active.current = controller;
    const pending = prepare(controller.signal);
    setPhase({ kind: 'working', progress: null, controller });
    const progress = presentProgress(
      (next) =>
        setPhase((current) =>
          current.kind === 'working' && current.controller === controller
            ? { ...current, progress: next }
            : current,
        ),
      controller.signal,
    );
    void (async () => {
      try {
        const input = await pending;
        if (!input)
          throw new PreflightError('input-empty', 'Nothing was selected that can be analyzed.');
        const report = await client.analyze(input, {
          limits,
          signal: controller.signal,
          onProgress: progress.update,
        });
        await progress.finish();
        if (controller.signal.aborted) return;
        if (report.project.kind === 'empty')
          setPhase({ kind: 'input', error: 'input-empty', cancelled: false });
        else setPhase({ kind: 'results', report });
      } catch (error) {
        if (active.current !== controller) return;
        if (controller.signal.aborted) {
          setPhase({ kind: 'input', error: null, cancelled: true });
          return;
        }
        setPhase({ kind: 'input', error: errorCode(error), cancelled: false });
      }
    })();
  };

  if (phase.kind === 'working')
    return (
      <Working
        progress={phase.progress}
        onCancel={() => {
          phase.controller.abort();
          client.reset();
          setPhase({ kind: 'input', error: null, cancelled: true });
        }}
      />
    );
  if (phase.kind === 'results') {
    return (
      <Results
        report={phase.report}
        onAnother={() => setPhase({ kind: 'input', error: null, cancelled: false })}
      />
    );
  }
  return (
    <Choose
      error={phase.error}
      cancelled={phase.cancelled}
      archiveLimit={limits.maxArchiveBytes ?? DEFAULT_LIMITS.maxArchiveBytes}
      limits={limits}
      onStart={start}
      onError={(code) => setPhase({ kind: 'input', error: code, cancelled: false })}
    />
  );
}

type FolderSupport = 'picker' | 'input' | 'none';

type DirectoryPicker = (options?: { mode?: 'read' }) => Promise<FileSystemDirectoryHandle>;

function directoryPicker(): DirectoryPicker | undefined {
  return (window as Window & { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker;
}

function folderSupport(): FolderSupport {
  if (directoryPicker()) return 'picker';
  // Mobile browsers report `webkitdirectory` but cannot pick folders.
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  return 'webkitdirectory' in HTMLInputElement.prototype && !mobile ? 'input' : 'none';
}

interface ChooseProps {
  error: string | null;
  cancelled: boolean;
  archiveLimit: number;
  limits: Partial<Limits>;
  onStart: (prepare: Prepare) => void;
  onError: (code: string) => void;
}

function Choose({ error, cancelled, archiveLimit, limits, onStart, onError }: ChooseProps) {
  const { t, locale } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const zipInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const folders = useMemo(folderSupport, []);
  useView(t('title.analyze'), heading);

  useEffect(() => {
    if (folderInput.current) folderInput.current.webkitdirectory = true;
  }, [folders]);

  const chooseFolder = async (): Promise<void> => {
    const picker = directoryPicker();
    if (!picker) {
      folderInput.current?.click();
      return;
    }
    let handle: FileSystemDirectoryHandle;
    try {
      handle = await picker({ mode: 'read' });
    } catch (failure) {
      // Closing the picker is not an error.
      if (failure instanceof DOMException && failure.name === 'AbortError') return;
      onError('input-unreadable');
      return;
    }
    onStart(() => Promise.resolve({ kind: 'directory-handle', handle }));
  };

  const chooseZip = (): void => zipInput.current?.click();

  return (
    <div class="page analyze">
      <h1 ref={heading} tabIndex={-1}>
        {t('analyze.title')}
      </h1>
      <p class="lead">{t('analyze.intro')}</p>

      {error && (
        <div class="alert" role="alert">
          <Icon name="warning" />
          <div>
            <p class="alert-title">{t('error.title')}</p>
            <p>{t(`error.${error}` as UiKey, { limit: formatBytes(archiveLimit, locale) })}</p>
          </div>
        </div>
      )}
      {cancelled && (
        <p class="notice" role="status">
          {t('analyze.cancelled')}
        </p>
      )}

      <button
        type="button"
        class={dragging ? 'dropzone dragging' : 'dropzone'}
        onClick={() => {
          if (folders === 'none') chooseZip();
          else void chooseFolder();
        }}
        onDragEnter={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const transfer = event.dataTransfer;
          if (!transfer) return;
          onStart(async (signal) => {
            const dropped = await readDrop(transfer, signal, limits);
            return dropped.kind === 'empty' ? null : dropped;
          });
        }}
      >
        <span class="dropzone-icons" aria-hidden="true">
          <Icon name="folder" />
          <Icon name="archive" />
        </span>
        <span class="dropzone-title">{t('analyze.drop')}</span>
        <span class="dropzone-hint">
          {folders === 'none' ? t('analyze.dropZip') : t('analyze.dropFolder')}
        </span>
      </button>

      <div class="actions">
        {folders !== 'none' && (
          <button type="button" class="button" onClick={() => void chooseFolder()}>
            <Icon name="folder" />
            {t('analyze.folder')}
          </button>
        )}
        <button type="button" class="button" onClick={chooseZip}>
          <Icon name="archive" />
          {t('analyze.zip')}
        </button>
      </div>
      {folders === 'none' && <p class="notice">{t('analyze.noFolder')}</p>}

      <ul class="plain-notes">
        <li>{t('analyze.skipped')}</li>
        <li>{t('analyze.privacy')}</li>
      </ul>

      <input
        ref={folderInput}
        type="file"
        hidden
        multiple
        onChange={(event) => {
          const list = event.currentTarget.files;
          if (!list || list.length === 0) return;
          const selection = filesFromInput(list);
          event.currentTarget.value = '';
          onStart(() =>
            Promise.resolve(
              selection.files.length > 0 || selection.skipped.length > 0
                ? { kind: 'files', selection }
                : null,
            ),
          );
        }}
      />
      <input
        ref={zipInput}
        type="file"
        hidden
        accept=".zip,application/zip,application/x-zip-compressed"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) onStart(() => Promise.resolve({ kind: 'archive', file }));
        }}
      />
    </div>
  );
}

function Working({ progress, onCancel }: { progress: Progress | null; onCancel: () => void }) {
  const { t, num } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  useView(t('title.progress'), heading);
  const phase = progress?.phase ?? 'reading';
  const index = ANALYSIS_PHASES.indexOf(phase);

  const count =
    progress?.phase === 'reading'
      ? t('progress.found', { count: num(progress.done) })
      : progress?.phase === 'scanning' && progress.total !== undefined
        ? t('progress.checked', { done: num(progress.done), total: num(progress.total) })
        : '';

  return (
    <div class="page working">
      <h1 ref={heading} tabIndex={-1}>
        {t('progress.title')}
      </h1>
      {/* Only the phase is announced; the counts change too often to be read out. */}
      <p class="phase-now" aria-live="polite">
        {t(`progress.${phase}`)}
      </p>
      <ol class="phases">
        {ANALYSIS_PHASES.map((step, position) => {
          const state = position < index ? 'done' : position === index ? 'current' : 'pending';
          return (
            <li
              key={step}
              class={`phase ${state}`}
              aria-current={state === 'current' ? 'step' : undefined}
            >
              <span class="phase-mark" aria-hidden="true">
                {state === 'done' && <Icon name="check" />}
              </span>
              <span>
                {t(`progress.${step}`)}
                <span class="visually-hidden">, {t(`progress.${state}`)}</span>
              </span>
            </li>
          );
        })}
      </ol>
      <p class="phase-count">{count}</p>
      {progress?.phase === 'scanning' && progress.total ? (
        <progress
          class="meter"
          max={progress.total}
          value={progress.done}
          aria-label={t('progress.scanning')}
        />
      ) : null}
      <div class="actions">
        <button type="button" class="button" onClick={onCancel}>
          {t('progress.cancel')}
        </button>
      </div>
      <p class="plain-note">{t('analyze.privacy')}</p>
    </div>
  );
}
