/**
 * Motion preference stubs shared by the update-tween and entrance suites.
 *
 * happy-dom reports no motion preference, so a case that needs reduced motion
 * replaces `matchMedia`, either as a stubbed global (removed by
 * `vi.unstubAllGlobals()`) or as a spy (removed by `vi.restoreAllMocks()`).
 * Each suite runs the matching call in its teardown.
 */

import { vi } from 'vitest';

/** Report `prefers-reduced-motion: reduce` until the suite unstubs globals. */
export function stubReducedMotion(): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

/** Spy on `matchMedia` so every reduced-motion query matches; returns the spy. */
export function mockReducedMotion() {
  return vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: query.includes('reduced-motion'),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }) as MediaQueryList,
  );
}
