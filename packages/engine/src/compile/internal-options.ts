import type {
  CompileOptions,
  EncodingChannel,
  LayoutStrategy,
  Mark,
  Rect,
} from '@opendata-ai/openchart-core';
import type { BarLabelPlan } from '../charts/bar/label-plan';
import type { NormalizedChartSpec } from '../compiler/types';
import type { FigureBudget } from '../layout/budget';
import type { LayoutPlan } from '../layout/plan';
import type { ResolvedScales } from '../layout/scales';
import type { FacetLayer } from './facet-leaves';
import { WARNINGS, type WarningScope } from './warnings';

/**
 * A layer assembly's resolved plot, shared by every leaf it compiles so their
 * marks land in one coordinate space with one note band.
 */
export interface FrozenBudget {
  /** The plot rectangle every leaf draws into. */
  chartArea: Rect;
  /** Shared x-scale inset measured for the primary axis labels. */
  inlineYLabelInset?: number;
  /** Note band the assembly reserved below the plot. */
  noteReserve?: number;
}

/** The top x axis both leaves reserve and the second one draws. */
export interface TopAxisBand {
  /** Height of the tick labels and title. */
  reserve: number;
  /** Gap between the plot and the axis, for labels drawn above the top of the plot. */
  lift: number;
  /** Height of the bottom axis, which both leaves leave below the plot. */
  bottom: number;
  /** The x axis titles still drawn. A short figure drops the top one, then the bottom one. */
  titles: 'both' | 'bottom' | 'none';
  /** This leaf's x axis is the one on top. */
  draws: boolean;
}

/** Out-parameters a leaf compile reports back to its layer assembly. */
export interface LeafContext {
  /** The leaf's resolved figure budget (reference lanes, note band, plot). */
  budget?: FigureBudget;
  /** The layout plan the budget was resolved from (provisional plot height). */
  plan?: LayoutPlan;
}

/**
 * Out-parameters a single-chart compile reports for a playback freeze: the inputs the chart
 * renderer needs to draw any frame against the same scales and plot area.
 */
export interface FrameCapture {
  /** Complete geometry before an observation window limits inspection. */
  drawMarks?: Mark[];
  scales?: ResolvedScales;
  chartArea?: Rect;
  labelPlan?: BarLabelPlan;
  /** The normalized spec the renderer drew from (filtered data). */
  renderSpec?: NormalizedChartSpec;
  strategy?: LayoutStrategy;
}

/**
 * Engine-internal compile options. Layer assembly passes these to leaf
 * compiles; they are not part of the public `CompileOptions` contract.
 */
export interface InternalCompileOptions extends CompileOptions {
  /** One advisory scope shared across all passes of this invocation. */
  [WARNINGS]?: WarningScope;
  /** Maximum stroke/cap/dot reserve across a sparkline layer's leaves. */
  sparklinePad?: { left: number; right: number; top: number; bottom: number };
  /**
   * Marks this compile as one leaf (or the primary spec) of a multi-leaf
   * layer. The canvas mark-layer resolution refuses canvas mode for layered
   * charts because the layer layout concatenates marks from several compiles.
   */
  layered?: boolean;
  /** Measure both figure guides from the prepared leaves before freezing the plot. */
  layerGuides?: NormalizedChartSpec[];
  /** The leaves a faceted layer draws in every panel. Absent for a single faceted chart. */
  facetLayer?: FacetLayer;
  /** Right-margin reserve for a dual-axis secondary y-axis. */
  rightAxisReserve?: number;
  /** The band above the plot for the second x axis of a figure with independent x. */
  topAxis?: TopAxisBand;
  /** Share the measured title band between independent y-axis headers. */
  axisHeaderWidthFraction?: number;
  /** Use the assembly's plot and note band instead of resolving a budget. */
  frozenBudget?: FrozenBudget;
  /** Receives the leaf's budget for the layer assembly. */
  leafContext?: LeafContext;
  /** Receives the renderer inputs of a non-faceted compile, for the playback freeze. */
  frameCapture?: FrameCapture;
  /**
   * The document the reader edits, when the compiled spec derives from it (resolved paint, a
   * playback envelope). Fixes take their precondition from it. Defaults to the compiled spec.
   */
  authoredSpec?: unknown;
  /**
   * The authored time channel of a playback envelope. The envelope draws without time, but
   * its diagnostics judge observation keys once per period, and its bars stack per period.
   */
  periodChannel?: EncodingChannel;
  /** Keep the full drawing population separate from the rows available to readers. */
  observationWindow?: {
    hiddenNotes?: ReadonlySet<number>;
    renderSpec: NormalizedChartSpec;
    spec: NormalizedChartSpec;
    marks: (drawMarks: Mark[]) => Mark[];
    placementMarks: (marks: Mark[], area: Rect) => Mark[];
  };
}
