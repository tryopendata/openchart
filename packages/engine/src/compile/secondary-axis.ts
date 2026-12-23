/** The second axis of a two-leaf figure: the space it needs, and where it is drawn. */
import {
  axisTitleOffset,
  BREAKPOINT_COMPACT_MAX,
  type ChartLayout,
  computeFieldFormatContext,
  computeLabelBounds,
  type DataRow,
  defaultNumberFormatter,
  type Encoding,
  estimateTextWidth,
  type ResolvedTheme,
  resolveNumberFormatter,
} from '@opendata-ai/openchart-core';
import {
  AXIS_TITLE_TRAILING_PAD,
  INLINE_Y_TICK_OFFSET,
  TICK_LABEL_OFFSET,
} from '@opendata-ai/openchart-core/internal';
import type { NormalizedChartSpec } from '../compiler/types';
import { yTickPositionIsInline } from '../layout/axes';
import { extraLabelPadding } from '../layout/axes/top-axis';
import { authoredTitleFootprint, isYAxisHeader } from '../layout/axis-title-plan';
import type { MeasureFn } from '../layout/plan';
import { createMeasureFn } from '../layout/plan';
import { MIN_CHART_HEIGHT } from '../layout/stack';
import type { InternalCompileOptions, TopAxisBand } from './internal-options';

/** Space horizontal tick labels already keep from the plot, from their padding and descent. */
const TICK_LABEL_CLEARANCE = 6;
/** Line height of tick labels, as a multiple of their size. */
const TICK_LINE_HEIGHT = 1.2;

/** The space a top axis takes, before either layer is measured. */
const NO_BAND: Omit<TopAxisBand, 'draws'> = { reserve: 0, lift: 0, bottom: 0, titles: 'both' };

/** What the layer assembly needs to know about the second leaf's own axis. */
export interface SecondaryAxis {
  /** Both leaves, with the axis settings this side needs. */
  primary: NormalizedChartSpec;
  secondary: NormalizedChartSpec;
  /** Width taken by a right axis, inside the endpoint column and the right legend. */
  rightReserve: number;
  /** Compile options that reserve the axis in both leaves. */
  leafOptions: Partial<InternalCompileOptions>;
  secondaryOptions: Partial<InternalCompileOptions>;
  /** Both leaves always need a second pass in one plot. */
  sharedPlot: boolean;
  /** Names the scale the second leaf's marks were placed on. */
  tag: { yScale: 'y2' } | { xScale: 'x2' };
  /** The assembled axes, given both leaves drawn in the same plot. */
  place(
    primary: ChartLayout,
    secondary: ChartLayout,
  ): Pick<ChartLayout, 'axes' | 'independentX' | 'x2Invert'>;
  /** A copy with a larger band, when the drawn axis does not fit this one. */
  grow?(primary: ChartLayout, secondary: ChartLayout): SecondaryAxis | undefined;
}

function estimateYAxisLabelWidth(
  data: DataRow[],
  encoding: Encoding | undefined,
  baseFontSize: number,
  measure?: MeasureFn,
  locale?: string,
): number {
  if (!encoding?.y) return 40;
  const yEnc = encoding.y;
  const yField = yEnc.field;
  if (!yField) return 40;

  const m = measure ?? estimateTextWidth;
  const axis = yEnc.axis || undefined;
  const prefix = axis?.labelPrefix ?? '';
  const suffix = axis?.labelSuffix ?? '';

  const yType = yEnc.type;
  if (yType === 'nominal' || yType === 'ordinal') {
    let maxWidth = 0;
    for (const row of data) {
      const label = prefix + String(row[yField] ?? '') + suffix;
      const w = m(label, baseFontSize, 400);
      if (w > maxWidth) maxWidth = w;
    }
    return maxWidth > 0 ? maxWidth + 10 : 40;
  }

  const yAxisFormat = (encoding.y.axis as Record<string, unknown> | undefined)?.format as
    | string
    | undefined;
  let maxAbsVal = 0;
  for (const row of data) {
    const v = Number(row[yField]);
    if (Number.isFinite(v) && Math.abs(v) > maxAbsVal) maxAbsVal = Math.abs(v);
  }
  // Round to 2 significant figures to approximate d3 tick values, which land
  // at round numbers. Without this, a max of 80,505,294 formatted with "$~s"
  // produces "$80.5053M" while actual ticks show "$80M", over-reserving space.
  if (maxAbsVal > 0) {
    const mag = 10 ** (Math.floor(Math.log10(maxAbsVal)) - 1);
    maxAbsVal = Math.ceil(maxAbsVal / mag) * mag;
  }
  const ctx = { ...computeFieldFormatContext(data.map((r) => r[yField])), locale };
  let sampleLabel: string;
  if (yAxisFormat) {
    const fmt = resolveNumberFormatter(yAxisFormat, ctx);
    sampleLabel = fmt ? fmt(maxAbsVal) : String(maxAbsVal);
  } else {
    sampleLabel = defaultNumberFormatter({ ...ctx, extent: ctx.extent ?? [0, maxAbsVal] })(
      maxAbsVal,
    );
  }
  const hasNeg = data.some((r) => Number(r[yField]) < 0);
  const labelEst = prefix + (hasNeg ? '-' : '') + sampleLabel + suffix;
  return m(labelEst, baseFontSize, 400) + 10;
}

/** Reserve and place the right y axis of a figure with independent y scales. */
export function rightAxis(
  primary: NormalizedChartSpec,
  leaf: NormalizedChartSpec,
  theme: ResolvedTheme,
  options: InternalCompileOptions,
): SecondaryAxis {
  const axisFontSize = theme.fonts?.sizes?.axisTick ?? 11;
  const rightAxisWidth = estimateYAxisLabelWidth(
    leaf.data,
    leaf.encoding,
    axisFontSize,
    createMeasureFn(options.measureText),
    theme.locale,
  );
  const yAxisConfig = leaf.encoding?.y?.axis || undefined;
  const rightHeader = isYAxisHeader(leaf.encoding?.y);
  const leftHeader = isYAxisHeader(primary.encoding?.y);
  const hasRightAxisTitle = !!yAxisConfig?.title && !rightHeader;
  const titleFootprint = authoredTitleFootprint(leaf.encoding?.y, theme, options.measureText);
  const tickExtent = TICK_LABEL_OFFSET + rightAxisWidth;
  const bodyFontSize = theme.fonts?.sizes?.body ?? 13;
  const halfGlyph = Math.ceil(bodyFontSize / 2);
  // estimateYAxisLabelWidth adds +10px safety padding for tick rendering,
  // but axisTitleOffset already adds its own structural gaps, so subtract
  // the padding to avoid double-counting
  const rawTickWidth = Math.max(0, rightAxisWidth - 10);
  const titleOverhang = Math.max(0, (titleFootprint?.width ?? bodyFontSize) - bodyFontSize);
  const titleExtent = hasRightAxisTitle
    ? axisTitleOffset(rawTickWidth, bodyFontSize, options.width) +
      halfGlyph +
      titleOverhang +
      (options.width < BREAKPOINT_COMPACT_MAX ? 0 : AXIS_TITLE_TRAILING_PAD)
    : 0;
  const rightReserve = Math.max(tickExtent, titleExtent);
  const hasHeader = leftHeader || rightHeader;
  const { y } = leaf.encoding;

  return {
    primary,
    secondary:
      hasHeader && y
        ? {
            ...leaf,
            encoding: {
              ...leaf.encoding,
              y: { ...y, axis: { ...(y.axis || {}), orient: 'right' } },
            },
          }
        : leaf,
    rightReserve,
    leafOptions: {
      rightAxisReserve: rightReserve,
      ...(leftHeader && rightHeader ? { axisHeaderWidthFraction: 0.45 } : {}),
    },
    secondaryOptions: {},
    sharedPlot: hasHeader,
    tag: { yScale: 'y2' },
    place({ area, axes, dimensions }, { axes: { y: axis } }) {
      const right = area.x + area.width;
      const middle = area.y + area.height / 2;
      const y2 = axis && {
        ...axis,
        orient: 'right' as const,
        gridlines: [],
        start: { x: right, y: area.y },
        end: { x: right, y: area.y + area.height },
        ...(axis.label
          ? {
              titlePosition: rightHeader
                ? axis.titlePosition
                : {
                    x:
                      right +
                      axisTitleOffset(rawTickWidth, bodyFontSize, dimensions.width) +
                      titleOverhang / 2,
                    y: yAxisConfig?.titleAnchor ? (axis.titlePosition?.y ?? middle) : middle,
                    angle: yAxisConfig?.titleAngle ?? 90,
                  },
            }
          : {}),
      };
      return { axes: { x: axes.x, y: axes.y, y2 } };
    },
  };
}

/** Labels above their gridlines would run into the top axis, so y labels default to the gutter. */
function gutterLabels(spec: NormalizedChartSpec): NormalizedChartSpec {
  const { y } = spec.encoding;
  if (!y || y.axis === false || y.axis?.tickPosition) return spec;
  return {
    ...spec,
    encoding: { ...spec.encoding, y: { ...y, axis: { ...y.axis, tickPosition: 'gutter' } } },
  };
}

/** How far marks and their labels reach above the plot. */
function plotOverhang({ area, marks }: ChartLayout): number {
  let top = area.y;
  for (const mark of marks) {
    if ('label' in mark && mark.label?.visible)
      top = Math.min(top, computeLabelBounds(mark.label).y);
    if (mark.type === 'point') top = Math.min(top, mark.cy - mark.r);
    if (mark.type === 'textMark') top = Math.min(top, mark.y - mark.fontSize / 2);
  }
  return area.y - top;
}

/** Reserve and place the top x axis of a figure with independent x scales. */
export function topAxis(
  first: NormalizedChartSpec,
  second: NormalizedChartSpec,
  band = NO_BAND,
): SecondaryAxis {
  const { titles } = band;
  const primary = gutterLabels(first);
  const secondary = gutterLabels(second);
  return {
    primary,
    secondary,
    rightReserve: 0,
    leafOptions: { topAxis: { ...band, draws: false } },
    secondaryOptions: { topAxis: { ...band, draws: true } },
    sharedPlot: true,
    tag: { xScale: 'x2' },
    place: ({ axes }, { axes: { x: x2 }, xInvert }) => ({
      axes: { x: axes.x, y: axes.y, x2 },
      independentX: true,
      ...(xInvert ? { x2Invert: xInvert } : {}),
    }),
    grow(...layouts) {
      const [{ axes: below }, { axes }] = layouts;
      if (!axes.x) return undefined;
      const bottom = below.x?.extent ?? 0;
      const rotated = Math.abs(axes.x.tickAngle ?? 0) > 10;
      const reserve = Math.ceil(
        titles !== 'both' && !rotated
          ? TICK_LABEL_CLEARANCE +
              TICK_LINE_HEIGHT * axes.x.tickLabelStyle.fontSize +
              extraLabelPadding(axes.x)
          : (axes.x.extent ?? 0),
      );
      // The band sits above whatever either layer draws past the top of the plot.
      const clearance = rotated ? 0 : TICK_LABEL_CLEARANCE;
      const lift = Math.ceil(
        Math.max(
          0,
          ...layouts.map((layout) => plotOverhang(layout) - clearance),
          ...[primary, secondary].map(({ encoding, markType }, index) =>
            yTickPositionIsInline(encoding.y, markType)
              ? (layouts[index].axes.y?.tickLabelStyle.fontSize ??
                  layouts[index].theme.fonts.sizes.axisTick) + INLINE_Y_TICK_OFFSET
              : 0,
          ),
        ),
      );
      if (reserve > band.reserve || lift > band.lift || bottom > band.bottom)
        return topAxis(first, second, {
          reserve: Math.max(reserve, band.reserve),
          lift: Math.max(lift, band.lift),
          bottom: Math.max(bottom, band.bottom),
          titles,
        });
      // Measured again from nothing, since the axes are smaller without their titles.
      const short = layouts.some(({ area }) => area.height < MIN_CHART_HEIGHT);
      return short && titles !== 'none'
        ? topAxis(first, second, { ...NO_BAND, titles: titles === 'both' ? 'bottom' : 'none' })
        : undefined;
    },
  };
}
