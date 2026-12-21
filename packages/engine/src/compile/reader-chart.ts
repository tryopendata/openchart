/** Resolve the field names used in rendered observations without running a second data pipeline. */
import {
  type ChartSpec,
  getBreakpoint,
  isLayerSpec,
  type LayerSpec,
} from '@opendata-ai/openchart-core';
import { assertChartInput, normalizeCheckedChart } from '../compiler/chart-kind';
import { flattenForLayout } from '../compiler/normalize';
import { effectiveChannels } from './breakpoint-overrides';
import { expandLayerDocument, planChart } from './spec-sugar';

/**
 * Bind raw row identity to the effective fields on one mark. A multi-mark
 * figure has no single dataset for the observation reader.
 * @throws Error when the supplied document fails chart validation.
 */
export function readerChart(input: unknown, width: number): ChartSpec | null {
  assertChartInput(input);
  let leaf: Record<string, unknown> = input;
  if (isLayerSpec(input)) {
    const tree = expandLayerDocument(input, []);
    const leaves = flattenForLayout(tree as unknown as LayerSpec);
    if (leaves.length !== 1) return null;
    leaf = { ...leaves[0] };
  }
  const { effective } = effectiveChannels(leaf, getBreakpoint(width));
  const { expandedSpec } = planChart(effective, []);

  // Shorthand, inherited channels and type inference have all been resolved.
  // Keep the source array for pins, even when marks carry aggregate rows.
  return normalizeCheckedChart(expandedSpec).expanded;
}
