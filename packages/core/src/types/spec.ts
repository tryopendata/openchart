/**
 * Spec types: the user-facing input contract.
 *
 * These types define what a user (or Claude) writes to describe a visualization.
 * The engine validates, normalizes, and compiles specs into layout objects.
 *
 * Encoding vocabulary follows Vega-Lite conventions (field/type/aggregate/mark)
 * with editorial extensions for chrome, annotations, responsive, and dark mode.
 */

// Re-import for use in LegendConfig and overrides (avoids circular by importing from sibling)
import type { Breakpoint, LegendPosition } from '../responsive/breakpoints';
import type { FieldMetadata } from './design';
import type { GeoDetailLayer, GeoInset } from './geo-views';
import type { InferredChannel } from './input';
import type { SortState } from './layout';
import type { ColumnConfig } from './table';
import type { SeriesStrategy, TokenValue } from './theme';

// ---------------------------------------------------------------------------
// Mark type union (Vega-Lite aligned)
// ---------------------------------------------------------------------------

/**
 * Supported mark types, following Vega-Lite conventions.
 *
 * Mapping from previous OpenChart chart types:
 * - 'bar' covers both horizontal bars (old 'bar') and vertical columns (old 'column')
 * - 'arc' covers both pie (old 'pie') and donut (old 'donut')
 * - 'point' replaces old 'scatter'
 * - 'circle' replaces old 'dot'
 * - 'line' and 'area' unchanged
 *
 * New mark types not in previous OpenChart:
 * - 'text': data-positioned text labels
 * - 'rule': reference lines as data marks
 * - 'tick': strip/rug plot marks
 * - 'rect': heatmaps and 2D binned plots
 * - 'range': dumbbell / arrow / range-bar plots spanning two values per category
 * - 'waffle': unit grids ("x of 100") for part-to-whole counts
 * - 'calendar': GitHub-style calendar heatmap (weeks x weekdays, daily dates)
 * - 'parliament': hemicycle seat-dot chart for election/legislature results
 * - 'histogram': binned bars over a continuous field; sugar for a bar with
 *   `x.bin` + `y: { aggregate: 'count' }`
 * - 'density': kernel density estimate drawn as a filled curve; sugar for an
 *   area over a density transform
 */
export type MarkType =
  | 'bar'
  | 'line'
  | 'area'
  | 'point'
  | 'circle'
  | 'arc'
  | 'text'
  | 'rule'
  | 'tick'
  | 'rect'
  | 'lollipop'
  | 'beeswarm'
  | 'range'
  | 'errorbar'
  | 'waffle'
  | 'calendar'
  | 'parliament'
  | 'histogram'
  | 'density';

// ---------------------------------------------------------------------------
// Gradient definitions (Vega-aligned)
// ---------------------------------------------------------------------------

/** A single color stop in a gradient definition. */
export interface GradientStop {
  /** Position along the gradient, 0 to 1. */
  offset: number;
  /** CSS color string at this stop. */
  color: string;
  /** Opacity at this stop, 0 to 1. Maps to SVG stop-opacity. */
  opacity?: number;
}

/**
 * Linear gradient definition.
 * Coordinates are in [0,1] normalized space relative to the mark's bounding box
 * (maps to SVG gradientUnits="objectBoundingBox").
 */
export interface LinearGradient {
  gradient: 'linear';
  /** Color stops from start to end. */
  stops: GradientStop[];
  /** Start x coordinate (0-1). Default: 0. */
  x1?: number;
  /** Start y coordinate (0-1). Default: 0. */
  y1?: number;
  /** End x coordinate (0-1). Default: 0. */
  x2?: number;
  /** End y coordinate (0-1). Default: 1 (top-to-bottom). */
  y2?: number;
}

/**
 * Radial gradient definition.
 * Coordinates are in [0,1] normalized space relative to the mark's bounding box.
 */
export interface RadialGradient {
  gradient: 'radial';
  /** Color stops from inner to outer. */
  stops: GradientStop[];
  /** Inner circle center x (0-1). Default: 0.5. */
  x1?: number;
  /** Inner circle center y (0-1). Default: 0.5. */
  y1?: number;
  /** Inner circle radius (0-1). Default: 0. */
  r1?: number;
  /** Outer circle center x (0-1). Default: 0.5. */
  x2?: number;
  /** Outer circle center y (0-1). Default: 0.5. */
  y2?: number;
  /** Outer circle radius (0-1). Default: 0.5. */
  r2?: number;
}

/** A gradient definition, either linear or radial. */
export type GradientDef = LinearGradient | RadialGradient;

/** Type guard: check if a value is a GradientDef object. */
export function isGradientDef(value: unknown): value is GradientDef {
  return (
    typeof value === 'object' &&
    value !== null &&
    'gradient' in value &&
    'stops' in value &&
    ((value as GradientDef).gradient === 'linear' || (value as GradientDef).gradient === 'radial')
  );
}

/**
 * Extract a single representative color from a fill value.
 * Returns the fill directly if it's a string, or the last stop color
 * if it's a gradient. Used by tooltips, labels, legends, and voronoi
 * overlays that need a flat color.
 */
export function getRepresentativeColor(fill: string | GradientDef): string {
  if (typeof fill === 'string') return fill;
  const stops = fill.stops;
  return stops.length > 0 ? stops[stops.length - 1].color : '#000000';
}

// ---------------------------------------------------------------------------
// Mark definition (Vega-Lite aligned)
// ---------------------------------------------------------------------------

/**
 * Configuration for the scatter regression trend line. Passed as the object
 * form of `MarkDef.trendline`.
 */
export interface TrendlineConfig {
  /**
   * Stacking order relative to the point marks. `'below'` (default) draws the
   * line behind the dots; `'above'` draws it on top so it stays visible over a
   * dense cloud.
   */
  layer?: 'above' | 'below';
  /**
   * Stroke color. Defaults to the theme's high-contrast text color so the line
   * reads on both light and dark grounds. Set an explicit CSS color to override.
   */
  stroke?: string;
  /**
   * Stroke width in pixels. Defaults to 1.5. Over a dense cloud with `layer:
   * 'above'`, a heavier line (e.g. 2.5) stays legible where the thin default
   * disappears into the dots.
   */
  strokeWidth?: number;
}

/**
 * Mark definition object with visual properties.
 *
 * When `mark` is a string, it's shorthand for `{ type: markString }`.
 * When it's an object, it can include properties like interpolation,
 * point markers, orientation, and more.
 */
interface MarkOptions {
  /** The mark type. */
  type: MarkType;
  /** Draw decorative end caps on an explicit interval; default false. */
  ticks?: boolean;
  /**
   * Show point markers on line/area marks.
   * - true: filled circles at each data point
   * - 'transparent': invisible hover targets (legacy behavior)
   * - 'endpoints': show only first and last point per series (hollow dots)
   * - 'last' / 'first': show only the last (or first) point — filled dot,
   *   no white halo. Useful for highlighting the latest reading on a line
   *   chart and the default for sparkline mode.
   * - false: no point marks (default; uses voronoi overlay for tooltips)
   */
  point?: boolean | 'transparent' | 'endpoints' | 'last' | 'first';
  /**
   * Curve interpolation for line/area marks.
   * Maps to d3-shape curve factories.
   */
  interpolate?:
    | 'linear'
    | 'monotone'
    | 'step'
    | 'step-before'
    | 'step-after'
    | 'basis'
    | 'cardinal'
    | 'natural';
  /** Explicit orientation override for bar marks. */
  orient?: 'horizontal' | 'vertical';
  /**
   * Mirror horizontal bars around a shared center axis (a population pyramid).
   * Only meaningful when `type` is `'bar'`; needs a color field with exactly two
   * values, the first drawn to the left. Defaults to false.
   */
  mirror?: boolean;
  /**
   * Inner radius for arc marks: 0 for a pie; a value below 1 is a fraction of the
   * outer radius (0.6 = 60%); 1 or more is pixels.
   */
  innerRadius?: number;
  /** Outer radius for arc marks. */
  outerRadius?: number;
  /**
   * Start angle in radians for arc marks. Defaults to 0 (full pie/donut).
   * Combined with `endAngle`, restricts the pie/donut to a partial sweep,
   * e.g. `startAngle: -Math.PI / 2, endAngle: Math.PI / 2` for a half-donut
   * (election-style results donut). Angles follow d3's convention: 0 is
   * straight up, increasing clockwise. Only meaningful when `type` is `'arc'`.
   */
  startAngle?: number;
  /**
   * End angle in radians for arc marks. Defaults to 2*Math.PI (full pie/donut).
   * See `startAngle`. Only meaningful when `type` is `'arc'`.
   */
  endAngle?: number;
  /**
   * Donut center stat. A string renders one line; the object form adds a
   * caption under it. Decorative (the number is already in the slices), and
   * only meaningful when `type` is `'arc'` with an inner radius.
   */
  centerLabel?: string | { text: string; subtitle?: string };
  /** Corner radius for rect/bar marks. 'pill' sets rx to half the bar thickness. */
  cornerRadius?: number | 'pill';
  /**
   * Bar/column marks: fixed bar thickness in pixels. When set, bars are this
   * height (horizontal) or width (vertical), centered within the band.
   *
   * Point and beeswarm marks: the dot RADIUS in pixels (default 5 for points,
   * 4 for beeswarms, typical 2-12). This is NOT Vega-Lite's point `size`, which
   * is an area in px^2. Set `sizeUnit: 'area'` to write one: an area of 110
   * draws the same dot as `size: 5.9` (r = sqrt(area / pi)). Validation rejects
   * a radius above 50.
   */
  size?: number;
  /**
   * What `size` on this mark measures. `'radius'` (default) is pixels.
   * `'area'` is square pixels of a circle. It describes `mark.size` only;
   * `encoding.size` has its own `sizeUnit`. Point and beeswarm marks only.
   */
  sizeUnit?: SizeUnit;
  /** Whether the mark is filled (vs stroked only). */
  filled?: boolean;
  /** Default opacity (0-1). */
  opacity?: number;
  /**
   * Fill opacity (0-1), independent of stroke (Vega-Lite aligned).
   *
   * On a binned bar with more than one color group this defaults to 0.55 so
   * overlapping distributions stay readable; set it explicitly to override.
   * On an area, setting it switches the fill from the default gradient to a
   * flat translucent series color — gradients and overlapping fills don't mix.
   */
  fillOpacity?: number;
  /**
   * Number of bins. Only meaningful when `type` is `'histogram'`; desugars to
   * `x.bin.maxbins`. Defaults to 20. For a fixed bin width or a pinned
   * extent, write `x.bin` directly — it is the canonical form and takes
   * precedence over this shorthand.
   */
  binCount?: number;
  /**
   * Plot each group's share of its own total instead of a raw count. Only
   * meaningful when `type` is `'histogram'`. Makes two distributions of very
   * different size directly comparable.
   */
  normalize?: boolean;
  /**
   * Gaussian kernel bandwidth. Only meaningful when `type` is `'density'`.
   * Omitted uses Silverman's rule of thumb.
   */
  bandwidth?: number;
  /**
   * Draw the cumulative distribution instead of the density. Only meaningful
   * when `type` is `'density'`.
   */
  cumulative?: boolean;
  /**
   * Number of points the density curve is evaluated at. Only meaningful when
   * `type` is `'density'`. Defaults to 200.
   */
  steps?: number;
  /** Default fill color or gradient. */
  fill?: string | GradientDef;
  /** Default stroke color. */
  stroke?: string;
  /** Default stroke width. */
  strokeWidth?: number;
  /** Tooltip behavior. null disables tooltips. */
  tooltip?: boolean | null;
  /** Clip marks to the chart area. */
  clip?: boolean;
  /**
   * Overlay a least-squares regression line on scatter (point) marks.
   * Set `trendline: true` or pass a configuration object to opt in. Omitted
   * and false leave the points alone. The fit uses the rendered points in
   * screen coordinates, with a separate fit for each facet.
   *
   * Pass an object to control stacking order: the line renders `below` the
   * points by default, but a dense scatter (thousands of overlapping dots)
   * fully occludes a line drawn underneath, so `{ layer: 'above' }` lifts the
   * reference line over the cloud.
   */
  trendline?: boolean | TrendlineConfig;
  /**
   * Horizontal pixel offset from the data anchor. Only meaningful when `type`
   * is `'text'`. Use it to lift a label clear of the mark it annotates instead
   * of shifting the underlying data value.
   */
  dx?: number;
  /**
   * Vertical pixel offset from the data anchor (negative = up). Only meaningful
   * when `type` is `'text'`. `{ type: 'text', dy: -10 }` floats each label ten
   * pixels above its point.
   */
  dy?: number;
  /** Horizontal alignment of text marks relative to their anchor. Defaults to `'center'`. */
  align?: 'left' | 'center' | 'right';
  /** Vertical alignment of text marks relative to their anchor. Defaults to `'middle'`. */
  baseline?: 'top' | 'middle' | 'bottom';
  /**
   * Font size in pixels for text marks. Ignored when the `size` encoding channel
   * is present (which scales font size from a data field). `size` is already
   * taken by bar thickness, hence the distinct name.
   */
  fontSize?: number;
  /**
   * Pattern-fill reinforcement for filled marks (bar, area, arc).
   *
   * - `'auto'`: assign a per-series SVG pattern (diagonal hatch, dots,
   *   crosshatch, vertical lines) layered over each series color so series
   *   remain distinguishable without color vision. Marks too small to show
   *   a legible pattern keep their solid fill.
   * - `'none'` (default): solid fills only.
   */
  fillPattern?: 'auto' | 'none';
  /**
   * Visual style for range marks. Only meaningful when `type` is `'range'`.
   * - 'dumbbell' (default): a dot at each end joined by a connector line.
   *   The start dot is muted, the end dot carries the accent color.
   * - 'arrow': a line with an arrowhead at the x2/y2 end, the strongest
   *   "change between two points in time" form.
   * - 'bar': a plain floating range bar spanning start to end.
   */
  style?: 'dumbbell' | 'arrow' | 'bar';
  /**
   * Color range marks by direction of change. Only meaningful when `type` is
   * `'range'`. When true, increases (x2 > x, or y2 > y) use the theme's
   * `positive` semantic color and decreases use `negative`. A field-based
   * `encoding.color` takes precedence over direction coloring.
   */
  colorByDirection?: boolean;
  /**
   * Total number of cells in a waffle grid. Only meaningful when `type` is
   * `'waffle'`. Category values normalize to this many cells via
   * largest-remainder rounding so the grid always sums exactly. Default 100.
   */
  units?: number;
  /**
   * Number of columns in a waffle grid. Only meaningful when `type` is
   * `'waffle'`. Rows derive from `units / columns`. Default 10.
   */
  columns?: number;
  /**
   * Opt-in "Other" bucketing for waffle grids. Only meaningful when `type` is
   * `'waffle'`. Categories whose share of the total falls below `threshold`
   * (a fraction, so `0.05` is 5%) merge into one trailing category. Off by
   * default: bucketing is an editorial decision, not a layout default. Same
   * shape as `SankeySpec.other`.
   */
  other?: number | { threshold: number; label?: string };
  /**
   * First day of the week for calendar marks. Only meaningful when `type` is
   * `'calendar'`. Controls which weekday occupies the top row of each band.
   * Defaults to 'monday' (ISO week convention).
   */
  weekStart?: 'monday' | 'sunday';
  /**
   * Corner radius in pixels for calendar day cells. Only meaningful when
   * `type` is `'calendar'`. Defaults to 2.
   */
  cellRadius?: number;
  /**
   * Seat layout shape for parliament marks. Only meaningful when `type` is
   * `'parliament'`. `'hemicycle'` (default, and currently the only shape)
   * packs seats into concentric semicircular arcs, party-grouped left to
   * right.
   */
  shape?: 'hemicycle';
  /**
   * Seat dot radius in pixels for parliament marks. `'auto'` (default) sizes
   * dots to fill the available hemicycle rings for the given seat count.
   * Only meaningful when `type` is `'parliament'`.
   */
  seatRadius?: number | 'auto';
  /**
   * The majority-threshold line and "N to win" label on parliament marks. Only
   * meaningful when `type` is `'parliament'`. `true` (default) draws the line at
   * a simple majority (half the seats plus one); `false` hides it. The object
   * form overrides the threshold and label: `{ seats }` sets a custom seat count
   * (e.g. a two-thirds supermajority) and `{ label }` overrides the default
   * "N to win" text. A `seats` value outside `1..totalSeats` warns and falls
   * back to the simple-majority default.
   */
  majorityLine?: boolean | { seats?: number; label?: string };
}

/** Shared visual options accepted by every authored mark. */
type SharedMarkOptions = Pick<
  MarkOptions,
  | 'size'
  | 'filled'
  | 'opacity'
  | 'fillOpacity'
  | 'fill'
  | 'stroke'
  | 'strokeWidth'
  | 'tooltip'
  | 'clip'
  | 'fillPattern'
>;

/**
 * Authored mark configuration. Each mark accepts only options it understands.
 * String marks remain shorthand for `{ type: mark }`.
 * Extend this union with `type CustomMark = MarkDef & { ... }`, not an interface.
 */
export type MarkDef =
  | (SharedMarkOptions & { type: 'bar' } & Pick<MarkOptions, 'orient' | 'cornerRadius' | 'mirror'>)
  | (SharedMarkOptions & { type: 'line' } & Pick<MarkOptions, 'point' | 'interpolate'>)
  | (SharedMarkOptions & { type: 'area' } & Pick<MarkOptions, 'point' | 'interpolate'>)
  | (SharedMarkOptions & { type: 'point' } & Pick<MarkOptions, 'trendline' | 'sizeUnit'>)
  | (SharedMarkOptions & { type: 'circle' })
  | (SharedMarkOptions & { type: 'arc' } & Pick<
        MarkOptions,
        'innerRadius' | 'outerRadius' | 'startAngle' | 'endAngle' | 'centerLabel'
      >)
  | (SharedMarkOptions & { type: 'text' } & Pick<
        MarkOptions,
        'dx' | 'dy' | 'align' | 'baseline' | 'fontSize'
      >)
  | (SharedMarkOptions & { type: 'rule' })
  | (SharedMarkOptions & { type: 'tick' })
  | (SharedMarkOptions & { type: 'rect' } & Pick<MarkOptions, 'cornerRadius'>)
  | (SharedMarkOptions & { type: 'lollipop' })
  | (SharedMarkOptions & { type: 'beeswarm' } & Pick<MarkOptions, 'sizeUnit'>)
  | (SharedMarkOptions & { type: 'errorbar' } & Pick<MarkOptions, 'ticks'>)
  | (SharedMarkOptions & { type: 'range' } & Pick<MarkOptions, 'style' | 'colorByDirection'>)
  | (SharedMarkOptions & { type: 'waffle' } & Pick<
        MarkOptions,
        'units' | 'columns' | 'other' | 'cornerRadius'
      >)
  | (SharedMarkOptions & { type: 'calendar' } & Pick<MarkOptions, 'weekStart' | 'cellRadius'>)
  | (SharedMarkOptions & { type: 'parliament' } & Pick<
        MarkOptions,
        'shape' | 'seatRadius' | 'majorityLine'
      >)
  | (SharedMarkOptions & { type: 'histogram' } & Pick<
        MarkOptions,
        'orient' | 'cornerRadius' | 'binCount' | 'normalize'
      >)
  | (SharedMarkOptions & { type: 'density' } & Pick<
        MarkOptions,
        'point' | 'interpolate' | 'bandwidth' | 'cumulative' | 'steps'
      >);

// ---------------------------------------------------------------------------
// Encoding
// ---------------------------------------------------------------------------

/**
 * What a number written for a point or beeswarm size measures: a circle's
 * radius in pixels, or its area in square pixels (r = sqrt(area / pi)).
 */
export type SizeUnit = 'radius' | 'area';

/** Data field type, following Vega-Lite conventions. */
export type FieldType = 'quantitative' | 'temporal' | 'nominal' | 'ordinal';

/**
 * Aggregate function applied to a field before encoding.
 *
 * `variancep` and `stdevp` describe the values as a whole population (divide by n) and give 0
 * for one value. `sampleVariance` and `sampleStdev` treat them as a sample (divide by n - 1) and
 * give null below two values. `variance` and `stdev` are the population statistics, unlike in
 * Vega-Lite, where those names mean the sample ones.
 */
export type AggregateOp =
  | 'count'
  | 'sum'
  | 'mean'
  | 'median'
  | 'min'
  | 'max'
  | 'variance'
  | 'stdev'
  | 'variancep'
  | 'stdevp'
  | 'sampleVariance'
  | 'sampleStdev'
  | 'distinct'
  | 'q1'
  | 'q3';

/** A time interval for temporal axis ticks. `quarter` is three months. */
export type TimeTickInterval = 'year' | 'quarter' | 'month' | 'week' | 'day' | 'hour' | 'minute';

/** A tick every `step` intervals, e.g. `{ interval: 'month', step: 3 }`. `step` defaults to 1. */
export interface TimeTickStep {
  interval: TimeTickInterval;
  step?: number;
}

/** Axis configuration for an encoding channel. */
export interface AxisConfig {
  /** Axis title text. If omitted, the field name is used. */
  title?: string;
  /**
   * Number format: d3-format string (e.g. ",.0f"), or semantic keyword
   * `'percent'` / `'currency'`. When omitted, compact notation (1k, 2.5M)
   * is applied automatically.
   */
  format?: string;
  /** Override tick count. Engine picks a sensible default if omitted. */
  tickCount?: number;
  /**
   * Distance between ticks: a number in data units on a quantitative axis, a `TimeTickStep`
   * on a temporal axis. `values` wins over `tickStep`, which wins over `tickCount`.
   */
  tickStep?: number | TimeTickStep;
  /** Whether to show gridlines for this axis. */
  grid?: boolean;
  /** Rotation angle in degrees for tick labels. Common values: -45, -90, 90. */
  labelAngle?: number;
  /** Axis orientation override. */
  orient?: 'top' | 'bottom' | 'left' | 'right';
  /** Explicit tick values. */
  values?: unknown[];
  /** How to handle overlapping labels. */
  labelOverlap?: boolean | 'parity' | 'greedy';
  /** Whether to flush labels to the axis edges. */
  labelFlush?: boolean;
  /** Whether to show the axis domain line. */
  domain?: boolean;
  /** Whether to show tick marks. */
  ticks?: boolean;
  /** Axis position offset in pixels. */
  offset?: number;
  /** Angle of the title in degrees. A y-axis title at angle 0 and anchor end becomes a header. */
  titleAngle?: number;
  /** Position along the axis for the title; omission keeps the centered title. */
  titleAnchor?: 'start' | 'middle' | 'end';
  /** Padding between axis title and axis. */
  titlePadding?: number;
  /** Padding between tick labels and axis. */
  labelPadding?: number;
  /** Color override for axis tick labels and title. Useful in dual-axis charts to match axis color to its series. */
  labelColor?: string;
  /** Text before every tick label, e.g. "$". Also shown before this channel's values in tooltips. */
  labelPrefix?: string;
  /** Literal string appended to every formatted tick label. e.g. "B" gives "$4.5B" when format is "$,.1~f". Also shown after this channel's values in tooltips. */
  labelSuffix?: string;
  /** Secondary data field to display alongside each tick label. Renders in lighter weight/color. Only effective on categorical y-axis labels (horizontal bar charts). */
  labelField?: string;
  /**
   * Where tick labels render relative to the chart area. Editorial line/area
   * y-axes default to `'inline'`: labels sit above their gridlines at the
   * chart's left edge, with no left gutter, axis line, or tick marks. Other
   * axis types default to `'gutter'` (the classic placement outside the chart
   * area).
   */
  tickPosition?: 'inline' | 'gutter';
}

/** Scale configuration for an encoding channel. */
export interface ScaleConfig {
  /**
   * Explicit domain override. Auto-derived from data if omitted.
   * Continuous scales take `[min, max]`; threshold scales take the full
   * list of class break values; categorical scales take the value list.
   */
  domain?: number[] | string[];
  /**
   * Fixed lower end of a quantitative scale. The upper end still fits the data (with `zero`
   * and `nice` applied to it). Ignored when `domain` is set; validation rejects both together.
   */
  domainMin?: number;
  /** Fixed upper end of a quantitative scale; the lower end still fits the data. */
  domainMax?: number;
  /**
   * The value a diverging color scale is centered on, such as 50 for a vote share
   * or a national rate. Read by quantitative map color channels with a diverging
   * scheme or an authored range; the neutral color sits at this value.
   */
  domainMid?: number;
  /** Scale type override. Usually inferred from field type. */
  type?: ScaleType;
  /** Whether to nice-ify the domain for clean tick values. Defaults to true. */
  nice?: boolean;
  /** Whether the domain should include zero. Defaults to true for quantitative. */
  zero?: boolean;
  /** When true and domain is set, filter out data rows with values outside the domain range. */
  clip?: boolean;
  /** Explicit range override. */
  range?: unknown[];
  /**
   * Named color scheme (Vega-Lite aligned). Resolved against the core palette
   * registry (sequential: blue, green, orange, purple, teal; diverging:
   * redBlue, brownTeal; categorical) during the pre-validation sugar
   * expansion; common VL names (blues, greens, category10, ...) are accepted
   * as aliases. Unknown names fail validation with the supported list.
   * An explicit `range` wins over `scheme`.
   */
  scheme?: string;
  /** Reverse the range direction. */
  reverse?: boolean;
  /** Clamp output to the range. */
  clamp?: boolean;
  /**
   * Padding for band/point scales. Point-scale default (a categorical x/y on a
   * line/area/point mark) is 0 for line and area marks (the trend runs flush
   * to the plot edges) and 0.5 for other marks (e.g. scatter, so points don't
   * collide with the axis). `paddingOuter` is accepted as an alias here since
   * point scales have no inner bands.
   */
  padding?: number;
  /** Inner padding for band scales. */
  paddingInner?: number;
  /** Outer padding for band scales. */
  paddingOuter?: number;
  /** Exponent for pow scales. */
  exponent?: number;
  /** Base for log scales (default 10). */
  base?: number;
  /** Constant for symlog scales. */
  constant?: number;
}

/** Scale type, following Vega-Lite conventions. */
export type ScaleType =
  | 'linear'
  | 'log'
  | 'pow'
  | 'sqrt'
  | 'symlog'
  | 'time'
  | 'utc'
  | 'ordinal'
  | 'band'
  | 'point'
  | 'quantile'
  | 'quantize'
  | 'threshold';

/**
 * Sort a categorical domain by the aggregated values of another field
 * (Vega-Lite EncodingSortField).
 */
export interface SortByField {
  /** Data field whose values determine the category order. */
  field: string;
  /** Aggregate applied per category before comparing. Defaults to 'sum'. */
  op?: AggregateOp;
  /** Sort direction. Defaults to 'ascending'. */
  order?: 'ascending' | 'descending';
}

/**
 * A constant value definition for an encoding channel (Vega-Lite aligned).
 * The VL idiom for a fixed visual property, e.g. `color: { value: '#1b7fa3' }`.
 * Expanded to the matching mark-level property (fill/stroke, size, opacity)
 * during the pre-validation sugar expansion.
 */
export interface ValueDef {
  /** The constant value: CSS color string, size number, opacity (0-1), or gradient. */
  value: string | number | boolean | null | GradientDef;
}

/**
 * A single encoding channel mapping a data field to a visual property.
 *
 * Follows the Vega-Lite encoding model: field identifies the column,
 * type determines how the engine interprets values, aggregate applies
 * a transformation before encoding.
 *
 * @template TData - The shape of a data row. When `ChartSpec<TData>` is used
 * with a typed data array, `field` is constrained to `keyof TData & string`,
 * giving IDE autocomplete and compile-time typo detection. Defaults to `DataRow`
 * which degrades to plain `string` (no constraint), keeping untyped specs working.
 */
export interface EncodingChannel<TData extends DataRow = DataRow> {
  /**
   * Data field name (column in the data array).
   *
   * When using `ChartSpec<TData>` with a typed data array, this is constrained
   * to the actual column names of `TData`. Typos fail at compile time and IDEs
   * autocomplete your column names.
   */
  field: keyof TData & string;
  /**
   * How to interpret the field values.
   * - quantitative: continuous numbers (scale: linear)
   * - temporal: dates/times (scale: time)
   * - nominal: unordered categories (scale: ordinal)
   * - ordinal: ordered categories (scale: ordinal)
   */
  type: FieldType;
  /** Temporal bar position interval; numbers are milliseconds. Bar marks only. */
  interval?: 'day' | 'week' | 'month' | 'quarter' | 'year' | number;
  /** Optional aggregate to apply before encoding. */
  aggregate?: AggregateOp;
  /**
   * Axis configuration. Set to `false` to suppress axis entirely (no space
   * reserved). `null` is accepted as a VL-aligned alias for `false`.
   */
  axis?: AxisConfig | false | null;
  /** Scale configuration. */
  scale?: ScaleConfig;
  /**
   * Stacking behavior for quantitative channels (Vega-Lite aligned).
   *
   * Vega-Lite accepts `'zero' | 'normalize' | 'center' | null`. OpenChart adds
   * `true` (sugar for `'zero'`) and `false` (sugar for `null`) so callers can
   * write `stack: true` / `stack: false` without learning the string forms,
   * plus `'group'` and `'overlay'` to name how bars share a category.
   * The string forms are still the canonical input — the boolean shorthand is
   * normalized to the matching string before reaching layout.
   *
   * - undefined: chart-type default (see below) -- stacked for bar/column/area
   * - true | 'zero': stack from zero baseline
   * - 'normalize': stack and normalize to fraction of total (0-1 per category)
   * - 'center': center stacks around zero (streamgraph style)
   * - null | false: no stacking -- renders grouped/dodged (bar) or overlap (area)
   * - 'group': bars only -- series sit side by side in each category
   * - 'overlay': bars only -- series share one baseline and the full band, with
   *   the longest bar painted first so a shorter bar is never covered
   *
   * **Defaults differ by chart type:**
   * - **Bar/Column**: defaults to stacked (`'zero'`), Vega-Lite aligned. Use
   *   `stack: 'group'` for side-by-side bars. `null` and `false` also group
   *   them, unlike Vega-Lite, where `null` overlaps them: that is `'overlay'`.
   * - **Binned bar (histogram)**: defaults to `'overlay'`. Bins cannot be grouped.
   * - **Area**: defaults to stacked (`'zero'`), Vega-Lite aligned. Use
   *   `stack: null` (or `false`) to opt into overlap rendering, where each
   *   series renders as a translucent gradient band anchored at the
   *   y-domain baseline.
   * - **Line**: stacking is not applied (lines always overlap).
   *
   * @example
   * // Grouped horizontal bars (default is stacked):
   * "x": { "field": "revenue", "type": "quantitative", "stack": "group" }
   *
   * @example
   * // Overlap area (opt-out; default is stacked):
   * "y": { "field": "value", "type": "quantitative", "stack": null }
   */
  stack?: boolean | 'zero' | 'normalize' | 'center' | 'group' | 'overlay' | null;
  /**
   * Encoding-level bin shorthand (Vega-Lite aligned).
   * When set, auto-generates a BinTransform during normalization and updates
   * the field reference to the binned output (convention: `bin_<fieldName>`).
   * - true: bin with default params
   * - BinParams: bin with custom params (maxbins, step, etc.)
   */
  bin?: boolean | BinParams;
  /**
   * Encoding-level timeUnit shorthand (Vega-Lite aligned).
   * When set, auto-generates a TimeUnitTransform during normalization and
   * updates the field reference to the output (convention: `<timeUnit>_<fieldName>`).
   * Use the object form to set the transform's `week`, `utc` or `output`.
   */
  timeUnit?: TimeUnit | TimeUnitParams;
  /**
   * Sort order for categorical (nominal/ordinal) scale domains (Vega-Lite aligned).
   * - 'ascending': sort domain values ascending (default VL behavior)
   * - 'descending': sort domain values descending
   * - null: use data order (no sorting)
   * - undefined: keep data order
   * - 'x' | '-x' | 'y' | '-y': sort by another channel's values ('-' prefix
   *   for descending). The VL ranked-bar idiom: `sort: '-y'` orders categories
   *   by value, largest first. Resolved into an explicit domain during the
   *   pre-validation sugar expansion.
   * - string[]: explicit value order. Listed values come first (in the given
   *   order); unlisted data values follow in data order.
   * - SortByField: sort by the aggregated values of another field.
   * On a categorical (band or point) `y`, the first domain value is drawn at the top, so data order and
   * `sort: '-x'` (largest first) read top to bottom. `scale.reverse` flips it.
   */
  sort?: 'ascending' | 'descending' | null | 'x' | '-x' | 'y' | '-y' | string[] | SortByField;
  /**
   * Legend configuration for this channel (Vega-Lite aligned).
   * On color and size, null hides only that key. Figure legend.show = false
   * hides both. A color position must agree with the figure. Size uses right.
   */
  legend?: LegendConfig | null;
  /**
   * Display title override (Vega-Lite aligned).
   * Used as the label in tooltips instead of the raw field name.
   * Also usable for axis titles, but `axis.title` takes precedence there.
   */
  title?: string;
  /**
   * Format string for values (Vega-Lite aligned).
   * For quantitative fields: d3-format string (e.g. ",.0f", "$,.2f"),
   * or semantic keyword `'percent'` / `'currency'`.
   * For temporal fields: d3-time-format string (e.g. "%Y", "%b %d").
   * Used in tooltips; `axis.format` takes precedence for axis tick labels.
   */
  format?: string;
  /**
   * Emphasis highlight for the color channel. Names one or more series values
   * to visually emphasize; all other series are muted to a neutral gray.
   *
   * Only meaningful on the `color` encoding channel. On other channels this
   * property is ignored.
   *
   * @example
   * encoding: {
   *   color: { field: 'region', type: 'nominal', highlight: 'West' }
   * }
   */
  highlight?: string | string[];
}

/** The unit of the numbers written beside it. Point and beeswarm marks only. */
interface SizeUnitOption {
  /**
   * What the numbers in this object measure: its constant `value`, the values of
   * its conditions and its `scale.range`. `'radius'` (default) is pixels.
   * `'area'` is square pixels of a circle, and a field then interpolates
   * linearly in area between the ends of its range.
   */
  sizeUnit?: SizeUnit;
}

/** A size channel that reads a field, with the unit of its `scale.range`. */
export interface SizeChannel<TData extends DataRow = DataRow>
  extends EncodingChannel<TData>,
    SizeUnitOption {}

/**
 * Facet channel definition: partitions data into small-multiple panels.
 *
 * Unlike positional channels, facet only needs a field, a categorical type,
 * and optional layout hints (columns, sort). It does not carry scale/axis
 * config because it produces a grid, not a visual encoding.
 */
export interface FacetChannel<TData extends DataRow = DataRow> {
  /** Data field to partition by. Each unique value produces one panel. */
  field: keyof TData & string;
  /** Must be categorical. */
  type: 'nominal' | 'ordinal';
  /**
   * Maximum panels per row. For `facet` it sets the wrap grid's columns
   * (auto-computed when omitted); for `column` it caps the single row
   * (default: every panel). Ignored on `row`, which is always one column.
   * Panels narrower than the minimum panel width wrap to fewer columns.
   */
  columns?: number;
  /** Sort order for panel values. Default ascending. */
  sort?: 'ascending' | 'descending' | null;
}

/**
 * Encoding object mapping visual channels to data fields.
 * Which channels are required depends on the mark type — see the per-mark
 * encoding interfaces (ArcEncoding, LineEncoding, etc.) and MARK_ENCODING_RULES
 * in encoding.ts for the full requirements table.
 *
 * @template TData - Propagated from ChartSpec<TData>. Constrains `field` in
 * every channel to `keyof TData & string` when a typed data row is provided.
 */
/** Authored mark text, kept verbatim for strings and formatted for numeric fields. */
export type DescriptionEncoding<TData extends DataRow = DataRow> =
  | (Pick<EncodingChannel<TData>, 'field'> &
      Partial<Pick<EncodingChannel<TData>, 'type' | 'format'>>)
  | { value: string };

export interface Encoding<TData extends DataRow = DataRow> {
  /** Accessible mark description; static output exposes it as a native title. */
  description?: DescriptionEncoding<TData>;
  /**
   * Horizontal position channel. Required for: bar, line, area, point, tick, rect, lollipop.
   * Maps a field to the x-axis. Use `type: 'temporal'` for dates, `'nominal'` for categories,
   * `'quantitative'` for numbers.
   */
  x?: EncodingChannel<TData>;
  /**
   * Vertical position channel. Required for: bar, line, area, point, tick, rect, arc, lollipop.
   * For arc marks, this is the value field (slice size). For all others it's the y-axis position.
   */
  y?: EncodingChannel<TData>;
  /**
   * Color channel. Required for arc marks (determines pie/donut slice coloring).
   * Optional for all other marks -- used for series differentiation on multi-series charts,
   * or heatmap intensity. Accepts a conditional definition to apply colors based on data predicates,
   * or a bare `{ value }` constant (VL aligned; expanded to the mark-level fill/stroke).
   */
  color?: EncodingChannel<TData> | ConditionalValueDef<TData> | ValueDef;
  /**
   * Size channel. Used by point/bubble charts to scale dots by a quantitative
   * field, area-proportionally (sqrt curve). The units are dot RADII in px:
   * `scale.range` defaults to [3, 30] for scatter, and a bare `{ value }`
   * constant expands to `mark.size`, also a radius. This differs from
   * Vega-Lite, where point size is an area in px^2. Set `sizeUnit: 'area'` to
   * write areas; without it, VL-scale values (60-900) are rejected.
   * Accepts a conditional definition to vary size based on data predicates.
   */
  size?:
    | SizeChannel<TData>
    | (ConditionalValueDef<TData> & SizeUnitOption)
    | (ValueDef & SizeUnitOption);
  /**
   * Detail channel. Groups data into multiple series without mapping to a visual property.
   * Useful when you want separate lines per category but don't need the color to differ.
   */
  detail?: EncodingChannel<TData>;
  /**
   * Identity channel for data-update transitions. Maps a field whose value
   * uniquely identifies each datum across updates. Mirrors Vega-Lite's key channel.
   * Not visually encoded. Optional: charts derive sensible default keys.
   */
  key?: EncodingChannel<TData>;
  /**
   * Secondary x position. Used with `x` to define a horizontal span (rect marks, error bars).
   * Both `x` and `x2` must be quantitative.
   */
  x2?: EncodingChannel<TData>;
  /**
   * Secondary y position. Used with `y` to define a vertical span (rect marks, error bands).
   * Both `y` and `y2` must be quantitative.
   */
  y2?: EncodingChannel<TData>;
  /**
   * Data-driven opacity (0-1 range). Accepts a conditional definition to vary opacity
   * based on data predicates (e.g., highlight selected points), or a bare `{ value }`
   * constant (VL aligned; expanded to `mark.opacity`).
   */
  opacity?: EncodingChannel<TData> | ConditionalValueDef<TData> | ValueDef;
  /**
   * Stroke dash pattern encoding. Maps a nominal/ordinal field to different
   * dash patterns on line and rule marks. Useful when color alone doesn't
   * distinguish series well.
   */
  strokeDash?: EncodingChannel<TData>;
  /** Rotation angle encoding for point marks. Maps a quantitative field to 0-360 degrees. */
  angle?: EncodingChannel<TData>;
  /**
   * Text content for `text` marks. Required when mark is `'text'`.
   * Not meaningful for other mark types.
   */
  text?: EncodingChannel<TData>;
  /**
   * Tooltip field(s). Shown on hover. Can be a single channel or an array for
   * multi-field tooltips. Independent of the x/y/color encoding.
   */
  tooltip?: EncodingChannel<TData> | EncodingChannel<TData>[];
  /**
   * Angular position (slice value) for arc marks (pie/donut), the canonical
   * value channel in v8. Waffle and parliament marks accept it too (the same
   * part-to-whole value channel). The compiler populates internal `y` from
   * `theta`; authored `y` aliases are rejected. Not used by any other mark
   * type.
   */
  theta?: EncodingChannel<TData>;
  /**
   * Facet channel: partitions data into a grid of small-multiple panels.
   * Each unique value of the facet field produces one panel. Panels share
   * x, y, color and size scales by default; use
   * `resolve: { scale: { y: 'independent' } }` for per-panel axes.
   */
  facet?: FacetChannel<TData>;
  /**
   * Row facet channel: partitions data into vertically-stacked panels.
   * Each unique value of the row field produces one panel, arranged in a
   * single column. Shares the x-axis scale by default; y-axis is independent.
   * Mutually exclusive with `facet` and `column`.
   */
  row?: FacetChannel<TData>;
  /**
   * Column facet channel: partitions data into side-by-side panels.
   * Each unique value of the column field produces one panel, arranged in a
   * single row when the width allows; panels that would fall below the
   * minimum panel width wrap onto further rows. `columns` caps the panels per
   * row. Shares the y-axis scale by default; x-axis is independent.
   * Mutually exclusive with `facet` and `row`.
   */
  column?: FacetChannel<TData>;
}

// ---------------------------------------------------------------------------
// Graph-specific encoding
// ---------------------------------------------------------------------------

/** Encoding channel for graph nodes and edges. */
export interface GraphEncodingChannel {
  /** Data field name on the node/edge object. */
  field: string;
  /** How to interpret the field values. */
  type?: FieldType;
  /** Scale configuration. Auto-derived from data if omitted. */
  scale?: ScaleConfig;
  /**
   * Category ordering for the color domain and legend. Graph channels default
   * `'ascending'` (VL-aligned, deterministic); `string[]` pins an explicit
   * order; `null` keeps data order.
   *
   * NOTE: chart encoding channels keep data-order — this graph default is a
   * deliberate divergence this release (see docs/migrating-v8.md).
   */
  sort?: 'ascending' | 'descending' | null | string[];
  /**
   * Category values to emphasize on load; the rest dim. Mirrors the chart
   * `encoding.color.highlight` value list. Distinct from the `highlight()`
   * runtime verb and `interaction.hover.mode`.
   */
  highlight?: string | string[];
}

/** Graph-specific encoding mapping visual properties to node/edge data fields. */
export interface GraphEncoding {
  /** Color mapping for nodes. */
  nodeColor?: GraphEncodingChannel;
  /**
   * Size mapping for nodes. `scale.type` defaults to `'sqrt'` (area-perceptual,
   * today's behavior); set `scale.type: 'linear'` for a linear radius ramp.
   * `scale.range` sets the pixel radius extent (default `[3, 12]`).
   */
  nodeSize?: GraphEncodingChannel;
  /**
   * Opacity mapping for nodes (VL opacity channel). Quantitative fields map
   * linearly to `[0.25, 1]`; `scale.range` overrides.
   *
   * NOTE: there is deliberately no `edgeOpacity` channel — edge alpha is owned
   * by the interaction alpha-tier machinery (hover dimming, search).
   */
  nodeOpacity?: GraphEncodingChannel;
  /** Color mapping for edges. */
  edgeColor?: GraphEncodingChannel;
  /** Width mapping for edges. */
  edgeWidth?: GraphEncodingChannel;
  /** Style mapping for edges (solid, dashed, dotted). */
  edgeStyle?: GraphEncodingChannel;
  /** Label field for nodes. */
  nodeLabel?: GraphEncodingChannel;
  /**
   * Label priority mapping for nodes. Maps a quantitative field to a 0-1
   * priority range; higher values are shown first as the user zooms in.
   * Omit to use the default degree-based priority.
   * `nodeOverrides[id].alwaysShowLabel` still wins as the hard override.
   */
  nodeLabelPriority?: GraphEncodingChannel;
}

/** Layout algorithm for graph visualization. */
export interface GraphLayoutConfig {
  /** Layout algorithm type. */
  type: 'force';
  /** Optional clustering configuration. */
  clustering?: {
    /** Field to group nodes by for cluster forces. */
    field: string;
  };
  /** Charge strength for force layout. Negative values create repulsion. */
  chargeStrength?: number;
  /** Target distance between linked nodes. */
  linkDistance?: number;
  /** Extra px added to node radius for collision detection (default 2). */
  collisionPadding?: number;
  /** Link force strength override. */
  linkStrength?: number;
  /** Whether to apply center force (default true). */
  centerForce?: boolean;
  /**
   * Deterministic layout seed. Same spec + seed ⇒ identical settled layout
   * within a given execution path (worker vs sync parity is not guaranteed).
   */
  seed?: number;
  /**
   * Repulsion preset (plain-language, no d3 jargon):
   * `gentle`/`balanced`/`energetic` → chargeStrength −150/−300/−600 and
   * velocityDecay 0.5/0.4/0.3. A raw `chargeStrength` wins over the preset.
   */
  energy?: 'gentle' | 'balanced' | 'energetic';
  /**
   * Settle-speed preset: `quick`/`balanced`/`thorough` → alphaDecay
   * 0.05/0.0228/0.01. Higher = faster cool-down, less final refinement.
   */
  settle?: 'quick' | 'balanced' | 'thorough';
  /**
   * Headless settle ticks run before the first paint. `true` → 100 ticks under
   * a 250ms budget; a number sets an explicit tick count; `false` disables.
   *
   * Lives in `layout`, NOT `animation`, on purpose: warmup *reduces* motion, so
   * it must survive `animation: false` (opt-out consumers get less settling
   * chaos, not more).
   */
  warmup?: boolean | number;
}

// ---------------------------------------------------------------------------
// Chrome (editorial text elements)
// ---------------------------------------------------------------------------

/** Style overrides for a chrome text element. */
export interface ChromeTextStyle {
  /** Font size in pixels. */
  fontSize?: number;
  /** Font weight (400 = normal, 600 = semibold, 700 = bold). */
  fontWeight?: number;
  /** Font family override. */
  fontFamily?: string;
  /** Text color (CSS color string). */
  color?: string;
  /**
   * Maximum number of lines this chrome text may wrap to. Additional lines are
   * dropped and the last kept line is truncated with an ellipsis. Bounds the
   * chrome's contribution to layout height at any container width. Applies
   * whether the font size comes from the theme default or an explicit override.
   * Caps height only, not horizontal overflow of a single unbreakable word.
   */
  maxLines?: number;
}

/** A chrome text element with optional style overrides. */
export interface ChromeText {
  /** Makes the text a link. http, https and mailto only; opens in a new tab. */
  href?: string;
  /** The text content to display. */
  text: string;
  /** Optional style overrides. Theme defaults are used for any omitted property. */
  style?: ChromeTextStyle;
  /** Pixel offset for fine-tuning position. */
  offset?: AnnotationOffset;
}

/**
 * Editorial chrome elements: eyebrow, title, subtitle, source attribution, byline, footer.
 * These are first-class structural elements, not string-only afterthoughts.
 * Each element can be a simple string or a ChromeText object with style overrides.
 */
export interface Chrome {
  /** Whether to show the theme logo. Set false to hide it for this spec. */
  logo?: boolean;
  /**
   * Editorial kicker/category label rendered above the title. Typically
   * uppercase, tracked, and tinted with the accent color (e.g.
   * "Equities · Single Ticker"). Term follows IBM Carbon and Atlassian
   * Design System conventions; not part of Vega-Lite's title model.
   */
  eyebrow?: string | ChromeText;
  /** Main title displayed above the visualization. */
  title?: string | ChromeText;
  /** Subtitle displayed below the title, typically providing context. */
  subtitle?: string | ChromeText;
  /** Data source attribution, displayed below the chart area. */
  source?: string | ChromeText;
  /** Author or organization byline. */
  byline?: string | ChromeText;
  /** Footer text, displayed at the very bottom. */
  footer?: string | ChromeText;
  /**
   * Right-anchored brand block on the footer row. Visually balances the
   * source/byline left-anchored text.
   * When set, suppresses the default `OpenChart` watermark for this chart.
   */
  brand?: string | ChromeText;
}

// ---------------------------------------------------------------------------
// Annotations
// ---------------------------------------------------------------------------

/** Pixel offset for fine-grained annotation positioning. */
export interface AnnotationOffset {
  /** Horizontal pixel offset. */
  dx?: number;
  /** Vertical pixel offset. */
  dy?: number;
}

/** Anchor direction for annotation label placement relative to the data point. */
export type AnnotationAnchor = 'top' | 'bottom' | 'left' | 'right' | 'auto';

/** Connector type for annotation labels. */
export type ConnectorType = 'straight' | 'curve' | 'drop-line';

/** Object form of the connector config, allowing arrow control. */
export interface ConnectorConfig {
  /** Connector style. */
  type: ConnectorType;
  /** Curve displacement along the chord normal, from -1 to 1. Omitted or zero preserves the automatic curve. Ignored for other connector types. */
  bend?: number;
  /** Whether to draw an arrowhead at the data-point end. Default: false for both curve and straight. Drop-line never takes a head. */
  arrow?: boolean;
}

/** Style overrides for the dot marker drawn at the data point. */
export interface AnnotationDot {
  /** Circle radius in pixels. Default 4. */
  radius?: number;
  /**
   * Fill color. Defaults to `theme.colors.annotationMarkerFill`, which resolves to
   * the theme's opaque surface. A default dot on an endpoint marker takes the
   * marker's fill and stroke.
   */
  fill?: string;
  /** Stroke color. Defaults to the connector's resolved stroke, so marker and leader read as one system. */
  stroke?: string;
  /** Stroke width in pixels. Default 1.5. */
  strokeWidth?: number;
}

/** Base properties shared by all annotation types. */
interface AnnotationBase {
  /** Stable identifier for selection and edit callbacks. When provided, edit events include this ID for reliable element matching. */
  id?: string;
  /** Fill color for the annotation element. */
  fill?: string;
  /** Stroke color for the annotation element. */
  stroke?: string;
  /** Opacity from 0 to 1. */
  opacity?: number;
  /** Z-index for render ordering. Higher values render on top. */
  zIndex?: number;
  /** At compact widths (below 400 px): true (default) thins or demotes the note to a footnote,
   * false always shows it, 'hide' leaves it out entirely. */
  responsive?: boolean | 'hide';
}

/**
 * Text annotation positioned at a data coordinate.
 * Shows a callout label at a specific point in the chart.
 */
export interface TextAnnotation extends AnnotationBase {
  type: 'text';
  /** X-axis data value or position. */
  x: string | number;
  /** Y-axis data value or position. */
  y: string | number;
  /**
   * The annotation text. Required for text annotations.
   *
   * Supports inline `**bold**` spans, so emphasis lands on the key phrase rather
   * than the whole block: `'Inflation peaked at **8.5%**'`. Unmatched `**` (and
   * empty `****`) render literally. `\n` starts a new line.
   */
  text: string;
  /** Thinning priority (lower = kept longer at narrow widths). When omitted, spec order is used. */
  priority?: number;
  /**
   * Optional muted second-tone text rendered below the primary `text`.
   * Used for supporting context (e.g. methodology, source). Newlines in
   * `text` still produce multi-line primary; subtitle is a separate block.
   *
   * Supports the same inline `**bold**` spans as `text`. The primary `text`
   * keeps its own weight (default 400); use `fontWeight` or `**bold**` spans
   * for a bold lede.
   */
  subtitle?: string;
  /** Subtitle size in pixels. Default: round(fontSize * 12 / 13). */
  subtitleFontSize?: number;
  /** Display wrap width in pixels. Defaults to 14 em within the padded plot. Pass null to disable wrapping. */
  maxWidth?: number | null;
  /**
   * The default marker uses the color of a single nearby line or area.
   * Otherwise it draws an open ring at the data point.
   *
   * Left unset, a default marker appears whenever a connector is enabled and
   * carries no arrowhead — the leader points, the ring lands. An arrowed
   * connector gets no marker unless you ask for one: the head already marks the
   * spot. `dot: false` is always bare; an explicit `dot` always wins.
   *
   * `true` uses the default style; pass an object to override radius, fill,
   * stroke, or strokeWidth.
   */
  dot?: boolean | AnnotationDot;
  /** Font size override. */
  fontSize?: number;
  /** Font weight override. */
  fontWeight?: number;
  /** Pixel offset from the computed position. */
  offset?: AnnotationOffset;
  /** Anchor direction for label placement relative to the data point. */
  anchor?: AnnotationAnchor;
  /**
   * Connector from label to anchor point.
   * - `true` (default): straight near an axis, curved otherwise, no arrow
   * - `'straight'`: straight line, no arrow
   * - `'curve'`: curved leader; set arrow: true for an arrowhead
   * - `'drop-line'`: vertical line through the data point's x
   * - `{ type, arrow? }`: object form for explicit arrow control
   * - `false`: no connector
   *
   * The connector leaves the text block on the side facing the data point, with
   * a small standoff gap. A leader shorter than 8px is dropped as noise (the
   * marker alone reads better), as is a connector whose target sits inside the
   * text block. Widen `offset` if you want the line back.
   */
  connector?: boolean | ConnectorType | ConnectorConfig;
  /** Per-endpoint offsets for the connector line. Allows fine-tuning where the connector starts and ends. */
  connectorOffset?: {
    /** Offset for the label-end of the connector. */
    from?: AnnotationOffset;
    /** Offset for the data-point-end of the connector. */
    to?: AnnotationOffset;
  };
  /**
   * Background plate behind the text, for readability over chart lines.
   *
   * `true` uses the theme surface, so the plate follows light/dark mode. A
   * color string sets it explicitly. Prefer `true`: a hardcoded '#ffffff' stays
   * white in dark mode and the text turns light-gray-on-white.
   */
  background?: string | true;
  /** Whether to show the paint-order stroke halo behind text. Default true. Set false for white text on colored backgrounds. */
  halo?: boolean;
}

/**
 * Range annotation highlighting a region of the chart.
 * Defined by x1/x2 (vertical band) or y1/y2 (horizontal band) or both (rectangle).
 */
export interface RangeAnnotation extends AnnotationBase {
  type: 'range';
  /** Draw diagonal lines for a forecast or projection. Defaults to a flat tint. */
  fillPattern?: 'none' | 'hatch';
  /** Label inside the top left of the band or above the plot when the band is narrow. */
  label?: string;
  /** Start of the range on the x-axis. */
  x1?: string | number;
  /** End of the range on the x-axis. */
  x2?: string | number;
  /** Start of the range on the y-axis. */
  y1?: string | number;
  /** End of the range on the y-axis. */
  y2?: string | number;
  /**
   * For band/point (ordinal) x or y scales, whether the range extends from the
   * data point's center out to the band/step edge. Default `true`: a range on a
   * bar chart spans full columns, and a range on a line chart extends half a step
   * past the first/last point so the band reaches the plot edge. Set `false` to
   * anchor the range exactly at the data point centers instead — useful when you
   * want the band inset from the axis (e.g. starting at the first data point
   * rather than flush against the y-axis guide). No effect on linear/time scales.
   */
  extendToEdges?: boolean;
  /** Pixel offset for the range label. */
  labelOffset?: AnnotationOffset;
  /** Anchor direction for the range label. */
  labelAnchor?: AnnotationAnchor;
  /** Font size override for the range label (px). Default: theme small (12px). */
  fontSize?: number;
  /** Font weight override for the range label. Default: 500. */
  fontWeight?: number;
}

/**
 * Reference line annotation: a horizontal or vertical line at a data value.
 * Useful for baselines (zero), targets, or thresholds.
 */
export interface RefLineAnnotation extends AnnotationBase {
  /** Reference-line annotation discriminant. Older rule aliases require migrateSpecV8. */
  type: 'refline';
  /** Label beside the line. Use **bold** to emphasize a value. */
  label?: string;
  /** X-axis value for a vertical reference line. */
  x?: string | number;
  /** Y-axis value for a horizontal reference line. */
  y?: string | number;
  /** Defaults to dotted on quantitative scales and solid on other scales. */
  style?: 'solid' | 'dashed' | 'dotted';
  /** Raw SVG dash pattern override, e.g. [4, 4]. Takes precedence over style. */
  strokeDash?: number[];
  /** Line width in pixels. */
  strokeWidth?: number;
  /** Pixel offset for the reference line label. */
  labelOffset?: AnnotationOffset;
  /** Auto places horizontal labels at a line end and vertical labels above the plot. Outside reserves a right gutter or top lane. An explicit labelAnchor alone preserves its placement. */
  labelPlacement?: 'auto' | 'start' | 'end' | 'outside';
  /** Anchor direction for the reference line label. */
  labelAnchor?: AnnotationAnchor;
  /** Label font size in pixels. Default: theme small (12px). */
  fontSize?: number;
  /** Label font weight. Default: 400. */
  fontWeight?: number;
}

/** Discriminated union of all annotation types. */
export type Annotation = TextAnnotation | RangeAnnotation | RefLineAnnotation;

// ---------------------------------------------------------------------------
// Theme + Dark Mode
// ---------------------------------------------------------------------------

/**
 * Dark mode behavior.
 *
 * - `"auto"` - Checks the `prefers-color-scheme` media query to detect the
 *   user's system-level preference. This does NOT detect class-based dark mode
 *   toggles (e.g. `document.documentElement.classList.toggle('dark')`). If your
 *   app uses class-based dark mode, use VizThemeProvider with `"force"` or
 *   `"off"` instead of `"auto"` and toggle based on your app's state.
 * - `"force"` - Always render in dark mode regardless of system preference.
 * - `"off"` - Always render in light mode (default).
 *
 * All components (Chart, Sankey, Graph) inherit darkMode from VizThemeProvider
 * when no explicit prop is passed.
 */
export type DarkMode = 'auto' | 'force' | 'off';

/** Horizontal alignment of a chrome text element. */
export type ChromeAlign = 'left' | 'center' | 'right';

/** Placement of a theme logo relative to the visualization. */
export type LogoPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

/**
 * Theme logo source, size and placement.
 *
 * @remarks
 * Set `chrome.logo: false` to hide it per spec. Logos require full chrome and
 * a total visualization width of at least 120 px.
 * Charts, including fixed-size charts, use compact chrome at heights from 100
 * through 350 px and hidden chrome below 100 px. They also reduce chrome when
 * full chrome would squeeze the plot. Compact and hidden chrome omit the logo.
 * `display: 'sparkline'` hides chrome by default; explicit spec chrome can keep it.
 * Geo maps reduce chrome from full to compact to hidden when it would leave the
 * map area below MIN_GEO_MAP_HEIGHT (40 px), unless chrome grows outside the
 * height budget. Other spec kinds keep full chrome regardless of height.
 * Fixed spec width/height override the container size before these rules apply.
 */
export interface ThemeLogo {
  /** Logo image data URL. */
  src: string;
  /** Display height in pixels. */
  height: number;
  /** Display width in pixels. When set it is used as authored (the image letterboxes inside height x width); omitted, it derives from the source aspect ratio. */
  width?: number;
  /** Logo placement. Defaults to bottom-right. */
  position?: LogoPosition;
  /** Accessible description of the logo. */
  alt?: string;
}

/**
 * Per-element chrome theme typography controls.
 */
export interface ChromeThemeOverride {
  /** Additional space between characters in CSS pixels. */
  letterSpacing?: number;
  /** Font family override for this chrome element. */
  fontFamily?: string;
  /** Horizontal alignment of this chrome element. */
  align?: ChromeAlign;
  /** Text prepended for display while preserving the authored text. Applies to any chrome element. */
  prefix?: string;
  /** Text color. Accepts a TokenValue for light/dark pairs. */
  color?: TokenValue;
  /** Font size in pixels. */
  fontSize?: number;
  /** Font weight. */
  fontWeight?: number;
  /** Line height multiplier. */
  lineHeight?: number;
}

/**
 * User-facing theme configuration for overriding defaults.
 * All fields are optional. The engine deep-merges these onto the default theme.
 */
export interface ThemeConfig {
  /** Theme logo; null clears an inherited logo. */
  logo?: ThemeLogo | null;
  /** Number and date formatting locale; defaults to en-US. */
  locale?: string;
  /**
   * Color palette overrides.
   * Pass a flat string[] as shorthand for categorical colors,
   * or an object for full control over categorical, sequential, diverging, etc.
   */
  colors?:
    | string[]
    | {
        /** Categorical stroke palette: CSS colors or explicit light/dark pairs. */
        categorical?: TokenValue[];
        /**
         * Categorical palette for area-filling marks (bar, area, arc, waffle,
         * calendar, rect). Defaults to `categorical` when only that is set.
         */
        categoricalFill?: TokenValue[];
        /** Hairline color for axis lines and separators. Accepts a TokenValue for light/dark pairs. */
        hairline?: TokenValue;
        /** Sequential palettes keyed by name. Each is an array of color stops. */
        sequential?: Record<string, TokenValue[]>;
        /** Default sequential ramp key. Unknown or omitted names use the first merged ramp. */
        defaultSequential?: string;
        /** Diverging palettes keyed by name. Each is an array of color stops with a neutral midpoint. */
        diverging?: Record<string, TokenValue[]>;
        /** Background color. Accepts a TokenValue for light/dark pairs. */
        background?: TokenValue;
        /** Default text color. Accepts a TokenValue for light/dark pairs. */
        text?: TokenValue;
        /** Gridline color. Accepts a TokenValue for light/dark pairs. */
        gridline?: TokenValue;
        /** Axis line and tick color. Accepts a TokenValue for light/dark pairs. */
        axis?: TokenValue;
        /** Annotation fill color. Accepts a TokenValue for light/dark pairs. */
        annotationFill?: TokenValue;
        /** Annotation text color. Accepts a TokenValue for light/dark pairs. */
        annotationText?: TokenValue;
        /** Annotation label color. Accepts a TokenValue light/dark pair. */
        annotationLabel?: TokenValue;
        /** Annotation muted color. Accepts a TokenValue light/dark pair. */
        annotationMuted?: TokenValue;
        /** Color for values that highlight mutes. Accepts a TokenValue for light/dark pairs. */
        muted?: TokenValue;
        /** Annotation leader color. Accepts a TokenValue light/dark pair. */
        annotationLeader?: TokenValue;
        /** Annotation rule color. Accepts a TokenValue light/dark pair. */
        annotationRule?: TokenValue;
        /** Annotation rangefill color. Accepts a TokenValue light/dark pair. */
        annotationRangeFill?: TokenValue;
        /** Annotation markerfill color. Accepts a TokenValue light/dark pair. */
        annotationMarkerFill?: TokenValue;
        /** Annotation plate color. Accepts a TokenValue light/dark pair. */
        annotationPlate?: TokenValue;
        /** Optional map missing-data and geographic border ink. */
        gridlineZero?: TokenValue;
        mapNoDataFill?: TokenValue;
        mapNoDataHatch?: TokenValue;
        mapInteriorBorder?: TokenValue;
        mapOutlineBorder?: TokenValue;
        /** Semantic color for positive/up-trend values. Accepts a TokenValue for light/dark pairs. */
        positive?: TokenValue;
        /** Semantic color for negative/down-trend values. Accepts a TokenValue for light/dark pairs. */
        negative?: TokenValue;
      };
  /** Font overrides. */
  fonts?: {
    /** Primary font family. */
    family?: string;
    /** Monospace font family (for tabular numbers). */
    mono?: string;
    /** Font size overrides in pixels. Partial — only specified keys are overridden. */
    sizes?: {
      /** Chart title. Default: 26. */
      title?: number;
      /** Subtitle below the title. Default: 14. */
      subtitle?: number;
      /** Body text (tooltips, legend labels). Default: 13. */
      body?: number;
      /** Small text (source line, footer). Default: 12. */
      small?: number;
      /** Axis tick labels. Default: 12. */
      axisTick?: number;
      /** KPI metric uppercase label. Default: 10. */
      metricLabel?: number;
      /** KPI metric primary value. Default: 22. Delta/secondary derive from this. */
      metricValue?: number;
      /** Series-name and numerical endpoint font sizes in pixels. */
      endpointLabel?: number;
      endpointValue?: number;
    };
    /** Font weight overrides. Partial — only specified keys are overridden. */
    weights?: {
      /** Normal text weight. Default: 400. */
      normal?: number;
      /** Medium text weight. Default: 500. */
      medium?: number;
      /** Semibold text weight. Default: 600. */
      semibold?: number;
      /** Bold text weight. Default: 700. */
      bold?: number;
    };
  };
  /** Spacing overrides in pixels. */
  spacing?: {
    /** Padding inside the chart container. */
    padding?: number;
    /** Gap between chrome elements (title to subtitle, etc.). */
    chromeGap?: number;
    /** Gap between the last chrome element and the chart area. */
    chromeToChart?: number;
    /** Gap between chart area and source/footer below. */
    chartToFooter?: number;
    /** Internal padding within the chart area (axes margins). */
    axisMargin?: number;
    /** Height reserved below chart area for x-axis tick labels. Increase when large axisTick font sizes cause label clipping. */
    xAxisHeight?: number;
    /** Gap in pixels between the x-axis line and tick label text. Increase when larger axisTick fonts sit too close to the axis line. */
    xAxisLabelPadding?: number;
    /** Endpoint block separation, internal value gap, and plot-to-column gap. */
    endpointEntryGap?: number;
    endpointValueGap?: number;
    endpointColumnGap?: number;
  };
  /** Border radius for chart container and tooltips. */
  borderRadius?: number;
  /**
   * Per-element chrome typography control (color, fontSize, fontWeight, lineHeight).
   */
  chrome?: {
    /** Eyebrow (kicker) style override. */
    eyebrow?: ChromeThemeOverride;
    /** Title style override. */
    title?: ChromeThemeOverride;
    /** Subtitle style override. */
    subtitle?: ChromeThemeOverride;
    /** Source/attribution style override. */
    source?: ChromeThemeOverride;
    /** Byline style override. */
    byline?: ChromeThemeOverride;
    /** Footer style override. */
    footer?: ChromeThemeOverride;
  };
  /**
   * Editorial rule above the chrome block: a short colored bar (the
   * Economist/FT masthead device). Omit for no rule.
   */
  rule?: {
    /** Rule color. Accepts a TokenValue for light/dark pairs. */
    color?: TokenValue;
    /** Rule length in pixels. */
    width?: number;
    /** Rule height in pixels. */
    thickness?: number;
  } | null;
  /**
   * Series color assignment strategy.
   * Default: 'palette' (full categorical palette always, zero visual drift).
   */
  seriesStrategy?: SeriesStrategy;
}

// ---------------------------------------------------------------------------
// Label configuration
// ---------------------------------------------------------------------------

/**
 * Label density mode controlling how many data labels are shown.
 * - 'all': consider every label. Bars and columns still check for collisions and available space.
 * - 'auto': show labels with collision detection (default)
 * - 'endpoints': consider the first and last marks
 * - 'none': hide all value labels
 *
 * Line and area marks draw no value labels; identify their series with
 * `endpointLabels` or the legend.
 */
export type LabelDensity = 'all' | 'auto' | 'endpoints' | 'none';

/** Label display configuration for chart data labels. */
export interface LabelConfig {
  /** Compose category/series names and formatted values; default value only. */
  content?: EndpointLabelContent;
  /** Placement for bar/column values. Column is only supported for simple horizontal bars. */
  placement?: 'adaptive' | 'inside' | 'outside' | 'column';
  /** How many labels to show. Defaults to 'auto'. */
  density?: LabelDensity;
  /** Number format override for label values (d3-format string, e.g. ",.0f"). */
  format?: string;
  /** Literal string prepended to each formatted label value (e.g. "-" or "$"). Applies to bar, column and arc (pie, donut) labels. */
  prefix?: string;
  /** Literal string appended to each formatted label value (e.g. "%" or "x"). Applies to bar, column and arc (pie, donut) labels. */
  suffix?: string;
  /** Label only the series or values named in `encoding.color.highlight`: bar and column value labels, and the
   * endpoint labels of line and area charts, which otherwise also name muted series in a quieter ink.
   * Under a highlight, the responsive series summary always lists only the highlighted series, whether or not this is set. */
  highlightedOnly?: boolean;
  /** Fixed CSS color for all labels. Overrides the default fill-derived color. */
  color?: string;
  /** Font size in pixels for bar/column value labels. */
  fontSize?: number;
}

/** Shorthand: `false` disables all labels, `true` uses defaults, or pass a full config object. */
export type LabelSpec = boolean | LabelConfig;

// ---------------------------------------------------------------------------
// Legend configuration
// ---------------------------------------------------------------------------

/** Legend display configuration. Overrides the responsive-default position. */
export interface LegendConfig {
  /**
   * Where the legend goes. If omitted, the responsive strategy decides. On a figure this places
   * the color key; a size key is always on the right.
   */
  position?: LegendPosition;
  /**
   * Vega-Lite's name for `position`, accepted for the three placements that mean the same thing.
   * Prefer `position`. Setting both is valid only when they agree. Never shows a hidden legend.
   */
  orient?: 'top' | 'right' | 'bottom';
  /** Pixel offset for fine-tuning legend position. */
  offset?: AnnotationOffset;
  /** Whether to show the legend. Defaults to true. Set to false to hide. */
  show?: boolean;
  /** Number of columns for horizontal legend layout. Overrides the default row limit. */
  columns?: number;
  /** Max number of legend entries before truncation. Remaining entries show as "+N more". */
  symbolLimit?: number;
  /** Maximum number of rows for top-positioned legends before truncation. Defaults to 2. */
  maxRows?: number;
  /** Series names to exclude from the legend. Excluded series still render in the chart. */
  exclude?: string[];
}

/**
 * Configuration for the searchable series highlight input (`seriesSearch`).
 * The boolean form (`seriesSearch: true`) uses the defaults.
 */
export interface SeriesSearchConfig {
  /** Placeholder text for the search input. Defaults to "Find a series". */
  placeholder?: string;
}

/**
 * Configuration for the "you draw it" interactive engagement format
 * (`youDrawIt`). The reader draws their guess of the trend from `from` to the
 * right edge before the real line reveals. Line marks only, single-series only.
 */
export interface YouDrawItConfig {
  /**
   * The x value (matching `encoding.x`'s domain) where drawing starts. The
   * line renders normally up to this point; data after it is hidden behind a
   * hatched "draw here" region until reveal.
   */
  from: string | number;
  /** Prompt text shown in the hatched drawing region. Defaults to "Draw your guess". */
  prompt?: string;
  /** Label for the skip-to-reveal button. Defaults to "Show me". */
  revealLabel?: string;
  /** Label for the clear-drawing button, shown once the reader has drawn and hidden on reveal. Defaults to "Clear". */
  resetLabel?: string;
  /**
   * Optional extra comparison line (e.g. "what everyone else guessed"),
   * supplied by the host app. Rendered in a third, visually distinct style
   * alongside the reader's guess and the real line after reveal.
   */
  comparisonLine?: Array<{ x: string | number; y: number }>;
}

/**
 * Content composition for an endpoint-label entry: the series name, the
 * formatted value, or both joined on one line. See
 * {@link EndpointLabelsConfig.content}.
 */
export type EndpointLabelContent = 'label' | 'value' | 'label value';

/**
 * Configuration for the endpoint labels column rendered at the chart's right edge
 * for multi-series line/area charts. Each entry pairs the series name with its
 * last formatted value, optionally anchored to the line by an open-circle marker.
 *
 * The column and traditional legend are independent identification surfaces.
 * For multi-series line/area charts:
 *
 * | `legend.show` | `endpointLabels` | Traditional legend | Endpoint column |
 * |--|--|--|--|
 * | unset | unset | hidden | shown |
 * | true | unset | shown | shown |
 * | unset | false | shown | hidden |
 * | false | false | hidden (accessibility warning) | hidden |
 * | true | false | shown | hidden |
 * | false | true | hidden | shown |
 * | true | true | shown | shown |
 *
 * Single-series charts: column is hidden by default (nothing to identify).
 *
 * The implementation is in `packages/engine/src/legend/suppression.ts` —
 * `resolveSuppression` is the single source of truth. The table above is
 * a user-facing mirror; if the two ever diverge, the engine wins. Tests
 * in `legend/__tests__/suppression.test.ts` enforce every cell.
 */
export interface EndpointLabelsConfig {
  /** Stacked-area anchor: cumulative boundary or the middle of the band. Default band. */
  anchor?: 'boundary' | 'band';
  /** Series identification in the end column or fitted inside stacked bands. */
  placement?: 'end' | 'interior';
  /** Explicit on/off. When undefined, the chart auto-decides based on series count. */
  show?: boolean;
  /** Maximum number of series before endpoint labels switch to a legend. Default 8. */
  maxSeries?: number;
  /**
   * Which ends of the chart get label columns.
   * - `'end'` (default): labels on the right (trailing) edge only.
   * - `'both'`: labels on both left (leading) and right (trailing) edges.
   */
  ends?: 'end' | 'both';
  /**
   * What each entry renders.
   * - `'label'`: series name only.
   * - `'value'`: formatted value only.
   * - `'label value'`: series name and value joined on one line.
   *
   * When omitted, entries render the series name with the formatted value on
   * a second line (the classic endpoint column). Pass an object to set the
   * leading and trailing columns independently, e.g. the classic slope-chart
   * look is `{ leading: 'label value', trailing: 'value' }`.
   */
  content?:
    | EndpointLabelContent
    | { leading?: EndpointLabelContent; trailing?: EndpointLabelContent };
  /** Field to read the displayed value from. Defaults to `encoding.y.field`. */
  valueField?: string;
  /** d3-format string for the value. Defaults to `encoding.y.axis.format`. */
  format?: string;
  /** Text before the formatted value, e.g. "$". */
  prefix?: string;
  /** Text after the formatted value, e.g. "bn". */
  suffix?: string;
  /** Max wrap width in pixels for long series names. Default 96. */
  width?: number;
  /**
   * Render a ring marker centered on the line's end point. Default true. Its
   * fill defaults to the opaque canvas color so the ring covers the line end.
   */
  showMarker?: boolean;
  /** Override the marker style. `fill: 'transparent'` keeps a see-through ring. */
  markerStyle?: {
    fill?: string;
    stroke?: string;
    strokeWidth?: number;
    radius?: number;
  };
  /**
   * Render a thin leader line from the swatch row back to the line endpoint
   * when collision-sweep displaces a label off its data point. Default false:
   * the marker on the line plus the swatch in the column already pair label
   * to data; the connector tends to add visual noise for small displacements.
   * Opt in when labels collide hard and you need the explicit tie-back.
   */
  showLeader?: boolean;
}

// ---------------------------------------------------------------------------
// Spec types (the top-level discriminated union)
// ---------------------------------------------------------------------------

/** Data row: a plain object with string keys. */
export type DataRow = Record<string, unknown>;

/** Per-series visual style overrides for line/area charts. */
export interface SeriesStyle {
  /** Line dash style. Defaults to 'solid'. */
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  /** Whether to show data point markers. Defaults to true. */
  showPoints?: boolean;
  /** Stroke width override. */
  strokeWidth?: number;
  /** Opacity override (0-1). */
  opacity?: number;
}

// ---------------------------------------------------------------------------
// Animation
// ---------------------------------------------------------------------------

/**
 * Named easing presets for entrance animations.
 * Uses CSS linear() curves. Named 'ease' (not 'easing') to match Vega convention.
 * - `smooth` (default): soft ease-out with a gentle start that settles late, no overshoot.
 * - `snappy`: a fast attack, settling by about half the duration.
 * - `gentle`: the previous default, a slower ease-out.
 */
export type AnimationEase = 'smooth' | 'snappy' | 'gentle';

/** Opt-in motion language. */
export type AnimationPreset = 'fluid' | 'subtle';

/** Physical spring parameters. Quantitative motion is bounded at critical damping. */
export interface SpringConfig {
  stiffness?: number;
  damping?: number;
  mass?: number;
}

/** Stagger configuration for sequential element reveal. */
export interface AnimationStagger {
  /**
   * Gap between consecutive elements in ms. Default: 80. A ceiling: the whole
   * stagger spans at most 450ms, so n elements land min(delay, 450 / (n - 1)) apart.
   */
  delay?: number;
  /** Ordering strategy. Default: 'index' (DOM order) */
  order?: 'index' | 'value' | 'reverse';
}

/** Fine-grained responsive behavior configuration. */
export interface ResponsiveConfig {
  /** Maximum eligible inline callouts below 400px container width; default 1; null is unlimited. Pinned annotations are exempt. */
  compactAnnotationLimit?: number | null;
  /** Preserve the final temporal boundary before thinning interior ticks. */
  preserveEnd?: boolean;
  /** Move direct series labels into a keyed list when the inline column cannot fit.
   * Under `encoding.color.highlight`, the list includes only the highlighted series. */
  labelSummary?: boolean;
  /**
   * Automatic annotation thinning at narrow widths. When true (default),
   * annotations that can't be placed without overlap are demoted to numbered
   * dot markers with footnote text below the chart. Set false to restore
   * the pre-auto-thinning behavior (annotations hidden at compact breakpoints).
   */
  autoThin?: boolean;
}

/**
 * Animation phase config. Follows Vega's enter/update/exit model.
 * Each phase can be true (use defaults) or a config object.
 */
export interface AnimationPhaseConfig {
  /** Spring mode. Cannot be combined with duration or ease in this phase. */
  spring?: SpringConfig;
  /** Duration in ms. Default: 800 for enter, 500 for update, 120 for exit. */
  duration?: number;
  /** Easing preset. Default: 'smooth' ('gentle' for exit). */
  ease?: AnimationEase;
  /** Stagger config. true = defaults, false = no stagger. Default: true for enter. */
  stagger?: AnimationStagger | boolean;
}

/**
 * Entrance phase config. Adds `trigger` on top of the shared phase options.
 */
export interface EnterPhaseConfig extends AnimationPhaseConfig {
  /**
   * When the entrance starts. Default: 'visible'.
   * - `visible`: hold the from-state until at least 25% of the chart (or 25% of
   *   the viewport's height, for a chart taller than the viewport) is on
   *   screen, then play. A chart already in view at mount plays at once.
   * - `mount`: play as soon as the chart mounts, scrolled into view or not.
   *
   * Ignored by export and server-side rendering, which never animate.
   */
  trigger?: 'visible' | 'mount';
}

/**
 * Data-update phase config. Adds `maxMarks` on top of the shared phase
 * options; the cap is meaningless for enter/exit, which animate via CSS.
 */
export interface UpdatePhaseConfig extends AnimationPhaseConfig {
  /**
   * Maximum mark count that still runs a tweened data-update transition.
   * Charts default to 500 (20000 in canvas mark mode); bar lists, tile maps,
   * sankeys and maps have no cap unless you set one; tables ignore it. Above
   * the cap the visualization swaps instantly instead, because per-frame SVG
   * attribute writes on thousands of elements drop frames on low-end devices.
   * Raise it deliberately when the audience is desktop-heavy and you have
   * measured the frame budget.
   */
  maxMarks?: number;
}

/**
 * Full animation config object. Structured as enter/update/exit phases
 * following Vega's encoding set model.
 */
export interface AnimationConfig {
  /** Base preset; explicit phase settings take precedence. */
  preset?: AnimationPreset;
  /** Entrance animation when chart first renders (by default, once it scrolls into view). */
  enter?: EnterPhaseConfig | boolean;
  /** Transition animation when data updates. */
  update?: UpdatePhaseConfig | boolean;
  /** Exit animation when marks are removed. */
  exit?: AnimationPhaseConfig | boolean;
  /**
   * Gap in ms between the last mark reaching 90% of its entrance and
   * annotations starting. Default: 150 (0 under a preset).
   */
  annotationDelay?: number;
}

/**
 * Animation spec property.
 * - omitted or true: every phase (enter, update, exit) with its defaults
 * - false: all motion off
 * - preset name: that motion language across every phase
 * - AnimationConfig: full control via enter/update/exit phases
 */
export type AnimationSpec = boolean | AnimationPreset | AnimationConfig;

/**
 * Chart display mode.
 * - `'full'` (default): standard chart with chrome, axes, legend, padding.
 * - `'sparkline'`: minimal inline mini-chart. Strips chrome, axes, legend,
 *   watermark, and reduces margins to a tiny safety pad. The mark
 *   fills the container edge-to-edge. Best with `mark: 'line' | 'area' | 'bar'`.
 *   Explicit user fields (chrome, legend, encoding.x.axis, etc.) still render
 *   when set, so users can opt in to specific elements.
 */
export type Display = 'full' | 'sparkline';

/** The channel settings a breakpoint can patch. */
interface ChannelOverride {
  field?: string;
  type?: FieldType;
  axis?: AxisConfig | false;
  scale?: Omit<ScaleConfig, 'scheme' | 'reverse'>;
}

/** A position channel can also change how its bars or areas stack. */
interface PositionChannelOverride extends ChannelOverride {
  stack?: EncodingChannel['stack'];
}

/**
 * Breakpoint-conditional overrides for chart specs.
 *
 * Allows specifying different chrome, labels, legend, or annotations
 * per breakpoint. Merged shallowly into the base spec at compile time
 * when the container matches the breakpoint.
 */
export interface ChartSpecOverride {
  /**
   * Change a field or its type, patch axis or scale settings, or change how a
   * position channel stacks at this breakpoint.
   */
  encoding?: {
    [K in 'x' | 'y']?: PositionChannelOverride;
  } & { color?: ChannelOverride; size?: ChannelOverride & SizeUnitOption };
  /** Override editorial chrome at this breakpoint. */
  chrome?: Chrome;
  /** Override label configuration at this breakpoint. */
  labels?: LabelSpec;
  /** Override endpoint labels at this breakpoint, including migrated v8 line labels. */
  endpointLabels?: boolean | EndpointLabelsConfig;
  /** Override legend configuration at this breakpoint. */
  legend?: LegendConfig;
  /** Override annotations at this breakpoint. */
  annotations?: Annotation[];
  /** Override animation at this breakpoint. */
  animation?: AnimationSpec;
  /** Override display mode (`'full'` or `'sparkline'`) at this breakpoint. */
  display?: Display;
  /** Override watermark visibility at this breakpoint. */
  watermark?: boolean;
  /** Override crosshair behavior at this breakpoint. */
  crosshair?: boolean;
}

/**
 * A KPI/metric cell rendered above the chart in a horizontal row.
 *
 * Used for editorial dashboards (e.g. "CLOSE $186.10 +1.4%") where the chart
 * is paired with summary statistics. Cells lay out evenly across the chart
 * width. Hidden in sparkline mode; auto-stripped when the container can't
 * fit the laid-out values.
 */
export interface Metric {
  /** Uppercase eyebrow label, e.g. "CLOSE". */
  label: string;
  /** Primary numeric value, e.g. "$186.10". */
  value: string;
  /** Optional change indicator, e.g. "+1.4%". Rendered next to the value. */
  delta?: string;
  /** Tone for the delta. 'up' = positive (green), 'down' = negative (red). Default 'up'. */
  deltaTone?: 'up' | 'down';
  /** Optional secondary value (e.g. multiplier "10.3×"). Rendered after the delta. */
  secondary?: string;
}

// ---------------------------------------------------------------------------
// Per-mark encoding interfaces (Task 2)
// Required channels derived directly from MARK_ENCODING_RULES in encoding.ts.
// TypeScript types must stay in sync with those runtime rules.
// ---------------------------------------------------------------------------

/**
 * Encoding for arc marks (pie/donut charts).
 * - `theta`: required (quantitative — the canonical slice value channel)
 * - `color`: required (nominal/ordinal — the category)
 */
export interface ArcEncoding<TData extends DataRow = DataRow> extends Encoding<TData> {
  /** Canonical value channel for arc marks (quantitative — the slice value). */
  theta: EncodingChannel<TData>;
  color: EncodingChannel<TData> | ConditionalValueDef<TData>;
}

/**
 * Encoding for line marks.
 * - `x`: required (temporal or ordinal — the time/category axis)
 * - `y`: required (quantitative — the value axis)
 */
export interface LineEncoding<TData extends DataRow = DataRow> extends Encoding<TData> {
  x: EncodingChannel<TData>;
  y: EncodingChannel<TData>;
}

/**
 * Encoding for bar marks (vertical columns and horizontal bars).
 * - `x`: required
 * - `y`: required
 */
export interface BarEncoding<TData extends DataRow = DataRow> extends Encoding<TData> {
  x: EncodingChannel<TData>;
  y: EncodingChannel<TData>;
  /**
   * Playback field. Each distinct value is one period, and the chart animates
   * through them with the shared `playback` controls. Temporal and
   * quantitative periods sort by value; ordinal periods follow `sort` or
   * first-seen order.
   */
  time?: EncodingChannel<TData>;
}

/** Stack order for area marks (Vega-Lite `order` channel shape). */
export interface OrderEncoding {
  field: string;
  type?: FieldType;
  sort?: 'ascending' | 'descending';
}

/**
 * Encoding for area marks.
 * - `x`: required (temporal or ordinal)
 * - `y`: required (quantitative)
 */
export interface AreaEncoding<TData extends DataRow = DataRow> extends Encoding<TData> {
  x: EncodingChannel<TData>;
  y: EncodingChannel<TData>;
  /** Stack order for stacked areas: series sort by this field (each series' value at its last x). Highlighted series stack first when unset. */
  order?: OrderEncoding;
}

/**
 * Encoding for point marks (scatter plots).
 * - `x`: required
 * - `y`: required
 */
export interface PointEncoding<TData extends DataRow = DataRow> extends Encoding<TData> {
  x: EncodingChannel<TData>;
  y: EncodingChannel<TData>;
  /**
   * Playback field. Each distinct value is one period, and the chart animates
   * through them with the shared `playback` controls. Temporal and
   * quantitative periods sort by value; ordinal periods follow `sort` or
   * first-seen order.
   */
  time?: EncodingChannel<TData>;
}

/**
 * Encoding for circle marks: dots on stems, drawn like `lollipop`. Prefer `point`
 * for dots alone and `lollipop` for dots on stems.
 * - `x`: required (quantitative)
 * - `y`: required (nominal/ordinal — the category axis)
 */
export interface CircleEncoding<TData extends DataRow = DataRow> extends Encoding<TData> {
  x: EncodingChannel<TData>;
  y: EncodingChannel<TData>;
  /**
   * Playback field. Each distinct value is one period, and the chart animates
   * through them with the shared `playback` controls. Temporal and
   * quantitative periods sort by value; ordinal periods follow `sort` or
   * first-seen order.
   */
  time?: EncodingChannel<TData>;
}

/**
 * Encoding for lollipop marks.
 * - `x`: required (quantitative)
 * - `y`: required (nominal/ordinal)
 */
export interface LollipopEncoding<TData extends DataRow = DataRow> extends Encoding<TData> {
  x: EncodingChannel<TData>;
  y: EncodingChannel<TData>;
  /**
   * Playback field. Each distinct value is one period, and the chart animates
   * through them with the shared `playback` controls. Temporal and
   * quantitative periods sort by value; ordinal periods follow `sort` or
   * first-seen order.
   */
  time?: EncodingChannel<TData>;
}

/**
 * Encoding for beeswarm marks (dodged distribution dots).
 * - Exactly one positional channel is quantitative: the value axis
 *   (x = horizontal swarm, y = vertical swarm).
 * - The other positional channel is optional (nominal/ordinal): grouped
 *   swarms, one lane per category. The cross axis has no scale; the dodge
 *   layout computes pixel offsets around each lane center.
 */
export interface BeeswarmEncoding<TData extends DataRow = DataRow> extends Encoding<TData> {
  x?: EncodingChannel<TData>;
  y?: EncodingChannel<TData>;
}

/**
 * Encoding for range marks (dumbbell / arrow / range-bar plots).
 * - Horizontal (the common editorial form): `y` nominal/ordinal category,
 *   `x` quantitative start, `x2` quantitative end.
 * - Vertical: `x` nominal/ordinal category, `y` quantitative start,
 *   `y2` quantitative end.
 */
/** Explicit interval bounds; runtime validation requires exactly one of x2/y2. */
export interface ErrorbarEncoding<TData extends DataRow = DataRow> extends Encoding<TData> {
  x: EncodingChannel<TData>;
  y: EncodingChannel<TData>;
}

export interface RangeEncoding<TData extends DataRow = DataRow> extends Encoding<TData> {
  x: EncodingChannel<TData>;
  y: EncodingChannel<TData>;
}

/**
 * Encoding for waffle marks (unit grids for part-to-whole counts).
 * - `color`: required (nominal/ordinal, the category)
 * - `theta`: the canonical quantitative share, the same part-to-whole value
 *   channel arc marks use.
 */
export interface WaffleEncoding<TData extends DataRow = DataRow> extends Encoding<TData> {
  color: EncodingChannel<TData> | ConditionalValueDef<TData>;
}

/**
 * Encoding for parliament marks (hemicycle seat-dot charts).
 * - `color`: required (nominal/ordinal, the party)
 * - `theta`: the canonical quantitative seat count, the same part-to-whole
 *   value channel arc/waffle marks use.
 */
export interface ParliamentEncoding<TData extends DataRow = DataRow> extends Encoding<TData> {
  color: EncodingChannel<TData> | ConditionalValueDef<TData>;
}

/**
 * Encoding for histogram marks (binned bars over a continuous field).
 * - `x`: required quantitative, the raw values to bin (not pre-binned)
 * - `y`: optional; defaults to the per-bin count
 * - `color`: optional grouping. Groups overlap at the same bins rather than
 *   dodging or stacking, so two distributions can be compared by shape.
 */
export interface HistogramEncoding<TData extends DataRow = DataRow> extends Encoding<TData> {
  x: EncodingChannel<TData>;
}

/**
 * Encoding for density marks (kernel density estimates).
 * - `x`: required quantitative, the raw values to estimate over
 * - `y`: computed by the density transform, not authored
 * - `color`: optional grouping, one translucent curve per group
 */
export interface DensityEncoding<TData extends DataRow = DataRow> extends Encoding<TData> {
  /** Order the generated curves by a grouping field. */
  order?: OrderEncoding;
  x: EncodingChannel<TData>;
}

/**
 * Encoding for calendar marks (GitHub-style calendar heatmaps).
 * - `x`: required (temporal, daily dates, one row per day)
 * - `color`: required (quantitative, the per-day value)
 *
 * The calendar computes its own weeks-x-weekdays geometry: no positional
 * scales or axes. Multi-year data partitions into one stacked band per year,
 * all bands sharing a single color scale and legend.
 */
export interface CalendarEncoding<TData extends DataRow = DataRow> extends Encoding<TData> {
  x: EncodingChannel<TData>;
  color: EncodingChannel<TData>;
}

/**
 * Encoding for text marks (data-positioned labels).
 * - `text`: required (the field to render as text)
 * - `x`, `y`: optional positioning
 */
export interface TextEncoding<TData extends DataRow = DataRow> extends Encoding<TData> {
  text: EncodingChannel<TData>;
}

/**
 * Encoding for tick marks (strip/rug plots).
 * - `x`: required
 * - `y`: required
 */
export interface TickEncoding<TData extends DataRow = DataRow> extends Encoding<TData> {
  x: EncodingChannel<TData>;
  y: EncodingChannel<TData>;
}

/**
 * Encoding for rect marks (heatmaps, 2D binned plots).
 * - `x`: required
 * - `y`: required
 */
export interface RectEncoding<TData extends DataRow = DataRow> extends Encoding<TData> {
  x: EncodingChannel<TData>;
  y: EncodingChannel<TData>;
}

// ---------------------------------------------------------------------------
// Accessibility configuration
// ---------------------------------------------------------------------------

/** An author-written description for assistive technology. */
export interface A11yDescriptionConfig {
  /**
   * Alt text announced by screen readers for the chart as a whole. Replaces
   * the auto-generated description. Also settable via the top-level
   * `description` field (Vega-Lite convention); this field wins when both
   * are present.
   */
  description?: string;
}

/**
 * Author-facing accessibility overrides.
 *
 * Everything here is optional; when omitted, openchart auto-generates alt
 * text, ARIA labels, and a screen-reader data table from the spec and data.
 */
export interface A11yConfig extends A11yDescriptionConfig {
  /** Render the hidden screen-reader data table. Defaults to true; navigation stays enabled. */
  table?: boolean;
  /**
   * Hide the chart from assistive technology entirely (`aria-hidden`).
   * Use only when the chart is decorative or the surrounding content
   * already conveys the same information. Also suppresses the hidden
   * screen-reader data table and keyboard mark navigation.
   */
  hidden?: boolean;
}

// ---------------------------------------------------------------------------
// Shared (non-mark-specific) ChartSpec properties
// ---------------------------------------------------------------------------

/**
 * Properties shared across all ChartSpec mark variants.
 * Extracted to avoid repeating them in every union member.
 *
 * @internal
 */
/** Fixed horizontal figure gutters in CSS pixels. */
export interface FrameConfig {
  left?: number;
  right?: number;
}

interface BaseChartSpec<TData extends DataRow = DataRow> {
  /** Fixed horizontal plot gutters. */
  frame?: FrameConfig;
  /** Optional authored measure, unit, provenance, and supplied interval metadata. */
  fields?: Record<string, FieldMetadata>;
  /**
   * Data array: each element is a row with field values.
   * The Vega-Lite object form `{ values: [...] }` is also accepted at runtime
   * and unwrapped during the pre-validation sugar expansion. `{ url }` is not
   * supported (openchart does not fetch data).
   */
  data: TData[];
  /** Data transforms applied in order before encoding (filter, bin, calculate, timeUnit). */
  transform?: Transform[];
  /** Editorial chrome (title, subtitle, source, etc.). */
  chrome?: Chrome;
  /**
   * How chrome height interacts with the container height budget.
   *
   * - omitted: only notes and the series summary grow the figure; title,
   *   subtitle, and source subtract from the height budget.
   * - `'subtract'`: the container height is fixed and chrome text
   *   (title/subtitle/source) is subtracted from it, shrinking the plot. This
   *   is the historical behavior.
   * - `'grow'`: the container height is treated as the *plot* budget, and the
   *   rendered SVG grows taller by the measured chrome height. The plot keeps
   *   its full budget (minus axis/padding overhead) regardless of how many
   *   lines the title wraps to.
   *
   * Facets and layers report engine-owned growth once.
   */
  chromeLayout?: 'subtract' | 'grow';
  /**
   * Top-level title sugar (Vega-Lite aligned). Expanded into `chrome.title`
   * (and `chrome.subtitle` for the object form). `chrome.title` wins when
   * both are set.
   */
  title?: string | { text: string; subtitle?: string };
  /** Top-level subtitle sugar. Expanded into `chrome.subtitle`; `chrome.subtitle` wins. */
  subtitle?: string;
  /**
   * Alt text for the rendered chart (Vega-Lite aligned). Sugar for
   * `a11y.description`; `a11y.description` wins when both are set.
   * When absent, alt text is auto-generated from the spec and data.
   */
  description?: string;
  /** Accessibility overrides. See {@link A11yConfig}. */
  a11y?: A11yConfig;
  /**
   * Fixed render width in pixels (Vega-Lite aligned). Overrides the
   * container-derived width. When both `width` and `height` are set,
   * `responsive: false` is implied unless `responsive` is set explicitly.
   * Omit for the default container-driven sizing.
   */
  width?: number;
  /** Fixed render height in pixels (Vega-Lite aligned). See `width`. */
  height?: number;
  /** Accepted for Vega-Lite compatibility and ignored (with a compile warning). */
  $schema?: string;
  /**
   * KPI/metric cells rendered as a horizontal row between subtitle and chart
   * area. Each cell shows a label/value pair with optional delta and secondary
   * value. Hidden in sparkline mode and auto-stripped when the container is
   * too narrow or short, or when value text would overflow its cell.
   */
  metrics?: Metric[];
  /** Data annotations (text callouts, highlighted ranges, reference lines). */
  annotations?: Annotation[];
  /** Label display configuration. `false` disables all labels, `true` uses defaults. */
  labels?: LabelSpec;
  /** Legend display configuration (position override). */
  legend?: LegendConfig;
  /**
   * Right-side endpoint labels column for multi-series line/area charts.
   *
   * - `true` or `EndpointLabelsConfig`: render the column.
   * - `false`: hide the column.
   * - omitted: auto-enable for multi-series line/area charts, hide otherwise.
   *
   * See {@link EndpointLabelsConfig} for the full suppression truth table that
   * relates this flag to `legend.show`.
   */
  endpointLabels?: boolean | EndpointLabelsConfig;
  /**
   * Responsive behavior. `true`/`false` enables/disables container-width
   * adaptation. Pass a `ResponsiveConfig` object for fine-grained control
   * (e.g. `{ autoThin: false }` to disable automatic annotation thinning).
   */
  responsive?: boolean | ResponsiveConfig;
  /** Theme configuration overrides. */
  theme?: ThemeConfig;
  /** Number and date formatting locale; overrides the theme locale. */
  locale?: string;
  /**
   * Whether to show the OpenChart watermark. Defaults to true; auto-hides
   * when the container is under 200px tall (the cramped height class) unless
   * explicitly set.
   */
  watermark?: boolean;
  /**
   * Series names to hide from rendering by default. This is the authored
   * persistence target for legend visibility. Runtime legend toggles
   * (legend-toggle edit events) layer on top of this via ephemeral runtime
   * sets but never modify it.
   */
  hiddenSeries?: string[];
  /** Per-series visual overrides, keyed by series name (the color field value). */
  seriesStyles?: Record<string, SeriesStyle>;
  /**
   * Breakpoint-conditional overrides. Keys are breakpoint names.
   * At compile time, if the container matches a breakpoint, its overrides
   * are shallow-merged into the spec before layout computation.
   */
  overrides?: Partial<Record<Breakpoint, ChartSpecOverride>>;
  /**
   * Motion. On by default: the entrance plays once the visualization scrolls
   * into view, and data updates animate. Set false to turn all motion off, or
   * pass an object to configure each phase. Static rendering and exports never
   * animate, and prefers-reduced-motion always wins.
   */
  animation?: AnimationSpec;
  /**
   * Show a vertical crosshair line that tracks the nearest data point on
   * line and area charts. Only active when a voronoi overlay is present.
   * Defaults to false. In sparkline display mode, defaults to false unless
   * explicitly set.
   */
  crosshair?: boolean;
  /**
   * Searchable series highlight ("find your country"). Renders a compact
   * search input above the chart with typeahead over the color channel's
   * distinct values. Selecting a value adds it to the highlight set
   * (multi-select chips, removable); clearing restores the authored
   * `encoding.color.highlight` baseline. Requires a categorical color
   * encoding. Mutually exclusive with edit mode (search wins).
   */
  seriesSearch?: boolean | SeriesSearchConfig;
  /**
   * "You draw it" interactive engagement format: the reader draws their
   * guess of the trend before the real line reveals. Line marks only,
   * single-series only. Mutually exclusive with edit mode (validation
   * warning if both are enabled; youDrawIt is disabled).
   */
  youDrawIt?: YouDrawItConfig;
  /**
   * Display mode controlling how much chart chrome is rendered.
   *
   * - `'full'` (default): full publication chart with chrome, axes, legend, padding.
   * - `'sparkline'`: inline mini-chart for dashboards/KPI cards. Strips chrome,
   *   axes, legend, watermark, animation, and crosshair. The mark fills the
   *   container edge-to-edge with a small safety margin. Best with
   *   `mark: 'line' | 'area' | 'bar' | 'point'`.
   *
   * **Override precedence:** explicit user fields always win, even in sparkline
   * mode. Setting `chrome.title` on a sparkline still renders the title.
   * Setting `legend: { show: true }` still renders the legend. This applies at
   * top-level and per-breakpoint overrides.
   */
  display?: Display;
  /**
   * Resolution strategy for shared/independent scales and axes across facet
   * panels. Only meaningful when `encoding.facet` is present. Shared scales
   * (the default) let readers compare across panels; independent scales give
   * each panel its own domain.
   */
  resolve?: ResolveConfig;
  /**
   * Render order within a LayerSpec. Higher values render on top.
   * When omitted, layers render in array order (later layers paint on top).
   * Axis assignment (left/right y) is always determined by array position,
   * not zIndex.
   */
  zIndex?: number;
  /**
   * Playback timing, controls and period label for a chart with
   * `encoding.time` (point, circle, lollipop and bar marks). Ignored with a warning
   * when the chart has no time channel.
   */
  playback?: PlaybackConfig;
}

/**
 * Chart specification: the primary input for standard chart types.
 *
 * Uses the Vega-Lite `mark` property instead of `type` to specify
 * the visualization mark. The mark can be a string shorthand or an
 * object with additional properties (interpolation, point markers, etc.).
 *
 * This is a discriminated union — the `mark` value determines which encoding
 * channels are required. TypeScript enforces required channels at compile time,
 * matching the runtime rules in `MARK_ENCODING_RULES`.
 *
 * @template TData - The shape of a single data row. When provided, `encoding.*.field`
 * values are constrained to `keyof TData` and IDEs autocomplete your column names.
 * Defaults to `DataRow` (no constraint) — existing untyped specs work unchanged.
 *
 * @example
 * // Typed: field autocomplete + typo detection
 * type SalesRow = { date: string; revenue: number; region: string };
 * const spec: ChartSpec<SalesRow> = {
 *   mark: 'line',
 *   data: rows,
 *   encoding: {
 *     x: { field: 'date', type: 'temporal' },      // autocompletes
 *     y: { field: 'revenue', type: 'quantitative' }, // typos fail at compile time
 *   }
 * };
 *
 * @example
 * // Untyped: works exactly as before (no migration needed)
 * const spec: ChartSpec = {
 *   mark: 'bar',
 *   data: myData,
 *   encoding: { x: { field: 'category', type: 'nominal' }, y: { field: 'value', type: 'quantitative' } }
 * };
 */
export type ChartSpec<TData extends DataRow = DataRow> =
  | (BaseChartSpec<TData> & {
      mark: 'errorbar' | Extract<MarkDef, { type: 'errorbar' }>;
      encoding: ErrorbarEncoding<TData>;
    })
  | (BaseChartSpec<TData> & {
      mark: 'arc' | Extract<MarkDef, { type: 'arc' }>;
      encoding: ArcEncoding<TData>;
    })
  | (BaseChartSpec<TData> & {
      mark: 'line' | Extract<MarkDef, { type: 'line' }>;
      encoding: LineEncoding<TData>;
    })
  | (BaseChartSpec<TData> & {
      mark: 'bar' | Extract<MarkDef, { type: 'bar' }>;
      encoding: BarEncoding<TData>;
    })
  | (BaseChartSpec<TData> & {
      mark: 'area' | Extract<MarkDef, { type: 'area' }>;
      encoding: AreaEncoding<TData>;
    })
  | (BaseChartSpec<TData> & {
      mark: 'point' | Extract<MarkDef, { type: 'point' }>;
      encoding: PointEncoding<TData>;
    })
  | (BaseChartSpec<TData> & {
      mark: 'circle' | Extract<MarkDef, { type: 'circle' }>;
      encoding: CircleEncoding<TData>;
    })
  | (BaseChartSpec<TData> & {
      mark: 'lollipop' | Extract<MarkDef, { type: 'lollipop' }>;
      encoding: LollipopEncoding<TData>;
    })
  | (BaseChartSpec<TData> & {
      mark: 'beeswarm' | Extract<MarkDef, { type: 'beeswarm' }>;
      encoding: BeeswarmEncoding<TData>;
    })
  | (BaseChartSpec<TData> & {
      mark: 'range' | Extract<MarkDef, { type: 'range' }>;
      encoding: RangeEncoding<TData>;
    })
  | (BaseChartSpec<TData> & {
      mark: 'waffle' | Extract<MarkDef, { type: 'waffle' }>;
      encoding: WaffleEncoding<TData>;
    })
  | (BaseChartSpec<TData> & {
      mark: 'text' | Extract<MarkDef, { type: 'text' }>;
      encoding: TextEncoding<TData>;
    })
  | (BaseChartSpec<TData> & {
      mark: 'tick' | Extract<MarkDef, { type: 'tick' }>;
      encoding: TickEncoding<TData>;
    })
  | (BaseChartSpec<TData> & {
      mark: 'rect' | Extract<MarkDef, { type: 'rect' }>;
      encoding: RectEncoding<TData>;
    })
  | (BaseChartSpec<TData> & {
      mark: 'rule' | Extract<MarkDef, { type: 'rule' }>;
      encoding: Encoding<TData>;
    })
  | (BaseChartSpec<TData> & {
      mark: 'calendar' | Extract<MarkDef, { type: 'calendar' }>;
      encoding: CalendarEncoding<TData>;
    })
  | (BaseChartSpec<TData> & {
      mark: 'parliament' | Extract<MarkDef, { type: 'parliament' }>;
      encoding: ParliamentEncoding<TData>;
    })
  | (BaseChartSpec<TData> & {
      mark: 'histogram' | Extract<MarkDef, { type: 'histogram' }>;
      encoding: HistogramEncoding<TData>;
    })
  | (BaseChartSpec<TData> & {
      mark: 'density' | Extract<MarkDef, { type: 'density' }>;
      encoding: DensityEncoding<TData>;
    });

/** Row density for tables. Maps to 40 / 48 / 56px row heights. */
export type TableDensity = 'condensed' | 'regular' | 'relaxed';

/**
 * Table specification: input for data table visualizations.
 *
 * Tables are a visualization type, not just an HTML grid. They support
 * heatmap coloring, inline sparklines, sorted columns, search, and pagination.
 */
export interface TableSpec {
  /** An author-written description for assistive technology. */
  a11y?: A11yDescriptionConfig;
  /** Compact layout. v8 defaults to cards; priority retains comparable columns with expandable details. */
  mobileLayout?: 'cards' | 'priority' | 'scroll';
  /** Optional authored measure, unit, provenance, and supplied interval metadata. */
  fields?: Record<string, FieldMetadata>;
  /** Discriminant: always "table". */
  type: 'table';
  /** Data array: each element is a row. */
  data: DataRow[];
  /** Column definitions controlling display, sorting, formatting, and mini-charts. */
  columns: ColumnConfig[];
  /** Optional field to use as a unique row identifier. */
  rowKey?: string;
  /** Editorial chrome. */
  chrome?: Chrome;
  /** Theme configuration overrides. */
  theme?: ThemeConfig;
  /** Number and date formatting locale; overrides the theme locale. */
  locale?: string;
  /** Whether to show the OpenChart watermark. Defaults to true. */
  watermark?: boolean;
  /** Enable client-side search/filter. */
  search?: boolean;
  /** Pagination configuration. True for defaults, or an object with pageSize. */
  pagination?: boolean | { pageSize: number };
  /** Whether to stick the first column during horizontal scroll. */
  stickyFirstColumn?: boolean;
  /**
   * Row density: `'condensed'` (40px rows), `'regular'` (48px, default),
   * `'relaxed'` (56px). An explicit value always wins over the responsive
   * auto-condense.
   */
  density?: TableDensity;
  /** Zebra striping on body rows. Defaults to false (hairlines only). */
  striped?: boolean;
  /** Initial sort. Falls back to the first inline-bar column, descending. */
  sort?: SortState;
  /**
   * Sticky footer summing every quantitative column over the filtered rows
   * (the whole result set, not just the current page). `true` uses the label
   * "Total".
   */
  totalRow?: boolean | { label?: string };
  /** Whether the table adapts to container width. Defaults to true. */
  responsive?: boolean;
  /**
   * Motion. On by default: the entrance plays once the visualization scrolls
   * into view, and data updates animate. Set false to turn all motion off, or
   * pass an object to configure each phase. Static rendering and exports never
   * animate, and prefers-reduced-motion always wins. Tables animate their
   * entrance only; updates re-render instantly.
   */
  animation?: AnimationSpec;
}

/** Graph node: must have an id, plus arbitrary data fields. */
export interface GraphNode {
  /** Unique identifier for the node. */
  id: string;
  /** Arbitrary data fields. */
  [key: string]: unknown;
}

/** Graph edge: connects two nodes by id. */
export interface GraphEdge {
  /** Source node id. */
  source: string;
  /** Target node id. */
  target: string;
  /** Arbitrary data fields (weight, type, confidence, etc.). */
  [key: string]: unknown;
}

/** Per-node visual overrides, keyed by node id. */
export interface NodeOverride {
  /** Override fill color. */
  fill?: string;
  /** Override radius. */
  radius?: number;
  /** Override stroke width. */
  strokeWidth?: number;
  /** Override stroke color. */
  stroke?: string;
  /** Force label to always show regardless of zoom/priority. */
  alwaysShowLabel?: boolean;
}

// ---------------------------------------------------------------------------
// Graph animation + interaction
// ---------------------------------------------------------------------------

/** One graph motion phase: a tween (duration + ease) or a spring. */
export interface GraphPhaseConfig {
  /** Duration in ms. */
  duration?: number;
  /** Easing preset. */
  ease?: AnimationEase;
  /** Spring mode. Cannot be combined with duration or ease in this phase. */
  spring?: SpringConfig;
}

/** Graph entrance phase: adds the reveal stagger toggle and the trigger. */
export interface GraphEnterPhaseConfig extends GraphPhaseConfig {
  /**
   * Stagger the reveal. Default: true. Graphs order their reveal by layout, so
   * only on/off applies.
   */
  stagger?: boolean;
  /**
   * When the entrance starts. Default: 'visible'.
   * - `visible`: wait until the graph is on screen, then play.
   * - `mount`: play as soon as the graph mounts.
   */
  trigger?: 'visible' | 'mount';
}

/**
 * Per-phase and per-behavior motion config for a graph. A per-phase `false`
 * disables just that phase.
 */
export interface GraphAnimationConfig {
  /** Node/edge reveal on first render. Default `{ duration: 500, ease: 'smooth', stagger: true, trigger: 'visible' }`. */
  enter?: GraphEnterPhaseConfig | boolean;
  /** Data-update enter-fade for newly added marks. Default `{ duration: 300, ease: 'smooth' }`. */
  update?: GraphPhaseConfig | boolean;
  /** Ghost fade-out for removed marks. Default `{ duration: 300, ease: 'smooth' }`. */
  exit?: GraphPhaseConfig | boolean;
  /** Camera flight easing. Default duration `'auto'` (derived from the zoom distance). */
  camera?: { duration?: number | 'auto'; ease?: AnimationEase } | boolean;
  /** Hover emphasis crossfade. Default `{ duration: 150, ease: 'smooth' }`. */
  hover?: { duration?: number; ease?: AnimationEase } | boolean;
}

/**
 * Graph motion spec.
 * - omitted or `true` → full defaults
 * - `false` → no choreography (warmup still applies)
 * - object → per-phase control
 *
 * `prefers-reduced-motion` is always respected regardless of this value.
 */
export type GraphAnimationSpec = boolean | GraphAnimationConfig;

/** Interaction behavior for a graph (hover mode, select-fly, opt-in physics). */
export interface GraphInteractionConfig {
  /**
   * Hover emphasis behavior. `neighbors` (default) lights the hovered node and
   * its adjacency; `category` lights same-category nodes; `node` lights only the
   * hovered node; `none` disables. `dimOpacity` (default 0.3) is the node dim
   * tier. Named `mode` (not `highlight`) to avoid colliding with the three other
   * meanings of "highlight" (the encoding value list, the `highlight()` verb).
   */
  hover?: { mode?: 'neighbors' | 'category' | 'node' | 'none'; dimOpacity?: number };
  /** Selecting a node flies the camera to it. Default `false`. */
  select?: { flyTo?: boolean };
  /**
   * Opt-in cursor repulsion (nodes drift away from the pointer). Disabled under
   * `prefers-reduced-motion` and above the node-count gate.
   */
  cursorRepulsion?: boolean | { radius?: number; strength?: number };
  /** Opt-in springy node drag (user-initiated; no reduced-motion gate). */
  springyDrag?: boolean;
}

export interface GraphSpec {
  /** Discriminant: always "graph". */
  type: 'graph';
  /** Node array. Each node must have an id field. */
  nodes: GraphNode[];
  /** Edge array. Each edge connects source and target node ids. */
  edges: GraphEdge[];
  /** Graph-specific encoding mapping visual properties to node/edge fields. */
  encoding?: GraphEncoding;
  /** Layout algorithm configuration. */
  layout?: GraphLayoutConfig;
  /** Per-node visual overrides, keyed by node id. */
  nodeOverrides?: Record<string, NodeOverride>;
  /**
   * Node treated as the graph's seed/root: gets a distinct ring and an
   * always-on label without needing a `nodeOverrides` entry, and stays lit when
   * a category highlight or legend filter dims everything else.
   *
   * String shorthand is the node id; the object form adds styling that layers
   * under any `nodeOverrides` entry for the same id (an explicit override
   * always wins). The seed's radius is deliberately left to the `nodeSize`
   * encoding — set `style.radius` to make it bigger.
   *
   * NOT related to `layout.seed`, which is the deterministic RNG seed for the
   * force layout. This field names a node; `layout.seed` is a number.
   *
   * An id that isn't in `nodes` warns and is ignored (it does not throw), so a
   * filtered or paginated node update can't crash the host.
   */
  seedNode?: string | { id: string; style?: NodeOverride };
  /** Editorial chrome. */
  chrome?: Chrome;
  /** Annotations. */
  annotations?: Annotation[];
  /** Theme configuration overrides. */
  theme?: ThemeConfig;
  /** Number and date formatting locale; overrides the theme locale. */
  locale?: string;
  /**
   * Motion. On by default: the entrance plays once the visualization scrolls
   * into view, and data updates animate. Set false to turn all motion off, or
   * pass an object to configure each phase. Static rendering and exports never
   * animate, and prefers-reduced-motion always wins. Layout warmup still runs
   * when false.
   */
  animation?: GraphAnimationSpec;
  /** Interaction behavior (hover mode, select-fly, opt-in physics). */
  interaction?: GraphInteractionConfig;
  /**
   * Built-in legend. Interactive by default. Set `false` if you render your own
   * legend, so the built-in filter UI doesn't compete with it.
   */
  legend?: boolean | { interactive?: boolean; counts?: boolean };
  /** Whether to show the OpenChart watermark. Defaults to true. */
  watermark?: boolean;
  /**
   * Render in two or three dimensions. Defaults to `2` (the Canvas renderer).
   *
   * `3` renders with WebGL. The 3D renderer ships on its own subpath so
   * three.js never enters the default bundle, and it must be imported before
   * the graph mounts:
   *
   * ```ts
   * import '@opendata-ai/openchart-vanilla/graph-3d';
   * ```
   *
   * (Framework hosts import their own package's mirror of the subpath:
   * `@opendata-ai/openchart-react/graph-3d`,
   * `@opendata-ai/openchart-vue/graph-3d`,
   * `@opendata-ai/openchart-svelte/graph-3d`.) Mounting a `dimensions: 3` spec
   * without that import throws.
   *
   * 3D differs from 2D in these ways:
   * - Labels use a fixed budget re-ranked by camera distance, not the 2D
   *   priority declutter, so distant labels drop out.
   * - The simulation runs on the main thread (no worker, no wall-clock warmup
   *   budget).
   * - Keyboard navigation, SVG export, `interaction.cursorRepulsion` and
   *   `interaction.springyDrag` are unsupported. Each warns and is ignored.
   *   (`layout.type` of `'radial'` or `'hierarchical'` is rejected by spec
   *   validation in both dimensions, so it never reaches either renderer.)
   * - `getCamera()` returns a pose rather than a zoom transform: `x`/`y` are
   *   the look-at point in world units, alongside `position` and `target`. In
   *   2D they are the zoom transform's translate in pixels. `onCameraChange`
   *   carries the same payload, so persisted camera state has to be keyed on
   *   the dimension it came from. Both are typed `GraphCamera` (vanilla), whose
   *   `position`/`target` are optional because only 3D sets them.
   * - A structural `update()` reheats the whole layout globally, so settled
   *   nodes drift; 2D applies a local impulse instead.
   * - Above 2000 nodes the spec warns and falls back to 2D.
   * - `nodeOverrides[*].stroke` and `strokeWidth` are ignored (no ring).
   */
  dimensions?: 2 | 3;
}

// ---------------------------------------------------------------------------
// Layer spec (multi-layer composition)
// ---------------------------------------------------------------------------

/**
 * Resolution strategy for shared resources across layers.
 * 'shared' (default): union domains, single axis/legend.
 * 'independent': each layer gets its own scale/axis/legend.
 */
export type ResolveMode = 'shared' | 'independent';

/**
 * Per-channel resolution config. Controls whether scales, axes, and legends
 * are shared or independent across layers.
 */
export interface ResolveConfig {
  /**
   * In a layer of exactly two charts, `x` or `y` (not both) can be `'independent'`. With `x`, the
   * first chart takes the bottom axis and the second the top. With `y`, they take left and right.
   */
  scale?: Partial<Record<'x' | 'y' | 'color' | 'size', ResolveMode>>;
  axis?: Partial<Record<'x' | 'y', ResolveMode>>;
  legend?: Partial<Record<'color' | 'size', ResolveMode>>;
}

/**
 * Layer specification: composites multiple chart layers into a single view.
 *
 * Each element in `layer` is either a ChartSpec or another LayerSpec (nested).
 * Shared data, encoding, and transforms at the LayerSpec level are inherited
 * by children that don't define their own.
 *
 * @template TData - The shape of a single data row. When all layers share the
 * same data shape, pass it here to get field autocomplete across the layer.
 * For layers with different data shapes per child, omit TData (defaults to
 * `DataRow`) — children can be independently typed.
 */
export interface LayerSpec<TData extends DataRow = DataRow> {
  /** Apply the chrome height budget to the assembled figure. */
  chromeLayout?: 'grow' | 'subtract';
  /** Display defaults shared by every leaf. */
  display?: Display;
  /** Figure accessibility; hidden cells omit the image role. */
  a11y?: A11yConfig;
  /** Fixed horizontal plot gutters shared by the figure. */
  frame?: FrameConfig;
  /** Array of child layers (ChartSpec or nested LayerSpec). */
  layer: (ChartSpec<TData> | LayerSpec<TData>)[];
  /** Shared data inherited by children without their own data. */
  data?: TData[];
  /** Shared encoding inherited by children (overridden per-channel by child). */
  encoding?: Encoding<TData>;
  /** Shared transforms. Parent transforms run before child transforms. */
  transform?: Transform[];
  /** Editorial chrome (title, subtitle, source, etc.). */
  chrome?: Chrome;
  /** Top-level title sugar (VL aligned). Expanded into `chrome.title`; `chrome.title` wins. */
  title?: string | { text: string; subtitle?: string };
  /** Top-level subtitle sugar. Expanded into `chrome.subtitle`; `chrome.subtitle` wins. */
  subtitle?: string;
  /** Fixed render width in pixels (VL aligned). Overrides the container-derived width. */
  width?: number;
  /** Fixed render height in pixels (VL aligned). Overrides the container-derived height. */
  height?: number;
  /** Accepted for Vega-Lite compatibility and ignored (with a compile warning). */
  $schema?: string;
  /**
   * Annotations for the layered chart. When present, these are the
   * annotations rendered and available for editing. When absent, falls back
   * to the first leaf layer's annotations. Annotations on second and later
   * leaf layers are not rendered.
   *
   * For edit persistence: the `data-annotation-index` stamped on each
   * rendered annotation maps to this array (or the first leaf's if this is
   * unset). Place annotations here for reliable index-based edit matching.
   */
  annotations?: Annotation[];
  /** Label display configuration. `false` disables all labels, `true` uses defaults. */
  labels?: LabelSpec;
  /** Legend display configuration. */
  legend?: LegendConfig;
  /**
   * Responsive behavior for the composed chart, with the same meaning as
   * `ChartSpec.responsive`: `true`/`false` enables/disables container-width
   * adaptation, and a `ResponsiveConfig` object gives fine-grained control
   * (e.g. `{ compactAnnotationLimit: null }`). When omitted, the first leaf
   * layer's `responsive` applies.
   */
  responsive?: boolean | ResponsiveConfig;
  /** Theme configuration overrides. */
  theme?: ThemeConfig;
  /** Number and date formatting locale; overrides the theme locale. */
  locale?: string;
  /** Whether to show the OpenChart watermark. Defaults to true. */
  watermark?: boolean;
  /**
   * Resolution strategy for shared scales/axes/legends. With a facet channel,
   * `scale.x` and `scale.y` set sharing between panels, and the layers inside
   * a panel always share both scales.
   */
  resolve?: ResolveConfig;
  /**
   * Series names to hide from rendering by default. This is the authored
   * persistence target for legend visibility. Runtime legend toggles
   * (legend-toggle edit events) layer on top of this via ephemeral runtime
   * sets but never modify it.
   */
  hiddenSeries?: string[];
  /** Endpoint labels column, inherited by child layers that don't set their own. */
  endpointLabels?: boolean | EndpointLabelsConfig;
  /**
   * Motion. On by default: the entrance plays once the visualization scrolls
   * into view, and data updates animate. Set false to turn all motion off, or
   * pass an object to configure each phase. Static rendering and exports never
   * animate, and prefers-reduced-motion always wins.
   */
  animation?: AnimationSpec;
}

// ---------------------------------------------------------------------------
// Sankey spec (encoding-centric flow diagram)
// ---------------------------------------------------------------------------

/** Node alignment strategy for sankey layout. */
export type SankeyNodeAlign = 'left' | 'right' | 'center' | 'justify';

/** Link coloring strategy for sankey diagrams. */
export type SankeyLinkColor = 'gradient' | 'source' | 'target' | 'neutral';

/** Encoding channels specific to sankey diagrams. */
export interface SankeyEncoding {
  /** Source node field (required, nominal). */
  source: EncodingChannel;
  /** Target node field (required, nominal). */
  target: EncodingChannel;
  /** Flow value field (required, quantitative). */
  value: EncodingChannel;
  /** Color encoding for nodes/links (optional, nominal). */
  color?: EncodingChannel;
  /** Tooltip encoding (optional). */
  tooltip?: EncodingChannel | EncodingChannel[];
}

export interface SankeySpec {
  /** Discriminant: always "sankey". */
  type: 'sankey';
  /** Tabular flow data. Each row is a source-target-value link. */
  data: DataRow[];
  /** Encoding channels mapping data fields to visual properties. */
  encoding: SankeyEncoding;
  /** Width of node rectangles in pixels. Defaults to 12. */
  nodeWidth?: number;
  /** Vertical padding between nodes in pixels. Defaults to 16. */
  nodePadding?: number;
  /** Node alignment algorithm. Defaults to 'justify'. */
  nodeAlign?: SankeyNodeAlign;
  /** Number of layout relaxation iterations. Defaults to 6. */
  iterations?: number;
  /** Link coloring strategy. Defaults to 'gradient'. */
  linkStyle?: SankeyLinkColor;
  /** Link fill opacity (0-1). Defaults to 0.5 in light mode, 0.6 in dark mode. */
  linkOpacity?: number;
  /**
   * Bucket sub-threshold nodes into a single "Other" node per column. Opt-in:
   * omitted, every node in the data is drawn.
   *
   * A number is the threshold as a share of the node's own column total
   * (`0.05` = under 5% of that column). The object form adds a custom `label`.
   * A column with only one sub-threshold node is left alone, since renaming one
   * node "Other" hides its identity without buying any space. Bucketing never
   * changes the diagram's total flow.
   */
  other?: number | { threshold: number; label?: string };
  /**
   * Which side of each node to place labels. 'auto' uses the default heuristic
   * (left-column right, right-column left, middle right). 'right' forces all
   * labels to the right of their nodes. 'left' forces all labels to the left.
   * Defaults to 'auto'.
   */
  nodeLabelAlign?: 'auto' | 'left' | 'right';
  /**
   * Explicit vertical ordering of nodes. An array of node IDs listed from
   * top to bottom. Nodes sharing the same column are sorted by their position
   * in this array. Nodes not in the array are placed after those that are.
   */
  nodeSort?: string[];
  /** Editorial chrome (title, subtitle, source, byline, footer). */
  chrome?: Chrome;
  /** Subtract chrome from the plot budget or grow the figure to accommodate it. */
  chromeLayout?: 'subtract' | 'grow';
  /** Legend display configuration. */
  legend?: LegendConfig;
  /** Theme configuration overrides. */
  theme?: ThemeConfig;
  /** Number and date formatting locale; overrides the theme locale. */
  locale?: string;
  /** Whether to show the OpenChart watermark. Defaults to true. */
  watermark?: boolean;
  /**
   * Motion. On by default: the entrance plays once the visualization scrolls
   * into view, and data updates animate. Set false to turn all motion off, or
   * pass an object to configure each phase. Static rendering and exports never
   * animate, and prefers-reduced-motion always wins.
   */
  animation?: AnimationSpec;
  /**
   * Breakpoint-specific settings: `compact` applies under 400px, `medium` from
   * 400 to 700px. The active block merges over the top-level spec; `chrome`
   * merges one level deep, every other field replaces its top-level value.
   * Typical use: fold small flows into "Other" only on phones.
   */
  overrides?: Partial<Record<'compact' | 'medium', SankeySpecOverride>>;
}

/**
 * Settings a sankey can change per breakpoint through `SankeySpec.overrides`.
 * Each field means what it means on `SankeySpec`.
 */
export interface SankeySpecOverride {
  /** Editorial chrome at this breakpoint, merged over the top-level chrome. */
  chrome?: Chrome;
  /** "Other" bucketing at this breakpoint (see `SankeySpec.other`). */
  other?: number | { threshold: number; label?: string };
  /** Node order at this breakpoint (see `SankeySpec.nodeSort`). */
  nodeSort?: string[];
  /** Label side at this breakpoint (see `SankeySpec.nodeLabelAlign`). */
  nodeLabelAlign?: 'auto' | 'left' | 'right';
  /** Vertical gap between nodes at this breakpoint, in pixels. */
  nodePadding?: number;
}

// ---------------------------------------------------------------------------
// TileMap spec (US state tile grid map)
// ---------------------------------------------------------------------------

/** Encoding channels specific to tile map visualizations. */
export interface TileMapEncoding {
  /** State code field (required, nominal). Maps to US state abbreviations. */
  state: EncodingChannel;
  /**
   * Value field. For quantitative mode, maps to a sequential color scale.
   * For categorical mode (when color channel is present or values are strings),
   * maps to category labels shown in tooltips.
   */
  value: EncodingChannel;
  /** Color encoding channel (optional, nominal). When present, enables categorical coloring. */
  color?: EncodingChannel;
  /** Tooltip encoding (optional). */
  tooltip?: EncodingChannel | EncodingChannel[];
  /** Playback field (optional). Each distinct value is one period; tiles recolor as the map plays. */
  time?: EncodingChannel;
}

/** Sequential color palette names available for tile maps. */
export type TileMapPalette = 'blue' | 'green' | 'orange' | 'purple' | 'teal';

export interface TileMapSpec {
  /** Discriminant: always "tilemap". */
  type: 'tilemap';
  /**
   * Data for the tile map. Accepts either:
   * - A record mapping state codes to numeric values: `{ "CA": 12000, "TX": 8500 }`
   * - A record mapping state codes to string categories: `{ "CA": "high", "TX": "low" }`
   * - Tabular data rows with state and value fields (requires encoding)
   */
  data: Record<string, number | string | null> | DataRow[];
  /**
   * Encoding channels mapping data fields to visual properties.
   * Required when data is DataRow[]. Auto-generated when data is a record map.
   */
  encoding?: TileMapEncoding;
  /** Sequential color palette. Defaults to 'blue'. Only used in quantitative mode. */
  palette?: TileMapPalette;
  /**
   * Custom category-to-color mapping for categorical tilemaps.
   * Keys are category values, values are CSS color strings.
   * When provided, forces categorical mode regardless of encoding.
   * Example: `{ "medical_only": "#ee4a73", "religious": "#e07d00", "philosophical": "#06b6d4" }`
   */
  colors?: Record<string, string>;
  /** Editorial chrome (title, subtitle, source, byline, footer). */
  chrome?: Chrome;
  /**
   * How chrome height interacts with the container height budget.
   *
   * - omitted or `'subtract'`: the height budget is fixed and chrome text
   *   (title/subtitle/source) is subtracted from it, shrinking the drawing area.
   * - `'grow'`: the height budget is kept for the tile map body, and the
   *   rendered SVG grows taller by the measured chrome height.
   */
  chromeLayout?: 'subtract' | 'grow';
  /**
   * Fixed render width in pixels (Vega-Lite aligned). Overrides the
   * container-derived width. Omit for the default container-driven sizing.
   * Tile maps do not read `responsive`, so setting both `width` and `height`
   * does not imply `responsive: false`.
   */
  width?: number;
  /**
   * Fixed render height in pixels (Vega-Lite aligned). Overrides the
   * container-derived height. Sets the compiled SVG figure height; for playback
   * specs (`encoding.time`), this excludes the playback controls strip mounted
   * below the SVG (matching charts). See `width`.
   */
  height?: number;
  /** Legend display configuration. */
  legend?: LegendConfig;
  /** Theme configuration overrides. */
  theme?: ThemeConfig;
  /** Number and date formatting locale; overrides the theme locale. */
  locale?: string;
  /** Whether to show the OpenChart watermark. Defaults to true. */
  watermark?: boolean;
  /**
   * Motion. On by default: the entrance plays once the visualization scrolls
   * into view, and data updates animate. Set false to turn all motion off, or
   * pass an object to configure each phase. Static rendering and exports never
   * animate, and prefers-reduced-motion always wins.
   */
  animation?: AnimationSpec;
  /**
   * d3-format string applied to tile values, legend labels, and tooltips.
   * Examples: ".1f" for one decimal, "$,.0f" for currency, "~s" for SI.
   */
  valueFormat?: string;
  /** Playback timing, controls and period label. Applies when `encoding.time` is set. */
  playback?: PlaybackConfig;
}

// ---------------------------------------------------------------------------
// Map spec (choropleth / symbol maps)
// ---------------------------------------------------------------------------

/**
 * Supported map projections. `identity` draws pre-projected coordinates as they are;
 * `albersUsa` is the United States composite; the conics suit a country or region,
 * `azimuthalEqualArea` a continent, `equalEarth` and `naturalEarth1` the world.
 */
export type GeoMapProjection =
  | 'albersUsa'
  | 'mercator'
  | 'equalEarth'
  | 'identity'
  | 'conicEqualArea'
  | 'conicConformal'
  | 'azimuthalEqualArea'
  | 'naturalEarth1';

/**
 * A projection with its parameters. Anything left out is derived from the geometry
 * the map is fitted to. `identity` and `albersUsa` take no parameters.
 */
export interface GeoMapProjectionConfig {
  /** Projection name. */
  type: GeoMapProjection;
  /** Rotation in degrees: [lambda, phi] or [lambda, phi, gamma]. */
  rotate?: [number, number] | [number, number, number];
  /** The two standard parallels in degrees. Conic projections only. */
  parallels?: [number, number];
  /** Projection center as [longitude, latitude] in degrees. */
  center?: [number, number];
}

/** A projection by name, or with its parameters. */
export type GeoMapProjectionSpec = GeoMapProjection | GeoMapProjectionConfig;

/** Focus target for map camera: feature id(s) to zoom/pan to. */
/**
 * Fit the point layer's cluster. `true` fits every point; `{ field, value }`
 * fits only the points whose data row has `row[field] === value` (e.g. only the
 * campuses rated "F"), which lets a story pan between sub-clusters.
 */
export type GeoMapPointsFocus = true | { field: string; value: string | number };

export type GeoMapFocus =
  | string
  | number
  | Array<string | number>
  | { features: string | number | Array<string | number>; padding?: number }
  | { points: GeoMapPointsFocus; padding?: number };

/**
 * Reader zoom and pan for a map. Opt-in: maps without it stay static.
 *
 * `maxZoom` caps how far readers can zoom in, as a multiple of the full map
 * (the full map is 1, and readers can never zoom out past it). `controls`
 * shows the on-screen zoom in / zoom out / reset buttons.
 */
export interface GeoMapZoomConfig {
  /** Largest reader zoom factor, relative to the full map. Default 12, minimum 1. Values above 40 also raise the focus limit. */
  maxZoom?: number;
  /** Show on-screen zoom in / zoom out / reset buttons. Default true. */
  controls?: boolean;
}

/** Geo configuration for map specs. */
export interface GeoMapGeo {
  /** Primary topology object; omission retains first-object behavior. */
  objectKey?: string;
  /** Fit against this primary-topology object, independent of contextual detail. */
  fitObjectKey?: string;
  /** Named assertion of the decoded coordinate plane for identity detail. */
  sourcePlane?: string;
  detailLayers?: GeoDetailLayer[];
  insets?: GeoInset[];
  /**
   * The map's boundaries: a TopoJSON topology (us-atlas, world-atlas, your own), or a
   * GeoJSON FeatureCollection, Feature or geometry.
   */
  features: unknown;
  /**
   * Reverse rings wound the wrong way for the projection, which most GeoJSON files
   * need. Defaults to true. Set false only for a polygon that really is larger than
   * a hemisphere.
   */
  rewind?: boolean;
  /** Field in the TopoJSON feature properties to use as the join key. Defaults to 'id'. */
  idField?: string;
  /**
   * Map projection, by name or with parameters. Inferred from the topology when
   * omitted: pre-projected coordinates get 'identity', a near-global longitude
   * span gets the equal-area 'equalEarth', a region inside the area 'albersUsa'
   * draws gets 'albersUsa', and any other region gets 'conicEqualArea'.
   */
  projection?: GeoMapProjectionSpec;
  /**
   * Focus the camera. A feature id (or array) fits those features; `{ features, padding }`
   * adds breathing room; `{ points: true, padding }` fits the points layer's cluster
   * instead of any feature (use when points occupy a small part of a large feature, so
   * fitting the feature would leave the cluster small and off-center);
   * `{ points: { field, value }, padding }` fits only the matching point subset, so a
   * story can pan between sub-clusters. null clears focus from a prior story step.
   */
  focus?: GeoMapFocus | null;
  /**
   * Let readers zoom and pan the map. Off by default. `true` enables it with
   * defaults; an object tunes the zoom ceiling and the on-screen buttons.
   * Gestures: ctrl/cmd + wheel or trackpad pinch zooms around the cursor (a
   * plain wheel scrolls the page), drag pans, double-click zooms in, two-finger
   * pinch zooms on touch, and +/-/arrows/0 work when the map has focus. One
   * finger scrolls the page until the reader has zoomed in, then pans the map.
   */
  zoom?: boolean | GeoMapZoomConfig;
}

/** Explicit map anchor; feature and point identities occupy separate namespaces. */
export type GeoAnchor = (
  | { kind: 'feature'; id: string | number }
  | { kind: 'point'; id: string | number }
  | { kind: 'coordinate'; space: 'geographic' | 'source'; x: number; y: number }
) & { viewId?: string; layerId?: string };

/** Static authored geographic explanation; plain text, without chart editing semantics. */
export interface GeoCallout {
  id: string;
  anchor: GeoAnchor;
  text: string;
  subtitle?: string;
  priority?: number;
  minZoom?: number;
  maxZoom?: number;
  offset?: { dx: number; dy: number };
  maxWidth?: number;
}

/** Encoding channels specific to map visualizations. */
export interface GeoMapEncoding {
  /** Join key field in the data. Required for choropleth; optional in basemap-only mode (points layer with empty data). */
  key?: EncodingChannel;
  /** Color encoding (quantitative or nominal). Drives fill color of features. Optional when a points layer is present (basemap-only mode). */
  color?: EncodingChannel;
  /** Explicit feature label field, read from its joined row or same-named topology property. */
  text?: EncodingChannel;
  /** Higher finite quantitative values win label placement priority. Requires text. */
  textPriority?: EncodingChannel;
  /** Tooltip encoding (optional). */
  tooltip?: EncodingChannel | EncodingChannel[];
  /** Playback field (optional). Each distinct value is one period; features recolor as the map plays. */
  time?: EncodingChannel;
}

/**
 * Symbol drawn for a map point. The closed shapes (`circle`, `square`,
 * `diamond`, `triangle`) are sized by area, so the size channel reads the same
 * across them. A `spike` is a narrow triangle standing on the point whose
 * height carries the size channel.
 */
export type GeoMapPointShape = 'circle' | 'square' | 'diamond' | 'triangle' | 'spike';

/** Point/symbol layer rendered above choropleth features. */
export interface GeoMapPointsLayer {
  /** Tabular data for the points. Independent of the choropleth data join. */
  data: DataRow[];
  /** Field holding longitude (x coordinate). Required unless `feature` places the points. */
  longitude?: EncodingChannel;
  /** Field holding latitude (y coordinate). Required unless `feature` places the points. */
  latitude?: EncodingChannel;
  /**
   * Field holding a region id. Each row is drawn at the interior anchor of the
   * feature it matches (by `geo.idField`, the way the choropleth join matches),
   * so region-level data needs no coordinates. Use instead of `longitude` and
   * `latitude`, never with them.
   */
  feature?: EncodingChannel;
  /** Optional quantitative size encoding. Area-proportional: r proportional to sqrt(value). A proportional size key explains the resolved radius scale. */
  size?: EncodingChannel;
  /**
   * Optional color encoding (nominal or quantitative), on a scale independent
   * of the choropleth. `{ value: '#c00' }` paints every point one fixed color
   * and draws no point color key.
   */
  color?: EncodingChannel | { value: string };
  /**
   * Symbol shape. A name applies to every point; a nominal or ordinal channel
   * gives each category its own shape (`circle`, `square`, `diamond`,
   * `triangle` in first-seen order, or `scale.range` paired with
   * `scale.domain`). Default `'circle'`.
   */
  shape?: GeoMapPointShape | EncodingChannel;
  /** Explicit point label field. Requires a unique points.key. */
  text?: EncodingChannel;
  /** Quantitative label priority; defaults to the point size value. Requires text. */
  textPriority?: EncodingChannel;
  /** Tooltip channel(s), same shape as GeoMapEncoding.tooltip. */
  tooltip?: EncodingChannel | EncodingChannel[];
  /** Stable id for event callbacks, and the key used to match points across
   * renders so fill, radius, and position tween on data update. */
  key?: EncodingChannel;
  /** Fill opacity for point circles. Default 0.85. Range 0-1. */
  opacity?: number;
  /** Playback field (optional). Point size and color follow each period; requires `key`. */
  time?: EncodingChannel;
}

/** Path shape for a map flow line. */
export type GeoMapLineCurve = 'arc' | 'straight' | 'great-circle';

/**
 * Origin-to-destination flow lines drawn between places on a map, above the
 * region fills and below the points layer. Follows Vega-Lite's geographic rule
 * convention: `longitude`/`latitude` place the start and `longitude2`/`latitude2`
 * the end; `feature`/`feature2` anchor an end at a region's interior anchor the
 * way `points.feature` does.
 */
export interface GeoMapLinesLayer {
  /** Rows, one per line. Independent of the region join and the points layer. */
  data: DataRow[];
  /** Start longitude. Use `longitude` and `latitude`, or `feature`, not both. */
  longitude?: EncodingChannel;
  /** Start latitude. */
  latitude?: EncodingChannel;
  /** End longitude. Use `longitude2` and `latitude2`, or `feature2`, not both. */
  longitude2?: EncodingChannel;
  /** End latitude. */
  latitude2?: EncodingChannel;
  /** Region id for the start, matched against `geo.idField` like `points.feature`. */
  feature?: EncodingChannel;
  /** Region id for the end. */
  feature2?: EncodingChannel;
  /** Quantitative body width at the destination. Linear from zero, with a default range of 1 to 10 px and a width key. */
  size?: EncodingChannel;
  /**
   * Fill color from a nominal or quantitative channel on its own scale, or
   * `{ value: '#c00' }` for one fixed color with no color key.
   */
  color?: EncodingChannel | { value: string };
  /** Stable id for events and update tweens. Defaults to `start|end` (the two endpoints), with `#2`, `#3`, ... added to repeats. */
  key?: EncodingChannel;
  /**
   * Path shape. `'arc'` (default) bows each line to the left of its direction
   * of travel, so A to B and B to A never overlap; `'great-circle'` follows
   * the shortest route on the globe; `'straight'` is a projected chord.
   */
  curve?: GeoMapLineCurve;
  /** Draw an integrated arrowhead at the destination. Routes too short for a head omit it. Default false. */
  arrow?: boolean;
  /**
   * Merge lines that leave one place in similar
   * directions into a shared trunk as wide as their combined bodies, which
   * then fans out. Arcs only: other curves draw unbundled with a
   * `LINE_BUNDLE_IGNORED` warning. Default false.
   */
  bundle?: boolean;
  /**
   * Direct label at each line's arrow tip, such as the flow's value. Labels
   * avoid each other, points and arrowheads; on a collision the line with the
   * higher `textPriority` keeps its label.
   */
  text?: EncodingChannel;
  /** Quantitative label priority; defaults to the `size` value. Requires text. */
  textPriority?: EncodingChannel;
  /** Fill opacity, 0 to 1. Default 0.85. */
  opacity?: number;
  /** Tooltip channel(s). Defaults to the start, end, size and color fields. */
  tooltip?: EncodingChannel | EncodingChannel[];
}

export interface GeoMapSpec {
  /** An author-written description for assistive technology. */
  a11y?: A11yDescriptionConfig;
  /** Optional authored measure, unit, provenance, and supplied interval metadata. */
  fields?: Record<string, FieldMetadata>;
  /** Discriminant: always "map". */
  type: 'map';
  /** Geo configuration: TopoJSON features, join key, and projection. */
  geo: GeoMapGeo;
  /** Tabular data to join to geo features. */
  data: DataRow[];
  /** Encoding channels mapping data fields to visual properties. */
  encoding: GeoMapEncoding;
  /** Editorial chrome (title, subtitle, source, byline, footer). */
  chrome?: Chrome;
  /**
   * How chrome height interacts with the container height budget.
   *
   * - omitted: only callout notes grow the figure; title, subtitle, and source
   *   subtract from the height budget.
   * - `'subtract'`: the height budget is fixed and chrome text
   *   (title/subtitle/source) and callout notes are subtracted from it,
   *   shrinking the map area.
   * - `'grow'`: the height budget is kept for the map body, and the rendered
   *   SVG grows taller by the measured chrome height.
   */
  chromeLayout?: 'subtract' | 'grow';
  /**
   * Fixed render width in pixels (Vega-Lite aligned). Overrides the
   * container-derived width. Omit for the default container-driven sizing.
   * Maps do not read `responsive`, so setting both `width` and `height` does
   * not imply `responsive: false`.
   */
  width?: number;
  /**
   * Fixed render height in pixels (Vega-Lite aligned). Overrides the
   * container-derived height. Sets the compiled SVG figure height; for playback
   * specs (`encoding.time` or `points.time`), this excludes the playback
   * controls strip mounted below the SVG (matching charts). See `width`.
   */
  height?: number;
  /** Optional static distribution and reader active-value presentation. Both default to false. */
  colorKey?: { activeValue?: boolean; distribution?: boolean };
  /** Legend display configuration. */
  legend?: LegendConfig;
  /** Theme configuration overrides. */
  theme?: ThemeConfig;
  /** Number and date formatting locale; overrides the theme locale. */
  locale?: string;
  /** Whether to show the OpenChart watermark. Defaults to true. */
  watermark?: boolean;
  /** Optional point/symbol layer rendered above choropleth features. */
  points?: GeoMapPointsLayer;
  /** Optional origin-to-destination flow lines, drawn above the fills and below the points. */
  lines?: GeoMapLinesLayer;
  /** Authored labels with explicit feature, point, or coordinate anchors. */
  callouts?: GeoCallout[];
  /**
   * Motion. On by default: the entrance plays once the visualization scrolls
   * into view, and data updates animate. Set false to turn all motion off, or
   * pass an object to configure each phase. Static rendering and exports never
   * animate, and prefers-reduced-motion always wins.
   */
  animation?: AnimationSpec;
  /** Playback timing, controls and period label. Applies when `encoding.time` or `points.time` is set. */
  playback?: PlaybackConfig;
}

// ---------------------------------------------------------------------------
// BarList spec (ranked horizontal bar list)
// ---------------------------------------------------------------------------

export interface BarListSpec {
  /** Discriminant: always "barlist". */
  type: 'barlist';
  /**
   * Data rows. Each row must have at least a label field and a value field.
   * Rendered as a ranked list of horizontal bars.
   */
  data: DataRow[];
  /** Encoding channels mapping data fields to visual properties. */
  encoding: BarListEncoding;
  /** Ordering within each first-seen group. Default descending; null preserves input order. */
  sort?: 'descending' | 'ascending' | null;
  /** Auto height fits every admitted row and its group headers. */
  height?: number | 'auto';
  /** Vertical value reference lines. */
  annotations?: Array<Omit<RefLineAnnotation, 'x' | 'y'> & { x: number; y?: never }>;
  /** Value label formatting. */
  labels?: Pick<LabelConfig, 'format' | 'prefix' | 'suffix'>;
  /** Accessible figure name and visibility. */
  a11y?: A11yConfig;
  /** Bar height in pixels. Defaults to 6. */
  barHeight?: number;
  /** Corner radius: number in px or "pill" for fully rounded ends. Defaults to "pill". */
  cornerRadius?: number | 'pill';
  /** Maximum number of rows to show. Defaults to 20. */
  maxItems?: number;
  /** Editorial chrome (title, subtitle, source, byline, footer). */
  chrome?: Chrome;
  /** Subtract chrome from the plot budget or grow the figure to accommodate it. */
  chromeLayout?: 'subtract' | 'grow';
  /** Theme configuration overrides. */
  theme?: ThemeConfig;
  /** Number and date formatting locale; overrides the theme locale. */
  locale?: string;
  /** Whether to show the OpenChart watermark. Defaults to true. */
  watermark?: boolean;
  /**
   * Motion. On by default: the entrance plays once the visualization scrolls
   * into view, and data updates animate. Set false to turn all motion off, or
   * pass an object to configure each phase. Static rendering and exports never
   * animate, and prefers-reduced-motion always wins.
   */
  animation?: AnimationSpec;
}

/** Encoding channels for a barlist visualization. */
export interface BarListEncoding {
  /** Authored row description. */
  description?: DescriptionEncoding;
  /** Nominal group labels, retained in first-seen order. */
  group?: EncodingChannel;
  /** Label field (required, nominal). The category name for each row. */
  label: EncodingChannel;
  /** Value field (required, quantitative). The numeric value that drives bar width. */
  value: EncodingChannel;
  /** Subtitle field (optional, nominal). Secondary text shown beside the label in lighter weight. */
  subtitle?: EncodingChannel;
  /** Color field (optional, nominal). Maps categories to colors from the palette. When omitted, colors cycle by row index. */
  color?: EncodingChannel;
  /** Tooltip encoding (optional). */
  tooltip?: EncodingChannel | EncodingChannel[];
}

// ---------------------------------------------------------------------------
// Race spec (animated rankings over time)
// ---------------------------------------------------------------------------

/** Placement of the large faint period label behind a playback chart. */
export type PlaybackPeriodPosition = 'auto' | 'center' | 'top-right' | 'bottom-left';

/**
 * Playback options for races, and for charts and maps with a `time` channel. A race
 * accepts every field except `labels` and `trails`, and ignores `period.position`.
 */
export interface PlaybackConfig {
  /** Total playback duration in milliseconds at 1× speed. Defaults to 700ms per period, clamped to 8000–90000ms. Mutually exclusive with `step`. */
  duration?: number;
  /** Duration per period in milliseconds. Omitted by default and mutually exclusive with `duration`. */
  step?: number;
  /** Interior gap policy. Defaults to `interpolate`. Use `hold` to carry the previous value or `drop` to leave the value absent. */
  gaps?: 'interpolate' | 'hold' | 'drop';
  /** Time to dwell on the final frame in milliseconds. Defaults to 1500. */
  holdEnd?: number;
  /** Restart after the final hold. Defaults to false. */
  loop?: boolean;
  /** Start when 25% visible (`visible`, the default), immediately (`true`), or on demand (`false`). Reduced motion disables autoplay. */
  autoplay?: 'visible' | boolean;
  /** Show play/pause, scrubber, and period readout. Defaults to true. */
  controls?: boolean;
  /** Large period label. On by default with automatic placement and the time channel's format. Set false to hide it. */
  period?:
    | false
    | {
        /** Overrides the time channel's format. */
        format?: string;
        /** Where the label sits. Defaults to `auto`: centered for point charts, upper right for bars, and the corner that covers the least geography on maps. */
        position?: PlaybackPeriodPosition;
      };
  /** Point marks only: keys whose name is drawn next to the mark for the whole run. */
  labels?: string[];
  /** Point marks only: draw past positions as a trail. `true` is every key; an array names keys. Defaults to false. */
  trails?: boolean | string[];
}

/** The playback timing fields a race accepts in its top-level `playback` block. */
export type PlaybackTimingConfig = Pick<
  PlaybackConfig,
  'duration' | 'step' | 'gaps' | 'holdEnd' | 'loop' | 'autoplay' | 'controls' | 'period'
>;

/** Mark used to draw each frame of a race. */
export type RaceMarkType = 'bar' | 'line' | 'table';

export interface RaceBarMarkDef {
  /** Draw horizontal bars. */
  type: 'bar';
  /** Bar corner radius in pixels. Omit to use square corners. */
  cornerRadius?: number;
}

export interface RaceLineMarkDef {
  /** Draw a line for each ranked series. */
  type: 'line';
  /** Defaults to `reveal`, which expands the x domain to the playhead. `all` shows the full span. */
  window?: 'reveal' | 'all';
}

export interface RaceTableMarkDef {
  /** Draw a table of ranked rows. */
  type: 'table';
  /** Ordered columns. Defaults to all six in the listed order, with `bar` hidden below 520px. */
  columns?: RaceTableColumn[];
}

/** Column in a race table. */
export type RaceTableColumn = 'rank' | 'change' | 'name' | 'bar' | 'value' | 'share';

/** Race mark and its mark-specific options. */
export type RaceMarkDef = RaceBarMarkDef | RaceLineMarkDef | RaceTableMarkDef;

type RaceFieldEncoding<TType extends FieldType = FieldType> = Omit<EncodingChannel, 'type'> & {
  /** How to interpret the field values. */
  type?: TType;
};

/** Field mappings shared by bar, line, and table races. */
export interface RaceEncoding {
  /** Playback field. Temporal dates or years and quantitative values sort by value. Ordinal values use a `sort` array, first-seen order, or the reverse of first-seen order with `sort: "descending"`. */
  time: RaceFieldEncoding<'temporal' | 'ordinal' | 'quantitative'>;
  /** Stable identity across periods. Also the display name by default. */
  key: RaceFieldEncoding;
  /** Numeric field to rank and draw. Defaults to quantitative. */
  value: RaceFieldEncoding<'quantitative'>;
  /** Field or constant CSS color. Defaults to coloring by key in order of first appearance in the top N. */
  color?: RaceFieldEncoding | { value: string };
  /** Nominal display label. The last non-null label wins per key. Defaults to the key. */
  label?: RaceFieldEncoding<'nominal'>;
}

/** Ranking options for a race. Timing goes in the top-level `playback` block; the timing fields here still work. */
export interface RaceConfig {
  /** Number of visible slots. Defaults to 10. */
  top?: number;
  /**
   * Total playback duration in milliseconds at 1× speed. Defaults to 700ms per period, clamped to 8000–90000ms. Mutually exclusive with `step`.
   * @deprecated Use `playback.duration`.
   */
  duration?: number;
  /**
   * Duration per period in milliseconds. Omitted by default and mutually exclusive with `duration`.
   * @deprecated Use `playback.step`.
   */
  step?: number;
  /** Reorder duration in milliseconds. Defaults to 400. */
  swap?: number;
  /** Value domain policy. Defaults to `frame` for the visible items. Use `fixed` for the full run or `{ min }` for a floor on the frame maximum. */
  rescale?: 'frame' | 'fixed' | { min: number };
  /**
   * Interior gap policy. Defaults to `interpolate`. Use `hold` to carry the previous value or `drop` to leave the value absent.
   * @deprecated Use `playback.gaps`.
   */
  gaps?: 'interpolate' | 'hold' | 'drop';
  /**
   * Time to dwell on the final frame in milliseconds. Defaults to 1500.
   * @deprecated Use `playback.holdEnd`.
   */
  holdEnd?: number;
  /**
   * Restart after the final hold. Defaults to false.
   * @deprecated Use `playback.loop`.
   */
  loop?: boolean;
  /**
   * Start when 25% visible (`visible`, the default), immediately (`true`), or on demand (`false`). Reduced motion disables autoplay.
   * @deprecated Use `playback.autoplay`.
   */
  autoplay?: 'visible' | boolean;
  /**
   * Show play/pause, scrubber, and period readout. Defaults to true.
   * @deprecated Use `playback.controls`.
   */
  controls?: boolean;
  /**
   * Large period label. On by default with automatic placement and the time channel's format. Set false to hide it.
   * @deprecated Use `playback.period`.
   */
  period?:
    | false
    | {
        /** Overrides the time channel's format. */
        format?: string;
      };
  /** Show the sum of the top N values. Defaults to false. */
  summary?: 'sum' | false;
}

/** Animated top-N leaderboard over a sequence of periods. */
export interface RaceSpec {
  /** Discriminant, always `race`. */
  type: 'race';
  /** One data row per key and period. */
  data: DataRow[];
  /** Required bar, line, or table mark. A string uses that mark's default options. */
  mark: RaceMarkType | RaceMarkDef;
  /** Maps fields to time, key, value, and optional color and label. */
  encoding: RaceEncoding;
  /** Ranking options. Omit to use the race defaults. */
  race?: RaceConfig;
  /** Playback timing and controls. Setting a field here and in `race` is an error. */
  playback?: PlaybackTimingConfig;
  /** Editorial chrome. Omit to draw without authored title, subtitle, or other chrome text. */
  chrome?: Chrome;
  /** Theme overrides. Omit to use the default theme. */
  theme?: ThemeConfig;
  /** Number and date formatting locale; overrides the theme locale. */
  locale?: string;
  /** Accessibility overrides. Omit to use generated metadata. */
  a11y?: A11yConfig;
  /** Whether to show the OpenChart watermark. Defaults to true. */
  watermark?: boolean;
  /** Fixed render width in pixels. Defaults to container-driven sizing. */
  width?: number;
  /** Fixed render height in pixels. Defaults to container-driven sizing. */
  height?: number;
  /** Value label format override. Omit to use the value channel's format or automatic formatting. */
  labels?: Pick<LabelConfig, 'format'>;
  /** Set false to disable autoplay and open on the final frame. Playback otherwise follows `playback`. */
  animation?: AnimationSpec;
}

/**
 * Top-level visualization spec: union discriminated by structural shape.
 *
 * - ChartSpec: has `mark` field (no `type`, no `layer`)
 * - LayerSpec: has `layer` field
 * - TableSpec: has `type: 'table'`
 * - GraphSpec: has `type: 'graph'`
 * - SankeySpec: has `type: 'sankey'`
 * - TileMapSpec: has `type: 'tilemap'`
 * - GeoMapSpec: has `type: 'map'`
 * - BarListSpec: has `type: 'barlist'`
 * - RaceSpec: has `type: 'race'`
 *
 * Election parliament (hemicycle) charts are `ChartSpec` with `mark:
 * 'parliament'`, not a separate top-level type: seat data (party + seats)
 * maps naturally onto encoding.color/y like arc and waffle, and riding the
 * existing chart pipeline gets scales, legend, tooltips, a11y, and dark mode
 * for free instead of a second bespoke compile path (see
 * `packages/engine/src/charts/parliament/`).
 */
export type VizSpec =
  | ChartSpec
  | LayerSpec
  | TableSpec
  | GraphSpec
  | SankeySpec
  | TileMapSpec
  | GeoMapSpec
  | BarListSpec
  | RaceSpec;

/**
 * Chart spec without runtime data, for persistence/storage.
 * Generic: `ChartSpecWithoutData<MyRow>` constrains encoding field names.
 */
export type ChartSpecWithoutData<TData extends DataRow = DataRow> = Omit<ChartSpec<TData>, 'data'>;
/** Table spec without runtime data and columns, for persistence/storage. Columns can be auto-generated via dataTable(). */
export type TableSpecWithoutData = Omit<TableSpec, 'data' | 'columns'>;
/** Graph spec without runtime data, for persistence/storage. */
export type GraphSpecWithoutData = Omit<GraphSpec, 'nodes' | 'edges'>;
/** Sankey spec without runtime data, for persistence/storage. */
export type SankeySpecWithoutData = Omit<SankeySpec, 'data'>;
/** TileMap spec without runtime data, for persistence/storage. */
export type TileMapSpecWithoutData = Omit<TileMapSpec, 'data'>;
/** Map spec without runtime data, for persistence/storage. */
export type GeoMapSpecWithoutData = Omit<GeoMapSpec, 'data' | 'points' | 'lines'> & {
  points?: Omit<GeoMapPointsLayer, 'data'>;
  lines?: Omit<GeoMapLinesLayer, 'data'>;
};
/** BarList spec without runtime data, for persistence/storage. */
export type BarListSpecWithoutData = Omit<BarListSpec, 'data'>;
/** Race spec without runtime data, for persistence/storage. */
export type RaceSpecWithoutData = Omit<RaceSpec, 'data'>;
/** Union of data-stripped spec types for persistence/storage. */
export type StoredVizSpec =
  | ChartSpecWithoutData
  | TableSpecWithoutData
  | GraphSpecWithoutData
  | SankeySpecWithoutData
  | TileMapSpecWithoutData
  | GeoMapSpecWithoutData
  | BarListSpecWithoutData
  | RaceSpecWithoutData;

// ---------------------------------------------------------------------------
// Transforms (Vega-Lite aligned)
// ---------------------------------------------------------------------------

/** Logical AND combinator for filter predicates. */
export interface LogicalAnd<T> {
  and: T[];
}

/** Logical OR combinator for filter predicates. */
export interface LogicalOr<T> {
  or: T[];
}

/** Logical NOT combinator for filter predicates. */
export interface LogicalNot<T> {
  not: T;
}

/** A relative-time reference that resolves against the data extent. */
export interface RelativeTimeRef {
  anchor: 'max' | 'min';
  offset: number;
  unit: 'day' | 'week' | 'month' | 'quarter' | 'year';
}

/** A predicate that tests a field value against a condition. */
export interface FieldPredicate {
  /**
   * Data field to test.
   * Note: FieldPredicate is used in transforms (FilterTransform) which operate
   * on the raw DataRow type — field is typed as string here since transforms
   * can reference computed/derived fields not present in the original TData.
   */
  field: string;
  /** Equals comparison. */
  equal?: unknown;
  /** Less than. */
  lt?: number | RelativeTimeRef;
  /** Less than or equal. */
  lte?: number | RelativeTimeRef;
  /** Greater than. */
  gt?: number | RelativeTimeRef;
  /** Greater than or equal. */
  gte?: number | RelativeTimeRef;
  /** Inclusive range [min, max]. */
  range?: [number | RelativeTimeRef, number | RelativeTimeRef];
  /** Value is one of these. */
  oneOf?: unknown[];
  /** Whether the value is valid (non-null, non-undefined, non-NaN). */
  valid?: boolean;
}

/**
 * A filter predicate: a field predicate or logical combination of predicates.
 */
export type FilterPredicate =
  | FieldPredicate
  | LogicalAnd<FilterPredicate>
  | LogicalOr<FilterPredicate>
  | LogicalNot<FilterPredicate>;

/** Parameters for binning a field. */
export interface BinParams {
  /** Maximum number of bins. */
  maxbins?: number;
  /** Exact step size between bins. */
  step?: number;
  /** Whether to nice-ify bin boundaries. */
  nice?: boolean;
  /** Explicit extent [min, max] for binning. */
  extent?: [number, number];
  /**
   * Scale type hint for the bin computation. When `'log'`, bin edges are
   * log-spaced (equal width in log space) instead of linearly spaced. Set
   * automatically by histogram sugar when `encoding.x.scale.type` is `'log'`.
   * @internal Not part of the public spec surface; injected by the compiler.
   */
  scaleType?: 'linear' | 'log';
}

/** Expression for calculate transforms. */
export interface CalculateExpression {
  /** Arithmetic operation to apply. */
  op: '+' | '-' | '*' | '/' | 'abs' | 'round' | 'floor' | 'ceil' | 'log' | 'sqrt';
  /** Primary field to operate on. */
  field: string;
  /** Secondary field for binary operations (+, -, *, /). */
  field2?: string;
  /** Constant value for binary operations when field2 is not provided. */
  value?: number;
}

/**
 * Time unit granularity for temporal field transformations.
 * Follows Vega-Lite conventions.
 */
export type TimeUnit =
  | 'year'
  | 'quarter'
  | 'month'
  | 'week'
  | 'day'
  | 'dayofyear'
  | 'date'
  | 'hours'
  | 'minutes'
  | 'seconds'
  | 'milliseconds'
  | 'yearquarter'
  | 'yearweek'
  | 'yearmonth'
  | 'yearmonthdate'
  | 'monthdate'
  | 'hoursminutes';

/**
 * Which day starts a week, and which week is week 1.
 *
 * - `iso`: weeks start on Monday. Week 1 holds the year's first Thursday, so early January can
 *   belong to week 52 or 53 of the previous week-year (`2020-W53`).
 * - `sunday`: weeks start on Sunday. Week 1 starts on the first Sunday of the calendar year, and
 *   the days before it are week 0 of that year (`2021-W00`).
 */
export type WeekConvention = 'iso' | 'sunday';

/** Options of a timeUnit transform, written on an encoding channel. */
export interface TimeUnitParams {
  unit: TimeUnit;
  /** Week convention, for the `week` and `yearweek` units only. */
  week?: WeekConvention;
  /** Read offset-less ISO text as UTC and use UTC components. */
  utc?: boolean;
  /** Return a period-start ISO date for truncating units. Default 'value'. */
  output?: 'value' | 'start';
}

/** Filter transform: removes rows that don't match the predicate. */
export interface FilterTransform {
  filter: FilterPredicate;
}

/** Bin transform: adds binned field(s) to each row. */
export interface BinTransform {
  bin: true | BinParams;
  field: string;
  as: string | [string, string];
}

/** Calculate transform: adds a computed field to each row. */
export interface CalculateTransform {
  calculate: CalculateExpression;
  as: string;
}

/** Time unit transform: extracts a time unit from a temporal field. */
export interface TimeUnitTransform {
  timeUnit: TimeUnit;
  field: string;
  as: string;
  /**
   * Week convention, for the `week` and `yearweek` units only. When omitted, weeks are ISO weeks,
   * except that `week` in local time can count differently across a daylight-saving change.
   */
  week?: WeekConvention;
  /** Read offset-less ISO text as UTC and use UTC components. Default false. */
  utc?: boolean;
  /** Return a period-start ISO date for truncating units. Default 'value'. */
  output?: 'value' | 'start';
}

/** Thin each series with Largest-Triangle-Three-Buckets, preserving input row order. */
export interface DownsampleTransform {
  downsample: {
    /** Maximum candidates retained per series; an integer of at least 3. */
    points: number;
    x: string;
    y: string | string[];
    groupby?: string[];
  };
}

/**
 * Density transform: kernel density estimate over a quantitative field
 * (Vega-Lite aligned).
 *
 * Produces a new dataset — one row per evaluation point, per group — rather
 * than adding fields to the input rows. The output is what an area mark plots.
 */
export interface DensityTransform {
  /** Field of raw values to estimate the density of. */
  density: string;
  /** Group the estimate by these fields; one curve per group. */
  groupby?: string[];
  /** Gaussian kernel bandwidth. Omitted or 0 uses Silverman's rule of thumb. */
  bandwidth?: number;
  /** [min, max] to evaluate over. Defaults to the data extent, padded to close the tails. */
  extent?: [number, number];
  /** Emit the cumulative distribution instead of the density. */
  cumulative?: boolean;
  /** Scale the curve by the group's row count instead of integrating to 1. */
  counts?: boolean;
  /** Number of evaluation points. Default 200. */
  steps?: number;
  /** Output field names. Default ['value', 'density']. */
  as?: [string, string];
}

/**
 * Join-aggregate transform: compute group summaries and write them back onto
 * every row of the group (VL aligned).
 *
 * The difference from `AggregateTransform` is the row count: `aggregate`
 * collapses a group to one row, `joinaggregate` keeps every row and adds the
 * group's summary as a new field. That is what makes "this row's value as a
 * share of its group's total" expressible — compute the total, then divide.
 */
export interface JoinAggregateTransform {
  joinaggregate: Array<{ op: AggregateOp; field: string; as: string }>;
  /** Fields to group by. Omitted or empty treats all rows as one group. */
  groupby?: string[];
}

/**
 * Aggregate transform: group rows and compute summary statistics (VL aligned).
 * Produces one row per group with the groupby fields and computed aggregates.
 */
export interface AggregateTransform {
  aggregate: Array<{ op: AggregateOp; field: string; as: string }>;
  groupby: string[];
}

/**
 * Fold transform: unpivot wide-format columns into key/value rows (VL aligned).
 * For each input row, produces N output rows (one per fold field) with all
 * non-fold fields copied plus a key column (field name) and value column (field value).
 */
export interface FoldTransform {
  fold: string[];
  /** Output field names for [key, value]. Defaults to ['key', 'value']. */
  as?: [string, string];
}

/** Window operation types for computing values relative to other rows. */
export type WindowOp =
  | 'lag'
  | 'lead'
  | 'diff'
  | 'pct_change'
  | 'cumsum'
  | 'rank'
  | 'first_value'
  | 'mean'
  | 'sum'
  | 'min'
  | 'max'
  | 'count';

/** Sort field definition for window transforms. */
export interface WindowSortField {
  field: string;
  order?: 'ascending' | 'descending';
}

/** Window field definition specifying which operation to compute. */
export interface WindowFieldDef {
  op: WindowOp;
  field: string;
  /** Row offset for lag/lead/diff/pct_change. Defaults to 1. */
  offset?: number;
  as: string;
}

/** Window transform: computes values relative to other rows in sort order within a partition. */
export interface WindowTransform {
  window: WindowFieldDef[];
  /** Fields to sort by within each partition. */
  sort: WindowSortField[];
  /** Fields to partition (group) by. Each group is windowed independently. */
  groupby?: string[];
  /** Row offsets within the partition for aggregate ops; null is unbounded. Defaults to [null, 0]. Other ops ignore this frame. */
  frame?: [number | null, number | null];
}

/** Discriminated union of all transform types. */
export type Transform =
  | FilterTransform
  | BinTransform
  | CalculateTransform
  | TimeUnitTransform
  | DownsampleTransform
  | AggregateTransform
  | JoinAggregateTransform
  | DensityTransform
  | FoldTransform
  | WindowTransform;

// ---------------------------------------------------------------------------
// Conditional encoding (Vega-Lite aligned)
// ---------------------------------------------------------------------------

/**
 * A single condition with a test predicate and resulting value/field.
 * When the test passes for a datum, the condition's value/field is used.
 *
 * @template TData - Propagated from ChartSpec<TData>. Constrains `field` to
 * `keyof TData & string` when a typed data row is provided.
 */
export interface Condition<TData extends DataRow = DataRow> {
  /** Predicate to test against each datum. */
  test: FilterPredicate;
  /**
   * Static value to use when the condition is true.
   * Accepted values: CSS color string, opacity (0-1), size number, boolean flag,
   * or a gradient definition for color channels.
   */
  value?: string | number | boolean | null | GradientDef;
  /**
   * Data field to use when the condition is true.
   * Constrained to column names of `TData` when using `ChartSpec<TData>`.
   */
  field?: keyof TData & string;
  /** Field type for the conditional field. */
  type?: FieldType;
}

/**
 * A conditional value definition for an encoding channel.
 * Evaluates conditions in order, falling back to the default value.
 *
 * @template TData - Propagated from ChartSpec<TData>.
 */
export interface ConditionalValueDef<TData extends DataRow = DataRow> {
  /** One or more conditions to evaluate. */
  condition: Condition<TData> | Condition<TData>[];
  /**
   * Default value when no condition matches.
   * Accepted values: CSS color string, opacity (0-1), size number, boolean flag,
   * or a gradient definition for color channels.
   */
  value?: string | number | boolean | null | GradientDef;
}

/**
 * Identify a field channel among constants and conditional encodings.
 * Authored fields can omit their type. Unknown inputs still require validation.
 */
export function isEncodingChannel<TData extends DataRow = DataRow>(
  def:
    | EncodingChannel<TData>
    | ConditionalValueDef<TData>
    | (ValueDef & { field?: never })
    | undefined,
): def is EncodingChannel<TData>;
export function isEncodingChannel<TData extends DataRow = DataRow>(
  def: InferredChannel<EncodingChannel<TData>> | ConditionalValueDef<TData> | ValueDef | undefined,
): def is InferredChannel<EncodingChannel<TData>>;
export function isEncodingChannel(def: unknown): def is { field: string };
export function isEncodingChannel(def: unknown): boolean {
  return (
    isRecord(def) &&
    typeof def.field === 'string' &&
    def.field.length > 0 &&
    !('condition' in def) &&
    !('value' in def)
  );
}

/**
 * Check if a channel definition is a ConditionalValueDef.
 */
export function isConditionalDef<TData extends DataRow = DataRow>(
  def: EncodingChannel<TData> | ConditionalValueDef<TData> | ValueDef | undefined,
): def is ConditionalValueDef<TData> {
  if (!def) return false;
  return 'condition' in def;
}

/**
 * Check if a channel definition is a bare ValueDef (constant value, no field
 * or condition). These are expanded to mark-level properties during the
 * pre-validation sugar expansion.
 */
export function isValueDef<TData extends DataRow = DataRow>(
  def: EncodingChannel<TData> | ConditionalValueDef<TData> | ValueDef | undefined,
): def is ValueDef {
  if (!def) return false;
  return 'value' in def && !('condition' in def) && !('field' in def);
}

// ---------------------------------------------------------------------------
// Mark type helpers
// ---------------------------------------------------------------------------

/** All valid mark type strings for runtime checking. */
export const MARK_TYPES: ReadonlySet<string> = new Set<MarkType>([
  'bar',
  'line',
  'area',
  'point',
  'circle',
  'arc',
  'text',
  'rule',
  'tick',
  'rect',
  'lollipop',
  'beeswarm',
  'range',
  'errorbar',
  'waffle',
  'calendar',
  'parliament',
  'histogram',
  'density',
]);

/**
 * Mark types that lay out inside the chart area without positional axes
 * (no axis or gridline computation; margins shrink to padding).
 */
export function isAxislessMark(markType: MarkType): boolean {
  return (
    markType === 'arc' ||
    markType === 'waffle' ||
    markType === 'calendar' ||
    markType === 'parliament'
  );
}

/**
 * Extract the mark type string from a mark field (string or MarkDef).
 */
export function resolveMarkType(mark: MarkType | MarkDef): MarkType {
  return typeof mark === 'string' ? mark : mark.type;
}

/**
 * Extract the full MarkDef from a mark field, filling in defaults for string shorthand.
 */
export function resolveMarkDef(mark: MarkType | MarkDef): MarkDef {
  return typeof mark === 'string' ? { type: mark } : mark;
}

// ---------------------------------------------------------------------------
// Type guards
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Select the original branch for known specs (including Array.filter callers).
// For arbitrary records a discriminator proves only its own shape.
type SpecDiscriminator =
  | { mark: MarkType | MarkDef }
  | { layer: unknown[] }
  | { type: Extract<VizSpec, { type: string }>['type'] };

type FamilyMatch<S, Shape> = S extends SpecDiscriminator
  ? Shape extends { type: string }
    ? S extends { type: string }
      ? S & Shape
      : never
    : Extract<S, Shape>
  : S & Shape;

/** Identify a chart without resolving wrappers or inherited child channels. */
export function isChartSpec<S>(
  spec: S,
): spec is Exclude<FamilyMatch<S, { mark: unknown }>, { type: 'race' }>;
export function isChartSpec(spec: unknown): boolean {
  return isRecord(spec) && 'mark' in spec && !('layer' in spec) && spec.type !== 'race';
}

/** Identify a layer without validating the children of an unknown document. */
export function isLayerSpec<S>(spec: S): spec is FamilyMatch<S, { layer: unknown[] }>;
export function isLayerSpec(spec: unknown): boolean {
  return isRecord(spec) && Array.isArray(spec.layer);
}

/** Check the `table` discriminator. Unknown payloads still require validation. */
export function isTableSpec<S>(spec: S): spec is FamilyMatch<S, { type: 'table' }>;
export function isTableSpec(spec: unknown): boolean {
  return isRecord(spec) && spec.type === 'table';
}

/** Check the `graph` discriminator. Unknown payloads still require validation. */
export function isGraphSpec<S>(spec: S): spec is FamilyMatch<S, { type: 'graph' }>;
export function isGraphSpec(spec: unknown): boolean {
  return isRecord(spec) && spec.type === 'graph';
}

/** Check the `sankey` discriminator. Unknown payloads still require validation. */
export function isSankeySpec<S>(spec: S): spec is FamilyMatch<S, { type: 'sankey' }>;
export function isSankeySpec(spec: unknown): boolean {
  return isRecord(spec) && spec.type === 'sankey';
}

/** Check the `tilemap` discriminator. Unknown payloads still require validation. */
export function isTileMapSpec<S>(spec: S): spec is FamilyMatch<S, { type: 'tilemap' }>;
export function isTileMapSpec(spec: unknown): boolean {
  return isRecord(spec) && spec.type === 'tilemap';
}

/** Check the `barlist` discriminator. Unknown payloads still require validation. */
export function isBarListSpec<S>(spec: S): spec is FamilyMatch<S, { type: 'barlist' }>;
export function isBarListSpec(spec: unknown): boolean {
  return isRecord(spec) && spec.type === 'barlist';
}

/** Check the `race` discriminator. Unknown payloads still require validation. */
export function isRaceSpec<S>(spec: S): spec is FamilyMatch<S, { type: 'race' }>;
export function isRaceSpec(spec: unknown): boolean {
  return isRecord(spec) && spec.type === 'race';
}

/** Check the `map` discriminator. Unknown payloads still require validation. */
export function isGeoMapSpec<S>(spec: S): spec is FamilyMatch<S, { type: 'map' }>;
export function isGeoMapSpec(spec: unknown): boolean {
  return isRecord(spec) && spec.type === 'map';
}

// ---------------------------------------------------------------------------
// Annotation type guards
// ---------------------------------------------------------------------------

/** Check if an annotation is a TextAnnotation. */
export function isTextAnnotation(annotation: Annotation): annotation is TextAnnotation {
  return annotation.type === 'text';
}

/** Check if an annotation is a RangeAnnotation. */
export function isRangeAnnotation(annotation: Annotation): annotation is RangeAnnotation {
  return annotation.type === 'range';
}

/** Check if an annotation is a RefLineAnnotation. */
export function isRefLineAnnotation(annotation: Annotation): annotation is RefLineAnnotation {
  return annotation.type === 'refline';
}

// ---------------------------------------------------------------------------
// Display name mapping for accessibility
// ---------------------------------------------------------------------------

/** Human-readable display names for mark types (used in alt text, error messages). */
export const MARK_DISPLAY_NAMES: Record<MarkType, string> = {
  bar: 'Bar chart',
  line: 'Line chart',
  area: 'Area chart',
  point: 'Scatter plot',
  circle: 'Dot plot',
  arc: 'Pie chart', // overridden to "Donut chart" when innerRadius > 0
  text: 'Text chart',
  rule: 'Rule chart',
  tick: 'Tick plot',
  rect: 'Heatmap',
  lollipop: 'Lollipop chart',
  beeswarm: 'Beeswarm chart',
  range: 'Range plot',
  errorbar: 'Error bar plot',
  waffle: 'Waffle chart',
  calendar: 'Calendar heatmap',
  parliament: 'Parliament chart',
  histogram: 'Histogram',
  density: 'Density plot',
};
