/**
 * Authored paint for one live action: the spec and option theme with paint
 * expressions resolved in the mount's own publisher scope, and a key that
 * changes when anything that scope supplied changes.
 */
import type { ThemeConfig } from '@opendata-ai/openchart-core';
import { type NormalizedPaint, normalizePaint } from '@opendata-ai/openchart-engine/internal';
import type { HostSample } from './contract';
import { createPaintProbe } from './css/paint';

export interface PaintSample<S> extends NormalizedPaint<S> {
  /** Identity of publisher-dependent results, excluding data, for automatic refresh. */
  readonly paintKey: string;
}

/**
 * Resolve active paint on a copy. The authored spec remains available for the
 * next refresh. Registered roles read the sample's values; publisher
 * variables, `currentColor` and expressions built on them are probed below
 * `host` and become concrete sRGB. What the page cannot resolve takes its
 * `var()` fallback, else stays authored and is listed in `unresolved`.
 */
export function readPaint<S>(
  host: HTMLElement,
  spec: S,
  theme: ThemeConfig | undefined,
  sample: HostSample,
): PaintSample<S> {
  const probe = createPaintProbe(host, sample.darkMode);
  const paint = normalizePaint(spec, {
    theme,
    hostTheme: sample.hostTheme,
    darkMode: sample.darkMode,
    resolveExpression: probe.resolve,
  });
  // The probed answers cover publisher variables outside the registered roles,
  // which the host sample's own comparison never sees.
  return { ...paint, paintKey: JSON.stringify([[...probe.results], paint.unresolved]) };
}
