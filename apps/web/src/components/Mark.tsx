import type { ComponentChildren } from 'preact';
import { TONE_ICON, type Tone } from '../lib/status';
import { Icon } from './Icon';

/** A status shown as icon, text and colour together, never colour alone. */
export function Mark({
  tone,
  children,
  class: className,
}: {
  tone: Tone;
  children: ComponentChildren;
  class?: string;
}) {
  return (
    <span class={`mark tone-${tone}${className ? ` ${className}` : ''}`}>
      <Icon name={TONE_ICON[tone]} />
      <span>{children}</span>
    </span>
  );
}
