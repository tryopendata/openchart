import type { ThemeConfig } from '@opendata-ai/openchart-core';
import { type NormalizedPaint, normalizePaint } from '@opendata-ai/openchart-engine/internal';
import type { HostSample } from './contract';

export interface PaintSample<S> extends NormalizedPaint<S> {
  /** Identity of publisher-dependent results, excluding data, for automatic refresh. */
  readonly paintKey: string;
}

/** Resolve active paint on a copy. The authored spec remains available for the next refresh. */
export function readPaint<S>(
  _host: HTMLElement,
  spec: S,
  theme: ThemeConfig | undefined,
  sample: HostSample,
): PaintSample<S> {
  const paint = normalizePaint(spec, {
    theme,
    hostTheme: sample.hostTheme,
    darkMode: sample.darkMode,
  });
  return { ...paint, paintKey: JSON.stringify(paint.unresolved) };
}
