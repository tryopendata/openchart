/**
 * One `prefers-color-scheme` listener per document, bound on the owning window only while at
 * least one registration follows the OS mode.
 */

const COLOR_SCHEME_QUERY = '(prefers-color-scheme: dark)';

/** The shared OS color-scheme signal for one document. */
export interface ColorSchemeSignal {
  /** Bind the listener when `automaticCount` is positive and release it at zero. */
  update(automaticCount: number): void;
}

/** Creates the signal for one window; `onChange` runs on every OS scheme change while bound. */
export function createColorSchemeSignal(view: Window, onChange: () => void): ColorSchemeSignal {
  let list: MediaQueryList | undefined;
  return {
    update(automaticCount) {
      if (automaticCount > 0 && !list && typeof view.matchMedia === 'function') {
        const query = view.matchMedia(COLOR_SCHEME_QUERY);
        // Partial media-query shims still support synchronous sampling.
        if (!query?.addEventListener || !query.removeEventListener) return;
        list = query;
        list.addEventListener('change', onChange);
      } else if (automaticCount === 0 && list) {
        list.removeEventListener('change', onChange);
        list = undefined;
      }
    },
  };
}
