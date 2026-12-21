import type {
  ChartLayout,
  ChartSpec,
  CompileOptions,
  DataRow,
  Encoding,
  EndpointLabelEntry,
  EndpointLabelsLayout,
  LayerSpec,
  LegendLayout,
  Mark,
} from '@opendata-ai/openchart-core';
import {
  axisTitleOffset,
  BREAKPOINT_COMPACT_MAX,
  computeFieldFormatContext,
  computeNoteBandHeight,
  defaultNumberFormatter,
  estimateTextWidth,
  mergeThemeConfig,
  resolveMarkDef,
  resolveNumberFormatter,
} from '@opendata-ai/openchart-core';
import { AXIS_TITLE_TRAILING_PAD, TICK_LABEL_OFFSET } from '@opendata-ai/openchart-core/internal';
import { scaleLinear } from 'd3-scale';
import { curveMonotoneX, area as d3area, line as d3line } from 'd3-shape';
import { annotationNoteLineCount } from '../annotations/notes';
import { flattenLayers } from '../compiler/normalize';
import { isLocaleWarning } from '../compiler/validation/locale';
import { finiteNumber } from '../data/finite-number';
import { ENDPOINT_LEADER_THRESHOLD } from '../endpoint-labels/constants';
import { placeEndpointEntries } from '../endpoint-labels/placement';
import { authoredTitleFootprint, isYAxisHeader } from '../layout/axis-title-plan';
import { getSparklinePad, NO_REFERENCE_RESERVE, outsideBudget } from '../layout/budget';
import { applyDomainEnds } from '../layout/domain-ends';
import type { MeasureFn } from '../layout/plan';
import { createMeasureFn } from '../layout/plan';
import { computeScales, resolveTemporalScaleType } from '../layout/scales';
import { resolveChromeLayout } from '../layout/shared';
import { resolveTemporalInterval } from '../layout/temporal-interval';
import { scopeTooltipContent } from '../tooltips/metadata';
import type { InternalCompileOptions, LeafContext } from './internal-options';
import { type DomainSources, type LayerDocument, layerDiagnosticRouter } from './layer-diagnostics';
import { prepareCheckedChart } from './prepare';
import { buildRenderSpec } from './render-spec';
import { emitSpecWarnings } from './spec-sugar';
import { resolveCompileTheme } from './theme-sources';

type ChartCompiler = (spec: unknown, options: InternalCompileOptions) => ChartLayout;

/**
 * Hold a measure-pass compile's warnings and diagnostics. A leaf whose measure
 * layout is final releases them; a leaf the assembly recompiles drops them, so
 * each leaf reports once.
 */
function holdReports(options: CompileOptions) {
  const warnings: string[] = [];
  const diagnostics: Parameters<NonNullable<CompileOptions['onDiagnostic']>>[0][] = [];
  return {
    sinks: {
      onWarn: (message: string) => warnings.push(message),
      onDiagnostic: options.onDiagnostic
        ? (diagnostic: (typeof diagnostics)[number]) => diagnostics.push(diagnostic)
        : undefined,
    },
    release() {
      // One call per message keeps the per-sink deprecation de-duplication.
      for (const message of warnings) emitSpecWarnings([message], options.onWarn);
      for (const diagnostic of diagnostics) options.onDiagnostic?.(diagnostic);
    },
  };
}

/**
 * Paint order controls interaction IDs; authored leaf order controls identity.
 * Copy each leaf's descriptors instead of rebuilding them with the primary
 * encoding, which would replace its formats and transformed observations.
 */
function appendLayerMarks(
  layout: ChartLayout,
  leafIndex: number,
  marks: Mark[],
  tooltips: ChartLayout['tooltipDescriptors'],
  sourceMarks = layout.marks,
): void {
  const scope = `layer:${leafIndex}:`;
  for (const [index, mark] of sourceMarks.entries()) {
    const content = layout.tooltipDescriptors.get(`${mark.type}-${index}`);
    if (content)
      tooltips.set(
        `${mark.type}-${marks.length}`,
        scopeTooltipContent(content, { layer: `layer:${leafIndex}` }),
      );
    if (mark.type === 'line' || mark.type === 'area')
      for (const point of mark.dataPoints ?? [])
        if (point.tooltip)
          point.tooltip = scopeTooltipContent(point.tooltip, { layer: `layer:${leafIndex}` });
    const key = `${scope}${mark.type}:${mark.key !== undefined ? `key:${mark.key}` : `index:${index}`}`;
    marks.push({
      ...mark,
      key,
      ...((mark.type === 'line' || mark.type === 'area') && mark.pointKeys
        ? { pointKeys: mark.pointKeys.map((pointKey) => `${scope}${pointKey}`) }
        : {}),
    });
  }
}

/**
 * Compile a LayerSpec into a single ChartLayout.
 *
 * Flattens nested layers, merges inherited data/encoding/transforms,
 * compiles each leaf layer independently, unions scale domains (shared
 * by default), and concatenates marks in layer order.
 */
export function compileLayer(
  spec: LayerSpec,
  options: CompileOptions,
  compileChart: ChartCompiler,
  authored: LayerDocument,
): ChartLayout {
  const onWarn = options.onWarn;
  const emittedLocaleWarnings = new Set<string>();
  let frameLabelWarning = false;
  options = {
    ...options,
    onWarn: (message) => {
      if (isLocaleWarning(message)) {
        if (emittedLocaleWarnings.has(message)) return;
        emittedLocaleWarnings.add(message);
      }
      if (message.includes('Y-axis labels were shortened to fit frame.left')) {
        if (frameLabelWarning) return;
        frameLabelWarning = true;
      }
      emitSpecWarnings([message], onWarn);
    },
  };
  const leaves = flattenLayers(spec);
  const diagnostics = layerDiagnosticRouter(authored, options.onDiagnostic);

  if (leaves.length === 0) {
    throw new Error('LayerSpec has no leaf chart specs after flattening');
  }

  if (leaves.length === 1) {
    const singleSpec = buildPrimarySpec(leaves, spec);
    const layout = compileChart(singleSpec, { ...options, onDiagnostic: diagnostics?.(0, 'both') });
    const marks: Mark[] = [];
    const tooltipDescriptors: ChartLayout['tooltipDescriptors'] = new Map();
    appendLayerMarks(layout, 0, marks, tooltipDescriptors);
    return { ...layout, marks, tooltipDescriptors };
  }

  // Past this point every compile is one piece of a multi-leaf layer, not a
  // standalone chart. Flagged so per-chart resolutions that only make sense for
  // a whole figure (the canvas mark layer) opt out.
  const sparklinePad =
    spec.display === 'sparkline'
      ? leaves.reduce(
          (pad, leaf) => {
            const markDef = resolveMarkDef(leaf.mark);
            const isTrend = markDef.type === 'line' || markDef.type === 'area';
            const defaults =
              isTrend && !leaf.encoding.color && !('point' in markDef)
                ? { ...markDef, point: 'last' as const }
                : markDef;
            const reserve = getSparklinePad({ markDef: defaults, markType: markDef.type });
            return {
              left: Math.max(pad.left, reserve.left),
              right: Math.max(pad.right, reserve.right),
              top: Math.max(pad.top, reserve.top),
              bottom: Math.max(pad.bottom, reserve.bottom),
            };
          },
          { left: 0, right: 0, top: 0, bottom: 0 },
        )
      : undefined;
  const layerOptions: InternalCompileOptions = {
    ...options,
    layered: true,
    ...(sparklinePad ? { sparklinePad } : {}),
  };

  if (spec.resolve?.scale?.y === 'independent') {
    return compileLayerIndependent(leaves, spec, layerOptions, compileChart, diagnostics);
  }

  const sharedDomains = computeSharedDomains(leaves, layerOptions);
  const primarySpec = withSharedDomains(buildPrimarySpec(leaves, spec), sharedDomains);
  const primaryContext: LeafContext = {};
  const primaryLayout = compileChart(primarySpec, {
    ...layerOptions,
    leafContext: primaryContext,
    onDiagnostic: diagnostics?.(0, 'figure'),
  });

  const allMarks: Mark[] = [];
  const tooltipDescriptors: ChartLayout['tooltipDescriptors'] = new Map();
  const seenLabels = new Set<string>();
  const pLegend = primaryLayout.legend;
  const mergedLegendEntries = 'entries' in pLegend ? [...pLegend.entries] : [];
  for (const entry of mergedLegendEntries) {
    seenLabels.add(entry.label);
  }

  const indexedLeaves = leaves.map((leaf, i) => ({
    leaf,
    leafIndex: i,
    zIndex: (leaf as ChartSpec).zIndex ?? i,
  }));
  indexedLeaves.sort((a, b) => a.zIndex - b.zIndex);

  // Leaf specs lack the layer-level chrome/legend, so left alone they compute
  // a different chart area than the primary and their marks drift off the
  // axes. Freeze the primary's area for every leaf. Each leaf's own theme
  // deep-merges over the layer theme for its marks.
  const leafOptions: InternalCompileOptions = {
    ...layerOptions,
    frozenBudget: {
      chartArea: primaryLayout.area,
      inlineYLabelInset: primaryContext.plan?.inlineYLabelInset,
    },
  };

  // Shared scales means shared *domains*, not just a shared plot rect. Each leaf
  // otherwise re-fits its own domain from its own rows, so a layer holding fewer
  // or narrower rows than its siblings (a label layer naming only the notable
  // points, say) lands on a different scale and its marks slide off the ones
  // they annotate. Union the quantitative domains across every leaf and pin them.

  for (const { leaf, leafIndex } of indexedLeaves) {
    const themedLeaf = {
      ...withSharedDomains(leaf as ChartSpec, sharedDomains),
      theme: mergeThemeConfig(spec.theme, (leaf as ChartSpec).theme),
      locale: spec.locale ?? leaf.locale,
    };
    const leafLayout = compileChart(themedLeaf, {
      ...leafOptions,
      onDiagnostic: diagnostics?.(leafIndex, 'leaf', sharedDomains.sources),
    });

    appendLayerMarks(leafLayout, leafIndex, allMarks, tooltipDescriptors);

    const leafLeg = leafLayout.legend;
    if ('entries' in leafLeg) {
      for (const entry of leafLeg.entries) {
        if (!seenLabels.has(entry.label)) {
          seenLabels.add(entry.label);
          mergedLegendEntries.push(entry);
        }
      }
    }
  }

  const mergedLegend = {
    ...primaryLayout.legend,
    ...('entries' in pLegend ? { entries: mergedLegendEntries } : {}),
  } as typeof primaryLayout.legend;

  return {
    ...primaryLayout,
    marks: allMarks,
    tooltipDescriptors,
    legend: mergedLegend,
    // `legends` is what the renderer iterates, so the merged color legend has to
    // land in it too. Spreading `primaryLayout` alone would leave legends[0] as
    // the *pre-merge* legend and every leaf past the first would vanish from the
    // rendered key while `layout.legend` claimed otherwise.
    legends: [mergedLegend, ...primaryLayout.legends.slice(1)],
  };
}

// ---------------------------------------------------------------------------
// Independent y-scale compilation (dual-axis charts)
// ---------------------------------------------------------------------------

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

function compileLayerIndependent(
  leaves: ChartSpec[],
  layerSpec: LayerSpec,
  options: InternalCompileOptions,
  compileChart: ChartCompiler,
  diagnostics: ReturnType<typeof layerDiagnosticRouter>,
): ChartLayout {
  if (leaves.length > 2) {
    throw new Error(
      'Independent y-scales support at most 2 layers (left and right y-axis). ' +
        `Got ${leaves.length} layers.`,
    );
  }

  // Independently scaled bands can cover each other's accepted interior boxes.
  // Choose endpoint identification before measuring either leaf, so no name is
  // lost and the shared column reserves the complete fallback text up front.
  const endpointIdentification = (leaf: ChartSpec, index: number): ChartSpec => {
    if (typeof leaf.endpointLabels !== 'object' || leaf.endpointLabels?.placement !== 'interior')
      return leaf;
    options.onDiagnostic?.({
      code: 'LAYER_INTERIOR_LABEL_FALLBACK',
      severity: 'warning',
      status: 'failed',
      origin: 'author',
      path: '/resolve/scale/y',
      viewport: { width: options.width, height: options.height },
      message: `Layer ${index + 1}: interior names cannot be reconciled across independent y-scales; using endpoint names while preserving the authored anchor and value format.`,
    });
    return { ...leaf, endpointLabels: { ...leaf.endpointLabels, placement: 'end' } };
  };
  const leaf0 = leaves[0];
  const leaf1 = leaves[1];

  const xType0 = leaf0.encoding?.x?.type;
  const xType1 = leaf1.encoding?.x?.type;
  if (xType0 && xType1 && xType0 !== xType1) {
    throw new Error(
      `Dual-axis charts require matching x-field types across layers. ` +
        `Layer 0 has '${xType0}', layer 1 has '${xType1}'.`,
    );
  }

  // Each side's axis and marks belong to its leaf, so they use the leaf theme
  // deep-merged over the layer's (as shared-axis leaf marks do). Root chrome
  // and the shared legend come from leaf 0's compile with the root theme.
  const leafTheme1 = mergeThemeConfig(layerSpec.theme, leaf1.theme);
  const theme = resolveCompileTheme(
    leafTheme1,
    { ...options, darkMode: false },
    layerSpec.locale ?? leaf1.locale,
  );
  const axisFontSize = theme.fonts?.sizes?.axisTick ?? 11;
  const measureFn = createMeasureFn(options.measureText);
  const rightAxisWidth = estimateYAxisLabelWidth(
    leaf1.data,
    leaf1.encoding,
    axisFontSize,
    measureFn,
    theme.locale,
  );
  const yAxisConfig = leaf1.encoding?.y?.axis || undefined;
  const rightHeader = isYAxisHeader(leaf1.encoding?.y);
  const hasHeader = rightHeader || isYAxisHeader(leaf0.encoding?.y);
  const hasRightAxisTitle = !!yAxisConfig?.title && !rightHeader;
  const titleFootprint = authoredTitleFootprint(leaf1.encoding?.y, theme, options.measureText);
  const tickExtent = TICK_LABEL_OFFSET + rightAxisWidth;
  const bodyFontSize = theme.fonts?.sizes?.body ?? 13;
  const halfGlyph = Math.ceil(bodyFontSize / 2);
  // estimateYAxisLabelWidth adds +10px safety padding for tick rendering,
  // but axisTitleOffset already adds its own structural gaps, so subtract
  // the padding to avoid double-counting
  const rawTickWidth = Math.max(0, rightAxisWidth - 10);
  const titleCenterOffset = axisTitleOffset(rawTickWidth, bodyFontSize, options.width);
  const titleExtent = hasRightAxisTitle
    ? titleCenterOffset +
      halfGlyph +
      Math.max(0, (titleFootprint?.width ?? bodyFontSize) - bodyFontSize) +
      (options.width < BREAKPOINT_COMPACT_MAX ? 0 : AXIS_TITLE_TRAILING_PAD)
    : 0;
  const rightReserve = Math.max(tickExtent, titleExtent);

  const optionsWithReserve: InternalCompileOptions = {
    ...options,
    rightAxisReserve: rightReserve,
    ...(rightHeader && isYAxisHeader(leaf0.encoding?.y) ? { axisHeaderWidthFraction: 0.45 } : {}),
  };
  const xField0 = leaf0.encoding?.x?.field;
  const xField1 = leaf1.encoding?.x?.field;

  const union = withUnionXDomain(leaf0, leaf1);
  const domainSources = { x: union.source };
  const options0 = { ...optionsWithReserve, onDiagnostic: diagnostics?.(0, 'both', domainSources) };
  const options1 = { ...optionsWithReserve, onDiagnostic: diagnostics?.(1, 'leaf', domainSources) };
  let leaf0WithUnionX = union.leaf0;
  let leaf1WithUnionX = union.leaf1;

  const aligned = alignYDomains(leaf0WithUnionX, leaf1WithUnionX);
  if (aligned) {
    leaf0WithUnionX = withYDomain(leaf0WithUnionX, aligned.domain0);
    leaf1WithUnionX = withYDomain(leaf1WithUnionX, aligned.domain1);
  }

  // Measure pass: each leaf compiled on its own resolves the plot, legend,
  // endpoint column and reserves the assembly sizes against. The primary
  // leaf's budget carries the figure's authored reserves.
  const primary0 = endpointIdentification(buildPrimarySpec([leaf0WithUnionX], layerSpec), 0);
  const measure0 = holdReports(options0);
  const leaf0Budget: LeafContext = {};
  let layout0 = compileChart(primary0, {
    ...options0,
    ...measure0.sinks,
    leafContext: leaf0Budget,
  });

  const primary1 = endpointIdentification(buildPrimarySpec([leaf1WithUnionX], layerSpec), 1);
  primary1.theme = leafTheme1;
  primary1.annotations = [];
  if (hasHeader && primary1.encoding?.y) {
    primary1.encoding = {
      ...primary1.encoding,
      y: { ...primary1.encoding.y, axis: { ...(primary1.encoding.y.axis || {}), orient: 'right' } },
    };
  }
  const measure1 = holdReports(options1);
  const leaf1Legend: LeafContext = {};
  let layout1 = compileChart(primary1, {
    ...options1,
    ...measure1.sinks,
    leafContext: leaf1Legend,
  });

  // Gather every eligible categorical entry before applying figure-level limits.
  // The source compiles retain each leaf's show/suppression policy; extraction
  // only removes truncation so an authored limit is applied once to the union.
  const eligible = [leaf0Budget.categoricalLegend, leaf1Legend.categoricalLegend].filter(
    (content): content is NonNullable<typeof content> => !!content,
  );
  const legendLabels = new Set<string>();
  const completeLegendEntries = eligible
    .flatMap((item) => item.entries)
    .filter((entry) => {
      if (legendLabels.has(entry.label)) return false;
      legendLabels.add(entry.label);
      return true;
    });
  const primaryOptions: InternalCompileOptions = eligible.length
    ? {
        ...options0,
        categoricalLegend: {
          entries: completeLegendEntries,
          config: eligible[0].config,
        },
      }
    : options0;
  if (eligible.length) {
    // Still the measure phase: the complete legend now participates in the
    // primary frame's rows, right gutter and chrome before shared geometry freezes.
    layout0 = compileChart(primary0, {
      ...primaryOptions,
      ...measure0.sinks,
      leafContext: leaf0Budget,
    });
  }

  // The secondary leaf draws its y labels on the right, so its x range takes
  // the primary's inline-label inset rather than one measured from its own ticks.
  const primaryInlineInset = leaf0Budget.plan?.inlineYLabelInset ?? 0;

  // Endpoint columns belong to the assembled figure. Both axes must use the
  // same plot rectangle, with the trailing column outside the right axis.
  const columns = [layout0.endpointLabels, layout1.endpointLabels].filter(
    (column): column is EndpointLabelsLayout => !!column,
  );
  let leadingColumnX: number | undefined;
  if (columns.length) {
    const pad = layout0.theme.spacing.padding;
    const leadingWidth = Math.max(0, ...columns.map((column) => column.leadingBounds?.width ?? 0));
    const leftAxisReserve = Math.max(
      0,
      layout0.area.x -
        pad -
        (layout0.endpointLabels?.leadingBounds
          ? layout0.endpointLabels.leadingBounds.width + layout0.theme.spacing.endpointColumnGap
          : 0),
    );
    const x = Math.max(
      layout0.area.x,
      layout1.area.x,
      leadingWidth
        ? pad + leadingWidth + layout0.theme.spacing.endpointColumnGap + leftAxisReserve
        : 0,
    );
    leadingColumnX = leadingWidth ? pad : undefined;
    const y = Math.max(layout0.area.y, layout1.area.y);
    const endpointWidth = Math.max(...columns.map((column) => column.bounds.width));
    const rightLegends = [...layout0.legends, ...layout1.legends].filter(isRightLegend);
    const legendReserve = rightLegends.length
      ? Math.max(...rightLegends.map((legend) => legend.bounds.width)) + 8
      : 0;
    const referenceReserve = leaf0Budget.budget?.reference ?? NO_REFERENCE_RESERVE;
    const right =
      options.width -
      pad -
      rightReserve -
      layout0.theme.spacing.endpointColumnGap -
      endpointWidth -
      legendReserve -
      referenceReserve.right;
    // With the note band outside the budget the primary plot keeps its
    // height; inside it, both axes share the shorter plot.
    const bottom = outsideBudget(resolveChromeLayout(primary0, options), 'notes')
      ? layout0.area.y + layout0.area.height
      : Math.min(layout0.area.y + layout0.area.height, layout1.area.y + layout1.area.height);
    // Frozen pass: both leaves draw into the shared plot with the primary's
    // note band. Under a reserve (subtract, stableNoteBand) that band already
    // covers every source. Otherwise a narrower plot can fold more labels and
    // layout0 grows late by them; the figure takes layout0's chrome and
    // dimensions, so it stays consistent without another pass.
    const frozenBudget = {
      chartArea: { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) },
      noteReserve: noteReserve(layout0),
    };
    layout0 = compileChart(primary0, { ...primaryOptions, frozenBudget });
    layout1 = compileChart(primary1, {
      ...options1,
      frozenBudget: { ...frozenBudget, inlineYLabelInset: primaryInlineInset },
    });
    // The compiler places right legends next to the plot. In this assembly
    // the right axis and endpoint column occupy that space first.
    const legendShift = rightReserve + layout0.theme.spacing.endpointColumnGap + endpointWidth;
    // Each leaf already places its legend after its own endpoint column. The
    // assembled figure adds the right axis and the widest merged column.
    const localColumnReserve = (layout: ChartLayout) =>
      layout.endpointLabels?.entries.length
        ? layout0.theme.spacing.endpointColumnGap + layout.endpointLabels.bounds.width
        : 0;
    layout0 = moveRightLegends(layout0, legendShift - localColumnReserve(layout0));
    layout1 = moveRightLegends(layout1, legendShift - localColumnReserve(layout1));
  }

  // Without endpoint columns the secondary leaf still needs the primary's
  // stable note band. It owns no annotations, so an independent compile would
  // otherwise stretch its scale below the assembled plot.
  if (!columns.length && (hasHeader || eligible.length)) {
    const y = Math.max(layout0.area.y, layout1.area.y);
    const bottom = Math.min(
      layout0.area.y + layout0.area.height,
      layout1.area.y + layout1.area.height,
    );
    const frozenBudget = {
      chartArea: { ...layout0.area, y, height: Math.max(1, bottom - y) },
      noteReserve: noteReserve(layout0),
    };
    layout0 = compileChart(primary0, { ...primaryOptions, frozenBudget });
    layout1 = compileChart(primary1, {
      ...options1,
      frozenBudget: { ...frozenBudget, inlineYLabelInset: primaryInlineInset },
    });
    layout0 = moveRightLegends(layout0, rightReserve);
    layout1 = moveRightLegends(layout1, rightReserve);
  } else if (!columns.length) {
    measure0.release();
    // The secondary leaf's own y-axis ticks size its plot differently; draw
    // it into the primary's plot so both leaves place x identically.
    layout1 = compileChart(primary1, {
      ...options1,
      frozenBudget: {
        chartArea: layout0.area,
        noteReserve: noteReserve(layout0),
        inlineYLabelInset: primaryInlineInset,
      },
    });
  }

  // Leaf 0's marks and axes take its merged theme. Its compile above used the
  // root theme for chrome, so redraw them in the same plot when the two differ.
  if (layerSpec.theme && leaf0.theme) {
    const leafView = compileChart(
      { ...primary0, theme: mergeThemeConfig(layerSpec.theme, leaf0.theme) },
      {
        ...primaryOptions,
        // The root-theme compile already reported this leaf's warnings.
        ...holdReports(options).sinks,
        frozenBudget: { chartArea: layout0.area, noteReserve: noteReserve(layout0) },
      },
    );
    layout0 = {
      ...layout0,
      marks: leafView.marks,
      axes: leafView.axes,
      tooltipDescriptors: leafView.tooltipDescriptors,
      ...(layout0.endpointLabels ? { endpointLabels: leafView.endpointLabels } : {}),
    };
  }

  const y2Axis = layout1.axes.y
    ? {
        ...layout1.axes.y,
        orient: 'right' as const,
        gridlines: [],
        start: {
          x: layout0.area.x + layout0.area.width,
          y: layout0.area.y,
        },
        end: {
          x: layout0.area.x + layout0.area.width,
          y: layout0.area.y + layout0.area.height,
        },
        ...(layout1.axes.y.label
          ? {
              titlePosition: rightHeader
                ? layout1.axes.y.titlePosition
                : {
                    x:
                      layout0.area.x +
                      layout0.area.width +
                      axisTitleOffset(rawTickWidth, bodyFontSize, layout0.dimensions.width) +
                      Math.max(0, (titleFootprint?.width ?? bodyFontSize) - bodyFontSize) / 2,
                    y: yAxisConfig?.titleAnchor
                      ? (layout1.axes.y.titlePosition?.y ??
                        layout0.area.y + layout0.area.height / 2)
                      : layout0.area.y + layout0.area.height / 2,
                    angle: yAxisConfig?.titleAngle ?? 90,
                  },
            }
          : {}),
      }
    : undefined;

  const layer0HasBars = layout0.marks.some((m) => m.type === 'rect');
  const layer1HasBars = layout1.marks.some((m) => m.type === 'rect');

  const bandCenterByCategory = new Map<string, number>();
  if (layer0HasBars && layout0.axes.x?.ticks) {
    for (const tick of layout0.axes.x.ticks) {
      bandCenterByCategory.set(String(tick.label), tick.position);
    }
  } else if (layer1HasBars && layout1.axes.x?.ticks) {
    for (const tick of layout1.axes.x.ticks) {
      bandCenterByCategory.set(String(tick.label), tick.position);
    }
  }

  const remapMarkX = (xField: string | undefined, mark: Mark): Mark => {
    if (!xField || bandCenterByCategory.size === 0) return mark;
    if (mark.type === 'line') {
      const newPoints = mark.points.map((p, i) => {
        const bx = bandCenterByCategory.get(String(mark.data[i]?.[xField] ?? ''));
        return bx !== undefined ? { ...p, x: bx } : p;
      });
      const newDataPoints = mark.dataPoints?.map((dp, i) => {
        const bx = bandCenterByCategory.get(String(mark.data[i]?.[xField] ?? ''));
        return bx !== undefined ? { ...dp, x: bx } : dp;
      });
      const newPath =
        d3line<{ x: number; y: number }>()
          .x((p) => p.x)
          .y((p) => p.y)
          .curve(curveMonotoneX)(newPoints) ?? undefined;
      return { ...mark, points: newPoints, dataPoints: newDataPoints, path: newPath };
    }
    if (mark.type === 'area') {
      const newTopPoints = mark.topPoints.map((p, i) => {
        const bx = bandCenterByCategory.get(String(mark.data[i]?.[xField] ?? ''));
        return bx !== undefined ? { ...p, x: bx } : p;
      });
      const newBottomPoints = mark.bottomPoints.map((p, i) => {
        const bx = bandCenterByCategory.get(String(mark.data[i]?.[xField] ?? ''));
        return bx !== undefined ? { ...p, x: bx } : p;
      });
      const newDataPoints = mark.dataPoints?.map((dp, i) => {
        const bx = bandCenterByCategory.get(String(mark.data[i]?.[xField] ?? ''));
        return bx !== undefined ? { ...dp, x: bx } : dp;
      });
      const areaGen = d3area<{ x: number; yTop: number; yBottom: number }>()
        .x((p) => p.x)
        .y0((p) => p.yBottom)
        .y1((p) => p.yTop)
        .curve(curveMonotoneX);
      const topLineGen = d3line<{ x: number; yTop: number }>()
        .x((p) => p.x)
        .y((p) => p.yTop)
        .curve(curveMonotoneX);
      const combined = newTopPoints.map((tp, i) => ({
        x: tp.x,
        yTop: tp.y,
        yBottom: newBottomPoints[i]?.y ?? tp.y,
      }));
      const newPath = areaGen(combined) ?? '';
      const newTopPath = topLineGen(combined) ?? '';
      return {
        ...mark,
        topPoints: newTopPoints,
        bottomPoints: newBottomPoints,
        dataPoints: newDataPoints,
        path: newPath,
        topPath: newTopPath,
      };
    }
    if (mark.type === 'point') {
      const bx = bandCenterByCategory.get(String(mark.data[xField] ?? ''));
      return bx !== undefined ? { ...mark, cx: bx } : mark;
    }
    return mark;
  };

  const adjustedMarks0 =
    bandCenterByCategory.size > 0 && !layer0HasBars
      ? layout0.marks.map((m) => remapMarkX(xField0, m))
      : layout0.marks;

  const taggedMarks1 = layout1.marks.map((mark) => {
    const tagged = { ...mark, yScale: 'y2' as const };
    if (bandCenterByCategory.size > 0 && !layer1HasBars) {
      return remapMarkX(xField1, tagged) as typeof tagged;
    }
    return tagged;
  });

  const endpointColumns = [layout0, layout1].flatMap((layout, index) => {
    const column = layout.endpointLabels;
    if (!column) return [];
    const sourceMarks = index === 0 ? adjustedMarks0 : taggedMarks1;
    // Band-centering changes the data-point x after compilation. Move endpoint
    // markers with the remapped line instead of leaving them between categories.
    const remap = (entry: EndpointLabelEntry, leading = false) => {
      const line = sourceMarks.find(
        (mark) => mark.type === 'line' && mark.seriesKey === entry.seriesKey,
      );
      if (!entry.marker || line?.type !== 'line') return entry;
      const points = line.dataPoints?.length ? line.dataPoints : line.points;
      const point = leading ? points[0] : points.at(-1);
      if (!point) return entry;
      return {
        ...entry,
        marker: {
          ...entry.marker,
          dataX: point.x,
          x: point.x,
        },
      };
    };
    const endpointConfig = (index === 0 ? primary0 : primary1).endpointLabels;
    const bandSeries = new Set(
      typeof endpointConfig === 'object' && endpointConfig.anchor === 'band'
        ? sourceMarks.flatMap((mark) =>
            mark.type === 'area' && mark.stacked && mark.seriesKey ? [mark.seriesKey] : [],
          )
        : [],
    );
    return [
      {
        ...column,
        leadersEnabled: typeof endpointConfig === 'object' && endpointConfig.showLeader === true,
        bandSeries,
        entries: column.entries.map((entry) => remap(entry)),
        leading: column.leading?.map((entry) => remap(entry, true)),
      },
    ];
  });
  const endpointLabels = mergeEndpointColumns(
    endpointColumns,
    layout0.area,
    rightReserve,
    leadingColumnX,
    layout0.theme.spacing.endpointColumnGap,
    layout0.theme.spacing.endpointEntryGap,
  );

  const z0 = leaf0.zIndex ?? 0;
  const z1 = leaf1.zIndex ?? 1;
  const marks: Mark[] = [];
  const mergedTooltips: ChartLayout['tooltipDescriptors'] = new Map();
  const layers = [
    { layout: layout0, leafIndex: 0, sourceMarks: adjustedMarks0, zIndex: z0 },
    { layout: layout1, leafIndex: 1, sourceMarks: taggedMarks1, zIndex: z1 },
  ].sort((a, b) => a.zIndex - b.zIndex);
  for (const layer of layers) {
    appendLayerMarks(layer.layout, layer.leafIndex, marks, mergedTooltips, layer.sourceMarks);
  }

  const mergedLegend = layout0.legend;

  return {
    ...layout0,
    ...(endpointLabels ? { endpointLabels } : {}),
    axes: {
      x: layout0.axes.x,
      y: layout0.axes.y,
      y2: y2Axis,
    },
    marks,
    legend: mergedLegend,
    // See the note in compileLayer: the renderer reads `legends`, so the merged
    // legend must replace the primary's entry there as well.
    legends: [mergedLegend, ...layout0.legends.slice(1)],
    tooltipDescriptors: mergedTooltips,
  };
}

function noteReserve(layout: ChartLayout): number {
  return (
    layout.chrome.noteBandHeight ??
    computeNoteBandHeight(
      annotationNoteLineCount(layout.chrome.footnotes ?? []) +
        (layout.chrome.seriesSummary?.reduce((count, entry) => count + entry.lines.length, 0) ?? 0),
      layout.theme,
    )
  );
}

function isRightLegend(legend: LegendLayout): boolean {
  return (
    (legend.position === 'right' || legend.position === 'bottom-right') && legend.bounds.width > 0
  );
}

function moveRightLegends(layout: ChartLayout, dx: number): ChartLayout {
  const move = (legend: LegendLayout): LegendLayout => {
    if (!isRightLegend(legend)) return legend;
    const shifted = { ...legend, bounds: { ...legend.bounds, x: legend.bounds.x + dx } };
    if ('entryPositions' in legend)
      return {
        ...shifted,
        entryPositions: legend.entryPositions?.map((position) => ({
          ...position,
          x: position.x + dx,
          labelX: position.labelX + dx,
        })),
      } as LegendLayout;
    if (legend.type === 'continuous')
      return {
        ...shifted,
        bar: { ...legend.bar, x: legend.bar.x + dx },
        bins: legend.bins.map((bin) => ({ ...bin, x: bin.x + dx })),
        ticks: legend.ticks.map((tick) => ({ ...tick, x: tick.x + dx })),
      } as LegendLayout;
    return shifted;
  };
  return { ...layout, legend: move(layout.legend), legends: layout.legends.map(move) };
}

/** Keep each axis's formatted entries, then resolve collisions in one column. */
function mergeEndpointColumns(
  columns: (EndpointLabelsLayout & { leadersEnabled: boolean; bandSeries: Set<string> })[],
  area: ChartLayout['area'],
  rightReserve: number,
  leadingColumnX: number | undefined,
  columnGap: number,
  entryGap: number,
): EndpointLabelsLayout | undefined {
  if (!columns.length) return undefined;
  const { leadersEnabled: _leadersEnabled, bandSeries: _bandSeries, ...first } = columns[0];
  const sweep = (
    entries: (EndpointLabelEntry & { leadersEnabled: boolean; bandLeader: boolean })[],
  ) => {
    const size = first.labelStyle.fontSize;
    const tops = placeEndpointEntries(
      entries.map((entry) => ({
        naturalTop: entry.dataY - size / 2,
        height:
          entry.labelLines.length * size * (first.labelStyle.lineHeight ?? 1.25) +
          (entry.value
            ? first.valueGap + first.valueStyle.fontSize * (first.valueStyle.lineHeight ?? 1.25)
            : 0) +
          (entry.date
            ? first.valueStyle.fontSize * (first.valueStyle.lineHeight ?? 1.25) + first.valueGap
            : 0) +
          entryGap,
        muted: entry.muted === true,
      })),
      area.y,
      area.y + area.height,
    );
    return entries.flatMap(({ leadersEnabled, bandLeader, ...entry }, index) => {
      const top = tops[index];
      if (top === null) return [];
      return [
        {
          ...entry,
          labelY: top,
          showLeader:
            bandLeader ||
            (leadersEnabled && Math.abs(top + size / 2 - entry.dataY) > ENDPOINT_LEADER_THRESHOLD),
        },
      ];
    });
  };
  const leadingColumns = columns.filter((column) => column.leadingBounds);
  const leadingWidth = Math.max(0, ...leadingColumns.map((column) => column.leadingBounds!.width));
  return {
    ...first,
    entries: sweep(
      columns.flatMap((column) =>
        column.entries.map((entry) => ({
          ...entry,
          leadersEnabled: column.leadersEnabled,
          bandLeader: column.bandSeries.has(entry.seriesKey),
        })),
      ),
    ),
    bounds: {
      x: area.x + area.width + rightReserve + columnGap,
      y: area.y,
      width: Math.max(...columns.map((column) => column.bounds.width)),
      height: area.height,
    },
    ...(leadingColumns.length
      ? {
          leading: sweep(
            leadingColumns.flatMap((column) =>
              (column.leading ?? []).map((entry) => ({
                ...entry,
                leadersEnabled: column.leadersEnabled,
                bandLeader: column.bandSeries.has(entry.seriesKey),
              })),
            ),
          ),
          leadingBounds: {
            x: leadingColumnX ?? area.x - columnGap - leadingWidth,
            y: area.y,
            width: leadingWidth,
            height: area.height,
          },
        }
      : {}),
  };
}

/** Merge an x-scale `domain` onto a leaf's x-encoding, preserving other scale config. */
function withXDomain(leaf: ChartSpec, domain: number[] | string[]): ChartSpec {
  if (!leaf.encoding?.x) return leaf;
  const scale = leaf.encoding.x.scale;
  const resolvedDomain =
    leaf.encoding.x.type === 'quantitative'
      ? applyDomainEnds([Number(domain[0]), Number(domain[1])], scale)
      : domain;
  return {
    ...leaf,
    encoding: {
      ...leaf.encoding,
      x: {
        ...leaf.encoding.x,
        scale: {
          ...leaf.encoding.x.scale,
          domainMin: undefined,
          domainMax: undefined,
          domain: resolvedDomain,
        },
      },
    },
  } as ChartSpec;
}

/**
 * Make both dual-axis layers render against ONE shared x-scale by pinning an
 * explicit union x-domain on each, rather than injecting placeholder data rows.
 *
 * Injecting rows (the old approach) put x-only rows with no y-field into each
 * leaf's data. In line/area compute those become null-y points, which are
 * treated as line breaks -- so two series with interleaved x-values drew as
 * disconnected segments. Pinning the domain achieves the shared axis without
 * ever touching the mark data.
 *
 * Kept separate from computeSharedDomains, which only unions *quantitative*
 * channels and folds zero in (correct for a magnitude y-axis, wrong for an x
 * position axis that must also cover temporal/ordinal and must not fold zero).
 *
 * An author-pinned `scale.domain` on a leaf's x wins for that leaf; the union
 * is still applied to the other leaf. Note that pinning a domain suppresses
 * d3's `.nice()`, so x-axis endpoints become the exact union min/max -- the
 * same behaviour the shared-scale path already has.
 */
function withUnionXDomain(
  leaf0: ChartSpec,
  leaf1: ChartSpec,
): { leaf0: ChartSpec; leaf1: ChartSpec; source?: number } {
  const xEnc0 = leaf0.encoding?.x;
  const xEnc1 = leaf1.encoding?.x;
  const xField0 = xEnc0?.field;
  const xField1 = xEnc1?.field;
  if (!xField0 || !xField1) return { leaf0, leaf1 };

  // The x-type guard upstream already ensures both encodings agree; take either.
  const xType = xEnc0?.type ?? xEnc1?.type;

  const pinned0 = xEnc0?.scale?.domain !== undefined;
  const pinned1 = xEnc1?.scale?.domain !== undefined;
  if (pinned0 && pinned1) return { leaf0, leaf1 };

  const values0 = leaf0.data.map((row) => row[xField0]);
  const values1 = leaf1.data.map((row) => row[xField1]);
  const allValues = [...values0, ...values1].filter((v) => v != null);
  if (allValues.length === 0) return { leaf0, leaf1 };

  let domain: number[] | string[] | undefined;
  let source: number | undefined;

  if (xType === 'temporal') {
    let minMs = Number.POSITIVE_INFINITY;
    let maxMs = Number.NEGATIVE_INFINITY;
    for (const v of allValues) {
      const ms = (v instanceof Date ? v : new Date(String(v))).getTime();
      if (Number.isNaN(ms)) continue;
      if (ms < minMs) minMs = ms;
      if (ms > maxMs) maxMs = ms;
    }
    if (minMs <= maxMs) {
      // A temporal bar leaf would pad its own domain by half an interval so
      // edge columns stay inside the plot; the pinned union must carry that pad.
      // Every candidate pads the raw union, not an earlier leaf's padded extent.
      const start = new Date(minMs);
      const end = new Date(maxMs);
      for (const leaf of [leaf0, leaf1]) {
        const mark = typeof leaf.mark === 'string' ? leaf.mark : leaf.mark.type;
        const channel = leaf.encoding?.x;
        if (mark !== 'bar' || channel?.type !== 'temporal' || channel.scale?.domain) continue;
        const interval = resolveTemporalInterval(
          channel,
          leaf.data,
          resolveTemporalScaleType(channel, leaf.data),
        );
        minMs = Math.min(minMs, +start - (+interval.offset(start) - +start) / 2);
        maxMs = Math.max(maxMs, +end + (+interval.offset(end) - +end) / 2);
      }
      domain = [new Date(minMs).toISOString(), new Date(maxMs).toISOString()];
    }
  } else if (xType === 'quantitative') {
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const v of allValues) {
      const n = finiteNumber(v);
      if (n === undefined) continue;
      if (n < min) min = n;
      if (n > max) max = n;
    }
    if (min <= max) {
      const scales = [xEnc0?.scale, xEnc1?.scale];
      const index = scales.findIndex(
        (scale) => scale?.domainMin !== undefined || scale?.domainMax !== undefined,
      );
      if (index >= 0) source = index;
      domain = applyDomainEnds([min, max], scales[index]);
    }
  } else {
    // Discrete x (nominal/ordinal): ordered union of category labels. leaf0's
    // categories in data order, then leaf1's not-yet-seen values appended. Pinned
    // to BOTH leaves so each band/point scale enumerates the full set -- the bar
    // remap in the caller reads band centres for every category from the axis ticks.
    const seen = new Set<string>();
    const categories: string[] = [];
    for (const v of allValues) {
      const s = String(v);
      if (!seen.has(s)) {
        seen.add(s);
        categories.push(s);
      }
    }
    if (categories.length > 0) domain = categories;
  }

  if (domain === undefined) return { leaf0, leaf1 };

  return {
    leaf0: pinned0 ? leaf0 : withXDomain(leaf0, domain),
    leaf1: pinned1 ? leaf1 : withXDomain(leaf1, domain),
    source,
  };
}

function alignYDomains(
  leaf0: ChartSpec,
  leaf1: ChartSpec,
): { domain0: [number, number]; domain1: [number, number] } | undefined {
  const yEnc0 = leaf0.encoding?.y;
  const yEnc1 = leaf1.encoding?.y;
  if (!yEnc0 || !yEnc1) return undefined;
  if (yEnc0.type !== 'quantitative' || yEnc1.type !== 'quantitative') return undefined;

  // Authored endpoints, like authored domains, take precedence over zero alignment.
  if (
    [yEnc0.scale, yEnc1.scale].some(
      (scale) => scale?.domain || scale?.domainMin !== undefined || scale?.domainMax !== undefined,
    )
  )
    return undefined;

  // Raw row extrema cannot represent a stack's accumulated/normalized domain.
  // Leave those domains to the existing per-leaf stack scale resolver instead
  // of pinning a smaller domain before the stack has been computed.
  const hasStackedY = (leaf: ChartSpec) => {
    if (!leaf.encoding?.color) return false;
    const mark = typeof leaf.mark === 'string' ? leaf.mark : leaf.mark.type;
    const stack = leaf.encoding.y?.stack;
    return (
      (mark === 'area' && stack !== null && stack !== false) ||
      (mark === 'bar' &&
        (stack === true || stack === 'zero' || stack === 'normalize' || stack === 'center'))
    );
  };
  if (hasStackedY(leaf0) || hasStackedY(leaf1)) return undefined;

  const includeZero0 = yEnc0.scale?.zero !== false;
  const includeZero1 = yEnc1.scale?.zero !== false;

  const vals0 = leaf0.data
    .map((row) => finiteNumber(row[yEnc0.field]))
    .filter((value): value is number => value !== undefined);
  const vals1 = leaf1.data
    .map((row) => finiteNumber(row[yEnc1.field]))
    .filter((value): value is number => value !== undefined);
  if (vals0.length === 0 || vals1.length === 0) return undefined;

  const niced = (vals: number[], includeZero: boolean): [number, number] => {
    let lo = Math.min(...vals);
    let hi = Math.max(...vals);
    if (includeZero) {
      lo = Math.min(0, lo);
      hi = Math.max(0, hi);
    }
    const s = scaleLinear().domain([lo, hi]);
    s.nice();
    const [dLo, dHi] = s.domain();
    return [dLo, dHi];
  };

  const [min0, max0] = niced(vals0, includeZero0);
  const [min1, max1] = niced(vals1, includeZero1);

  const span0 = max0 - min0;
  const span1 = max1 - min1;
  if (span0 === 0 || span1 === 0) return undefined;

  const zf0 = (0 - min0) / span0;
  const zf1 = (0 - min1) / span1;

  const zeroInDomain0 = zf0 >= -0.001 && zf0 <= 1.001;
  const zeroInDomain1 = zf1 >= -0.001 && zf1 <= 1.001;
  if (!zeroInDomain0 || !zeroInDomain1) return undefined;

  if (Math.abs(zf0 - zf1) < 0.001) {
    return { domain0: [min0, max0], domain1: [min1, max1] };
  }

  const targetZf = Math.max(zf0, zf1);

  const align = (dMin: number, dMax: number, currentZf: number): [number, number] => {
    if (Math.abs(currentZf - targetZf) < 0.001) return [dMin, dMax];

    if (targetZf > currentZf) {
      const newMin = -(targetZf / (1 - targetZf)) * dMax;
      return [newMin, dMax];
    }
    const newMax = (-dMin * (1 - targetZf)) / targetZf;
    return [dMin, newMax];
  };

  const domain0 = align(min0, max0, zf0);
  const domain1 = align(min1, max1, zf1);

  return { domain0, domain1 };
}

function withYDomain(leaf: ChartSpec, domain: [number, number]): ChartSpec {
  if (!leaf.encoding?.y) return leaf;
  return {
    ...leaf,
    encoding: {
      ...leaf.encoding,
      y: {
        ...leaf.encoding.y,
        scale: {
          ...leaf.encoding.y.scale,
          domain,
        },
      },
    },
  } as ChartSpec;
}

type SharedDomains = { x?: number[] | string[]; y?: number[] | string[]; sources: DomainSources };

/**
 * Union the quantitative x/y extents across every leaf.
 *
 * Only channels that every leaf encodes *quantitatively* are unioned — a leaf
 * mixing a nominal x with a quantitative one has no common numeric domain, and
 * an author-pinned domain is inherited by unpinned leaves of the same type.
 * Each explicitly authored domain remains exact, even if leaves disagree.
 */
function computeSharedDomains(leaves: ChartSpec[], options: InternalCompileOptions): SharedDomains {
  const shared: SharedDomains = { sources: {} };
  // Use the same transformed observations and domain rules as the leaf
  // compiles. Raw extents cannot represent stacked or normalized marks.
  const prepared = leaves.map((leaf) =>
    buildRenderSpec(prepareCheckedChart(leaf, { ...options, onWarn: () => {} }).chartSpec),
  );
  const domains = prepared.map((spec) =>
    computeScales(spec, { x: 0, y: 0, width: 1, height: 1 }, spec.data),
  );

  for (const channel of ['x', 'y'] as const) {
    const explicitIndex = leaves.findIndex((leaf) => leaf.encoding?.[channel]?.scale?.domain);
    const explicit = leaves[explicitIndex]?.encoding?.[channel];
    if (
      explicit?.scale?.domain &&
      prepared.every(
        (spec) => spec.encoding[channel]?.type === prepared[explicitIndex].encoding[channel]?.type,
      )
    ) {
      shared[channel] = explicit.scale.domain;
      shared.sources[channel] = explicitIndex;
      continue;
    }
    // A temporal bar leaf pads its domain by half an interval so edge columns
    // are whole; other leaves fit their raw extent. Share the union so every
    // leaf places the same date at the same x.
    if (
      domains.some((scales) => scales[channel]?.temporalInterval) &&
      prepared.every((spec) => spec.encoding[channel]?.type === 'temporal')
    ) {
      const times = domains
        .flatMap((scales) => (scales[channel]?.scale.domain() ?? []).map(Number))
        .filter(Number.isFinite);
      if (times.length)
        shared[channel] = [
          new Date(Math.min(...times)).toISOString(),
          new Date(Math.max(...times)).toISOString(),
        ];
      continue;
    }
    if (!prepared.every((spec) => spec.encoding[channel]?.type === 'quantitative')) continue;
    const values = domains
      .flatMap((scales) => (scales[channel]?.scale.domain() ?? []).map(Number))
      .filter(Number.isFinite);
    if (values.length) {
      const index = leaves.findIndex((leaf) => {
        const scale = leaf.encoding[channel]?.scale;
        return scale?.domainMin !== undefined || scale?.domainMax !== undefined;
      });
      const authored = leaves[index]?.encoding[channel]?.scale;
      shared[channel] = applyDomainEnds([Math.min(...values), Math.max(...values)], authored);
      if (index >= 0) shared.sources[channel] = index;
    }
  }
  return shared;
}

/** Share inferred numeric extents and authored domains without replacing authored values. */
function withSharedDomains(leaf: ChartSpec, shared: SharedDomains): ChartSpec {
  if (!shared.x && !shared.y) return leaf;

  const encoding = { ...(leaf.encoding as Record<string, unknown>) };

  for (const channel of ['x', 'y'] as const) {
    const domain = shared[channel];
    const ch = encoding[channel] as Record<string, unknown> | undefined;
    if (!domain || !ch || (ch.scale as { domain?: unknown } | undefined)?.domain) continue;
    const authored = leaf.encoding[channel];
    const resolvedDomain =
      authored?.type === 'quantitative'
        ? applyDomainEnds([Number(domain[0]), Number(domain[1])], authored.scale)
        : domain;
    encoding[channel] = {
      ...ch,
      scale: {
        ...((ch.scale as object) ?? {}),
        domainMin: undefined,
        domainMax: undefined,
        domain: resolvedDomain,
      },
    };
  }

  // ChartSpec is a union discriminated on `mark`, and spreading widens the
  // encoding past whichever member `leaf` is, so re-assert the original type.
  return { ...leaf, encoding } as unknown as ChartSpec;
}

/**
 * Root (chrome, axes, legend) theme of a layer, shared by layer compilation and
 * host text measurement. Like every other root property, the layer's value wins
 * whole and the first leaf's is the fallback. Leaf marks are themed separately:
 * each leaf's theme deep-merges over the layer theme for its own marks.
 */
export function resolveLayerTheme(layerSpec: LayerSpec, primary?: ChartSpec) {
  if (layerSpec.theme || primary) return layerSpec.theme ?? primary?.theme;
  // Mounts measure text before validation. Follow only the first branch, without
  // expanding transforms or traversing a cycle in a draft the compiler will reject.
  const seen = new Set<LayerSpec>();
  let node: ChartSpec | LayerSpec | undefined = layerSpec;
  while (node && typeof node === 'object' && 'layer' in node) {
    if (seen.has(node)) return undefined;
    seen.add(node);
    node = node.layer?.[0];
  }
  return node?.theme;
}

export function buildPrimarySpec(leaves: ChartSpec[], layerSpec: LayerSpec): ChartSpec {
  const allData = leaves.flatMap((leaf) => leaf.data);

  const primary = {
    ...leaves[0],
    data: allData,
    chrome: layerSpec.chrome ?? leaves[0].chrome,
    chromeLayout: layerSpec.chromeLayout ?? leaves[0].chromeLayout,
    display: layerSpec.display ?? leaves[0].display,
    a11y: layerSpec.a11y ?? leaves[0].a11y,
    frame: layerSpec.frame ?? leaves[0].frame,
    animation: layerSpec.animation ?? leaves[0].animation,
    // Annotations come from the parent LayerSpec when present, otherwise
    // the first flattened leaf's. Later leaves' annotations are silently
    // dropped. The dual-axis path (compileLayerIndependent) explicitly
    // clears the secondary axis spec's annotations.
    annotations: layerSpec.annotations ?? leaves[0].annotations,
    labels: layerSpec.labels ?? leaves[0].labels,
    legend: layerSpec.legend ?? leaves[0].legend,
    responsive: layerSpec.responsive ?? leaves[0].responsive,
    theme: resolveLayerTheme(layerSpec, leaves[0]),
    locale: layerSpec.locale ?? leaves[0].locale,
    watermark: layerSpec.watermark ?? leaves[0].watermark,
    hiddenSeries: layerSpec.hiddenSeries ?? leaves[0].hiddenSeries,
    endpointLabels: layerSpec.endpointLabels ?? leaves[0].endpointLabels,
  };

  return primary;
}
