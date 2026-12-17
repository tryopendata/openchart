/**
 * Motion preference stubs shared by the update-tween and entrance suites.
 *
 * happy-dom reports no motion preference, so a case that needs reduced motion
 * replaces `matchMedia`. The stub matches only the reduced-motion query and is
 * removed by `vi.unstubAllGlobals()`, which each suite runs in its teardown.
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
