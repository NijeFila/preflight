import type { RefObject } from 'preact';
import { useState } from 'preact/hooks';
import { useI18n } from '../i18n';
import { copyText, selectContents } from '../lib/files';
import { Icon } from './Icon';

/**
 * Copies with the Clipboard API. When that is unavailable or refused, the text is selected so it
 * can be copied with the keyboard, and the live message says so.
 */
export function CopyButton({
  text,
  label,
  done,
  source,
}: {
  text: string;
  label: string;
  done: string;
  source: RefObject<HTMLElement | null>;
}) {
  const { t } = useI18n();
  const [message, setMessage] = useState('');

  const copy = async (): Promise<void> => {
    setMessage('');
    if (await copyText(text)) {
      setMessage(done);
      return;
    }
    if (source.current) selectContents(source.current);
    setMessage(t('copy.manual'));
  };

  return (
    <span class="copy">
      <button type="button" class="button" onClick={() => void copy()}>
        <Icon name="copy" />
        {label}
      </button>
      <span class="copy-status" role="status">
        {message}
      </span>
    </span>
  );
}
