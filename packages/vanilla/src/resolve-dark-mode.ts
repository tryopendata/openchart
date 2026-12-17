import type { DarkMode } from '@opendata-ai/openchart-core';

/** The part of a window that answers the OS color-scheme query. */
export type ColorSchemeView = Pick<Window, 'matchMedia'>;

/** The global window when one exists (absent during SSR). */
function globalView(): ColorSchemeView | undefined {
  return typeof window === 'undefined' ? undefined : window;
}

/**
 * Resolve a DarkMode option to a boolean. Only 'force' and 'auto' can be dark;
 * any other value, including an unknown one, is light. 'auto' asks `view`, the
 * window that owns the mount, for the OS preference. Without a view or
 * matchMedia (SSR, a document with no window) 'auto' resolves to light.
 *
 * @param view - The owning window. Defaults to the global window, which is
 *   only correct for mounts in the main document.
 */
export function resolveDarkMode(
  mode?: DarkMode,
  view: ColorSchemeView | null | undefined = globalView(),
): boolean {
  if (mode === 'force') return true;
  if (mode !== 'auto') return false;
  if (typeof view?.matchMedia !== 'function') return false;
  return view.matchMedia('(prefers-color-scheme: dark)').matches;
}
