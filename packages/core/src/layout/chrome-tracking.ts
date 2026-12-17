import { cssTokenDefault } from '../styles/token-runtime';
import type { MeasureTextFn } from '../types/layout';

/** Built-in tracking scales with responsive type. Publisher lengths arrive as pixels. */
export function chromeTracking(role: 'title' | 'eyebrow', value?: number): string {
  return value === undefined ? cssTokenDefault(`--oc-${role}-tracking`, 'light') : `${value}px`;
}

/** Measure the same shaped run for space reservation, wrapping and truncation. */
export function measureChromeRun(
  measure: MeasureTextFn | undefined,
  bodyFamily: string | undefined,
  role?: string,
  spacing?: number,
  family?: string,
): MeasureTextFn | undefined {
  if (!measure) return undefined;
  const em = role === 'title' || role === 'eyebrow' ? Number.parseFloat(chromeTracking(role)) : 0;
  return (text, size, weight, font = family) => {
    const face = font === bodyFamily ? undefined : font;
    const tracking = spacing ?? em * size;
    return tracking
      ? measure(text, size, weight, face, 'normal', tracking)
      : measure(text, size, weight, face, 'normal');
  };
}
