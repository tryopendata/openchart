/** Resolve chart renderers from immutable defaults and module-local overrides. */

import type {
  LayoutStrategy,
  Mark,
  MeasureTextFn,
  Rect,
  ResolvedTheme,
} from '@opendata-ai/openchart-core';

import type { NormalizedChartSpec } from '../compiler/types';
import type { ResolvedScales } from '../layout/scales';
import type { BarLabelPlan } from './bar/label-plan';
import { builtinRenderers } from './builtin';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * A chart renderer function.
 *
 * Takes a normalized spec, resolved scales, chart area, layout strategy,
 * the resolved theme for theme-aware styling (e.g. label colors), and the
 * full container width (used by geometry gates that must key off the
 * container, not the derived plot width). Returns an array of marks to render.
 */
export type ChartRenderer = (
  spec: NormalizedChartSpec,
  scales: ResolvedScales,
  chartArea: Rect,
  strategy: LayoutStrategy,
  theme: ResolvedTheme,
  containerWidth: number,
  labelPlan?: BarLabelPlan,
  measureText?: MeasureTextFn,
) => Mark[];

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

/** A dispatch key selected by the compiler after expanding mark shorthand. */
export type ChartRendererKey = keyof typeof builtinRenderers;

interface Registration {
  renderer: ChartRenderer;
}

const overrides = new Map<ChartRendererKey, Registration[]>();

function isRendererKey(key: unknown): key is ChartRendererKey {
  return typeof key === 'string' && Object.hasOwn(builtinRenderers, key);
}

function invalidKey(key: unknown): TypeError {
  if (typeof key !== 'string') {
    return new TypeError('The chart renderer key must be a string from ChartRendererKey.');
  }
  if (key === 'histogram') {
    return new TypeError(
      'Cannot register "histogram" directly. Use "bar:binned" only if the override should also apply to other binned bars.',
    );
  }
  if (key === 'density') {
    return new TypeError(
      'Cannot register "density" directly. Use "area" only if the override should also apply to ordinary areas.',
    );
  }
  return new TypeError(
    `Unknown chart renderer key ${JSON.stringify(key)}. Choose a supported ChartRendererKey from the engine README.`,
  );
}

function removeRegistration(key: ChartRendererKey, entry: Registration): void {
  const stack = overrides.get(key);
  if (!stack) return;
  const index = stack.indexOf(entry);
  if (index === -1) return;
  stack.splice(index, 1);
  if (stack.length === 0) overrides.delete(key);
}

/**
 * Override a built-in renderer in this engine module until disposed or cleared.
 * The most recent live registration for each key wins.
 *
 * @returns An idempotent disposer for this registration alone.
 * @throws TypeError if the key is unsupported or the renderer is not a function.
 */
export function registerChartRenderer(key: ChartRendererKey, renderer: ChartRenderer): () => void {
  if (!isRendererKey(key)) throw invalidKey(key);
  if (typeof renderer !== 'function') {
    throw new TypeError(`The chart renderer for "${key}" must be a function returning marks.`);
  }
  // Each registration owns a separate entry, even for the same callback.
  const entry = { renderer };
  const stack = overrides.get(key) ?? [];
  stack.push(entry);
  overrides.set(key, stack);
  return () => removeRegistration(key, entry);
}

/** Look up the active renderer, returning undefined for unsupported keys. */
export function getChartRenderer(type: string): ChartRenderer | undefined {
  if (!isRendererKey(type)) return undefined;
  return overrides.get(type)?.at(-1)?.renderer ?? builtinRenderers[type];
}

/**
 * Resolve a key selected by the engine after normalization.
 * @throws Error if dispatch selected a key with no renderer.
 */
export function requireChartRenderer(key: string): ChartRenderer {
  const renderer = getChartRenderer(key);
  if (!renderer) {
    throw new Error(`OpenChart invariant failed. Missing chart renderer for "${key}".`);
  }
  return renderer;
}

/**
 * Remove all overrides in this module, leaving built-ins available.
 * @deprecated Use the disposer returned by registerChartRenderer to remove your own override.
 */
export function clearRenderers(): void {
  overrides.clear();
}
