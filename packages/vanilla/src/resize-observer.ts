/**
 * Resize observer: thin wrapper around ResizeObserver with debounce.
 *
 * Watches a container element for size changes and calls back with
 * the new width and height. Debounced at ~60fps (16ms) to avoid
 * excessive re-renders during drag resizes.
 */

import { layoutSize } from './layout-size';

const DEBOUNCE_MS = 16;

/**
 * Observe a container element for size changes.
 *
 * The callback receives the container's content-box size measured when the
 * debounce fires, not the entry the observer saved 16 ms earlier: a render
 * inside that window (an `update()` with a new height) would otherwise be
 * answered with the size from before it (#209).
 *
 * @param container - The element to watch.
 * @param callback - Called with (width, height) when size changes.
 * @returns A cleanup function that disconnects the observer.
 */
export function observeResize(
  container: HTMLElement,
  callback: (width: number, height: number) => void,
): () => void {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let lastDelivered: { width: number; height: number } | null = null;

  const observer = new ResizeObserver(() => {
    // Debounce to ~60fps
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
    timeoutId = setTimeout(() => {
      timeoutId = null;
      const { width, height } = layoutSize(container);
      // Always deliver the first callback (the initial fire on insertion is
      // load-bearing, see .claude/rules/svg-animation.md). Only dedupe
      // subsequent deliveries whose size didn't actually change.
      if (lastDelivered && lastDelivered.width === width && lastDelivered.height === height) {
        return;
      }
      lastDelivered = { width, height };
      callback(width, height);
    }, DEBOUNCE_MS);
  });

  observer.observe(container);

  return () => {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
    observer.disconnect();
  };
}
