/**
 * Responsive state that depends on the container height: layout strategy,
 * watermark, authored reserves, and the note band. Resolved once per height so
 * a faceted figure that grows to fit its panels re-solves it at the new height.
 */

import type {
  Breakpoint,
  CompileOptions,
  LayoutStrategy,
  ResolvedTheme,
} from '@opendata-ai/openchart-core';
import {
  BREAKPOINT_COMPACT_MAX,
  getHeightClass,
  getLayoutStrategy,
  HEIGHT_CRAMPED_MAX,
} from '@opendata-ai/openchart-core';
import { undrawnReferences } from '../annotations/undrawn-references';
import type { NormalizedChartSpec } from '../compiler/types';
import { type AuthoredReserves, measureAuthoredReserves } from '../layout/budget';
import { computeScales, type PartitionedSpec } from '../layout/scales';
import { resolveChromeLayout } from '../layout/shared';
import { outsideBudget } from '../layout/stack';
import type { InternalCompileOptions } from './internal-options';

/** Responsive state resolved for one container height. */
export interface HeightContext {
  options: InternalCompileOptions;
  strategy: LayoutStrategy;
  watermark: boolean;
  reserves: AuthoredReserves;
  /** Note band reserved below the plot. */
  noteReserve: number;
}

/**
 * Compact-width container tall enough for inline callouts: where the compact
 * annotation limit applies. Shorter containers stay tooltip-only.
 */
export function isCompactContainer(options: CompileOptions): boolean {
  return options.width < BREAKPOINT_COMPACT_MAX && options.height >= HEIGHT_CRAMPED_MAX;
}

function referenceExclusions(render: PartitionedSpec, options: InternalCompileOptions) {
  const hidden = options.observationWindow?.hiddenNotes;
  if (!render.annotations.some((a) => a.type === 'refline' && a.label)) return hidden;
  // Use the container span so the half-pixel tolerance stays small before the plot is sized.
  const scales = computeScales(
    render,
    { x: 0, y: 0, width: options.width, height: options.height },
    render.data,
  );
  const undrawn = undrawnReferences(render.annotations, scales);
  return hidden ? new Set([...hidden, ...undrawn]) : undrawn;
}

/**
 * Everything that depends on the container height, resolved once per height.
 * Note reserves come from source text before placement. In edit mode
 * (`stableNoteBand`) a drag can pin a label and change the demoted set, and
 * neither the plot nor the SVG clamp may move at commit, so every text
 * annotation reserves its note lines; pinned sources count because fresh
 * compiles cannot tell authored pins from labels pinned by editing. Notes
 * inside the budget (`subtract`) shrink the plot, so they reserve too.
 * Otherwise notes sit outside the budget and the figure grows late by the
 * notes it draws (resolveNoteOverflow), so a chart that folds nothing keeps
 * its authored height instead of carrying an empty band. Facets share this
 * source-level budget. A frozen leaf uses the reserve its layer assembly
 * resolved instead.
 */
export function heightContextResolver(params: {
  options: InternalCompileOptions;
  breakpoint: Breakpoint;
  chartSpec: NormalizedChartSpec;
  renderSpec: PartitionedSpec;
  theme: ResolvedTheme;
  annotationsInline: boolean;
  watermarkAt: (height: number) => boolean;
}): (height: number) => HeightContext {
  const { options, breakpoint, chartSpec, theme, annotationsInline, watermarkAt } = params;
  const hiddenNotes = referenceExclusions(params.renderSpec, options);
  const fixedNotes = !outsideBudget(resolveChromeLayout(chartSpec, options), 'notes');
  const reserveNotes = options.stableNoteBand === true || fixedNotes;
  return (height) => {
    const sized = height === options.height ? options : { ...options, height };
    const base = getLayoutStrategy(breakpoint, getHeightClass(height));
    const strategy: LayoutStrategy = annotationsInline
      ? { ...base, annotationPosition: 'inline' }
      : base;
    const reserves = measureAuthoredReserves(chartSpec, sized.width, theme, sized.measureText, {
      compactNotes: isCompactContainer(sized) && chartSpec.compactAnnotationLimit != null,
      reserveNotes,
      fixedNotes,
      referenceVisibility: {
        tooltipOnly: strategy.annotationPosition === 'tooltip-only',
        hiddenNotes,
      },
    });
    return {
      options: sized,
      strategy,
      watermark: watermarkAt(height),
      reserves,
      noteReserve: options.frozenBudget
        ? (options.frozenBudget.noteReserve ?? 0)
        : Math.max(0, reserves.noteBand),
    };
  };
}
