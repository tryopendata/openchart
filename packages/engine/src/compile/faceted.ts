/**
 * Faceted (small-multiples) compilation. The figure-level plan, budget and
 * grid are solved once per container height; each panel then compiles as a
 * regular single chart (scales, axes, marks, annotations) inside its cell.
 */

import type {
  AnnotationFootnote,
  ChartLayout,
  CompileOptions,
  Encoding,
  EncodingChannel,
  FacetChannel,
  FacetPanelLayout,
  Mark,
  ResolvedAnimation,
  ResolvedTheme,
} from '@opendata-ai/openchart-core';
import { isAxislessMark } from '@opendata-ai/openchart-core';
import { hasExplicitColor } from '@opendata-ai/openchart-core/internal';
import { computeAnnotations } from '../annotations/compute';
import { annotationMarkContext } from '../annotations/mark-context';
import { annotationNoteLineCount, wrapAnnotationNotes } from '../annotations/notes';
import { laneCandidate, type ReferenceLanes } from '../annotations/reference-layout';
import { thinAnnotations } from '../annotations/thinning';
import { attachMarkMetadata } from '../charts/_shared/mark-metadata';
import {
  emitValueLabelDiagnostic,
  offsetValueLabelAxes,
  planBarLabels,
} from '../charts/bar/label-plan';
import { countOverlapFillSeries } from '../charts/line/area';
import {
  assignAnimationIndices,
  computeMarkObstacles,
  resolveRendererKey,
} from '../charts/post-process';
import { requireChartRenderer } from '../charts/registry';
import { groupByField } from '../charts/utils';
import { collectContrastWarnings } from '../compiler/a11y-warnings';
import { resolveMarkRenderMode } from '../compiler/mark-render-mode';
import type { NormalizedChartSpec } from '../compiler/types';
import { computeAxes } from '../layout/axes';
import { isYAxisHeader, measureYAxisHeader } from '../layout/axis-title-plan';
import {
  annotationMeasureFn,
  NO_REFERENCE_RESERVE,
  noteBandHeight,
  resolveNoteOverflow,
} from '../layout/budget';
import { computeDimensions } from '../layout/dimensions';
import { applyDomainEnds } from '../layout/domain-ends';
import { computeFacetGrid, MIN_PANEL_HEIGHT } from '../layout/facet';
import { computeGridlines } from '../layout/gridlines';
import { createMeasureFn, resolveLayoutPlan } from '../layout/plan';
import { computeScales } from '../layout/scales';
import { resolveChromeLayout } from '../layout/shared';
import { placeLegend, visibleLegends } from '../legend/compute';
import { placeSizeLegend } from '../legend/size';
import { computeTooltipDescriptors } from '../tooltips/compute';
import { scopeTooltipContent } from '../tooltips/metadata';
import { buildChartA11y } from './accessibility';
import { computeChartScales } from './chart-scales';
import { assembleFacetLayer, type FacetLeaf } from './facet-leaves';
import { applyFillPatterns } from './fill-patterns';
import { type HeightContext, isCompactContainer } from './height-context';
import { panelResolution } from './panel-resolution';
import type { PanelRanks } from './rank';
import type { FacetDirection } from './render-spec';
import { buildSizeScale, sizeScaleDefaultsFor } from './size-scale';
import { layoutWarnings } from './warnings';

/** Re-solves allowed while growing a short grid to its panel minimum. */
const MAX_GROWTH_PASSES = 3;

/**
 * Lay out the facet grid and draw each panel using its resolved scales.
 * @throws Error if the engine has no renderer for the selected panel key.
 */
export function compileFaceted(
  chartSpec: NormalizedChartSpec,
  renderSpec: NormalizedChartSpec,
  facetChannel: FacetChannel,
  facetDirection: FacetDirection,
  theme: ResolvedTheme,
  resolvedAnimation: ResolvedAnimation | undefined,
  crosshair: boolean,
  reportSeries: () => void,
  initial: HeightContext,
  growTo: ((height: number) => HeightContext) | undefined,
  diagnosticSink: CompileOptions['onDiagnostic'],
  panelRanks?: PanelRanks,
): ChartLayout {
  const measure = createMeasureFn(initial.options.measureText);
  const seriesWarnings: string[][] = [];

  // Strip facet from encoding before passing to per-panel pipeline (panels
  // don't know they're faceted -- they compile as regular single charts).
  // Faceted charts never render figure-level endpoint labels, so disable them
  // here to avoid reserving an unused right column in figure layout.
  const panelEncoding = { ...renderSpec.encoding };
  delete (panelEncoding as Record<string, unknown>).facet;
  const panelSpec: NormalizedChartSpec = {
    ...renderSpec,
    encoding: panelEncoding,
    endpointLabels: false,
  };
  // Only a shared mapping can have a figure key. Suppress it before the
  // layout plan reserves space, keeping the panels' own encodings intact.
  const resolveConfig = chartSpec.resolve;
  const sharedColor = resolveConfig?.scale?.color !== 'independent';
  const sharedSize = resolveConfig?.scale?.size !== 'independent';
  const guideEncoding = { ...panelEncoding };
  if (!sharedColor && guideEncoding.color && 'field' in guideEncoding.color)
    guideEncoding.color = { ...guideEncoding.color, legend: null };
  if (!sharedSize && guideEncoding.size && 'field' in guideEncoding.size)
    guideEncoding.size = { ...guideEncoding.size, legend: null };
  const panelChartSpec: NormalizedChartSpec = {
    ...chartSpec,
    encoding: guideEncoding,
    endpointLabels: false,
  };
  // Value lanes belong to each panel, never also to the outer figure frame.
  let figureSpec =
    renderSpec.markType === 'bar' || renderSpec.labels.placement
      ? {
          ...panelSpec,
          labels: { ...panelSpec.labels, placement: undefined, density: 'none' as const },
        }
      : panelSpec;
  const hasAxisHeader = isYAxisHeader(panelEncoding.y);
  if (hasAxisHeader && figureSpec.encoding.y?.axis) {
    figureSpec = {
      ...figureSpec,
      encoding: {
        ...figureSpec.encoding,
        y: { ...figureSpec.encoding.y, axis: { ...figureSpec.encoding.y.axis, title: '' } },
      },
    };
  }

  // Partition data by facet field
  const { facetLayer } = initial.options;
  const groups = groupByField(renderSpec.data, facetChannel.field);
  const facetValues = facetLayer ? [...facetLayer.keys] : Array.from(groups.keys());
  if (facetChannel.sort !== null) {
    const dir = facetChannel.sort === 'descending' ? -1 : 1;
    facetValues.sort((a, b) => dir * a.localeCompare(b));
  }
  const effectiveColumns =
    facetDirection === 'column'
      ? (facetChannel.columns ?? facetValues.length)
      : facetChannel.columns;

  const { x: xResolve, y: yResolve } = panelResolution(resolveConfig, facetDirection);

  // Figure-level plan, budget and grid for one container height. Chrome and
  // legend are measured against a representative single-panel spec over the
  // full dataset (no facet channel, so it compiles normally).
  const solve = (sizing: HeightContext) => {
    const { options, strategy, watermark } = sizing;
    const { reference } = sizing.reserves;
    // Panels have no x resolver. Only visible rules need per-panel reserves.
    const hasOutsideReferences =
      reference.right > 0 ||
      reference.labels.some(({ index }) => laneCandidate(chartSpec.annotations[index]) === 'rule');
    // Outside reference lanes are reserved per panel by the grid, not here.
    const reserves = { noteBand: sizing.noteReserve, reference: NO_REFERENCE_RESERVE };
    const plan = resolveLayoutPlan(
      panelChartSpec,
      figureSpec,
      options,
      theme,
      strategy,
      watermark,
      measure,
      reserves,
    );
    const legendStub = placeLegend(
      plan.legendContent,
      { x: 0, y: 0, width: options.width, height: options.height },
      options.width,
      theme,
      plan.xAxisExtent,
    );
    const dims = computeDimensions(
      panelChartSpec,
      options,
      legendStub,
      theme,
      strategy,
      watermark,
      plan,
      reserves,
    );
    // Compute facet grid geometry. The y-axis gutter needs no left reservation
    // here: chartArea's left margin already includes plan.leftGutter (applied by
    // the budget), so leftmost-panel tick labels render into that margin just
    // like the single-chart path. The x-axis extent is the bottom reservation
    // for the outer axes.
    const labelMeasurements = new Map<string, { width: number; height: number }>();
    const measureLabel: typeof options.measureText = options.measureText
      ? (...args) => {
          const key = JSON.stringify(args);
          const cached = labelMeasurements.get(key);
          if (cached) return cached;
          const measured = options.measureText!(...args);
          labelMeasurements.set(key, measured);
          return measured;
        }
      : undefined;
    const valueInsets =
      renderSpec.markType === 'bar' && renderSpec.labels.placement
        ? {
            measure: (width: number, height?: number) =>
              planBarLabels(panelSpec, theme, {
                availableWidth: width,
                availableHeight: height,
                measureText: measureLabel,
              }),
            innerAxisWidth: yResolve === 'independent' ? plan.leftGutter : 0,
          }
        : undefined;
    const grid = computeFacetGrid(
      facetValues,
      effectiveColumns,
      dims.chartArea,
      { left: 0, bottom: plan.xAxisExtent, innerRowAxes: xResolve === 'independent' },
      hasOutsideReferences
        ? {
            measure: sizing.reserves.referenceAt,
            innerAxisWidth: yResolve === 'independent' ? plan.leftGutter : 0,
          }
        : undefined,
      valueInsets,
      hasAxisHeader
        ? (width) => measureYAxisHeader(panelEncoding.y, theme, width, options.measureText)
        : undefined,
    );
    return { sizing, plan, dims, grid };
  };

  let solved = solve(initial);
  // Panels too short: grow the container to the grid's minimum and re-solve
  // the figure at that height (strategy, watermark, reserve, plan, budget).
  // A taller figure can cross a threshold (padding step, restored chrome,
  // admitted value-label bands) that takes back some of the growth, so keep
  // growing by the remaining shortfall, a bounded number of times.
  let heightGrowth = 0;
  for (
    let pass = 0;
    pass < MAX_GROWTH_PASSES &&
    growTo &&
    solved.grid.panels.length > 0 &&
    solved.grid.panels[0].area.height < MIN_PANEL_HEIGHT - 1e-6;
    pass++
  ) {
    const growth = solved.grid.minimumHeight - solved.dims.chartArea.height;
    if (growth <= 1e-6) break;
    heightGrowth += growth;
    solved = solve(growTo(initial.options.height + heightGrowth));
  }
  const { plan, dims, grid } = solved;
  const { options, strategy, watermark, noteReserve } = solved.sizing;
  const chartArea = dims.chartArea;
  emitValueLabelDiagnostic(grid.valueLabelPlan, options);

  // Same effectiveAxisGap threading as the regular (non-faceted) path.
  const finalLegend = placeLegend(
    plan.legendContent,
    chartArea,
    options.width,
    theme,
    plan.xAxisExtent,
    dims.effectiveAxisGap,
  );

  // A single chart fits its own shared domains here. A layer arrives with its leaves pinned.
  const singleLeaf = (): FacetLeaf => {
    // Compute shared scale domains from the full dataset (when shared)
    const fullScales = computeScales(panelSpec, chartArea, renderSpec.data, theme.locale);
    const overlapFillSeriesCount =
      renderSpec.markType === 'area' ? countOverlapFillSeries(panelSpec, fullScales) : undefined;
    const sharedXDomain =
      xResolve === 'shared' && fullScales.x
        ? panelEncoding.x?.type === 'quantitative'
          ? applyDomainEnds(
              [Number(fullScales.x.scale.domain()[0]), Number(fullScales.x.scale.domain()[1])],
              panelEncoding.x.scale,
            )
          : fullScales.x.scale.domain()
        : undefined;
    const sharedYDomain =
      yResolve === 'shared' && fullScales.y
        ? panelEncoding.y?.type === 'quantitative'
          ? applyDomainEnds(
              [Number(fullScales.y.scale.domain()[0]), Number(fullScales.y.scale.domain()[1])],
              panelEncoding.y.scale,
            )
          : fullScales.y.scale.domain()
        : undefined;

    // Size and color are shared unless resolved independent, as in Vega-Lite:
    // the same radius or color must mean the same value in every panel, and the
    // figure's one legend describes them all. Color shares the themed full-data
    // scale itself, which covers ordinal, sequential and binned scales alike;
    // size injects the full-data domain, which every size consumer honors.
    const sharedColorScale = sharedColor
      ? computeChartScales({ ...panelSpec, data: renderSpec.data }, chartArea, theme, chartSpec)
          .scales.color
      : undefined;
    const sizeDefaults = sizeScaleDefaultsFor(chartSpec.markType);
    const sizeChannel = panelEncoding.size as EncodingChannel | undefined;
    const sharedSizeDomain =
      sharedSize &&
      sizeDefaults &&
      sizeChannel &&
      'field' in sizeChannel &&
      !sizeChannel.scale?.domain
        ? buildSizeScale(sizeChannel, renderSpec.data, sizeDefaults)?.domain
        : undefined;

    const panelSpecFor = (key: string) => {
      const panelData = groups.get(key) ?? [];
      const panelSpecLocal = { ...panelSpec, data: panelData, overlapFillSeriesCount };

      // Inject shared domains via scale.domain on the encoding channels
      let panelEnc = { ...panelEncoding } as Record<string, unknown>;
      const ranks = panelRanks?.get(key);
      if (ranks)
        for (const [channel, sort] of Object.entries(ranks)) {
          panelEnc[channel] = { ...(panelEnc[channel] as object), sort };
        }
      if (sharedXDomain && panelEnc.x) {
        const xCh = panelEnc.x as Record<string, unknown>;
        panelEnc = {
          ...panelEnc,
          x: {
            ...xCh,
            scale: {
              ...((xCh.scale as object) ?? {}),
              domainMin: undefined,
              domainMax: undefined,
              domain: sharedXDomain,
            },
          },
        };
      }
      if (sharedYDomain && panelEnc.y) {
        const yCh = panelEnc.y as Record<string, unknown>;
        panelEnc = {
          ...panelEnc,
          y: {
            ...yCh,
            scale: {
              ...((yCh.scale as object) ?? {}),
              domainMin: undefined,
              domainMax: undefined,
              domain: sharedYDomain,
            },
          },
        };
      }
      if (sharedSizeDomain && sizeChannel) {
        panelEnc = {
          ...panelEnc,
          size: {
            ...sizeChannel,
            scale: { ...(sizeChannel.scale ?? {}), domain: sharedSizeDomain },
          },
        };
      }
      return {
        ...panelSpecLocal,
        encoding: panelEnc as unknown as typeof panelSpec.encoding,
      };
    };
    return {
      chartSpec: panelChartSpec,
      theme,
      options,
      colorScale: sharedColorScale,
      panelSpec: panelSpecFor,
    };
  };
  const leaves = facetLayer?.leaves ?? [singleLeaf()];

  const isRadial = isAxislessMark(chartSpec.markType);
  const panelLayouts: FacetPanelLayout[] = [];
  /** Marks by panel, then by authored leaf. */
  const drawnByPanel: Mark[][][] = [];
  const unplacedByPanel: Set<number>[] = [];
  // Footnotes pool across panels into one figure-level list (the renderer draws
  // a single list below the grid from `chrome.footnotes`), so the numbering is
  // continuous and each panel's markers index into it.
  const allFootnotes: AnnotationFootnote[] = [];
  const footnoteNumberBySpecIndex = new Map<number, number>();

  const referenceLanes: ReferenceLanes = {};
  for (const gridPanel of grid.panels) {
    // Compute each leaf's scales for this panel's area. The first leaf owns the axes.
    const drawn = leaves.map((leaf) => {
      const spec = leaf.panelSpec(gridPanel.key);
      const { scales } = computeChartScales(spec, gridPanel.area, leaf.theme, leaf.chartSpec);
      if (leaf.colorScale) scales.color = leaf.colorScale;
      // Dev-mode contrast diagnostics: panels share one palette resolution, so
      // checking the first panel covers the figure without repeating warnings.
      if (options.dev && panelLayouts.length === 0) {
        layoutWarnings(
          leaf.options,
          'contrast',
          '/theme',
          collectContrastWarnings(scales, leaf.chartSpec.markType, leaf.theme),
        );
      }
      return { leaf, spec, scales };
    });
    const { spec: panelSpecWithDomains, scales: panelScales } = drawn[0];

    const isLeftCol = gridPanel.col === 0;

    const panelAxes = isRadial
      ? { x: undefined, y: undefined }
      : computeAxes(panelScales, gridPanel.area, strategy, theme, options.measureText, {
          data: panelSpecWithDomains.data,
          axisTitleHeader: grid.axisTitleHeader,
          // The gutter and x extent were reserved at the plan's fitted sizes.
          xTickSize: plan.xTickSize,
          yTickSize: plan.yTickSize,
          encoding: panelSpecWithDomains.encoding as Encoding,
          markType: chartSpec.markType,
          // Tick positions are figure coordinates, so the label clamp's right
          // edge is the panel's right edge in figure coordinates too.
          totalWidth: gridPanel.area.x + gridPanel.area.width,
        });

    offsetValueLabelAxes(panelAxes, grid.valueLabelPlan);
    if (!isRadial) {
      computeGridlines(panelAxes, gridPanel.area);
    }

    // Strip y-axis tick labels from non-leftmost panels (gridlines stay).
    if (yResolve === 'shared' && !isLeftCol && panelAxes.y) {
      panelAxes.y = {
        ...panelAxes.y,
        ticks: [],
        label: undefined,
        domainLine: false,
        tickMarks: false,
        // Nothing is drawn past the panel edge any more.
        extent: 0,
      };
    }

    // Strip x-axis tick labels from panels the grid gave no axis band: with a
    // shared x, only the lowest panel in each column draws it (gridlines stay).
    if (!gridPanel.showsXAxis && panelAxes.x) {
      panelAxes.x = {
        ...panelAxes.x,
        ticks: [],
        label: undefined,
        domainLine: false,
        tickMarks: false,
        // Nothing is drawn past the panel edge any more.
        extent: 0,
      };
    }

    // Compute marks for this panel
    const leafMarks = drawn.map(({ leaf, spec, scales }, index) => {
      const encoding = spec.encoding as Encoding;
      const renderer = requireChartRenderer(
        resolveRendererKey(spec.markType, encoding, spec.markDef),
      );
      const marks = renderer(
        spec,
        scales,
        gridPanel.area,
        strategy,
        leaf.theme,
        gridPanel.area.width,
        grid.valueLabelPlan,
        options.measureText,
      );
      attachMarkMetadata(
        marks,
        encoding,
        spec.sourceMarkType ?? spec.markType,
        (seriesWarnings[index] ??= []),
        leaf.theme.locale,
      );
      return marks;
    });
    drawnByPanel.push(leafMarks);
    const panelMarks = leafMarks.flat();

    // Compute annotations for this panel
    const annotationMeasure = annotationMeasureFn(options.measureText);
    const panelUnplaced = new Set<number>();
    const annotationWarnings: string[] = [];
    unplacedByPanel.push(panelUnplaced);
    // Share the overflow warning, but each panel stacks its own gutter.
    referenceLanes.rightLabels = [];
    let panelAnnotations = computeAnnotations(panelSpecWithDomains, {
      onUnplaced: (i) => panelUnplaced.add(i),
      scales: panelScales,
      chartArea: gridPanel.area,
      referenceContainer: gridPanel.referenceContainer,
      referenceReserve: gridPanel.referenceReserve,
      referenceLanes,
      strategy,
      isDark: theme.isDark,
      obstacles: computeMarkObstacles(panelMarks, panelScales),
      svg: { width: dims.total.width, height: dims.total.height },
      measure: annotationMeasure,
      fontFamily: theme.fonts.family,
      colors: theme.colors,
      authoredColors: theme._authored?.colors,
      rangeFillAuthored: hasExplicitColor(theme, 'annotationRangeFill'),
      ...annotationMarkContext(chartSpec, panelMarks),
      padding: theme.spacing.padding,
      smallFontSize: theme.fonts.sizes.small,
      onWarn: (message) => annotationWarnings.push(message),
      autoThin: panelSpecWithDomains.autoThin,
      topBound: dims.chrome.topHeight > 0 ? dims.topPad + dims.chrome.topHeight : undefined,
    });
    layoutWarnings(options, 'annotation', '/annotations', annotationWarnings);

    // Auto-thinning, per panel. A panel is its own little chart: the box a label
    // must stay inside is the panel, not the figure. Thinning against the whole
    // SVG (what the single-chart path passes) would let a label from the left
    // column sprawl across its neighbour and still count as "fits".
    //
    // The spec's annotations resolve into *every* panel, so the same annotation
    // can demote in more than one. The footnote list is figure-level and its text
    // is per-spec-annotation, so number by spec index and reuse that number in
    // every panel that demoted it -- otherwise the list repeats itself once per
    // panel.
    if (
      chartSpec.autoThin &&
      (panelAnnotations.length > 1 || chartSpec.compactAnnotationLimit != null)
    ) {
      const thinned = thinAnnotations(
        panelAnnotations,
        chartSpec.annotations,
        annotationMeasure,
        gridPanel.area,
        gridPanel.area,
        isCompactContainer(options) ? chartSpec.compactAnnotationLimit : undefined,
      );
      panelAnnotations = thinned.annotations;
      // Every facet instance shares its source text ordinal and a single note.
      for (const note of thinned.footnotes) {
        if (note.specIndex === undefined || footnoteNumberBySpecIndex.has(note.specIndex)) continue;
        footnoteNumberBySpecIndex.set(note.specIndex, note.index);
        allFootnotes.push(note);
      }
      allFootnotes.sort((a, b) => a.index - b.index);
    }

    panelLayouts.push({
      key: gridPanel.key,
      area: gridPanel.area,
      marks: panelMarks,
      axes: { x: panelAxes.x, y: panelAxes.y },
      annotations: panelAnnotations,
      header: {
        text: gridPanel.key,
        x: facetDirection === 'row' ? gridPanel.area.x : gridPanel.headerPos.x,
        y: gridPanel.headerPos.y,
        fontSize: theme.fonts.sizes.body,
        fontWeight: theme.fonts.weights.medium,
        ...(facetDirection === 'row' ? { textAnchor: 'start' as const } : {}),
      },
    });
  }

  // As in a single chart, the bottom row's x axis hangs below the chart area,
  // so bottom chrome (source, notes, attribution) anchors below its measured
  // extent rather than at the area's edge.
  const bottomRowAxisExtent = Math.max(
    0,
    ...panelLayouts
      .filter((_, index) => grid.panels[index].row === grid.rows - 1)
      .map((panel) => panel.axes.x?.extent ?? 0),
  );
  dims.chrome.bottomAnchorY = chartArea.y + chartArea.height + bottomRowAxisExtent;

  // Facets share one note band. Outside the budget it holds the drawn notes,
  // added here; under a reserve this reconciles a measurement overflow. Either
  // way it happens once at figure level, never once per panel.
  const wrappedFootnotes = wrapAnnotationNotes(
    allFootnotes,
    dims.total.width,
    theme,
    options.measureText,
  );
  const resolvedNoteBand = Math.max(
    noteReserve,
    noteBandHeight(
      annotationNoteLineCount(wrappedFootnotes),
      0,
      theme,
      resolveChromeLayout(panelChartSpec, options) === 'subtract',
    ),
  );
  const noteOverflow = resolveNoteOverflow(
    dims,
    resolvedNoteBand - noteReserve,
    resolveChromeLayout(panelChartSpec, options),
    diagnosticSink,
  );

  const { marks: allMarks, tooltipDescriptors } = facetLayer
    ? assembleFacetLayer(facetLayer, panelLayouts, drawnByPanel, resolvedAnimation)
    : poolPanels(panelLayouts, panelChartSpec, theme, resolvedAnimation);

  // Rendering backend, resolved against the pooled panel marks. The canvas
  // layer cannot express a facet grid, so this always answers 'svg' and never
  // stamps the layout; it runs purely so the refusal is reported -- an explicit
  // renderer: 'canvas' gets told it was ignored, and a dense facet grid gets
  // told why it is painting every point as a DOM node.
  const renderModeWarnings = leaves.map((leaf, index) => {
    const warnings: string[] = [];
    resolveMarkRenderMode(
      {
        requested: options.renderer,
        markType: leaf.chartSpec.markType,
        pointCount: drawnByPanel
          .flatMap((panel) => panel[index])
          .reduce((n, m) => (m.type === 'point' ? n + 1 : n), 0),
        display: chartSpec.display,
        faceted: true,
        layered: options.layered ?? false,
      },
      warnings,
    );
    return warnings;
  });
  reportSeries();
  for (const [index, leaf] of leaves.entries()) {
    layoutWarnings(
      leaf.options,
      'description',
      '/encoding/description',
      seriesWarnings[index] ?? [],
    );
    layoutWarnings(leaf.options, 'renderer', '/options/renderer', renderModeWarnings[index]);
  }

  // Figure-level axes are null (axes live in panels)
  // Figure-level marks are the union of all panel marks (for tooltip/keyboard nav)
  return {
    area: chartArea,
    chrome: {
      ...dims.chrome,
      ...(noteOverflow > 0 ? { grownHeight: (dims.chrome.grownHeight ?? 0) + noteOverflow } : {}),
      // Grid growth is engine-owned figure growth too.
      ...(heightGrowth > 0 && dims.chrome.grownHeight !== undefined
        ? { grownHeight: dims.chrome.grownHeight + Math.max(0, noteOverflow) + heightGrowth }
        : {}),
      noteBandHeight: resolvedNoteBand,
      ...(allFootnotes.length > 0 ? { footnotes: wrappedFootnotes } : {}),
    },
    metrics: dims.metrics,
    ...(dims.seriesSearch ? { seriesSearch: dims.seriesSearch } : {}),
    axes: { x: undefined, y: undefined },
    marks: allMarks,
    annotations: [],
    unplacedAnnotations: [...(unplacedByPanel[0] ?? [])].filter((i) =>
      unplacedByPanel.every((panel) => panel.has(i)),
    ),
    legend: finalLegend,
    legends: visibleLegends(
      finalLegend,
      plan.sizeLegendContent &&
        placeSizeLegend(plan.sizeLegendContent, chartArea, theme, finalLegend),
    ),
    tooltipDescriptors,
    // A11y: an author description is used verbatim (the author already
    // describes the whole figure); generated text mentions the faceting.
    a11y: buildChartA11y(
      chartSpec,
      allMarks,
      {
        panelCount: facetValues.length,
        field: facetChannel.field,
      },
      theme.locale,
    ),
    theme,
    dimensions: { width: dims.total.width, height: dims.total.height },
    animation: resolvedAnimation,
    watermark,
    display: chartSpec.display,
    crosshair,
    measureText: options.measureText,
    facet: {
      panels: panelLayouts,
      facetField: facetChannel.field,
      columns: grid.columns,
      sharedScales: yResolve === 'shared' && xResolve === 'shared',
      direction: facetDirection,
    },
  };
}

/** Tooltips, fill patterns and entrance order of a single chart, resolved across its panels. */
function poolPanels(
  panelLayouts: FacetPanelLayout[],
  chartSpec: NormalizedChartSpec,
  theme: ResolvedTheme,
  resolvedAnimation: ResolvedAnimation | undefined,
): Pick<ChartLayout, 'marks' | 'tooltipDescriptors'> {
  // Compute tooltip descriptors from all marks across panels
  const allMarks = panelLayouts.flatMap((panel) => panel.marks);
  const tooltipDescriptors = computeTooltipDescriptors(chartSpec, allMarks, theme.locale);
  for (const panel of panelLayouts)
    for (const mark of panel.marks)
      if (mark.type === 'line' || mark.type === 'area')
        for (const point of mark.dataPoints ?? [])
          if (point.tooltip)
            point.tooltip = scopeTooltipContent(point.tooltip, { panel: `facet:${panel.key}` });

  const panelByMark = new Map(
    panelLayouts.flatMap((panel) => panel.marks.map((mark) => [mark, panel.key] as const)),
  );
  allMarks.forEach((mark, index) => {
    const key = `${mark.type}-${index}`;
    const content = tooltipDescriptors.get(key);
    const panel = panelByMark.get(mark);
    if (content && panel !== undefined)
      tooltipDescriptors.set(key, scopeTooltipContent(content, { panel: `facet:${panel}` }));
  });

  // Opt-in per-series fill patterns across all panels at once so a series
  // gets the same pattern in every panel.
  applyFillPatterns(allMarks, chartSpec.markDef, theme);

  // Assign animation indices across all panels
  assignAnimationIndices(allMarks, resolvedAnimation);
  return { marks: allMarks, tooltipDescriptors };
}
