import type { RefObject } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

let firstView = true;

/**
 * Sets the document title and moves focus to the view's heading, so keyboard and screen reader
 * users start reading at the new content. The view shown on page load keeps the browser's
 * default focus.
 */
export function useView(title: string, heading: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    document.title = title;
  }, [title]);
  useEffect(() => {
    if (firstView) {
      firstView = false;
      return;
    }
    heading.current?.focus();
  }, []);
}

/** Focuses the element whenever `key` changes after the first render, e.g. on a new step. */
export function useFocusOnChange(element: RefObject<HTMLElement | null>, key: unknown): void {
  const previous = useRef(key);
  useEffect(() => {
    if (previous.current === key) return;
    previous.current = key;
    element.current?.focus();
  }, [key]);
}
