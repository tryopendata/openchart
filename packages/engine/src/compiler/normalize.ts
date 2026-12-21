import { SOURCE_MARK_TYPE, type SourceMarkSpec } from '../compile/source-mark';
import { advise, chartWarnings, type WarningTarget } from '../compile/warnings';
import type { NormalizedMarkDef } from './types';
/**
 * Spec normalization: fill in defaults and infer types.
 *
 * Takes a validated VizSpec and produces a NormalizedSpec where:
 * - All optional fields have sensible defaults
 * - Chrome strings are converted to ChromeText objects
 * - Encoding types are inferred from data if not specified
 * - Annotations have default styles
 */

import type {
  Annotation,
  BarListSpec,
  ChartSpec,
  Chrome,
  ChromeText,
  DataRow,
  Encoding,
  EncodingChannel,
  GeoMapSpec,
  GraphLayoutConfig,
  GraphSpec,
  LabelSpec,
  LayerSpec,
  SankeySpec,
  TableSpec,
  TileMapSpec,
  VizSpec,
} from '@opendata-ai/openchart-core';
import {
  isBarListSpec,
  isChartSpec,
  isGeoMapSpec,
  isGraphSpec,
  isLayerSpec,
  isRaceSpec,
  isSankeySpec,
  isTableSpec,
  isTileMapSpec,
  resolveMarkDef,
  resolveMarkType,
} from '@opendata-ai/openchart-core';
import type { NormalizedBarListSpec } from '../barlist/types';
import type { NormalizedGeoMapSpec } from '../geo/types';
import { normalizeRaceSpec } from '../race/normalize';
import type { NormalizedSankeySpec } from '../sankey/types';
import { STATE_CODE_SET } from '../tilemap/layout';
import type { NormalizedTileMapSpec } from '../tilemap/types';
import { transformedColumns } from '../transforms/columns';
import { inheritLayer, type LayerScope, LEAF_ORIGIN, type LeafOrigin } from './layer-scope';
import { isAreaOrderMark } from './removed-spec-fields';
import type {
  NormalizedChartSpec,
  NormalizedChrome,
  NormalizedGraphSpec,
  NormalizedSpec,
  NormalizedTableSpec,
} from './types';
import { resolveChannelTypes } from './validation/position-types';

// ---------------------------------------------------------------------------
// Chrome normalization
// ---------------------------------------------------------------------------

/** Convert a string | ChromeText | undefined to ChromeText | undefined. */
function normalizeChromeField(value: string | ChromeText | undefined): ChromeText | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'string') return { text: value };
  return value;
}

/** Normalize all chrome fields from strings to ChromeText objects. */
function normalizeChrome(chrome: Chrome | undefined): NormalizedChrome {
  if (!chrome) return {};
  return {
    ...(chrome.logo === undefined ? {} : { logo: chrome.logo }),
    eyebrow: normalizeChromeField(chrome.eyebrow),
    title: normalizeChromeField(chrome.title),
    subtitle: normalizeChromeField(chrome.subtitle),
    source: normalizeChromeField(chrome.source),
    byline: normalizeChromeField(chrome.byline),
    footer: normalizeChromeField(chrome.footer),
    brand: normalizeChromeField(chrome.brand),
  };
}

// ---------------------------------------------------------------------------
// Type inference
// ---------------------------------------------------------------------------

/** Infer types for encoding channels that don't have one specified. */
function inferEncodingTypes(spec: ChartSpec, warnings: WarningTarget): Encoding {
  const columns = transformedColumns(spec.data, spec.transform ?? []);
  const result = resolveChannelTypes(
    spec.encoding as Record<string, unknown>,
    columns,
    resolveMarkType(spec.mark),
  );
  function reportType(
    channel: string,
    authored: EncodingChannel,
    resolved: Record<string, unknown>,
    index?: number,
  ) {
    if (typeof resolved.field !== 'string') return;
    const path = index === undefined ? channel : `${channel}/${index}`;
    if (!authored.type && resolved.type) {
      const name = index === undefined ? channel : `${channel}[${index}]`;
      advise(
        warnings,
        'inferred-type',
        `/encoding/${path}/field`,
        `Inferred encoding.${name}.type as "${resolved.type}" from data values for field "${resolved.field}"`,
      );
    } else if (authored.type === 'nominal') {
      const actual = columns.get(resolved.field)?.type;
      if (actual === 'temporal' || actual === 'quantitative')
        advise(
          warnings,
          'nominal-type',
          `/encoding/${path}/type`,
          `Field "${resolved.field}" looks ${actual} but was declared as nominal`,
        );
    }
  }
  const channels = spec.encoding as Record<string, EncodingChannel | EncodingChannel[]>;
  for (const [channel, resolved] of Object.entries(result)) {
    // Arc, waffle and parliament sugar mirrors theta into y for layout.
    if (!resolved || (channel === 'y' && result.theta)) continue;
    const authored = channels[channel];
    if (!Array.isArray(authored)) reportType(channel, authored, resolved);
    else if (channel === 'tooltip' && Array.isArray(resolved)) {
      for (const [index, entry] of resolved.entries())
        reportType(channel, authored[index], entry, index);
    }
  }
  return result as Encoding;
}

// ---------------------------------------------------------------------------
// Annotation normalization
// ---------------------------------------------------------------------------

/** Apply default styles to annotations that don't have them. */
export function normalizeAnnotations(
  annotations: Annotation[] | undefined,
  warnings: WarningTarget,
  path = '/annotations',
): Annotation[] {
  if (!annotations || annotations.length === 0) return [];

  // Retired aliases are rejected before normalization; migration accepts v8 input.
  return annotations.map((ann, index) => {
    switch (ann.type) {
      case 'text':
        if (
          ann.connector !== null &&
          typeof ann.connector === 'object' &&
          ann.connector.type !== 'curve' &&
          ann.connector.bend !== undefined
        ) {
          advise(
            warnings,
            'ignored-bend',
            `${path}/${index}/connector/bend`,
            'Annotation connector.bend is ignored unless connector.type is curve.',
          );
        }
        // The annotation layer owns typography so authored values remain
        // distinguishable from theme/default choices.
        return {
          ...ann,
        };
      // Omitted ink resolves through theme tokens; authored ink stays intact.
      case 'range':
        return {
          ...ann,
          opacity: ann.opacity ?? 0.1,
        };
      case 'refline':
        return {
          ...ann,
          labelPlacement:
            ann.labelPlacement ?? (ann.labelAnchor === undefined ? 'auto' : undefined),
          style: ann.style ?? 'dashed',
          strokeWidth: ann.strokeWidth ?? 1,
        };
      default:
        return ann;
    }
  });
}

// ---------------------------------------------------------------------------
// Label normalization
// ---------------------------------------------------------------------------

function normalizeLabels(labels?: LabelSpec): NormalizedChartSpec['labels'] {
  if (labels === false) return { density: 'none', format: '', prefix: '' };
  if (labels === true || labels === undefined) return { density: 'auto', format: '', prefix: '' };
  return {
    density: labels.density ?? 'auto',
    highlightedOnly: labels.highlightedOnly,
    format: labels.format ?? '',
    prefix: labels.prefix ?? '',
    suffix: labels.suffix,
    content: labels.content,
    color: labels.color,
    fontSize: labels.fontSize,
    ...(labels.placement ? { placement: labels.placement } : {}),
  };
}

// ---------------------------------------------------------------------------
// Highlight normalization
// ---------------------------------------------------------------------------

/**
 * Normalize `encoding.color.highlight` to a flat string array.
 * Warns when highlight values don't appear in the data.
 */
function normalizeHighlight(
  encoding: Encoding,
  data: DataRow[],
  warnings: WarningTarget,
): string[] {
  const color = encoding.color;
  if (!color || !('field' in color)) return [];
  const raw = (color as { highlight?: string | string[] }).highlight;
  if (raw == null) return [];
  const highlight = Array.isArray(raw) ? raw : [raw];

  // Warn on unknown values
  if (highlight.length > 0 && data.length > 0) {
    const colorField = color.field;
    const knownValues = new Set<string>();
    for (const row of data) knownValues.add(String(row[colorField]));
    for (const [index, v] of highlight.entries()) {
      if (!knownValues.has(v)) {
        advise(
          warnings,
          'unknown-highlight',
          Array.isArray(raw) ? `/encoding/color/highlight/${index}` : '/encoding/color/highlight',
          `[openchart] encoding.color.highlight value "${v}" does not match any value in the "${colorField}" data column`,
        );
      }
    }
  }

  return highlight;
}

// ---------------------------------------------------------------------------
// Series search normalization
// ---------------------------------------------------------------------------

/**
 * Normalize `seriesSearch` to a config object, or undefined when disabled.
 * Search needs a categorical color encoding to enumerate series values;
 * warns and disables when there isn't one.
 */
function normalizeSeriesSearch(
  spec: ChartSpec,
  encoding: Encoding,
  warnings: WarningTarget,
): import('@opendata-ai/openchart-core').SeriesSearchConfig | undefined {
  if (!spec.seriesSearch) return undefined;
  const color = encoding.color;
  const hasCategoricalColor =
    !!color &&
    !('condition' in color) &&
    'field' in color &&
    !!color.field &&
    color.type !== 'quantitative';
  if (!hasCategoricalColor) {
    advise(
      warnings,
      'ignored-search',
      '/seriesSearch',
      '[openchart] seriesSearch requires a categorical color encoding (encoding.color.field with a nominal/ordinal type); ignoring seriesSearch.',
    );
    return undefined;
  }
  return typeof spec.seriesSearch === 'object' ? { ...spec.seriesSearch } : {};
}

// ---------------------------------------------------------------------------
// You draw it normalization
// ---------------------------------------------------------------------------

/**
 * Normalize `youDrawIt` to a config object with defaults filled in, or
 * undefined when disabled. Mark type, single-series, and `from` presence are
 * enforced by validateSpec before normalize runs; this only fills defaults.
 */
function normalizeYouDrawIt(
  spec: ChartSpec,
): import('@opendata-ai/openchart-core').YouDrawItConfig | undefined {
  if (!spec.youDrawIt) return undefined;
  return {
    prompt: 'Draw your guess',
    revealLabel: 'Show me',
    resetLabel: 'Clear',
    ...spec.youDrawIt,
  };
}

// ---------------------------------------------------------------------------
// Spec-level normalization
// ---------------------------------------------------------------------------

/**
 * Beeswarm point budget. Past this count the dodge layout still resolves
 * every collision, but the swarm piles into a solid band that reads no
 * better than an overplotted strip, and layout cost keeps growing.
 */
const BEESWARM_POINT_BUDGET = 2000;

/**
 * Warn when a parliament `majorityLine.seats` override lands outside the chamber
 * (below 1 or above the seat total). The mark falls back to a simple majority in
 * that case, so this is a non-fatal warning routed through the shared warnings
 * array (dedup + single emit boundary) rather than a raw console.warn in mark
 * computation. Only the object form of majorityLine carries a seat count.
 */
function warnParliamentMajorityRange(
  markDef: NormalizedMarkDef,
  encoding: Encoding,
  data: DataRow[],
  warnings: WarningTarget,
): void {
  const majorityLine = markDef.majorityLine;
  if (!majorityLine || typeof majorityLine !== 'object') return;
  const requested = majorityLine.seats;
  if (requested === undefined) return;

  const valueField = encoding.theta?.field ?? encoding.y?.field;
  if (!valueField) return;

  let totalSeats = 0;
  for (const row of data) {
    const v = Number(row[valueField]);
    if (Number.isFinite(v)) totalSeats += v;
  }
  if (totalSeats <= 0) return;

  if (!Number.isFinite(requested) || requested < 1 || requested > totalSeats) {
    const fallback = Math.floor(totalSeats / 2) + 1;
    advise(
      warnings,
      'majority-range',
      '/mark/majorityLine/seats',
      `[openchart] parliament mark.majorityLine.seats (${requested}) is outside the valid range 1..${totalSeats}; using the default majority threshold of ${fallback}.`,
    );
  }
}

/**
 * Default a calendar's color scale to five quantize classes.
 *
 * A contribution grid is read as a small ordinal ladder ("nothing / a little /
 * a lot"), not as a continuous gradient, and the five-step ramp is the idiom
 * every reader already knows from GitHub. Doing it here rather than in
 * `computeScales` keeps the cells, the legend swatches and the tooltip on one
 * scale: they all read `encoding.color.scale.type`.
 */
function withCalendarColorScale(encoding: Encoding): Encoding {
  const color = encoding.color;
  if (!color || !('field' in color) || color.type !== 'quantitative') return encoding;
  if (color.scale?.type) return encoding;
  return {
    ...encoding,
    color: { ...color, scale: { ...color.scale, type: 'quantize' } },
  };
}

/**
 * Mirrored bars draw each color value on its own half, so the bar default of stacking
 * resolves to none. Validation rejects an authored `stack` with `mirror`.
 */
function withMirrorStackDefault(encoding: Encoding): Encoding {
  const x = encoding.x;
  if (!x || x.stack !== undefined) return encoding;
  return { ...encoding, x: { ...x, stack: null } };
}

/** Resolved form of the opt-in `other` bucketing option. */
function resolveOtherOption(
  other: number | { threshold: number; label?: string } | undefined,
): { threshold: number; label: string } | null {
  if (other == null) return null;
  const threshold = typeof other === 'number' ? other : other.threshold;
  if (!Number.isFinite(threshold) || threshold <= 0) return null;
  return { threshold, label: (typeof other === 'object' && other.label) || 'Other' };
}

/**
 * Bucket sub-threshold waffle categories into one trailing "Other" category.
 *
 * Rewrites the rows rather than the marks so the color scale, the legend and
 * the grid can't disagree about which categories exist. Opt-in: a waffle
 * without `mark.other` still emits every category, however small.
 */
function applyWaffleOther(
  spec: ChartSpec,
  encoding: Encoding,
  markDef: NormalizedMarkDef,
  warnings: WarningTarget,
): DataRow[] {
  const option = resolveOtherOption(markDef.other);
  const colorField = encoding.color && 'field' in encoding.color ? encoding.color.field : undefined;
  const valueField = (encoding.y ?? encoding.x)?.field;
  if (!option || !colorField || !valueField) return spec.data;

  const totals = new Map<string, number>();
  for (const row of spec.data) {
    const value = Number(row[valueField] ?? 0);
    if (!Number.isFinite(value) || value < 0) continue;
    const cat = String(row[colorField] ?? '');
    totals.set(cat, (totals.get(cat) ?? 0) + value);
  }
  let grandTotal = 0;
  for (const value of totals.values()) grandTotal += value;
  if (grandTotal <= 0) return spec.data;

  const merged = new Set<string>();
  for (const [cat, value] of totals) {
    if (value / grandTotal < option.threshold) merged.add(cat);
  }
  if (merged.size < 2) return spec.data;

  const kept: DataRow[] = [];
  const bucketed: DataRow[] = [];
  for (const row of spec.data) {
    const cat = String(row[colorField] ?? '');
    if (merged.has(cat)) {
      bucketed.push({ ...row, [colorField]: option.label });
    } else {
      kept.push(row);
    }
  }
  advise(
    warnings,
    'waffle-other',
    '/mark/other',
    `[openchart] WAFFLE_OTHER_BUCKET: merged ${merged.size} categories under ${
      option.threshold * 100
    }% of the total into "${option.label}" (${[...merged].join(', ')})`,
  );
  return [...kept, ...bucketed];
}

/**
 * Warn about options playback bars ignore: the crosshair on mirrored bars and time specs
 * (tooltips use element hit-testing there), and `encoding.key` on a bar (bars are matched
 * by color and category).
 */
function warnIgnoredBarOptions(
  spec: ChartSpec,
  markDef: NormalizedMarkDef,
  warnings: WarningTarget,
) {
  const isBar = markDef.type === 'bar';
  const mirrored = isBar && markDef.mirror === true;
  const timed = (spec.encoding as Record<string, unknown> | undefined)?.time !== undefined;
  if (spec.crosshair === true && (mirrored || timed)) {
    advise(
      warnings,
      'ignored-crosshair',
      '/crosshair',
      `[openchart] crosshair: true is ignored on ${mirrored ? 'mirrored bars' : 'specs with encoding.time'}, which use element hit-testing for tooltips.`,
    );
  }
  if (isBar && spec.encoding?.key !== undefined) {
    advise(
      warnings,
      'ignored-key',
      '/encoding/key',
      '[openchart] encoding.key is ignored on bars: bars are matched across data updates and periods by color and category.',
    );
  }
}

function normalizeChartSpec(spec: ChartSpec, warnings: WarningTarget): NormalizedChartSpec {
  const inferred = inferEncodingTypes(spec, warnings);
  const markType = resolveMarkType(spec.mark);
  const markDef = resolveMarkDef(spec.mark);
  const encoding =
    markType === 'calendar'
      ? withCalendarColorScale(inferred)
      : markDef.type === 'bar' && markDef.mirror === true
        ? withMirrorStackDefault(inferred)
        : inferred;
  const data =
    markType === 'waffle' ? applyWaffleOther(spec, encoding, markDef, warnings) : spec.data;
  const display = spec.display ?? 'full';
  warnIgnoredBarOptions(spec, markDef, warnings);

  if (
    display === 'sparkline' &&
    markType !== 'line' &&
    markType !== 'area' &&
    markType !== 'bar' &&
    markType !== 'point' &&
    markType !== 'errorbar'
  ) {
    advise(
      warnings,
      'sparkline-mark',
      '/mark',
      `[openchart] display: 'sparkline' works best with mark: 'line' | 'area' | 'bar' | 'point'. Got mark: '${markType}' — rendering may degrade.`,
    );
  }

  if (markType === 'beeswarm' && spec.data.length > BEESWARM_POINT_BUDGET) {
    advise(
      warnings,
      'beeswarm-budget',
      '/data',
      `[openchart] beeswarm received ${spec.data.length} data points, past the ~${BEESWARM_POINT_BUDGET}-point budget where individual dots stop being readable and the swarm collapses into a solid band. Sample the data down, or summarize the distribution with mark: 'tick' (strip plot) or a binned histogram (bin transform + mark: 'bar').`,
    );
  }

  if (markType === 'parliament') {
    warnParliamentMajorityRange(markDef, encoding, spec.data, warnings);
  }

  const highlight = normalizeHighlight(encoding, spec.data, warnings);
  if (typeof spec.labels === 'object' && spec.labels.highlightedOnly && !highlight.length) {
    advise(
      warnings,
      'highlight-only',
      '/labels/highlightedOnly',
      'labels.highlightedOnly has no effect without encoding.color.highlight.',
    );
  }
  return {
    markType,
    sourceMarkType: (spec as SourceMarkSpec)[SOURCE_MARK_TYPE] ?? markType,
    markDef,
    data,
    encoding,
    chrome: normalizeChrome(spec.chrome),
    chromeLayout: spec.chromeLayout ?? 'notes',
    metrics: spec.metrics,
    seriesSearch: normalizeSeriesSearch(spec, encoding, warnings),
    youDrawIt: normalizeYouDrawIt(spec),
    annotations: normalizeAnnotations(spec.annotations, warnings),
    labels: normalizeLabels(spec.labels),
    legend: spec.legend,
    endpointLabels: spec.endpointLabels,
    compactAnnotationLimit:
      typeof spec.responsive === 'object' && spec.responsive.compactAnnotationLimit !== undefined
        ? spec.responsive.compactAnnotationLimit
        : 1,
    responsive: typeof spec.responsive === 'object' ? true : (spec.responsive ?? true),
    autoThin:
      typeof spec.responsive === 'object'
        ? (spec.responsive.autoThin ?? true)
        : (spec.responsive ?? true),
    theme: spec.theme ?? {},
    locale: spec.locale,
    hiddenSeries: spec.hiddenSeries ?? [],
    seriesStyles: spec.seriesStyles ?? {},
    watermark: spec.watermark ?? true,
    highlight,
    a11y: spec.a11y,
    frame: spec.frame,
    display,
    resolve: spec.resolve,
    // Default empty userExplicit; compileChart overwrites this with the real
    // descriptor built from the raw expanded spec before normalize runs.
    userExplicit: {
      chrome: false,
      legend: false,
      endpointLabels: false,
      xAxis: false,
      yAxis: false,
      labels: false,
      animation: false,
      watermark: false,
      crosshair: false,
    },
  };
}

export function normalizeTableSpec(spec: TableSpec, _warnings: string[]): NormalizedTableSpec {
  const density = spec.density ?? 'regular';
  const totals = spec.totalRow;
  const totalRow =
    totals === true || (totals && typeof totals === 'object')
      ? { label: totals !== true && typeof totals.label === 'string' ? totals.label : 'Total' }
      : undefined;

  return {
    type: 'table',
    data: spec.data,
    columns: spec.columns,
    rowKey: spec.rowKey,
    a11y: spec.a11y,
    chrome: normalizeChrome(spec.chrome),
    theme: spec.theme ?? {},
    locale: spec.locale,
    search: spec.search ?? false,
    pagination: spec.pagination ?? false,
    stickyFirstColumn: spec.stickyFirstColumn ?? false,
    density,
    striped: spec.striped ?? false,
    sort: spec.sort,
    totalRow,
    responsive: spec.responsive ?? true,
    animation: spec.animation,
    watermark: spec.watermark ?? true,
  };
}

export function normalizeSankeySpec(spec: SankeySpec, _warnings: string[]): NormalizedSankeySpec {
  return {
    type: 'sankey',
    data: spec.data,
    encoding: spec.encoding,
    nodeWidth: spec.nodeWidth ?? 12,
    nodePadding: spec.nodePadding ?? 16,
    nodeAlign: spec.nodeAlign ?? 'justify',
    iterations: spec.iterations ?? 6,
    linkStyle: spec.linkStyle ?? 'gradient',
    nodeLabelAlign: spec.nodeLabelAlign ?? 'auto',
    nodeSort: spec.nodeSort,
    chrome: normalizeChrome(spec.chrome),
    legend: spec.legend,
    theme: spec.theme ?? {},
    locale: spec.locale,
    animation: spec.animation,
    linkOpacity: spec.linkOpacity,
    other: spec.other,
    watermark: spec.watermark ?? true,
  };
}

export function normalizeGraphSpec(spec: GraphSpec, warnings: string[]): NormalizedGraphSpec {
  // Only default the layout `type`. chargeStrength/linkDistance are left unset
  // when the user omits them so the energy/settle presets in compileGraph can
  // supply the real defaults (a hardcoded chargeStrength here would mask them).
  const layout: GraphLayoutConfig = {
    type: 'force',
    ...spec.layout,
  };

  // Collapse the string shorthand to the object form so downstream code has a
  // single shape to read. An id that doesn't exist warns and is dropped here:
  // validation errors throw, and `seedNode` is typically a host config constant
  // that a filtered or paginated node update can legitimately drop out of the
  // node array — throwing there would be an app crash on a data change.
  let seedNode = typeof spec.seedNode === 'string' ? { id: spec.seedNode } : spec.seedNode;
  if (seedNode && !spec.nodes.some((n) => n.id === seedNode?.id)) {
    warnings.push(`seedNode "${seedNode.id}" does not match any node id; it will be ignored.`);
    seedNode = undefined;
  }

  return {
    type: 'graph',
    nodes: spec.nodes,
    edges: spec.edges,
    encoding: spec.encoding ?? {},
    layout,
    nodeOverrides: spec.nodeOverrides,
    seedNode,
    chrome: normalizeChrome(spec.chrome),
    annotations: normalizeAnnotations(spec.annotations, warnings),
    theme: spec.theme ?? {},
    locale: spec.locale,
    watermark: spec.watermark ?? true,
    animation: spec.animation,
    interaction: spec.interaction,
    legend: spec.legend,
    dimensions: spec.dimensions,
  };
}

export function normalizeTileMapSpec(spec: TileMapSpec, warnings: string[]): NormalizedTileMapSpec {
  // Convert record data to array if needed
  let data: Record<string, unknown>[] = Array.isArray(spec.data) ? spec.data : [];

  if (!Array.isArray(spec.data)) {
    // Convert record map to array of rows
    data = Object.entries(spec.data).map(([state, value]) => ({ state, value }));
  }

  // Detect categorical mode: colors map provided, color encoding channel, or string values
  const hasStringValues =
    !Array.isArray(spec.data) && Object.values(spec.data).some((v) => typeof v === 'string');
  const isCategorical =
    spec.colors !== undefined || spec.encoding?.color !== undefined || hasStringValues;

  // Warn on mixed number/string values in record map (likely a data quality issue)
  if (hasStringValues && !Array.isArray(spec.data)) {
    const hasNumericValues = Object.values(spec.data).some((v) => typeof v === 'number');
    if (hasNumericValues) {
      warnings.push(
        'TileMap data: record map contains mixed number and string values. Treating as categorical. Use all numbers for quantitative or all strings for categorical.',
      );
    }
  }

  // Auto-generate encoding if not provided
  let encoding = spec.encoding;
  if (!encoding) {
    encoding = {
      state: { field: 'state', type: 'nominal' },
      value: { field: 'value', type: isCategorical ? 'nominal' : 'quantitative' },
    };
  }

  // For categorical record maps without explicit color encoding, use value as color channel
  if (isCategorical && !encoding.color) {
    encoding = { ...encoding, color: encoding.value };
  }

  // Count matched states and warn if low match ratio
  let matchedCount = 0;
  for (const row of data) {
    const stateCode = String(row[encoding.state.field]);
    if (STATE_CODE_SET.has(stateCode)) {
      matchedCount++;
    }
  }

  const matchRatio = data.length > 0 ? matchedCount / data.length : 0;
  if (matchRatio < 0.5 && data.length > 0) {
    warnings.push(
      `TileMap data: only ${matchedCount} of ${data.length} rows have valid US state codes (expected ≥50%)`,
    );
  }

  return {
    type: 'tilemap',
    data,
    encoding,
    palette: spec.palette ?? 'blue',
    colors: spec.colors,
    chrome: normalizeChrome(spec.chrome),
    chromeLayout: spec.chromeLayout ?? 'notes',
    legend: spec.legend,
    theme: spec.theme ?? {},
    locale: spec.locale,
    watermark: spec.watermark ?? true,
    animation: spec.animation,
    valueFormat: spec.valueFormat,
  };
}

export function normalizeGeoMapSpec(spec: GeoMapSpec, _warnings: string[]): NormalizedGeoMapSpec {
  return {
    type: 'map',
    geo: {
      features: spec.geo.features,
      ...(spec.geo.objectKey !== undefined ? { objectKey: spec.geo.objectKey } : {}),
      ...(spec.geo.fitObjectKey !== undefined ? { fitObjectKey: spec.geo.fitObjectKey } : {}),
      ...(spec.geo.sourcePlane !== undefined ? { sourcePlane: spec.geo.sourcePlane } : {}),
      ...(spec.geo.detailLayers !== undefined ? { detailLayers: spec.geo.detailLayers } : {}),
      ...(spec.geo.insets !== undefined ? { insets: spec.geo.insets } : {}),
      idField: spec.geo.idField ?? 'id',
      ...(spec.geo.rewind !== undefined ? { rewind: spec.geo.rewind } : {}),
      // Left undefined on purpose: compileGeoMap infers the projection from the
      // topology (resolveDefaultProjection) so a pre-projected atlas doesn't get
      // silently re-projected by an albersUsa default.
      projection: spec.geo.projection,
      zoom: spec.geo.zoom,
      focus: spec.geo.focus ?? null,
    },
    data: spec.data,
    encoding: spec.encoding,
    chrome: normalizeChrome(spec.chrome),
    chromeLayout: spec.chromeLayout ?? 'notes',
    legend: spec.legend,
    theme: spec.theme ?? {},
    locale: spec.locale,
    watermark: spec.watermark ?? true,
    animation: spec.animation,
    points: spec.points,
    lines: spec.lines,
    fields: spec.fields,
    callouts: spec.callouts,
    colorKey: spec.colorKey,
  };
}

export function normalizeBarListSpec(
  spec: BarListSpec,
  _warnings: string[],
): NormalizedBarListSpec {
  return {
    type: 'barlist',
    data: spec.data,
    encoding: spec.encoding,
    sort: spec.sort === undefined ? 'descending' : spec.sort,
    height: spec.height,
    annotations: spec.annotations,
    labels: spec.labels,
    a11y: spec.a11y,
    barHeight: spec.barHeight ?? 6,
    cornerRadius: spec.cornerRadius ?? 'pill',
    maxItems: spec.maxItems ?? 20,
    chrome: normalizeChrome(spec.chrome),
    theme: spec.theme ?? {},
    locale: spec.locale,
    watermark: spec.watermark ?? true,
    animation: spec.animation,
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function warnAboutAnnotationIds(annotations: unknown, warnings: WarningTarget): void {
  if (Array.isArray(annotations)) {
    const ids = annotations.map((a) => a.id).filter((id) => id !== undefined);
    // A spec with no IDs at all is the common read-only case and gets source
    // indices silently. Partial IDs signal intended identity, so diagnose them.
    const partial = ids.length > 0 && ids.length !== annotations.length;
    if (partial || new Set(ids).size !== ids.length)
      advise(
        warnings,
        'annotation-ids',
        '/annotations',
        '[openchart] Missing or duplicate annotation IDs use revision-local source indices; provide unique IDs for durable identity.',
      );
  }
}

/**
 * Normalize a validated chart or layer spec. A layer normalizes its first
 * flattened leaf, so the single-chart pipeline has a chart to read; the
 * actual layer compilation happens in compileLayer.
 *
 * @throws {Error} When the layer flattens to no leaf charts.
 */
export function normalizeChartFamilySpec(
  spec: ChartSpec | LayerSpec,
  warnings: WarningTarget,
): NormalizedChartSpec {
  if (!isLayerSpec(spec)) return normalizeChartSpec(spec, warnings);
  const leaves = flattenLayers(spec);
  if (leaves.length === 0) {
    throw new Error('LayerSpec has no leaf chart specs after flattening');
  }
  advise(
    warnings,
    'layer-inspection',
    '/layer',
    'Layer inspection returns only the first mark. Use compileChart to render the whole figure.',
  );
  const origin = (leaves[0] as { [LEAF_ORIGIN]?: LeafOrigin })[LEAF_ORIGIN];
  const target =
    Array.isArray(warnings) || typeof warnings === 'function'
      ? warnings
      : chartWarnings(warnings, origin);
  return normalizeChartSpec(leaves[0], target);
}

/**
 * Fill defaults on a canonical spec with unwrapped rows and resolved shorthand.
 * For layers this inspects only the first leaf. Use compileChart for a complete figure.
 *
 * @param spec - A canonical VizSpec. Use compile for raw authored inputs.
 * @param warnings - Mutable array to collect non-fatal warnings.
 * @returns A NormalizedSpec with all optionals filled.
 */
export function normalizeSpec(spec: VizSpec, warnings: string[] = []): NormalizedSpec {
  warnAboutAnnotationIds((spec as unknown as Record<string, unknown>).annotations, warnings);

  if (isRaceSpec(spec)) {
    return normalizeRaceSpec(spec, warnings);
  }
  if (isLayerSpec(spec) || isChartSpec(spec)) {
    return normalizeChartFamilySpec(spec, warnings);
  }
  if (isTableSpec(spec)) {
    return normalizeTableSpec(spec, warnings);
  }
  if (isGraphSpec(spec)) {
    return normalizeGraphSpec(spec, warnings);
  }
  if (isSankeySpec(spec)) {
    return normalizeSankeySpec(spec, warnings);
  }
  if (isTileMapSpec(spec)) {
    return normalizeTileMapSpec(spec, warnings);
  }
  if (isGeoMapSpec(spec)) {
    return normalizeGeoMapSpec(spec, warnings);
  }
  if (isBarListSpec(spec)) {
    return normalizeBarListSpec(spec, warnings);
  }
  // Should never happen after validation
  throw new Error(
    `Unknown spec shape. Expected mark (chart), layer, type: 'table', type: 'graph', type: 'sankey', type: 'tilemap', type: 'map', type: 'barlist', or type: 'race'.`,
  );
}

// ---------------------------------------------------------------------------
// Layer flattening (used by compileLayer in compile.ts)
// ---------------------------------------------------------------------------

/**
 * Recursively flatten a LayerSpec into leaf ChartSpecs.
 * Merges parent data, encoding, and transforms down to children.
 */
export function flattenLayers(
  spec: LayerSpec,
  parentData?: DataRow[],
  parentEncoding?: Encoding,
  parentTransforms?: import('@opendata-ai/openchart-core').Transform[],
  parentWatermark?: boolean,
  parentEndpointLabels?: boolean | import('@opendata-ai/openchart-core').EndpointLabelsConfig,
  parentFigure?: Pick<LayerSpec, 'display' | 'a11y' | 'frame' | 'labels'>,
): ChartSpec[] {
  const parent = inheritLayer(
    undefined,
    { data: parentData, encoding: parentEncoding, transform: parentTransforms },
    '',
  );
  return flattenBranch(spec, parent, '', parentWatermark, parentEndpointLabels, parentFigure);
}

/** Keep authored paths for value-dependent diagnostics during layout. */
export function flattenForLayout(spec: LayerSpec): ChartSpec[] {
  return flattenBranch(
    spec,
    inheritLayer(undefined, {}, ''),
    '',
    undefined,
    undefined,
    undefined,
    true,
  );
}

function flattenBranch(
  spec: LayerSpec,
  parent: LayerScope,
  path: string,
  parentWatermark?: boolean,
  parentEndpointLabels?: LayerSpec['endpointLabels'],
  parentFigure?: Pick<LayerSpec, 'display' | 'a11y' | 'frame' | 'labels'> & { framePath?: string },
  trackOrigins = false,
): ChartSpec[] {
  const scope = inheritLayer(parent, spec, path);
  // Layer-level watermark propagates to children (child can still override)
  const resolvedWatermark = spec.watermark ?? parentWatermark;
  const resolvedEndpointLabels = spec.endpointLabels ?? parentEndpointLabels;
  const figure = {
    display: spec.display ?? parentFigure?.display,
    a11y: spec.a11y ?? parentFigure?.a11y,
    frame: spec.frame ?? parentFigure?.frame,
    framePath: spec.frame ? path : parentFigure?.framePath,
    labels: spec.labels ?? parentFigure?.labels,
  };

  const leaves: ChartSpec[] = [];

  for (const [index, child] of spec.layer.entries()) {
    const childPath = `${path}/layer/${index}`;
    if (isRaceSpec(child)) {
      throw new Error('Race specs cannot be layered. Render the race in its own container.');
    }
    if (isLayerSpec(child)) {
      // Nested layer: recurse with merged context
      leaves.push(
        ...flattenBranch(
          child,
          scope,
          childPath,
          resolvedWatermark,
          resolvedEndpointLabels,
          figure,
          trackOrigins,
        ),
      );
    } else {
      // Leaf ChartSpec: merge inherited properties
      const effective = inheritLayer(scope, child, childPath);
      const mergedData = Array.isArray(effective.data) ? effective.data : [];
      let mergedEncoding = effective.encoding;
      if (
        scope.encoding &&
        mergedEncoding &&
        'order' in mergedEncoding &&
        !Object.hasOwn(child.encoding ?? {}, 'order') &&
        !isAreaOrderMark(resolveMarkType(child.mark))
      ) {
        const { order: _order, ...rest } = mergedEncoding;
        mergedEncoding = rest;
      }
      const mergedTransforms = effective.transforms;

      leaves.push({
        ...child,
        ...(trackOrigins
          ? {
              [LEAF_ORIGIN]: {
                path: childPath,
                scope: effective,
                labels: effective.labelsPath ?? childPath,
                frame: child.frame ? childPath : figure.framePath,
              },
            }
          : {}),
        display: child.display ?? figure.display,
        a11y: child.a11y ?? figure.a11y,
        frame: child.frame ?? figure.frame,
        // Composed labels belong to bar/range leaves; interval peers such as
        // ticks must not inherit an inapplicable placement/content option.
        labels:
          child.labels ??
          (typeof figure.labels === 'object' &&
          figure.labels.content !== undefined &&
          ['bar', 'range'].includes(typeof child.mark === 'string' ? child.mark : child.mark.type)
            ? figure.labels
            : undefined),
        data: mergedData,
        encoding: mergedEncoding,
        transform: mergedTransforms.length > 0 ? mergedTransforms : undefined,
        // Inherit parent watermark if child doesn't explicitly set one
        ...(child.watermark === undefined && resolvedWatermark !== undefined
          ? { watermark: resolvedWatermark }
          : {}),
        ...(child.endpointLabels === undefined && resolvedEndpointLabels !== undefined
          ? { endpointLabels: resolvedEndpointLabels }
          : {}),
      } as ChartSpec);
    }
  }

  return leaves;
}
