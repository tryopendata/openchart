/** Projects map layers and their shared keys into the chart frame. */
import type {
  CategoricalLegendLayout,
  CompileOptions,
  CompileWarning,
  ContinuousLegendLayout,
  DataRow,
  EncodingChannel,
  GeoInset,
  GeoMapBorders,
  GeoMapFeatureMark,
  GeoMapFocus,
  GeoMapFocusLayout,
  GeoMapLayout,
  GeoMapLineSizeLegendLayout,
  GeoMapPointMark,
  GeoMapPointShape,
  GeoMapPointsLayer,
  GeoMapProjectionSpec,
  LegendConfig,
  LegendEntry,
  Rect,
  ResolvedAnimation,
  ResolvedFillPattern,
  ResolvedTheme,
  SizeLegendLayout,
  TextStyle,
  TooltipContent,
  TooltipField,
} from '@opendata-ai/openchart-core';
import {
  buildD3Formatter,
  computeChrome,
  contrastRatio,
  estimateTextWidth,
  formatNumber,
  formatRawNumber,
  getBreakpoint,
  getHeightClass,
} from '@opendata-ai/openchart-core';
import {
  HPAD_COMPACT_FRACTION,
  HPAD_COMPACT_MIN,
  hasExplicitColor,
} from '@opendata-ai/openchart-core/internal';
import { type GeoPermissibleObjects, geoArea, geoPath } from 'd3-geo';
import { mesh as topoMesh } from 'topojson-client';
import type { GeometryCollection } from 'topojson-specification';
import { resolveKnockoutColor } from '../charts/utils';
import { resolveHeadlessPaint } from '../compile/headless-paint';
import { applySpecSize } from '../compile/prepare';
import { buildSizeScale, SIZE_SCALE_DEFAULTS } from '../compile/size-scale';
import { emitSpecWarnings, expandTypedSpecSugar } from '../compile/spec-sugar';
import { resolveCompileTheme } from '../compile/theme-sources';
import { layoutWarnings, WARNINGS, type WarningScope } from '../compile/warnings';
import { resolveAnimation } from '../compiler/animation';
import { checkMap } from '../compiler/authored';
import { assertAuthoredKind, assertKindType, normalizeCheckedKind } from '../compiler/kind';
import { normalizeGeoMapSpec } from '../compiler/normalize';
import { validateGeoMapSpec } from '../compiler/validation/geo-map';
import { localeWarnings } from '../compiler/validation/locale';
import { finiteNumber } from '../data/finite-number';
import { labelInk } from '../design/label-ink';
import { resolveChromeLayout } from '../layout/shared';
import { type ClassScale, CONTINUOUS_BAR_HEIGHT, CONTINUOUS_LABEL_GAP } from '../legend/continuous';
import { computeLineSizeLegendContent } from '../legend/line-size';
import {
  computeSizeLegendContent,
  SIZE_LEGEND_STACK_GAP,
  sizeLegendTitleStyle,
} from '../legend/size';
import { compileGeoMapAtPlayhead, hasMapTimeEncoding } from '../playback/map-playback';
import type { GeoMapPlaybackScope } from '../playback/map-types';
import { playbackWithoutTimeWarning } from '../playback/time-spec';
import { buildGeoColorKey, geoColorKeyReserve, mapColorKeyClampDomain } from './color-key';
import {
  type MapColorScale,
  mapColorPaint,
  resolveMapColorScale,
  warnMapColorOptions,
} from './color-scale';
import { mapTopologyOptions, resolveMapTopology } from './feature-source';
import { joinDataToFeatures, keysNamingFeatures } from './join';
import { compilePreparedGeoLabels, pointLabelObstacle, prepareGeoLabels } from './labels';
import {
  CATEGORICAL_ENTRY_GAP,
  CATEGORICAL_ROW_HEIGHT,
  CATEGORICAL_SWATCH_GAP,
  CATEGORICAL_SWATCH_SIZE,
  categoricalOverlayWidth,
  fitGeoMapChrome,
  geoMapFullArea,
  geoMapZoomControlsBounds,
  MIN_GEO_MAP_HEIGHT,
  maxSideGeoMapKeyWidth,
  measureGeoContinuousKey,
  measureGeoKeyText,
  measureGeoSizeKey,
  measureOverlayKeyCaption,
  moveGeoMapLegend,
  placeOverlayCategoricalKey,
  placeOverlayContinuousKey,
  placeSizeKeyStack,
  placeTopOverlayKeys,
  planFloatingKeyStack,
  planGeoMapFrame,
  planPointShapeKeyRow,
  reserveGeoCalloutNotes,
  reserveSideGeoMapArea,
  wrapCategoricalEntries,
} from './layout';
import {
  classIntervalText,
  mapColorLegendContent,
  mapColorScaleDescription,
  mapLegendCaptionCandidate,
  mapNeutralClassContext,
} from './legend-semantics';
import { removedLineLocation } from './line-ends';
import { measureLineKeys, placeLineSizeKey } from './line-keys';
import { buildLineDescriptors, linePaddedInset, placeLineMarks, resolveLineScales } from './lines';
import { createPointProjector, type PointViewTemplate, pointLocations } from './point-anchors';
import {
  comparePointMarkAreas,
  DEFAULT_POINT_SHAPES,
  isPointShape,
  pointShapeBounds,
  pointShapeDomain,
  positionPointMark,
  SPIKE_BASE_WIDTH,
  shapeCategory,
} from './point-shapes';
import {
  createProjection,
  projectionName,
  resolveDefaultProjection,
  resolveProjectionParams,
} from './projections';
import { measureGeoShapeSizeKey } from './size-key';
import type { NormalizedGeoMapSpec } from './types';
import {
  decodeGeoViewSource,
  decodeTopologyViewSource,
  type GeoInsetCaptionEntry,
  type GeoInsetFit,
  GeoViewGeometryError,
  geoInsetFallbackWarnings,
  planGeoMapInsetFrame,
  projectGeoDetailLayers,
  projectGeoInsetPoints,
  resolveGeoInsetProjection,
  resolveGeoViewSources,
  selectGeoInsetFeatures,
  selectGeoInsetPoints,
} from './view-geometry';

/**
 * Inset from the map area's edges for overlay ('top-left') point legends.
 * The renderer's backdrop extends 10px left of the legend x, so the visible
 * gap to the frame edge is OVERLAY_LEGEND_INSET - 10.
 */
const OVERLAY_LEGEND_INSET = 18;

/** Gap between the color bar and the detached "no data" swatch. */
const NO_DATA_SWATCH_GAP = 12;

/** Gap between the "no data" swatch and its label. */
const NO_DATA_LABEL_GAP = 5;

/** Label style for the map's own categorical legend (also used to size the block). */
function categoricalLegendLabelStyle(theme: ResolvedTheme): TextStyle {
  return {
    fontFamily: theme.fonts.family,
    fontSize: 11,
    fontWeight: 400,
    fill: theme.colors.text,
    lineHeight: 1.2,
  };
}

/** Slot width for one legend entry (swatch + gap + label + trailing entry gap). */
function categoricalEntryWidth(label: string, labelStyle: TextStyle): number {
  return (
    CATEGORICAL_SWATCH_SIZE +
    CATEGORICAL_SWATCH_GAP +
    estimateTextWidth(label, labelStyle.fontSize, labelStyle.fontWeight) +
    CATEGORICAL_ENTRY_GAP
  );
}

type SideKey =
  | {
      key: ContinuousLegendLayout;
      height: number;
      headerHeight: number;
      scale?: ClassScale;
      format: (value: number) => string;
      extraHeight: number;
      contextAdvance?: number;
    }
  | {
      key: CategoricalLegendLayout;
      height: number;
      headerHeight: number;
      entryTop: (index: number) => number;
      textRows?: CategoricalLegendLayout['textRows'];
    };

/** Width of the detached "no data" block (swatch + gap + label, no trailing gap). */
function noDataBlockWidth(labelStyle: TextStyle): number {
  return (
    CATEGORICAL_SWATCH_SIZE +
    NO_DATA_LABEL_GAP +
    estimateTextWidth('No data', labelStyle.fontSize, labelStyle.fontWeight)
  );
}

/**
 * Categories in legend order: `scale.domain` first, then anything the rows add.
 * Shared by the height reservation (which reads the spec rows, before the join)
 * and the legend build (which reads the joined rows).
 */
function collectCategories(
  rows: Iterable<Record<string, unknown>>,
  field: string,
  domain: unknown,
): string[] {
  const categories: string[] = Array.isArray(domain) ? domain.map((c) => String(c)) : [];
  const seen = new Set<string>(categories);
  for (const row of rows) {
    const raw = row[field];
    if (raw != null) {
      const cat = String(raw);
      if (!seen.has(cat)) {
        seen.add(cat);
        categories.push(cat);
      }
    }
  }
  return categories;
}

const DEFAULT_POINT_RADIUS = 5;
const DEFAULT_SPIKE_HEIGHT = 20;

function pointShapeCategories(
  channel: EncodingChannel | undefined,
  rows: DataRow[],
  warnings: CompileWarning[] | undefined,
): Map<string, GeoMapPointShape> {
  if (!channel) return new Map();
  const categories = pointShapeDomain(channel, rows);
  const authored = channel.scale?.range;
  const range =
    Array.isArray(authored) && authored.length
      ? authored.filter(isPointShape)
      : DEFAULT_POINT_SHAPES;
  if (categories.length > range.length) {
    warnings?.push({
      code: 'POINT_SHAPE_REUSED',
      message:
        'The point shape channel has more categories than shapes. Shapes repeat in the key and map.',
      context: { field: channel.field, categories: categories.length, shapes: range.length },
    });
  }
  return new Map(categories.map((category, index) => [category, range[index % range.length]]));
}

function pointSizeScales(
  points: GeoMapPointsLayer | undefined,
  rows: DataRow[],
  fixedShape: GeoMapPointShape,
  hasSpikes: boolean,
) {
  const radius = buildSizeScale(points?.size, rows, SIZE_SCALE_DEFAULTS.mapPoint);
  const spike = hasSpikes
    ? buildSizeScale(points?.size, rows, { ...SIZE_SCALE_DEFAULTS.mapSpike, zeroBased: true })
    : null;
  const sizeFor = (scale: typeof radius, fallback: number) => (value: number | undefined) =>
    scale && value !== undefined ? scale.scale(value) : fallback;
  return {
    pointRadius:
      fixedShape === 'spike' ? () => SPIKE_BASE_WIDTH / 2 : sizeFor(radius, DEFAULT_POINT_RADIUS),
    ...(hasSpikes ? { pointHeight: sizeFor(spike, DEFAULT_SPIKE_HEIGHT) } : {}),
    maxRadius: radius ? Math.max(...radius.range) : DEFAULT_POINT_RADIUS,
    maxHeight: spike ? Math.max(...spike.range) : DEFAULT_SPIKE_HEIGHT,
  };
}

function pointFrameInset(
  points: GeoMapPointsLayer | undefined,
  fixedShape: GeoMapPointShape,
  categoryShapes: Iterable<GeoMapPointShape>,
  sizes: ReturnType<typeof pointSizeScales>,
): number | { left: number; top: number; right: number; bottom: number } {
  if (!points) return 0;
  if (points.shape === undefined || points.shape === 'circle') {
    const range = points.size?.scale?.range;
    return (
      (Array.isArray(range) && typeof range[1] === 'number' ? range[1] : undefined) ??
      SIZE_SCALE_DEFAULTS.mapPoint.range[1]
    );
  }
  const inset = { left: 0, top: 0, right: 0, bottom: 0 };
  for (const shape of new Set([fixedShape, ...categoryShapes])) {
    const size = shape === 'spike' ? sizes.maxHeight : sizes.maxRadius;
    if (!Number.isFinite(size) || size < 0) continue;
    const { x, y, width, height } = pointShapeBounds(shape, size, 0, 0);
    inset.left = Math.max(inset.left, -x);
    inset.top = Math.max(inset.top, -y);
    inset.right = Math.max(inset.right, x + width);
    inset.bottom = Math.max(inset.bottom, y + height);
  }
  return inset;
}

function pointPaddedAxis(extent: number, start: number, end: number) {
  const available = Math.max(0, extent - 1);
  const padding = start + end;
  const scale = padding > available ? available / padding : 1;
  return { offset: start * scale, span: extent - padding * scale };
}

function createPointPaddedProjection(
  spec: GeoMapProjectionSpec,
  width: number,
  height: number,
  features: GeoPermissibleObjects,
  inset: ReturnType<typeof pointFrameInset>,
) {
  if (typeof inset === 'number') return createProjection(spec, width, height, features, inset);
  const x = pointPaddedAxis(width, inset.left, inset.right);
  const y = pointPaddedAxis(height, inset.top, inset.bottom);
  const projection = createProjection(spec, x.span, y.span, features);
  const [tx, ty] = projection.translate();
  return projection.translate([tx + x.offset, ty + y.offset]);
}

function pointFillFor(
  channel: EncodingChannel | undefined,
  scale: MapColorScale | undefined,
  colors: ReadonlyMap<string, string>,
  defaultFill: string,
  neutralFill: string,
): (value: unknown) => string {
  if (channel?.type !== 'quantitative') {
    return (value) => (value == null ? defaultFill : (colors.get(String(value)) ?? defaultFill));
  }
  if (!scale) return () => neutralFill;
  const paint = mapColorPaint(scale);
  return (raw) => {
    const value = finiteNumber(raw);
    return value === undefined ? neutralFill : paint(value);
  };
}

function categoricalPointEntries(
  profiles: {
    color: EncodingChannel | undefined;
    shape: EncodingChannel | undefined;
    colorSwatchShape: GeoMapPointShape;
    shapes: ReadonlyMap<string, GeoMapPointShape>;
  },
  categories: string[],
  fill: (value: unknown) => string,
  textColor: string,
): LegendEntry[] {
  const { color, shape, shapes, colorSwatchShape } = profiles;
  const sharedField = color && color.type !== 'quantitative' && color.field === shape?.field;
  if (sharedField)
    return [...shapes].map(([label, shape]) => ({ label, color: fill(label), shape }));

  const colors = categories.map((label) => ({
    label,
    color: fill(label),
    shape: colorSwatchShape,
  }));
  const shapeFill = color ? textColor : fill(undefined);
  return [...colors, ...[...shapes].map(([label, shape]) => ({ label, color: shapeFill, shape }))];
}

/**
 * Legend title: what the colors mean, plus the unit the format implies.
 * A key with bare numbers on it is the single most common newsroom map defect.
 */
function legendTitleFor(colorEncoding: EncodingChannel): string | undefined {
  const base = colorEncoding.title ?? colorEncoding.field;
  if (!base) return undefined;
  const format = colorEncoding.format;
  if (typeof format === 'string') {
    if (format.includes('%')) return `${base} (%)`;
    if (format.includes('$')) return `${base} ($)`;
  }
  return base;
}

function hasRegionGeometry(geometry: GeoJSON.Geometry | null): boolean {
  return (
    geometry?.type === 'Polygon' ||
    geometry?.type === 'MultiPolygon' ||
    (geometry?.type === 'GeometryCollection' && geometry.geometries.some(hasRegionGeometry))
  );
}

function windingRepairWarning(rewound: Array<string | number>): CompileWarning {
  const featureIds = rewound.slice(0, 5);
  return {
    code: 'WINDING_REPAIRED',
    message: `Repaired ring winding for ${rewound.length} feature(s): ${featureIds.join(', ')}.`,
    context: { featureIds, count: rewound.length },
  };
}

export const GEO_MAP_KIND = {
  check: checkMap,
  type: 'map',
  validate: validateGeoMapSpec,
  normalize: normalizeGeoMapSpec,
};

export const GEO_MAP_WRONG_TYPE =
  'compileGeoMap received a non-map spec. Use compileChart, compileTileMap, compileSankey, or compileBarList instead.';

/**
 * Compile a map spec into a GeoMapLayout. A spec with `encoding.time` or `points.time`
 * compiles one frame of its playback: `options.playbackT`, else the final period.
 *
 * @throws The validation error for an invalid spec, and `GeoViewGeometryError` when the
 * authored views have no positive frame.
 */
export function compileGeoMap(spec: unknown, options: CompileOptions): GeoMapLayout {
  if (hasMapTimeEncoding(spec)) return compileGeoMapAtPlayhead(spec, options);
  const ignored = playbackWithoutTimeWarning(spec, 'encoding.time or points.time');
  if (ignored) emitSpecWarnings([ignored], options.onWarn);
  return compileGeoMapFrame(spec, options);
}

type GeoMapFrameScope = GeoMapPlaybackScope & {
  reservePeriodLabel?(frame: Pick<GeoMapLayout, 'area' | 'features' | 'theme'>): Rect | undefined;
};

/**
 * Compile one geo map frame. `scope` is how a playback run freezes the scales over every
 * period and reads them back; without it this is the plain static compile of authored
 * input. A frame compiled with `scope` must derive from a spec its run checked.
 *
 * @throws The validation error for an invalid spec, and `GeoViewGeometryError` when the
 * authored views have no positive frame.
 */
export function compileGeoMapFrame(
  authored: unknown,
  optionsInput: CompileOptions,
  scope?: GeoMapFrameScope,
): GeoMapLayout {
  // Authored input is checked and its paint resolved once here, not on the second fit a width
  // key can need; a playback frame derives from a run that did both.
  if (!scope) assertAuthoredKind(authored, GEO_MAP_KIND, GEO_MAP_WRONG_TYPE);
  const painted = scope
    ? { spec: authored, options: optionsInput }
    : resolveHeadlessPaint(authored, optionsInput);
  const { spec } = painted;
  const options = orientDiagnostics(spec, applySpecSize(spec, painted.options));
  const events: Array<() => void> = [];
  // A width key can require a second fit once mark bounds are known. Publish
  // diagnostics only for the frame the caller receives.
  const canRetry = !!spec && typeof spec === 'object' && 'lines' in spec;
  const { onDiagnostic } = options;
  const fitOptions: CompileOptions = canRetry
    ? {
        ...options,
        onDiagnostic: onDiagnostic && ((diagnostic) => events.push(() => onDiagnostic(diagnostic))),
      }
    : options;
  try {
    return compileGeoMapImpl(
      spec,
      fitOptions,
      scope,
      canRetry
        ? () => {
            events.length = 0;
            return compileGeoMapImpl(spec, fitOptions, scope, undefined, true);
          }
        : undefined,
    );
  } catch (error) {
    if (error instanceof GeoViewGeometryError)
      fitOptions.onDiagnostic?.({
        code: error.code,
        message: error.message,
        path: '/geo',
        severity: 'warning',
        status: 'failed',
        origin: 'author',
        viewport: { width: options.width, height: options.height },
      });
    throw error;
  } finally {
    for (const emit of events) emit();
  }
}

/** Report a legend placement problem at `orient` when that is what the author wrote. */
function orientDiagnostics(spec: unknown, options: CompileOptions): CompileOptions {
  const { onDiagnostic } = options;
  const legend = (spec as { legend?: LegendConfig } | null)?.legend;
  if (!onDiagnostic || legend?.orient === undefined || legend.position !== undefined)
    return options;
  return {
    ...options,
    onDiagnostic: (diagnostic) =>
      onDiagnostic(
        diagnostic.path === '/legend/position'
          ? { ...diagnostic, path: '/legend/orient' }
          : diagnostic,
      ),
  };
}

/** Feature id per data key, joining one row per key the way the choropleth joins its data. */
function joinPlaybackKeys(
  geoFeatures: GeoJSON.Feature[],
  keyRows: Array<Record<string, unknown>> | undefined,
  mapSpec: NormalizedGeoMapSpec,
): Map<string, string | number> {
  const keyField = mapSpec.encoding.key?.field;
  const featureIds = new Map<string, string | number>();
  if (!keyRows || !keyField) return featureIds;
  const features = geoFeatures.map((f) => ({
    id: f.id as string | number,
    properties: (f.properties ?? {}) as Record<string, unknown>,
  }));
  const { joined } = joinDataToFeatures(features, keyRows, keyField, mapSpec.geo.idField);
  for (const [featureId, row] of joined) featureIds.set(String(row[keyField]), featureId);
  return featureIds;
}

/**
 * Rows whose color values set the region scale: only rows that join a region, so a row
 * drawn nowhere can't move the class breaks (#206). Playback rows repeat each key once
 * per period by design, so they are filtered by key rather than re-joined.
 */
function rowsColoringRegions(
  mapSpec: NormalizedGeoMapSpec,
  geoFeatures: GeoJSON.Feature[],
  joined: Map<string | number, Record<string, unknown>>,
  playbackRows: Array<Record<string, unknown>> | undefined,
): Array<Record<string, unknown>> {
  const keyField = mapSpec.encoding.key?.field;
  if (!keyField) return playbackRows ?? mapSpec.data;
  if (!playbackRows) return [...new Set(joined.values())];
  const features = geoFeatures.map((f) => ({
    id: f.id as string | number,
    properties: (f.properties ?? {}) as Record<string, unknown>,
  }));
  const keyedRows = playbackRows.filter((row) => row[keyField] != null);
  const named = keysNamingFeatures(
    features,
    keyedRows.map((row) => String(row[keyField])),
    mapSpec.geo.idField,
  );
  return keyedRows.filter((row) => named.has(String(row[keyField])));
}

/**
 * Join warnings that say something true about this map. Unmatched keys and features
 * describe region fills, so they only apply with a region color; an overlay-only
 * map leaves every region unjoined on purpose (#194).
 */
function regionJoinWarnings(
  mapSpec: NormalizedGeoMapSpec,
  warnings: CompileWarning[],
): CompileWarning[] {
  const fillsRegions = !!mapSpec.encoding.color;
  const basemapOnly = mapSpec.data.length === 0 && !!(mapSpec.points || mapSpec.lines);
  return warnings.filter((warning) => {
    if (warning.code === 'UNMATCHED_DATA_KEYS') return fillsRegions;
    if (warning.code === 'UNMATCHED_FEATURES') return fillsRegions && !basemapOnly;
    return true;
  });
}

function compileGeoMapImpl(
  spec: unknown,
  options: CompileOptions,
  scope: GeoMapFrameScope | undefined,
  retrySizeKey?: () => GeoMapLayout,
  useSizeGutter = false,
): GeoMapLayout {
  // 1. Sugar expansion + validate + normalize. compileGeoMapFrame checked the authored
  // structure, or the playback run did for the spec this frame derives from.
  assertKindType(spec, GEO_MAP_KIND.type, GEO_MAP_WRONG_TYPE);
  const sugarWarnings: string[] = [];
  const { spec: mapSpec, warnings } = normalizeCheckedKind(
    expandTypedSpecSugar(spec, sugarWarnings),
    GEO_MAP_KIND,
  );
  const lines = mapSpec.lines;
  const colorEncoding = lines && mapSpec.data.length === 0 ? undefined : mapSpec.encoding.color;
  if (!useSizeGutter) {
    layoutWarnings(options, 'map-normalization', '/annotations', [...sugarWarnings, ...warnings]);
    layoutWarnings(
      options,
      'locale',
      '/locale',
      localeWarnings(mapSpec.locale ?? options.theme?.locale ?? mapSpec.theme?.locale),
    );
  }

  // 2. Infer from the authored extent before conversion can change the measured bounds.
  const projectionSpec = mapSpec.geo.projection ?? resolveDefaultProjection(mapSpec.geo.features);
  const topologyOptions = mapTopologyOptions(mapSpec.geo);
  const { topology, rewound } = resolveMapTopology(mapSpec.geo.features, topologyOptions);
  const compileWarnings: CompileWarning[] = [];
  // `points.color` is either a field channel (scale, key, tooltip) or one fixed
  // fill; split once so every reader below sees only the shape it handles.
  const rawPointColor = mapSpec.points?.color;
  const colorObject =
    typeof rawPointColor === 'object' && rawPointColor ? rawPointColor : undefined;
  const pointColor = colorObject && 'field' in colorObject ? colorObject : undefined;
  const pointFixedFill = colorObject && 'value' in colorObject ? colorObject.value : undefined;
  warnMapColorOptions(mapSpec.encoding.color, pointColor, options.dev, compileWarnings);

  // Resolve watermark. Like a chart's, the default brand band auto-hides on
  // containers under 200px tall (compile/display-defaults.ts watermarkResolver):
  // on a dashboard tile it would take the room the geography needs.
  // An explicit spec or host watermark wins at any height.
  const rawWatermark = spec.watermark;
  const heightClass = getHeightClass(options.height);
  const defaultWatermark = heightClass !== 'minimal' && heightClass !== 'cramped';
  const watermark =
    rawWatermark !== undefined ? mapSpec.watermark : (options.watermark ?? defaultWatermark);

  // 3. Resolve theme
  const theme: ResolvedTheme = resolveCompileTheme(mapSpec.theme, options, mapSpec.locale);
  // Categorical fills keep the vivid light palette on a dark canvas.
  const lightPalette = options.darkMode
    ? resolveCompileTheme(mapSpec.theme, { ...options, darkMode: false }, mapSpec.locale).colors
        .categorical
    : theme.colors.categorical;
  const isDarkMode = options.darkMode;

  // Chrome and legends share the same responsive gutter.
  const padding =
    getBreakpoint(options.width) === 'compact'
      ? Math.max(HPAD_COMPACT_MIN, Math.round(theme.spacing.padding * HPAD_COMPACT_FRACTION))
      : theme.spacing.padding;

  // 4-5. Chrome and drawing area
  // In 'grow' mode the plot keeps the full height budget (chrome is not
  // subtracted). The returned SVG height is already content-driven (it sums
  // chrome.bottomHeight + content + padding below), so it grows naturally when
  // the plot area is taller. In the default 'subtract' mode this is unchanged.
  const chromeLayout = resolveChromeLayout(mapSpec, options);
  const { chrome, area: chromeArea } = fitGeoMapChrome(
    (mode) =>
      computeChrome(
        mapSpec.chrome,
        theme,
        options.width,
        options.measureText,
        mode,
        padding,
        watermark,
        0,
        // The cramped 100-199px range shrinks the default title, as on charts
        // (layout/plan.ts), so a tile keeps its label instead of losing the map.
        heightClass === 'cramped',
      ),
    (resolved) =>
      geoMapFullArea(
        options.width,
        options.height,
        padding,
        resolved.topHeight,
        resolved.bottomHeight,
        chromeLayout,
      ),
    chromeLayout !== 'grow' && !!mapSpec.chrome,
    (mode) =>
      options.onDiagnostic?.({
        code: 'MAP_CHROME_REDUCED',
        severity: 'info',
        status: 'failed',
        path: '/chrome',
        viewport: { width: options.width, height: options.height },
        origin: 'author',
        message: `Full chrome would leave the map under ${MIN_GEO_MAP_HEIGHT}px of height; using ${mode} chrome.`,
      }),
  );
  let fullArea = chromeArea;

  // Insets scaled or dropped to fit are reported like any other compile warning, plus a
  // diagnostic at the inset's spec path and one per callout anchored to a dropped inset.
  // Rows of an inset that keeps its features on the main map stay drawn there when it drops.
  const insetPointRowCount = (inset: GeoInset) =>
    mapSpec.points?.feature || inset.removeFromMain === false
      ? 0
      : selectGeoInsetPoints(mapSpec.points?.data ?? [], inset, mapSpec.points?.key?.field).length;
  const reportInsetFallback = (
    fit: Pick<GeoInsetFit<GeoInsetCaptionEntry>, 'scaled' | 'dropped'>,
  ) => {
    const authoredIndex = new Map((mapSpec.geo.insets ?? []).map((inset, i) => [inset.id, i]));
    const diagnose = (code: string, message: string, path: string) =>
      options.onDiagnostic?.({
        code,
        message,
        severity: 'warning',
        status: 'failed',
        path,
        origin: 'author',
        viewport: { width: options.width, height: options.height },
      });
    for (const { id, code, message, context } of geoInsetFallbackWarnings(
      fit,
      insetPointRowCount,
    )) {
      compileWarnings.push({ code, message, context });
      diagnose(code, message, `/geo/insets/${authoredIndex.get(id)}`);
    }
    const droppedIds = new Set(fit.dropped.map((inset) => inset.id));
    for (const [index, callout] of (mapSpec.callouts ?? []).entries()) {
      const viewId = callout.anchor?.viewId;
      if (viewId === undefined || !droppedIds.has(viewId)) continue;
      const message = `Callout "${callout.id}" is anchored to inset "${viewId}", which was not drawn, so it has no map anchor.`;
      compileWarnings.push({
        code: 'GEO_INSET_ANCHOR_DROPPED',
        message,
        context: { id: callout.id, viewId },
      });
      diagnose('GEO_INSET_ANCHOR_DROPPED', message, `/callouts/${index}/anchor/viewId`);
    }
  };
  // 6. Decode the resolved topology for the main view and its optional fit object.
  const nonInsetViewsEnabled =
    mapSpec.geo.objectKey !== undefined ||
    mapSpec.geo.fitObjectKey !== undefined ||
    mapSpec.geo.sourcePlane !== undefined ||
    !!mapSpec.geo.detailLayers?.length;
  const viewsEnabled = nonInsetViewsEnabled || !!mapSpec.geo.insets?.length;
  const primary = decodeTopologyViewSource(topology, mapSpec.geo.objectKey);
  const viewSources = viewsEnabled
    ? resolveGeoViewSources(
        { ...mapSpec.geo, features: topology, projection: projectionSpec },
        primary,
      )
    : undefined;
  const objectKey = primary.objectKey;
  const geoCollection = primary.collection;
  // A feature with no geometry still joins its row; points and lines are not regions.
  const geoFeatures = geoCollection.features.filter(
    ({ geometry }) => geometry === null || hasRegionGeometry(geometry),
  );
  // The source may hold objects this map does not draw; report repairs to drawn features only.
  const drawnIds = new Set(geoFeatures.map((feature) => String(feature.id)));
  const repairedIds = rewound.filter((id) => drawnIds.has(String(id)));
  if (options.dev && repairedIds.length) compileWarnings.push(windingRepairWarning(repairedIds));
  const insetSelection = viewSources
    ? selectGeoInsetFeatures(geoFeatures, mapSpec.geo.insets ?? [])
    : undefined;
  // Nothing drawable still has data to describe: the alt text names it.
  const description =
    spec.a11y &&
    typeof spec.a11y === 'object' &&
    'description' in spec.a11y &&
    typeof spec.a11y.description === 'string'
      ? spec.a11y.description
      : undefined;
  const authoredDescription = description?.trim() ? description : undefined;
  // An empty frame fits no projection, so it can only count every decoded region.
  const emptyAltText =
    authoredDescription ??
    describeGeoMap(geoFeatures.length, colorEncoding, mapSpec.points?.data.length ?? 0);
  // Only labels that can remain in the inventory warrant compiling an empty map.
  const retainEmptyInventory =
    mapSpec.encoding.text || mapSpec.points?.text || mapSpec.callouts?.length;
  if ((fullArea.width <= 0 || fullArea.height <= 0) && !retainEmptyInventory) {
    return emptyLayout(chrome, theme, options, watermark, emptyAltText, compileWarnings);
  }

  // Join before measuring keys; missingness does not depend on projection.
  // Join data to features (skip when no key channel, e.g. basemap-only mode)
  let joinWarnings: CompileWarning[] = [];
  let joined = new Map<string | number, Record<string, unknown>>();
  if (mapSpec.encoding.key) {
    const featureObjs = geoFeatures.map((f) => ({
      id: f.id as string | number,
      properties: (f.properties ?? {}) as Record<string, unknown>,
    }));
    const joinResult = joinDataToFeatures(
      featureObjs,
      mapSpec.data,
      mapSpec.encoding.key.field,
      mapSpec.geo.idField,
    );
    joined = joinResult.joined;
    joinWarnings = regionJoinWarnings(mapSpec, joinResult.warnings);
  }

  // 8. Legend height reserve
  const mapFields = mapSpec.fields;
  const measureKeyText =
    options.measureText ??
    ((text: string, size: number, weight?: number) => ({
      width: estimateTextWidth(text, size, weight),
      height: size,
    }));
  const preparedLabels = prepareGeoLabels(
    mapSpec,
    geoFeatures,
    joined,
    theme,
    measureKeyText,
    Math.max(1, fullArea.width),
  );
  const noteHeight = preparedLabels?.noteHeight ?? 0;
  fullArea = reserveGeoCalloutNotes(fullArea, noteHeight, chromeLayout);
  const labelDiagnostic = (code: string, message: string, path = '/callouts') =>
    options.onDiagnostic?.({
      code,
      message,
      severity: 'warning',
      status: 'failed',
      path,
      origin: 'author',
      viewport: { width: options.width, height: options.height },
    });
  const emptyWithLabels = () => {
    const empty = emptyLayout(chrome, theme, options, watermark, emptyAltText, compileWarnings);
    if (preparedLabels && retainEmptyInventory) {
      labelDiagnostic(
        'MAP_LABEL_FRAME_UNFIT',
        'The authored labels or note capacity leave no map viewport; complete authored text remains in the inventory and note slots.',
      );
      const area = { x: Math.max(0, fullArea.x), y: Math.max(0, fullArea.y), width: 0, height: 0 };
      empty.area = area;
      empty.labels = compilePreparedGeoLabels(
        preparedLabels,
        geoFeatures,
        undefined,
        [],
        [],
        area,
        [],
        0,
        labelDiagnostic,
      );
      if (chromeLayout !== 'subtract')
        empty.height = Math.max(empty.height, area.y + noteHeight + chrome.bottomHeight + padding);
    }
    return empty;
  };
  if (fullArea.width <= 0 || fullArea.height <= 0) {
    // No positive frame draws no map and none of its insets.
    if (viewSources && mapSpec.geo.insets?.length)
      reportInsetFallback({ scaled: [], dropped: [...mapSpec.geo.insets] });
    return emptyWithLabels();
  }
  const showLegend = mapSpec.legend?.show !== false;
  // Channel-level `legend: null` suppresses the choropleth legend (the VL
  // idiom) — without this, basemap-only maps (empty data + points layer)
  // reserved a phantom swatch row that letterboxed the map.
  const showChoroplethLegend = showLegend && colorEncoding?.legend !== null;
  // The same idiom per point channel. A hidden color key keeps the marks'
  // colors (they read `pointColor`); only the key inputs read `legendPointColor`.
  const showPointColorLegend = showLegend && pointColor?.legend !== null;
  const showPointSizeLegend = showLegend && mapSpec.points?.size?.legend !== null;
  const legendPointColor = showPointColorLegend ? pointColor : undefined;
  const legendPointColorChannel =
    legendPointColor?.type === 'quantitative' ? legendPointColor : undefined;
  const isQuantitative = colorEncoding?.type === 'quantitative';
  const legendPosition = mapSpec.legend?.position === 'bottom' ? 'bottom' : 'top';
  // 'top-left' floats the point legend inside the map area (own backdrop, no
  // height reserve) so the geography keeps the full frame.
  const pointLegendOverlay = mapSpec.legend?.position === 'top-left';

  // Compute legend block height. For quantitative maps, use the continuous
  // legend infrastructure; for categorical, estimate a single swatch row.
  let legendBlockHeight = 0;
  let legendTitle: string | undefined;
  let continuousContent: ReturnType<typeof mapColorLegendContent> = null;
  let featureColorScale: MapColorScale | undefined;
  if (colorEncoding && isQuantitative) {
    const colorValues: number[] = [];
    for (const row of rowsColoringRegions(mapSpec, geoFeatures, joined, scope?.colorRows)) {
      const value = finiteNumber(row[colorEncoding.field]);
      if (value !== undefined) colorValues.push(value);
    }
    featureColorScale = resolveMapColorScale(
      colorValues,
      colorEncoding,
      theme,
      'quantize',
      compileWarnings,
    );
    if (showChoroplethLegend) {
      continuousContent = mapColorLegendContent(
        colorValues,
        colorEncoding,
        featureColorScale,
        theme,
        fullArea.width,
      );
    }
    if (continuousContent) {
      const caption = mapLegendCaptionCandidate(colorEncoding, mapFields?.[colorEncoding.field]);
      legendTitle = caption.title || undefined;
      const labelRowHeight = Math.ceil(theme.fonts.sizes.small * 1.3);
      const titleRowHeight = legendTitle ? labelRowHeight : 0;
      legendBlockHeight =
        titleRowHeight +
        continuousContent.barHeight +
        CONTINUOUS_LABEL_GAP +
        labelRowHeight * (continuousContent.labelRows ?? 1);
    }
  }
  if (colorEncoding && !isQuantitative && showChoroplethLegend)
    legendTitle =
      mapLegendCaptionCandidate(colorEncoding, mapFields?.[colorEncoding.field]).title || undefined;
  const featureClasses =
    featureColorScale?.kind === 'classed' ? featureColorScale.classes : undefined;
  if (continuousContent) {
    const barWidth = Math.min(
      fullArea.width,
      350,
      continuousContent.barWidth * Math.max(1, theme.fonts.sizes.small / 12),
    );
    const ratio = barWidth / continuousContent.barWidth;
    continuousContent = {
      ...continuousContent,
      barWidth,
      bins: continuousContent.bins.map((bin) => ({
        ...bin,
        x: bin.x * ratio,
        width: bin.width * ratio,
      })),
      ticks: continuousContent.ticks.map((tick) => ({ ...tick, x: tick.x * ratio })),
    };
  }
  const keyStyle: TextStyle = {
    fontFamily: theme.fonts.family,
    fontSize: theme.fonts.sizes.small,
    fontWeight: theme.fonts.weights.normal,
    fill: theme.colors.neutral.secondary,
    lineHeight: 1.35,
  };
  const keyTextWidth = Math.min(fullArea.width, Math.max(continuousContent?.barWidth ?? 220, 350));
  const titlePlan = legendTitle
    ? measureGeoKeyText(
        legendTitle,
        keyTextWidth,
        { ...keyStyle, fontWeight: theme.fonts.weights.medium },
        measureKeyText,
      )
    : undefined;
  const unit = colorEncoding
    ? mapLegendCaptionCandidate(colorEncoding, mapFields?.[colorEncoding.field]).unit
    : undefined;
  const unitPlan =
    showChoroplethLegend && colorEncoding && unit
      ? measureGeoKeyText(unit, keyTextWidth, keyStyle, measureKeyText)
      : undefined;
  const keyFormat = colorEncoding?.format
    ? buildD3Formatter(colorEncoding.format, theme.locale)
    : undefined;
  const neutralContext = featureClasses
    ? mapNeutralClassContext(
        featureClasses,
        keyFormat ?? ((value) => formatNumber(value, theme.locale)),
        Object.values(theme.colors.diverging).map(
          (colors) => colors[Math.floor(colors.length / 2)],
        ),
      )
    : undefined;
  if (continuousContent && neutralContext) {
    const barHeight = Math.max(continuousContent.barHeight, Math.ceil(keyStyle.fontSize * 1.35));
    legendBlockHeight += barHeight - continuousContent.barHeight;
    continuousContent = { ...continuousContent, barHeight };
  }
  const contextPlan =
    continuousContent && neutralContext
      ? measureGeoKeyText(neutralContext.caption, keyTextWidth, keyStyle, measureKeyText)
      : undefined;
  const oldTitleHeight = legendTitle ? Math.ceil(theme.fonts.sizes.small * 1.3) : 0;
  const titleHeight = (titlePlan?.height ?? 0) + (unitPlan?.height ?? 0);
  const contextHeight = contextPlan ? contextPlan.height + 8 : 0;
  const hasNoData =
    colorEncoding &&
    isQuantitative &&
    (scope?.noDataEver ||
      geoFeatures.some(
        (feature) =>
          finiteNumber(joined.get(feature.id as string | number)?.[colorEncoding.field]) ===
          undefined,
      ));
  const noDataRowHeight =
    continuousContent && hasNoData ? Math.ceil(keyStyle.fontSize * 1.35) + 8 : 0;
  if (continuousContent)
    legendBlockHeight += titleHeight - oldTitleHeight + contextHeight + noDataRowHeight;
  if (legendBlockHeight === 0 && showChoroplethLegend && colorEncoding && !isQuantitative) {
    const labelHeight = Math.ceil(theme.fonts.sizes.small * 1.3);
    // The legend wraps once the entries run past the frame, so reserve every
    // row it will use. Categories come from the spec rows (the join hasn't run
    // yet); a row that matches no feature can only over-count, which costs a
    // little whitespace rather than clipping the legend. The "No data" block is
    // always counted for the same reason -- whether the map has holes is not
    // known until the marks are built.
    const labelStyle = categoricalLegendLabelStyle(theme);
    const widths = collectCategories(
      mapSpec.data,
      colorEncoding.field,
      colorEncoding.scale?.domain,
    ).map((cat) => categoricalEntryWidth(cat, labelStyle));
    widths.push(noDataBlockWidth(labelStyle));
    const placed = wrapCategoricalEntries(widths, fullArea.width);
    const rows = placed.length > 0 ? placed[placed.length - 1].row + 1 : 1;
    legendBlockHeight = titleHeight + rows * (Math.max(10, labelHeight) + 6);
  }

  const prepareActiveKey = (
    channel: EncodingChannel | undefined,
    rows: Array<Record<string, unknown>>,
    scale: MapColorScale | undefined,
  ) => {
    const labels: Record<string, string[]> = {};
    let lines = 1,
      width = 0;
    if (mapSpec.colorKey?.activeValue && channel) {
      const format =
        buildD3Formatter(channel.format, theme.locale) ??
        ((value) => formatNumber(value, theme.locale));
      const clamp = mapColorKeyClampDomain(channel, scale);
      for (const raw of [undefined, ...rows.map((row) => row[channel.field])]) {
        const value = finiteNumber(raw);
        const exact =
          raw == null || (channel.type === 'quantitative' && value === undefined)
            ? 'No data'
            : channel.type === 'quantitative'
              ? format(value!)
              : raw === ''
                ? '(empty)'
                : String(raw);
        const outside = value !== undefined && clamp && (value < clamp[0] || value > clamp[1]);
        const text = `A: ${exact}${outside ? ' · outside displayed range' : ''}`;
        const plan = measureGeoKeyText(
          text,
          Math.min(fullArea.width, 220),
          keyStyle,
          measureKeyText,
        );
        labels[`${typeof raw}:${String(raw)}`] = plan.lines;
        lines = Math.max(lines, plan.lines.length);
        width = Math.max(
          width,
          ...plan.lines.map(
            (line) => measureKeyText(line, keyStyle.fontSize, keyStyle.fontWeight).width,
          ),
        );
      }
    }
    return { labels, lines, width };
  };
  const featureActivePlan = prepareActiveKey(colorEncoding, mapSpec.data, featureColorScale);
  const featureKeyExtra =
    showChoroplethLegend && colorEncoding && legendBlockHeight > 0
      ? geoColorKeyReserve(mapSpec.colorKey, theme.fonts.sizes.small, featureActivePlan.lines)
      : 0;
  legendBlockHeight += featureKeyExtra;
  const choroplethLegendBlockHeight = legendBlockHeight;
  // The theme's own neutral ramp, so a warm or cool theme gets a warm or cool
  // "no data" gray instead of an uninvited zinc.
  const neutralFill = theme.colors.mapNoDataFill ?? theme.colors.neutral[100];
  const shapeSpec = mapSpec.points?.shape;
  const fixedPointShape = typeof shapeSpec === 'string' ? shapeSpec : 'circle';
  const shapeChannel = typeof shapeSpec === 'object' ? shapeSpec : undefined;
  const pointColorChannel = pointColor?.type === 'quantitative' ? pointColor : undefined;
  const pointScaleRows = scope?.pointRows ?? mapSpec.points?.data ?? [];
  const categoryShapes = pointShapeCategories(
    shapeChannel,
    pointScaleRows,
    options.dev ? compileWarnings : undefined,
  );
  const assignedShapes = [...new Set(categoryShapes.values())];
  const sizeShape = assignedShapes.length === 1 ? assignedShapes[0] : fixedPointShape;
  const sizeKeyShape = sizeShape === 'circle' ? undefined : sizeShape;
  const hasSpikes = fixedPointShape === 'spike' || assignedShapes.includes('spike');
  const pointSizes = pointSizeScales(mapSpec.points, pointScaleRows, sizeShape, hasSpikes);
  const pointColorValues = pointColorChannel
    ? pointScaleRows.flatMap((row) => {
        const value = finiteNumber(row[pointColorChannel.field]);
        return value === undefined ? [] : [value];
      })
    : [];
  const pointColorScale = pointColorChannel
    ? resolveMapColorScale(pointColorValues, pointColorChannel, theme, 'quantile', compileWarnings)
    : undefined;
  const lineScales =
    lines &&
    resolveLineScales(lines, { theme, locale: theme.locale, fields: mapFields, dev: options.dev });
  if (lineScales) compileWarnings.push(...lineScales.warnings);
  const requestedSide = mapSpec.legend?.position;
  const sidePosition =
    requestedSide === 'right' || requestedSide === 'bottom-right' ? requestedSide : undefined;
  const sizeDefaults =
    sizeShape === 'spike' ? SIZE_SCALE_DEFAULTS.mapSpike : SIZE_SCALE_DEFAULTS.mapPoint;
  const sizeContent =
    showPointSizeLegend && mapSpec.points?.size
      ? computeSizeLegendContent(
          {
            ...mapSpec.points.size,
            title: (() => {
              const caption = mapLegendCaptionCandidate(
                mapSpec.points.size!,
                mapFields?.[mapSpec.points.size!.field],
              );
              return [caption.title, caption.unit].filter(Boolean).join('\n');
            })(),
          },
          pointScaleRows,
          theme,
          {
            ...sizeDefaults,
            zeroBased: sizeShape === 'spike',
          },
        )
      : null;
  const sideLabelStyle: TextStyle = {
    fontFamily: theme.fonts.family,
    fontSize: theme.fonts.sizes.small,
    fontWeight: theme.fonts.weights.normal,
    fill: theme.colors.text,
    lineHeight: 1.3,
  };
  const measureSideText =
    options.measureText ??
    ((text: string, size: number, weight?: number) => ({
      width: estimateTextWidth(text, size, weight),
      height: size,
    }));
  const sizeKeyWidth = fullArea.width - OVERLAY_LEGEND_INSET * 2;
  const maxSizeKeyWidth = sidePosition ? Math.min(260, sizeKeyWidth) : sizeKeyWidth;
  const measuredSizeContent = sizeContent
    ? sizeKeyShape
      ? measureGeoShapeSizeKey(
          sizeContent,
          sizeKeyShape,
          sideLabelStyle,
          measureSideText,
          maxSizeKeyWidth,
        )
      : measureGeoSizeKey(sizeContent, sideLabelStyle, measureSideText, maxSizeKeyWidth)
    : null;
  const widthScale = lineScales?.widthScale;
  const lineSizeContent =
    showLegend && lines?.size && lines.size.legend !== null && lineScales?.sizeVaries && widthScale
      ? computeLineSizeLegendContent(widthScale, lines.size, theme, {
          locale: theme.locale,
          fields: mapFields,
          measureText: options.measureText,
          maxWidth: Math.max(0, Math.min(260, maxSideGeoMapKeyWidth(fullArea.width))),
        })
      : null;
  const sizeStackGap = measuredSizeContent && lineSizeContent ? SIZE_LEGEND_STACK_GAP : 0;
  const sizeStackWidth = Math.max(measuredSizeContent?.width ?? 0, lineSizeContent?.width ?? 0);
  const sizeStackHeight =
    (measuredSizeContent?.height ?? 0) + (lineSizeContent?.height ?? 0) + sizeStackGap;
  const overlayFrameWidth = useSizeGutter
    ? (reserveSideGeoMapArea(fullArea, sizeStackWidth, sizeStackHeight, 'right')?.area.width ??
      fullArea.width)
    : fullArea.width;
  const overlayWidth = overlayFrameWidth - OVERLAY_LEGEND_INSET * 2;
  const pointClasses = pointColorScale?.kind === 'classed' ? pointColorScale.classes : undefined;
  const pointContinuousContent = legendPointColorChannel
    ? mapColorLegendContent(
        pointColorValues,
        legendPointColorChannel,
        pointColorScale,
        theme,
        pointLegendOverlay ? overlayWidth : fullArea.width,
      )
    : null;

  const planOverlayCaption = (
    channel: EncodingChannel | undefined,
    width = pointLegendOverlay ? Math.max(1, Math.min(overlayWidth, keyTextWidth)) : keyTextWidth,
  ) =>
    measureOverlayKeyCaption(channel, channel && mapFields?.[channel.field], {
      width,
      style: keyStyle,
      titleWeight: theme.fonts.weights.medium,
      measure: measureKeyText,
    });
  const pointCaption = planOverlayCaption(legendPointColor ?? shapeChannel);
  const shapeCaption = planOverlayCaption(
    legendPointColor && shapeChannel && legendPointColor.field !== shapeChannel.field
      ? shapeChannel
      : undefined,
  );
  const pointTitleHeight = pointCaption.height;
  const pointTextRows = pointCaption.rows;
  const pointCategoryColorCaption = legendPointColorChannel
    ? planOverlayCaption(undefined)
    : pointCaption;
  const pointCategoryRowHeight = Math.max(
    CATEGORICAL_ROW_HEIGHT,
    Math.ceil(theme.fonts.sizes.small * 1.2),
  );
  const categoricalPointColor =
    pointColor && pointColor.type !== 'quantitative' ? pointColor : undefined;
  const pointColorCategories = categoricalPointColor
    ? collectCategories(
        pointScaleRows,
        categoricalPointColor.field,
        categoricalPointColor.scale?.domain,
      )
    : [];
  const authoredColors = categoricalPointColor?.scale?.range;
  const pointPalette =
    Array.isArray(authoredColors) && authoredColors.every((color) => typeof color === 'string')
      ? authoredColors
      : lightPalette;
  const paletteFill = new Map(
    pointColorCategories.map((label, index) => [label, pointPalette[index % pointPalette.length]]),
  );
  const pointFill = pointFillFor(
    pointColor,
    pointColorScale,
    paletteFill,
    pointFixedFill ?? pointPalette[0],
    neutralFill,
  );
  // Color categories drawn in the key; marks keep every category's fill.
  const legendCategoricalPointColor = legendPointColor ? categoricalPointColor : undefined;
  const legendPointColorCategories = legendCategoricalPointColor ? pointColorCategories : [];
  const pointEntries = categoricalPointEntries(
    {
      color: pointColor,
      shape: shapeChannel,
      colorSwatchShape: fixedPointShape,
      shapes: categoryShapes,
    },
    legendPointColorCategories,
    pointFill,
    theme.colors.text,
  );
  // A floating backdrop must measure every entry it draws, including playback's frozen categories.
  const pointCategoryLabels =
    shapeChannel || pointLegendOverlay
      ? pointEntries.map(({ label }) => label)
      : legendCategoricalPointColor
        ? collectCategories(
            mapSpec.points!.data,
            legendCategoricalPointColor.field,
            legendCategoricalPointColor.scale?.domain,
          )
        : [];
  const pointCategoryWidths = pointCategoryLabels.map(
    (label) =>
      CATEGORICAL_SWATCH_SIZE +
      CATEGORICAL_SWATCH_GAP +
      (pointLegendOverlay || pointContinuousContent
        ? measureKeyText(label, theme.fonts.sizes.small, theme.fonts.weights.normal).width
        : estimateTextWidth(label, theme.fonts.sizes.small, theme.fonts.weights.normal)) +
      CATEGORICAL_ENTRY_GAP,
  );
  const shapeCaptionAt = shapeCaption.height ? legendPointColorCategories.length : undefined;
  const pointCategoryRows = wrapCategoricalEntries(
    pointCategoryWidths,
    pointLegendOverlay ? overlayWidth : fullArea.width,
    shapeCaptionAt,
  );
  const pointCategoryEntryTop = (index: number) =>
    pointCategoryColorCaption.height +
    (shapeCaptionAt !== undefined && index >= shapeCaptionAt ? shapeCaption.height : 0);
  const pointCategoryTextRows = (x: number, y: number, row: number, rowHeight: number) => [
    ...pointCategoryColorCaption.rows(x, y),
    ...shapeCaption.rows(x, y + pointCategoryColorCaption.height + row * rowHeight),
  ];
  const pointCategoryRowCount = pointCategoryRows.length
    ? pointCategoryRows[pointCategoryRows.length - 1].row + 1
    : 1;

  const pointActivePlan = prepareActiveKey(
    legendPointColor,
    mapSpec.points?.data ?? [],
    pointColorScale,
  );
  const pointKeyExtra = legendPointColor
    ? geoColorKeyReserve(mapSpec.colorKey, theme.fonts.sizes.small, pointActivePlan.lines)
    : 0;
  const pointBarHeight =
    (pointContinuousContent?.barHeight ?? CONTINUOUS_BAR_HEIGHT) +
    CONTINUOUS_LABEL_GAP +
    Math.ceil(theme.fonts.sizes.small * 1.3) * (pointContinuousContent?.labelRows ?? 1);
  const pointCategoryTitleHeight = pointCategoryColorCaption.height + shapeCaption.height;
  const pointCategoryKeyExtra = legendPointColorChannel ? 0 : pointKeyExtra;
  const pointContinuousHeight = pointTitleHeight + pointKeyExtra + pointBarHeight;
  const pointCategoryHeight =
    pointCategoryTitleHeight +
    pointCategoryRowCount * pointCategoryRowHeight +
    pointCategoryKeyExtra;
  const hasPointCategories = !!legendCategoricalPointColor || pointEntries.length > 0;
  const overlayCategoryStyle: TextStyle = {
    fontFamily: theme.fonts.family,
    fontSize: theme.fonts.sizes.small,
    fontWeight: theme.fonts.weights.normal,
    fill: theme.colors.text,
    lineHeight: 1.2,
  };
  const swatchChipFill = isDarkMode ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)';
  const overlayRangeStyle: TextStyle = { ...sideLabelStyle, fontVariant: 'tabular-nums' };
  const sideRowHeight = Math.max(22, Math.ceil(theme.fonts.sizes.small * 1.3) + 6);
  const sideRangeRowHeight = Math.max(14, Math.ceil(sideLabelStyle.fontSize * 1.3)) + 6;
  const lineKeyPlan = measureLineKeys(showLegend ? lineScales : undefined, {
    theme,
    fields: mapFields,
    availableWidth: pointLegendOverlay ? overlayWidth : fullArea.width,
    keyTextWidth,
    keyStyle,
    categoryStyle: overlayCategoryStyle,
    rangeStyle: overlayRangeStyle,
    measureText: measureKeyText,
    measureSideText,
    rowHeight: pointCategoryRowHeight,
    sideRowHeight,
    sideRangeRowHeight,
    swatchChipFill,
  });

  const lineKeys = lineKeyPlan?.kind === 'unfit' ? null : lineKeyPlan;
  const categoryHeight = (channel: EncodingChannel | undefined, rows: Record<string, unknown>[]) =>
    channel && channel.type !== 'quantitative'
      ? (collectCategories(rows, channel.field, channel.scale?.domain).length + 1) * sideRowHeight
      : 0;
  // Missingness is known after joining; conservatively reserve its full key now,
  // just as categorical reservation counts the potential No data entry.
  const choroplethSideExtent =
    sidePosition && continuousContent
      ? measureGeoContinuousKey({
          content: continuousContent,
          labelStyle: sideLabelStyle,
          measureText: measureSideText,
          title: legendTitle
            ? { text: legendTitle, weight: theme.fonts.weights.medium }
            : undefined,
          noData: { label: 'No data', swatchGap: NO_DATA_SWATCH_GAP, labelGap: NO_DATA_LABEL_GAP },
        })
      : undefined;
  const pointKeyExtent = pointContinuousContent
    ? measureGeoContinuousKey({
        content: pointContinuousContent,
        labelStyle: sideLabelStyle,
        measureText: measureSideText,
      })
    : undefined;
  const pointKeyWidth = Math.max(
    pointKeyExtent?.width ?? 0,
    pointActivePlan.width,
    ...pointTextRows(0, 0).map(
      (row) => measureSideText(row.text, row.style.fontSize, row.style.fontWeight).width,
    ),
  );
  const pointFormatter =
    buildD3Formatter(pointColor?.format, theme.locale) ??
    ((value) => formatNumber(value, theme.locale));
  const sideRangeLabel = (scale: ClassScale, index: number, format: (value: number) => string) => {
    const lo = index ? scale.breaks[index - 1] : undefined;
    const hi = scale.breaks[index];
    return lo === undefined
      ? hi === undefined
        ? 'All finite values'
        : `< ${format(hi)}`
      : hi === undefined
        ? `≥ ${format(lo)}`
        : `${format(lo)} – < ${format(hi)}`;
  };
  const sideLabelWidth = (text: string, weight = sideLabelStyle.fontWeight) =>
    measureSideText(text, sideLabelStyle.fontSize, weight).width;
  const rangeWidth = (scale: ClassScale | undefined, format: (value: number) => string) =>
    scale
      ? Math.max(
          ...scale.colors.map(
            (_, index) => 22 + sideLabelWidth(sideRangeLabel(scale, index, format)),
          ),
        )
      : 0;
  const captionWidth = Math.max(
    0,
    ...(titlePlan?.lines ?? []).map((text) => sideLabelWidth(text, theme.fonts.weights.medium)),
    ...[...(unitPlan?.lines ?? []), ...(contextPlan?.lines ?? [])].map((text) =>
      sideLabelWidth(text),
    ),
    ...[...pointTextRows(0, 0), ...shapeCaption.rows(0, 0)].map(
      (row) => measureSideText(row.text, row.style.fontSize, row.style.fontWeight).width,
    ),
  );
  const measureSideCategory = (text: string, weight: number) =>
    options.measureText?.(text, theme.fonts.sizes.small, weight).width ??
    estimateTextWidth(text, theme.fonts.sizes.small);
  const sideWidth = sidePosition
    ? Math.max(
        captionWidth,
        featureActivePlan.width,
        pointActivePlan.width,
        hasNoData
          ? sideLabelStyle.fontSize +
              NO_DATA_LABEL_GAP +
              measureSideText('No data', sideLabelStyle.fontSize).width
          : 0,
        rangeWidth(featureClasses, keyFormat ?? ((value) => formatNumber(value, theme.locale))),
        rangeWidth(legendPointColorChannel ? pointClasses : undefined, pointFormatter),
        lineKeys?.kind === 'continuous' ? rangeWidth(lineKeys.classes, lineKeys.format) : 0,
        continuousContent?.mode === 'gradient' ? continuousContent.barWidth : 0,
        pointContinuousContent?.mode === 'gradient' ? pointContinuousContent.barWidth : 0,
        lineKeys?.sideContentWidth ?? 0,
        lineKeys?.captionWidth ?? 0,
        sizeStackWidth,
        ...(shapeChannel
          ? pointCategoryLabels.map(
              (label) =>
                CATEGORICAL_SWATCH_SIZE +
                CATEGORICAL_SWATCH_GAP +
                CATEGORICAL_ENTRY_GAP +
                measureSideCategory(label, theme.fonts.weights.normal),
            )
          : []),
        ...[colorEncoding, legendPointColor].flatMap((channel) =>
          channel
            ? [
                measureSideCategory(legendTitleFor(channel) ?? '', theme.fonts.weights.medium),
                ...collectCategories(
                  channel.type === 'quantitative'
                    ? []
                    : channel === colorEncoding
                      ? mapSpec.data
                      : mapSpec.points!.data,
                  channel.field,
                  channel.scale?.domain,
                ).map(
                  (label) =>
                    CATEGORICAL_SWATCH_SIZE +
                    CATEGORICAL_SWATCH_GAP +
                    CATEGORICAL_ENTRY_GAP +
                    measureSideCategory(label, theme.fonts.weights.normal),
                ),
              ]
            : [],
        ),
      )
    : 0;
  const choroplethSideHeight =
    continuousContent?.mode === 'gradient'
      ? choroplethLegendBlockHeight
      : titleHeight +
        featureKeyExtra +
        (continuousContent
          ? contextHeight + noDataRowHeight + continuousContent.bins.length * sideRangeRowHeight
          : categoryHeight(colorEncoding, mapSpec.data));
  const pointContinuousSideHeight = legendPointColorChannel
    ? pointTitleHeight +
      pointKeyExtra +
      (pointContinuousContent?.mode === 'gradient'
        ? pointBarHeight
        : (pointContinuousContent?.bins.length ?? 0) * sideRangeRowHeight)
    : 0;
  const pointCategoricalSideHeight =
    showLegend && hasPointCategories
      ? pointCategoryTitleHeight +
        pointCategoryKeyExtra +
        (pointCategoryLabels.length + 1) * sideRowHeight
      : 0;
  const sideKeyHeights = [
    showChoroplethLegend && colorEncoding ? choroplethSideHeight : 0,
    pointContinuousSideHeight,
    pointCategoricalSideHeight,
    lineKeys?.sideHeight ?? 0,
    sizeStackHeight,
  ].filter((height) => height > 0);
  const sideHeight =
    sideKeyHeights.reduce((sum, height) => sum + height, 0) +
    Math.max(0, sideKeyHeights.length - 1) * 16;
  const pointShapeKeyRow =
    pointContinuousContent && pointEntries.length
      ? planPointShapeKeyRow({
          availableWidth: pointLegendOverlay ? overlayWidth : fullArea.width,
          colorWidth: pointKeyWidth,
          entryWidths: pointCategoryWidths,
          caption: shapeCaption.rows(0, 0),
          measureText: measureKeyText,
        })
      : undefined;
  const separateShapeRowHeight =
    showLegend && !pointLegendOverlay && hasPointCategories && !pointShapeKeyRow
      ? pointCategoryTitleHeight +
        pointCategoryKeyExtra +
        Math.max(10, Math.ceil(theme.fonts.sizes.small * 1.3)) +
        6 +
        8 +
        (pointCategoryRowCount - 1) * pointCategoryRowHeight
      : 0;
  if (!pointLegendOverlay && legendPointColorChannel) {
    legendBlockHeight +=
      (pointShapeKeyRow
        ? Math.max(pointContinuousHeight, pointCategoryHeight)
        : pointContinuousHeight) + 8;
  }
  legendBlockHeight += separateShapeRowHeight;
  if (!pointLegendOverlay && lineKeys) {
    legendBlockHeight += lineKeys.height + (legendBlockHeight > 0 ? 8 : 0);
  }
  const zoom = mapSpec.geo.zoom;
  const zoomLimit =
    typeof zoom === 'object' && zoom?.maxZoom !== undefined ? { maxZoom: zoom.maxZoom } : {};
  const showZoomControls = zoom && (zoom === true || zoom.controls !== false);
  // The caption wraps to the inset's drawn width, which the planner may scale down.
  const measureInsetCaption = (inset: GeoInset, width: number) => {
    const coverage = (insetSelection?.views.get(inset.id) ?? [])
      .map((feature) => String(feature.properties?.name ?? feature.properties?.NAME ?? feature.id))
      .join(', ');
    const caption = `${inset.label} · Separate scale${coverage === inset.label ? '' : ` · ${coverage}`}`;
    const captionPadding = 6;
    const plan = measureGeoKeyText(
      caption,
      Math.max(1, width - captionPadding * 2),
      sideLabelStyle,
      measureSideText,
    );
    return {
      inset,
      coverage,
      labelHeight: plan.height + captionPadding * 2,
      label: {
        width:
          captionPadding * 2 +
          Math.max(
            ...plan.lines.map((line) => measureSideText(line, sideLabelStyle.fontSize).width),
          ),
        height: plan.height + captionPadding * 2,
        lines: plan.lines.map((text, index) => ({
          text,
          x: captionPadding,
          y: captionPadding + sideLabelStyle.fontSize + index * plan.advance,
          style: sideLabelStyle,
        })),
      },
    };
  };
  const {
    frame,
    fit: insetFit,
    shapeRowDropped,
  } = planGeoMapInsetFrame(
    (dropShapeRow) =>
      planGeoMapFrame(
        fullArea,
        legendBlockHeight - (dropShapeRow ? separateShapeRowHeight : 0),
        legendPosition,
        showLegend ? requestedSide : undefined,
        sideWidth,
        sideHeight,
        { width: options.width, height: options.height },
        useSizeGutter ? { width: sizeStackWidth, height: sizeStackHeight } : undefined,
      ),
    viewSources ? (mapSpec.geo.insets ?? []) : undefined,
    !!pointContinuousContent && separateShapeRowHeight > 0,
    measureInsetCaption,
  );
  const viewFrame = insetFit?.viewFrame;
  if (insetFit) reportInsetFallback(insetFit);
  if (shapeRowDropped) legendBlockHeight -= separateShapeRowHeight;
  for (const diagnostic of frame.diagnostics) options.onDiagnostic?.(diagnostic);
  const sideFrame = frame.sideLegend ? { area: frame.area, legend: frame.sideLegend } : null;
  // A band legend that yielded its reservation to the map draws nothing:
  // neither the choropleth key nor a point key in the band. Overlay keys and the
  // size key reserve no band, and they only place where they fit.
  const bandLegendDropped = frame.legendDropped === true;
  const inlineShapeKey = sideFrame ? undefined : pointShapeKeyRow;
  if (bandLegendDropped) legendBlockHeight = 0;
  const drawChoroplethLegend = showChoroplethLegend && !bandLegendDropped;
  const drawPointLegend = showLegend && (pointLegendOverlay || !bandLegendDropped);
  const legendReserveGap = frame.legendReserveGap;
  const mapAreaHeight = frame.area.height;
  const zoomControlBounds = showZoomControls ? geoMapZoomControlsBounds(frame.area) : undefined;
  if (mapAreaHeight <= 0) {
    // The planner already dropped (and reported) every inset; only the other views need a frame.
    if (nonInsetViewsEnabled)
      throw new GeoViewGeometryError(
        'GEO_INSET_SPACE',
        'Authored keys and notes leave no positive geographic frame for the requested views.',
      );
    return emptyWithLabels();
  }

  // 9. Projection + path generator
  // When points are present, inset the projection by the max point radius so
  // circles at the geographic edges don't get clipped by the viewBox.
  const projectionType = projectionName(projectionSpec);
  // Dev-only: identity is the only correct answer for a pre-projected atlas, so
  // the inference is a note about what happened, not a problem to fix. Warning
  // on every production compile would train authors to ignore the channel.
  if (options.dev && mapSpec.geo.projection == null && projectionType === 'identity') {
    compileWarnings.push({
      code: 'PROJECTION_INFERRED',
      message:
        'No geo.projection was given and the boundary source looks pre-projected (its bounding box is ' +
        'outside longitude/latitude range), so projection: "identity" was inferred. ' +
        'Set geo.projection explicitly to silence this.',
      context: { projection: projectionType },
    });
  }
  const pointInset = pointFrameInset(
    mapSpec.points,
    fixedPointShape,
    categoryShapes.values(),
    pointSizes,
  );
  const rootViewport = viewFrame?.rootViewport ?? {
    x: 0,
    y: 0,
    width: frame.area.width,
    height: frame.area.height,
  };
  const removedIds = new Set(
    (mapSpec.geo.insets ?? [])
      .filter((inset) => inset.removeFromMain !== false)
      .flatMap((inset) => inset.featureIds.map(String)),
  );
  const sourceFeatureId = (feature: {
    id?: string | number;
    properties?: Record<string, unknown> | null;
  }) => String(feature.id);
  const fitCollection = viewSources
    ? {
        ...viewSources.fit.collection,
        features: viewSources.fit.collection.features.filter(
          (feature) => !removedIds.has(sourceFeatureId(feature)),
        ),
      }
    : geoCollection;
  if (viewSources && !fitCollection.features.length)
    throw new GeoViewGeometryError(
      'GEO_VIEW_FIT',
      'No primary fit geometry remains after explicit inset removal.',
    );
  if (options.dev && mapSpec.geo.projection == null && projectionType === 'conicEqualArea') {
    const { rotate, parallels } = resolveProjectionParams(projectionSpec, fitCollection);
    compileWarnings.push({
      code: 'PROJECTION_INFERRED',
      message:
        'No geo.projection was given, so projection "conicEqualArea" was inferred. ' +
        `Derived rotation: ${rotate ? `[${rotate.join(', ')}]` : 'unavailable'}. ` +
        `Derived parallels: ${parallels ? `[${parallels.join(', ')}]` : 'unavailable'}.`,
      context: { projection: projectionType, rotate, parallels },
    });
  }
  let projection = createPointPaddedProjection(
    projectionSpec,
    rootViewport.width,
    rootViewport.height,
    fitCollection,
    pointInset,
  );
  let lineMarks: GeoMapLayout['lineMarks'] = [];
  if (lines && lineScales) {
    const planar = projectionType === 'identity';
    const lineContext = {
      planar,
      composite: projectionType === 'albersUsa',
      features: insetSelection?.root ?? geoFeatures,
      idField: mapSpec.geo.idField,
      isRemovedLocation: removedLineLocation(
        geoFeatures.filter((feature) => removedIds.has(String(feature.id))),
        planar,
      ),
      hasInsets: !!mapSpec.geo.insets?.length,
      theme,
      locale: theme.locale,
      fields: mapFields,
    };
    let placed = placeLineMarks(lines, lineScales, { ...lineContext, projection });
    const { width, height } = rootViewport;
    const inset = linePaddedInset(placed.marks, width, height, pointInset);
    if (inset) {
      projection = createPointPaddedProjection(projectionSpec, width, height, fitCollection, inset);
      placed = placeLineMarks(lines, lineScales, {
        ...lineContext,
        projection,
        fittedViewport: { width, height },
      });
    }
    lineMarks = placed.marks;
    compileWarnings.push(...placed.warnings);
  }
  const pathGen = geoPath(projection);

  // 10. Check winding order (skip for identity: geoArea uses spherical math
  // and gives false positives on planar pre-projected coordinates)
  if (mapSpec.geo.rewind === false && projectionType !== 'identity') {
    for (const feat of geoFeatures) {
      const area = geoArea(feat);
      if (area > 2 * Math.PI) {
        const name =
          ((feat.properties as Record<string, unknown> | null)?.name as string) ??
          ((feat.properties as Record<string, unknown> | null)?.NAME as string) ??
          String(feat.id);
        compileWarnings.push({
          code: 'INVERTED_WINDING',
          message:
            `Feature "${name}" has inverted winding order (geoArea > 2π). ` +
            'For regions smaller than a hemisphere, d3-geo expects a clockwise exterior ring. ' +
            'Enable geo.rewind to repair it.',
          context: { featureId: feat.id, featureName: name },
        });
      }
    }
  }

  compileWarnings.push(...joinWarnings);

  // 12. Check for null-projecting features (albersUsa drops territories)
  const droppedFeatures: GeoJSON.Feature[] = [];

  // 13. Build color scale + feature marks
  const formatter =
    buildD3Formatter(mapSpec.encoding?.color?.format, theme.locale) ??
    ((value) => formatNumber(value, theme.locale));
  const formatQuantitative = (value: unknown): string => {
    const number = finiteNumber(value);
    return number === undefined ? 'No data' : formatter(number);
  };
  /** Overlay values use their own channel formats. */
  const formatOverlayValue = (channel: { format?: string }, value: unknown): string => {
    const number = finiteNumber(value);
    if (number === undefined) return 'No data';
    return (
      buildD3Formatter(
        typeof channel.format === 'string' ? channel.format : undefined,
        theme.locale,
      ) ?? ((value) => formatNumber(value, theme.locale))
    )(number);
  };
  // A solid neutral is indistinguishable from the middle class of a diverging
  // ramp (redBlue's center is #f7f7f7), so holes in the join get a diagonal
  // hatch over the same neutral. Only under a color encoding: a basemap-only
  // map has no data to be missing, and hatching every country would be noise.
  const noDataPattern: ResolvedFillPattern = {
    type: 'diagonal',
    base: neutralFill,
    line:
      theme.colors.mapNoDataHatch ??
      // The hatch is translucent. Use the stronger of the two endpoint inks.
      (contrastRatio(theme.colors.text, neutralFill) >=
      contrastRatio(theme.colors.neutral.surface, neutralFill)
        ? theme.colors.text
        : theme.colors.neutral.surface),
  };

  let featureMarks: GeoMapFeatureMark[];
  let continuousLegend: ContinuousLegendLayout | null = null;
  let categoricalLegend: CategoricalLegendLayout | null = null;
  const sideKeys: SideKey[] = [];

  const isBasemapOnly =
    !colorEncoding || (mapSpec.data.length === 0 && !!(mapSpec.points || lines));
  if (isBasemapOnly) {
    // Basemap-only mode: all features get neutral fill, no legend
    featureMarks = buildBasemapMarks({
      geoFeatures,
      pathGen,
      neutralFill,
      droppedFeatures,
    });
  } else if (isQuantitative) {
    const result = buildQuantitativeMarks({
      geoFeatures,
      pathGen,
      joined,
      colorField: colorEncoding.field,
      colorScale: featureColorScale,
      neutralFill,
      noDataPattern,
      formatter,
      droppedFeatures,
    });
    featureMarks = result.marks;

    // Build the continuous legend. Maps place it directly (not via placeLegend,
    // which does cartesian-specific positioning above the chart area).
    if (drawChoroplethLegend && continuousContent) {
      const labelStyle: TextStyle = {
        fontFamily: theme.fonts.family,
        fontSize: theme.fonts.sizes.small,
        fontWeight: theme.fonts.weights.normal,
        fill: theme.colors.text,
        lineHeight: 1.3,
        fontVariant: 'tabular-nums',
      };
      const legendX = fullArea.x;
      const legendY =
        legendPosition === 'bottom'
          ? fullArea.y + mapAreaHeight + legendReserveGap
          : fullArea.y + legendReserveGap;
      const titleStyle: TextStyle | undefined = legendTitle
        ? {
            ...labelStyle,
            fontWeight: theme.fonts.weights.medium,
            fill: theme.colors.neutral.secondary,
          }
        : undefined;
      const titleRowHeight = titleHeight;
      const bounds = {
        x: legendX,
        y: legendY,
        width: sideFrame ? sideWidth : continuousContent.barWidth,
        height: choroplethLegendBlockHeight,
      };
      const bar = {
        x: bounds.x + (sideFrame ? (choroplethSideExtent?.inset ?? 0) : 0),
        y: bounds.y + titleRowHeight,
        width: continuousContent.barWidth,
        height: continuousContent.barHeight,
      };
      const labelY = bar.y + bar.height + CONTINUOUS_LABEL_GAP + labelStyle.fontSize;

      // "No data" is a class of its own, detached from the ramp so nobody reads
      // it as the low end of the scale. Only drawn when the map actually has
      // holes in it.
      const hasUnmatched = !!scope?.noDataEver || featureMarks.some((m) => m.noData);
      const noDataX = bounds.x;
      const noDataY = bounds.y + bounds.height - featureKeyExtra - noDataRowHeight + 8;
      const noDataSize = labelStyle.fontSize;
      const noDataLabelWidth = measureSideText(
        'No data',
        labelStyle.fontSize,
        labelStyle.fontWeight,
      ).width;
      const noDataFits =
        noDataX + noDataSize + NO_DATA_LABEL_GAP + noDataLabelWidth <=
        bounds.x + (sideFrame ? sideWidth : fullArea.width);
      const noData =
        hasUnmatched && noDataFits
          ? {
              x: noDataX,
              y: noDataY,
              size: noDataSize,
              fill: neutralFill,
              // Same hatch the no-data features carry, so the key matches what
              // is on the map rather than a neutral the ramp's center mimics.
              pattern: noDataPattern,
              label: 'No data',
              labelX: noDataX + noDataSize + NO_DATA_LABEL_GAP,
              labelY: noDataY + labelStyle.fontSize,
            }
          : undefined;

      continuousLegend = {
        type: 'continuous' as const,
        mode: continuousContent.mode,
        position: legendPosition,
        bounds,
        labelStyle,
        bar,
        colorStops: continuousContent.colorStops,
        bins: continuousContent.bins.map((b) => ({ ...b, x: b.x + bar.x })),
        ticks: continuousContent.ticks.map((t) => ({ ...t, x: t.x + bar.x })),
        labelY,
        title: legendTitle,
        titleStyle,
        titleY: legendTitle ? bounds.y + labelStyle.fontSize : undefined,
        noData,
        textRows: [
          ...(neutralContext &&
          measureKeyText(neutralContext.label, labelStyle.fontSize).width <=
            continuousContent.bins[neutralContext.index].width - 4
            ? [
                {
                  text: neutralContext.label,
                  x:
                    bar.x +
                    continuousContent.bins[neutralContext.index].x +
                    continuousContent.bins[neutralContext.index].width / 2,
                  y: bar.y + (bar.height + labelStyle.fontSize * 0.7) / 2,
                  style: {
                    ...labelStyle,
                    fill: labelInk(continuousContent.bins[neutralContext.index].color, 1, theme),
                  },
                  role: 'midpoint' as const,
                  anchor: 'middle' as const,
                },
              ]
            : []),
          ...(titlePlan?.lines.map((text, index) => ({
            text,
            x: bounds.x,
            y: bounds.y + labelStyle.fontSize + index * titlePlan.advance,
            style: titleStyle!,
            role: 'title' as const,
          })) ?? []),
          ...(unitPlan?.lines.map((text, index) => ({
            text,
            x: bounds.x,
            y: bounds.y + (titlePlan?.height ?? 0) + labelStyle.fontSize + index * unitPlan.advance,
            style: keyStyle,
            role: 'unit' as const,
          })) ?? []),
          ...(contextPlan?.lines.map((text, index) => ({
            text,
            x: bounds.x,
            y:
              bounds.y +
              bounds.height -
              featureKeyExtra -
              noDataRowHeight -
              contextPlan.height +
              labelStyle.fontSize +
              index * contextPlan.advance,
            style: keyStyle,
            role: 'context' as const,
          })) ?? []),
        ],
      };
      if (sideFrame)
        sideKeys.push({
          key: continuousLegend,
          height: choroplethSideHeight,
          headerHeight: titleHeight,
          scale: featureClasses,
          format: formatter,
          extraHeight: featureKeyExtra,
          contextAdvance: contextPlan?.advance,
        });
    }
  } else {
    const result = buildCategoricalMarks({
      geoFeatures,
      pathGen,
      joined,
      colorField: colorEncoding.field,
      colorScale: colorEncoding.scale,
      isDarkMode: !!isDarkMode,
      neutralFill,
      noDataPattern,
      theme,
      palette: lightPalette,
      fullArea,
      mapAreaHeight,
      legendReserveGap,
      legendPosition,
      showLegend: drawChoroplethLegend,
      droppedFeatures,
    });
    featureMarks = result.marks;
    categoricalLegend = result.legend;
    if (categoricalLegend) {
      const key = categoricalLegend;
      if (key.entryPositions)
        key.entryPositions = key.entryPositions.map((entry) => ({
          ...entry,
          y: entry.y + titleHeight,
          labelY: entry.labelY + titleHeight,
        }));
      if (key.noData)
        key.noData = {
          ...key.noData,
          y: key.noData.y + titleHeight,
          labelY: key.noData.labelY + titleHeight,
        };
      key.bounds.height += titleHeight + featureKeyExtra;
      key.textRows = [
        ...(titlePlan?.lines.map((text, index) => ({
          text,
          x: key.bounds.x,
          y: key.bounds.y + keyStyle.fontSize + index * titlePlan.advance,
          style: { ...keyStyle, fontWeight: theme.fonts.weights.medium },
          role: 'title' as const,
        })) ?? []),
        ...(unitPlan?.lines.map((text, index) => ({
          text,
          x: key.bounds.x,
          y: key.bounds.y + (titlePlan?.height ?? 0) + keyStyle.fontSize + index * unitPlan.advance,
          style: keyStyle,
          role: 'unit' as const,
        })) ?? []),
      ];
      if (sideFrame)
        sideKeys.push({
          key,
          height: choroplethSideHeight,
          headerHeight: titleHeight,
          entryTop: () => titleHeight,
        });
    }
  }

  // Report dropped features (null-projecting)
  const insetFeatures = new Set(insetSelection ? [...insetSelection.views.values()].flat() : []);
  const droppedNames = droppedFeatures
    .filter((feature) => !insetFeatures.has(feature))
    .map((feature) => feature.properties?.name ?? String(feature.id));
  if (droppedNames.length > 0) {
    compileWarnings.push({
      code: 'NULL_PROJECTION',
      message:
        `${droppedNames.length} feature(s) project to null and were dropped: ${droppedNames.join(', ')}. ` +
        'This is common with albersUsa which excludes territories (PR, GU, VI, AS, MP). ' +
        'If your data includes these, consider using projection: "mercator" or "equalEarth".',
      context: { features: droppedNames },
    });
  }

  // 15. Borders via topojson mesh
  const interiorMesh = topoMesh(
    topology,
    topology.objects[objectKey] as GeometryCollection,
    (a, b) => a !== b,
  );
  const outlineMesh = topoMesh(
    topology,
    topology.objects[objectKey] as GeometryCollection,
    (a, b) => a === b,
  );

  const interiorPath = pathGen(interiorMesh) ?? '';
  const outlinePath = pathGen(outlineMesh) ?? '';

  // Border hierarchy: interior lines are hairline-thin and quiet so they read as
  // divisions inside one shape; the outline is heavier and darker so the country
  // (or state set) reads as a single silhouette against the page.
  const interiorStroke =
    !isBasemapOnly && !hasExplicitColor(theme, 'mapInteriorBorder')
      ? theme.colors.neutral.secondary
      : (theme.colors.mapInteriorBorder ??
        (isDarkMode ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.25)'));
  const outlineStroke =
    !isBasemapOnly && !hasExplicitColor(theme, 'mapOutlineBorder')
      ? theme.colors.neutral.secondary
      : (theme.colors.mapOutlineBorder ??
        (isDarkMode ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.55)'));
  const borders: GeoMapBorders = {
    interiorPath,
    outlinePath,
    interiorStroke,
    outlineStroke,
    interiorWidth: 0.6,
    outlineWidth: 1.1,
  };

  // 15b. Point marks (symbol layer above choropleth)
  let pointMarks: GeoMapPointMark[] = [];
  const pointViewTemplates: PointViewTemplate[] = [];
  const droppedPoints = new Set<PointViewTemplate>();
  let pointCategoricalLegend: CategoricalLegendLayout | null = null;
  let pointContinuousLegend: ContinuousLegendLayout | null = null;
  let pointSizeLegend: SizeLegendLayout | null = null;
  let lineSizeLegend: GeoMapLineSizeLegendLayout | null = null;
  let lineCategoricalLegend: CategoricalLegendLayout | null = null;
  let lineContinuousLegend: ContinuousLegendLayout | null = null;
  const overlayKeyPosition = pointLegendOverlay ? 'top-left' : 'bottom';
  const overlayKeyX = pointLegendOverlay ? fullArea.x + OVERLAY_LEGEND_INSET : fullArea.x;
  const featureKeyHeight =
    legendPosition === 'bottom'
      ? (continuousLegend?.bounds.height ?? categoricalLegend?.bounds.height ?? 0)
      : 0;
  const drawPointCategories = pointEntries.length > 0 && drawPointLegend && !shapeRowDropped;
  const pointOverlayCategoryWidth =
    pointLegendOverlay && drawPointCategories
      ? categoricalOverlayWidth(
          pointCategoryRows,
          pointCategoryWidths,
          Math.max(
            legendCategoricalPointColor ? pointActivePlan.width : 0,
            ...pointCategoryTextRows(0, 0, 0, pointCategoryRowHeight).map(
              ({ text, style }) => measureKeyText(text, style.fontSize, style.fontWeight).width,
            ),
          ),
        )
      : 0;
  const pointCategoryOffset =
    pointContinuousContent && !inlineShapeKey ? pointContinuousHeight + 8 : 0;
  const floatingKeys =
    pointLegendOverlay && drawPointLegend
      ? planFloatingKeyStack(
          {
            ...rootViewport,
            x: frame.area.x + rootViewport.x,
            y: frame.area.y + rootViewport.y,
          },
          overlayKeyX,
          {
            width: Math.max(
              drawPointCategories
                ? (inlineShapeKey?.offset ?? 0) +
                    (inlineShapeKey?.width ?? pointOverlayCategoryWidth)
                : 0,
              pointContinuousContent ? pointKeyWidth : 0,
            ),
            height: Math.max(
              drawPointCategories ? pointCategoryOffset + pointCategoryHeight : 0,
              pointContinuousContent ? pointContinuousHeight : 0,
            ),
          },
          lineKeys,
          OVERLAY_LEGEND_INSET,
          zoomControlBounds,
        )
      : undefined;
  const overlayKeyY =
    floatingKeys?.y ??
    fullArea.y +
      mapAreaHeight +
      legendReserveGap +
      featureKeyHeight +
      (featureKeyHeight > 0 ? 8 : 0);

  if (mapSpec.points) {
    const pts = mapSpec.points;
    const keyChannel = pts.key;
    const { locations, warnings } = pointLocations(pts, geoFeatures, mapSpec.geo.idField);
    compileWarnings.push(...warnings);
    const projectPoint = createPointProjector(projection);

    // Bubbles read as one map layer, not as tinted glass: the knockout stroke
    // (below) is what separates overlapping circles, so the fill can stay near
    // full ink instead of muddying every overlap into a third color.
    const pointOpacity = pts.opacity ?? 0.85;
    for (let i = 0; i < pts.data.length; i++) {
      const row = pts.data[i];
      const location = locations[i];
      if (!location) continue;
      const sizeValue = pts.size ? finiteNumber(row[pts.size.field]) : undefined;
      if (pts.size && sizeValue === undefined) continue;

      const category = shapeChannel ? shapeCategory(row[shapeChannel.field]) : undefined;
      const shape =
        category === undefined
          ? fixedPointShape
          : (categoryShapes.get(category) ?? fixedPointShape);
      const height = shape === 'spike' ? pointSizes.pointHeight?.(sizeValue) : undefined;
      const r = shape === 'spike' ? SPIKE_BASE_WIDTH / 2 : pointSizes.pointRadius(sizeValue);
      const symbolSize = height ?? r;
      if (!Number.isFinite(symbolSize) || symbolSize < 0) continue;
      const fill = pointFill(pointColor ? row[pointColor.field] : undefined);
      const key = keyChannel ? String(row[keyChannel.field] ?? i) : String(i);
      // Knockout ring in the canvas color: overlapping bubbles stay countable.
      const stroke = resolveKnockoutColor(theme);

      const mark: GeoMapPointMark = {
        type: 'map-point',
        cx: 0,
        cy: 0,
        r,
        shape,
        ...(height === undefined ? {} : { height }),
        fill,
        stroke,
        strokeWidth: 1,
        fillOpacity: pointOpacity,
        key,
        data: row as Record<string, unknown>,
        aria: { role: 'img', label: key },
        animationIndex: 0,
      };
      const template = { mark, location };
      pointViewTemplates.push(template);
      if (!Array.isArray(location) && removedIds.has(String(location.id))) continue;
      const center = projectPoint(location);
      if (!center) {
        droppedPoints.add(template);
        continue;
      }
      pointMarks.push(positionPointMark(mark, center.x, center.y));
    }

    pointMarks.sort(comparePointMarkAreas);
    for (let i = 0; i < pointMarks.length; i++) {
      pointMarks[i].animationIndex = i;
    }

    // Point categorical legend
    if (drawPointCategories) {
      const shapeKeyX = overlayKeyX + (inlineShapeKey?.offset ?? 0);
      const legendY = overlayKeyY + pointCategoryOffset;
      const legendWidth =
        inlineShapeKey?.width ?? (pointLegendOverlay ? pointOverlayCategoryWidth : fullArea.width);
      pointCategoricalLegend = placeOverlayCategoricalKey({
        position: overlayKeyPosition,
        bounds: {
          x: shapeKeyX,
          y: legendY,
          width: legendWidth,
          height: pointCategoryHeight,
        },
        rows: pointCategoryRows,
        widths: pointCategoryWidths,
        rowHeight: pointCategoryRowHeight,
        entryTop: pointCategoryEntryTop,
        textRows: pointCategoryTextRows(
          shapeKeyX,
          legendY,
          pointCategoryRows[shapeCaptionAt ?? 0]?.row ?? 0,
          pointCategoryRowHeight,
        ),
        labelStyle: overlayCategoryStyle,
        entries: pointEntries,
        swatchChipFill,
      });
    }

    // Point continuous legend (quantitative color)
    if (pointContinuousContent && drawPointLegend) {
      pointContinuousLegend = placeOverlayContinuousKey(
        pointContinuousContent,
        {
          x: overlayKeyX,
          y: overlayKeyY,
          width: sideFrame ? sideWidth : pointKeyWidth,
          height: pointContinuousHeight,
        },
        overlayKeyPosition,
        overlayRangeStyle,
        pointKeyExtent?.inset ?? 0,
        pointTitleHeight,
        pointTextRows(overlayKeyX, overlayKeyY),
      );
    }
  }

  if (sideFrame) {
    if (pointContinuousLegend)
      sideKeys.push({
        key: pointContinuousLegend,
        height: pointContinuousSideHeight,
        headerHeight: pointTitleHeight,
        scale: pointClasses,
        format: pointFormatter,
        extraHeight: pointKeyExtra,
      });
    if (pointCategoricalLegend)
      sideKeys.push({
        key: pointCategoricalLegend,
        height: pointCategoricalSideHeight,
        headerHeight: pointCategoryTitleHeight,
        entryTop: pointCategoryEntryTop,
        textRows:
          shapeCaptionAt === undefined
            ? undefined
            : pointCategoryTextRows(
                pointCategoricalLegend.bounds.x,
                pointCategoricalLegend.bounds.y,
                shapeCaptionAt,
                sideRowHeight,
              ),
      });
  }
  if (
    drawPointLegend &&
    pointLegendOverlay &&
    (lineKeyPlan?.kind === 'unfit' || (lineKeys && floatingKeys?.lineY === null))
  ) {
    options.onDiagnostic?.({
      code: 'MAP_SIZE_LEGEND_UNFIT',
      severity: 'warning',
      status: 'failed',
      path: '/lines/color',
      origin: 'default',
      viewport: { width: options.width, height: options.height },
      message: 'The line color key does not fit the map viewport; the key is omitted.',
    });
  } else if (drawPointLegend && lineKeys) {
    const pointBottom = Math.max(
      pointCategoricalLegend
        ? pointCategoricalLegend.bounds.y + pointCategoricalLegend.bounds.height
        : 0,
      pointContinuousLegend
        ? pointContinuousLegend.bounds.y + pointContinuousLegend.bounds.height
        : 0,
    );
    const y = floatingKeys?.lineY ?? (pointBottom ? pointBottom + 8 : overlayKeyY);
    if (lineKeys.kind === 'continuous') {
      lineContinuousLegend = lineKeys.place(overlayKeyX, y, overlayKeyPosition);
      if (sideFrame)
        sideKeys.push({
          key: lineContinuousLegend,
          height: lineKeys.sideHeight,
          headerHeight: lineKeys.captionHeight,
          scale: lineKeys.classes,
          format: lineKeys.format,
          extraHeight: 0,
        });
    } else {
      lineCategoricalLegend = lineKeys.place(overlayKeyX, y, overlayKeyPosition);
      if (sideFrame)
        sideKeys.push({
          key: lineCategoricalLegend,
          height: lineKeys.sideHeight,
          headerHeight: lineKeys.captionHeight,
          entryTop: () => lineKeys.captionHeight,
        });
    }
  }

  const playbackPointFootprints = () => {
    const points = mapSpec.points;
    const rows = scope?.pointRows;
    if (!rows || !points?.key) return undefined;
    const keyField = points.key.field;
    const sizeField = points.size?.field;
    const sizes = new Map<unknown, { r: number; height?: number }>();
    // A playback point draws at its held anchor and can grow to its largest
    // size in any period. Use that clearance at every recorded position.
    for (const row of rows) {
      const value = sizeField ? finiteNumber(row[sizeField]) : undefined;
      if (sizeField && value === undefined) continue;
      const key = row[keyField];
      const previous = sizes.get(key);
      const height = pointSizes.pointHeight?.(value);
      sizes.set(key, {
        r: Math.max(previous?.r ?? 0, pointSizes.pointRadius(value)),
        height: height === undefined ? undefined : Math.max(previous?.height ?? 0, height),
      });
    }
    const { locations } = pointLocations(
      { ...points, data: rows },
      geoFeatures,
      mapSpec.geo.idField,
    );
    const projectPoint = createPointProjector(projection);
    const insetKeys = new Set(
      (mapSpec.geo.insets ?? [])
        .filter((inset) => inset.removeFromMain !== false && !points.feature)
        .flatMap((inset) => (inset.pointIds ?? []).map(String)),
    );
    const footprints = new Map<
      string,
      Pick<GeoMapPointMark, 'r' | 'height' | 'cx' | 'cy' | 'shape'>
    >();
    for (const [index, row] of rows.entries()) {
      const location = locations[index];
      const size = sizes.get(row[keyField]);
      if (!size || !location || insetKeys.has(String(row[keyField]))) continue;
      if (!Array.isArray(location) && removedIds.has(String(location.id))) continue;
      const center = projectPoint(location);
      if (!center) continue;
      const category = shapeChannel ? shapeCategory(row[shapeChannel.field]) : undefined;
      const shape =
        category === undefined
          ? fixedPointShape
          : (categoryShapes.get(category) ?? fixedPointShape);
      const footprint = {
        r: size.r,
        height: shape === 'spike' ? size.height : undefined,
        cx: center.x,
        cy: center.y,
        shape,
      };
      footprints.set(JSON.stringify(footprint), footprint);
    }
    return [...footprints.values()];
  };
  const frozenPointFootprints =
    lineSizeContent || preparedLabels?.lineCandidates.length
      ? playbackPointFootprints()
      : undefined;
  if (sizeStackHeight > 0) {
    const lineColor = lineScales?.color;
    const content = measuredSizeContent;
    const { placement, overMarks, needsGutter, lineUnfit } = placeSizeKeyStack({
      area: frame.area,
      stack: { width: sizeStackWidth, height: sizeStackHeight },
      pointSize: content,
      hasLineSize: !!lineSizeContent,
      side: sideFrame?.legend ?? frame.sizeLegend,
      allowGutter: !!retrySizeKey,
      inset: OVERLAY_LEGEND_INSET,
      focus: !!mapSpec.geo.focus,
      frameObstacles: [
        zoomControlBounds,
        ...(pointLegendOverlay
          ? [lineContinuousLegend?.bounds, lineCategoricalLegend?.bounds]
          : []),
      ],
      insetFrames: (viewFrame?.insets ?? []).map(({ frame }) => frame),
      pointOverlayBounds: pointLegendOverlay
        ? [pointContinuousLegend?.bounds, pointCategoricalLegend?.bounds]
        : [],
      points: pointMarks,
      frozenPoints: frozenPointFootprints,
      regions: featureMarks,
      lines: lineMarks,
    });
    if (needsGutter && retrySizeKey) return retrySizeKey();
    const sizePosition =
      sideFrame && sidePosition ? sidePosition : frame.sizeLegend ? 'right' : 'bottom-right';
    const reportUnfit = (path: '/lines/size' | '/points/size') =>
      options.onDiagnostic?.({
        code: 'MAP_SIZE_LEGEND_UNFIT',
        severity: 'warning',
        status: 'failed',
        path,
        origin: 'default',
        viewport: { width: options.width, height: options.height },
        message: 'The complete size key does not fit the map viewport; the key is omitted.',
      });
    if (lineUnfit) reportUnfit('/lines/size');
    if (content && !placement) reportUnfit('/points/size');
    if (placement && lineSizeContent && !lineUnfit) {
      lineSizeLegend = placeLineSizeKey(
        lineSizeContent,
        placement,
        sizePosition,
        lines,
        lineColor,
        theme,
      );
    }
    if (placement && content) {
      const y = placement.y + (lineSizeLegend ? lineSizeLegend.bounds.height + sizeStackGap : 0);
      pointSizeLegend = {
        type: 'size',
        channel: 'size',
        position: sizePosition,
        bounds: { x: placement.x, y, width: content.width, height: content.height },
        circles: content.circles,
        ...(overMarks ? { overMarks: true } : {}),
        ...(sizeKeyShape ? { shape: sizeKeyShape } : {}),
        stroke: theme.colors.neutral[400],
        labelStyle: {
          fontFamily: theme.fonts.family,
          fontSize: theme.fonts.sizes.small,
          fontWeight: theme.fonts.weights.normal,
          fill: theme.colors.neutral.secondary,
          lineHeight: 1.2,
          fontVariant: 'tabular-nums',
        },
        title: content.title,
        titleStyle: content.title ? sizeLegendTitleStyle(theme) : undefined,
        titleY: content.titleY,
        textRows: content.titleLines?.map((text, index) => ({
          text,
          x: placement.x,
          y: y + sideLabelStyle.fontSize + index * (content.titleAdvance ?? 0),
          role: 'title' as const,
          style: sizeLegendTitleStyle(theme),
        })),
      };
    }
  }

  scope?.capture?.({
    classScale: featureColorScale ?? null,
    pointColorScale,
    neutralFill,
    featureIds: joinPlaybackKeys(geoFeatures, scope.keyRows, mapSpec),
    formatValue: formatter,
    pointRadius: pointSizes.pointRadius,
    ...(pointSizes.pointHeight ? { pointHeight: pointSizes.pointHeight } : {}),
    pointFill: mapSpec.points ? pointFill : () => neutralFill,
  });

  // 16. Tooltips
  const tooltipChannels = mapSpec.encoding.tooltip
    ? Array.isArray(mapSpec.encoding.tooltip)
      ? mapSpec.encoding.tooltip
      : [mapSpec.encoding.tooltip]
    : null;

  const tooltipDescriptors = new Map<string, TooltipContent>();
  for (const mark of featureMarks) {
    if (!mark.data) continue;
    const fields: TooltipField[] = [];
    const name = mark.name ?? String(mark.id);
    fields.push({
      label: 'Region',
      value: name,
      role: 'series',
      source: { field: mapSpec.geo.idField, channel: 'geo' },
    });

    if (tooltipChannels) {
      for (const ch of tooltipChannels) {
        const val = mark.data[ch.field];
        if (val != null || ch.type === 'quantitative') {
          fields.push({
            label: ch.title ?? ch.field,
            role: 'value',
            source: { field: ch.field, channel: 'tooltip' },
            value:
              ch.type !== 'quantitative'
                ? String(val)
                : ch.format
                  ? formatOverlayValue(ch, val)
                  : formatQuantitative(val),
          });
        }
      }
    } else if (colorEncoding && isQuantitative) {
      fields.push({
        label: colorEncoding.title ?? colorEncoding.field,
        role: 'value',
        source: { field: colorEncoding.field, channel: 'color' },
        value: formatQuantitative(mark.data[colorEncoding.field]),
      });
    } else if (colorEncoding && !isQuantitative && mark.data[colorEncoding.field] != null) {
      fields.push({
        label: colorEncoding.title ?? colorEncoding.field,
        role: 'value',
        source: { field: colorEncoding.field, channel: 'color' },
        value: String(mark.data[colorEncoding.field]),
      });
    }
    const colorValue = colorEncoding ? finiteNumber(mark.data[colorEncoding.field]) : undefined;
    if (
      !tooltipChannels &&
      featureClasses &&
      colorValue !== undefined &&
      featureClasses.breaks.includes(colorValue)
    ) {
      fields.push({
        label: 'Color range',
        role: 'value',
        source: { field: colorEncoding!.field, channel: 'color' },
        value: classIntervalText(featureClasses, featureClasses.binIndex(colorValue), formatter),
      });
    }
    tooltipDescriptors.set(String(mark.id), { fields });
  }

  // 19. Animation
  const resolvedAnimation: ResolvedAnimation | undefined = resolveAnimation(mapSpec.animation);

  // 20. Map drawing area is owned by the measured geographic frame.
  const mapArea = frame.area;

  // The top band already includes point-color key height. Paint the key in
  // that reservation rather than over the lower part of the geography.
  if (!sideFrame && !pointLegendOverlay && legendPosition === 'top') {
    placeTopOverlayKeys(
      pointContinuousLegend,
      pointCategoricalLegend,
      lineContinuousLegend ?? lineCategoricalLegend,
      fullArea.x,
      mapArea.y,
      inlineShapeKey?.offset,
    );
  }

  if (sideFrame && sidePosition) {
    let keyY = sideFrame.legend.y;
    for (const descriptor of sideKeys) {
      descriptor.key.bounds.height = descriptor.height;
      if ('entryTop' in descriptor) {
        const { key, entryTop, headerHeight, textRows } = descriptor;
        const rowHeight = sideRowHeight;
        if (textRows) key.textRows = textRows;
        key.entryPositions = key.entries.map((_, index) => ({
          x: key.bounds.x,
          y: key.bounds.y + entryTop(index) + index * rowHeight,
          labelX: key.bounds.x + key.swatchSize + key.swatchGap,
          labelY: key.bounds.y + entryTop(index) + index * rowHeight + key.swatchSize / 2,
          width: sideWidth,
          row: index,
        }));
        if (key.noData) {
          const noDataY = key.bounds.y + headerHeight + key.entries.length * rowHeight;
          key.noData = {
            ...key.noData,
            x: key.bounds.x,
            y: noDataY,
            labelX: key.bounds.x + key.swatchSize + NO_DATA_LABEL_GAP,
            labelY: noDataY + key.swatchSize / 2,
          };
        }
        key.bounds.width = sideWidth;
      } else if (descriptor.key.mode === 'gradient') {
        const { key } = descriptor;
        key.bounds.width = sideWidth;
        for (const tick of key.ticks)
          tick.x = key.bounds.x + ((tick.x - key.bar.x) / key.bar.width) * sideWidth;
        key.bar.x = key.bounds.x;
        key.bar.width = sideWidth;
      } else {
        const { key, scale, format, headerHeight, extraHeight, contextAdvance } = descriptor;
        key.bounds.width = sideWidth;
        key.rangeEntries = key.bins.map((_, index) => ({
          index,
          bounds: {
            x: key.bounds.x,
            y: key.bounds.y + headerHeight + index * sideRangeRowHeight,
            width: 14,
            height: 14,
          },
        }));
        key.bar = {
          x: key.bounds.x,
          y: key.bounds.y + headerHeight,
          width: 14,
          height: Math.max(14, (scale?.colors.length ?? 0) * sideRangeRowHeight - 6),
        };
        key.ticks = [];
        key.textRows = (key.textRows ?? []).filter((row) => row.role !== 'midpoint');
        let contextLine = 0;
        key.textRows = key.textRows.map((row) =>
          row.role === 'context'
            ? {
                ...row,
                y:
                  key.bounds.y +
                  headerHeight +
                  (scale?.colors.length ?? 0) * sideRangeRowHeight +
                  8 +
                  sideLabelStyle.fontSize +
                  contextLine++ * (contextAdvance ?? sideRangeRowHeight),
              }
            : row,
        );
        for (const entry of key.rangeEntries)
          if (scale)
            key.textRows.push({
              text: sideRangeLabel(scale, entry.index, format),
              x: entry.bounds.x + 22,
              y: entry.bounds.y + sideLabelStyle.fontSize,
              style: sideLabelStyle,
              role: 'context',
            });
        if (key.noData) {
          const y = key.bounds.y + key.bounds.height - extraHeight - noDataRowHeight + 8;
          key.noData = {
            ...key.noData,
            x: key.bounds.x,
            y,
            labelX: key.bounds.x + key.noData.size + NO_DATA_LABEL_GAP,
            labelY: y + sideLabelStyle.fontSize,
          };
        }
      }
      moveGeoMapLegend(descriptor.key, sideFrame.legend.x, keyY, sidePosition);
      keyY += descriptor.height + 16;
    }
    for (const key of [lineSizeLegend, pointSizeLegend]) {
      if (!key) continue;
      moveGeoMapLegend(key, sideFrame.legend.x, keyY, sidePosition);
      keyY += key.bounds.height + sizeStackGap;
    }
  }

  const featureMarksBeforeViews = featureMarks;
  const coordinateTooltipMarks = pointMarks;
  let views: import('@opendata-ai/openchart-core').GeoViewLayout[] | undefined;
  const viewProjections = new Map<string, typeof projection>();
  const viewFeatures = new Map<string, GeoJSON.Feature[]>();
  if (viewSources && viewFrame && insetSelection) {
    const rootIds = new Set(insetSelection.root.map((feature) => String(feature.id)));
    featureMarks = featureMarks.filter((mark) => rootIds.has(String(mark.id)));
    const insetPointRows = new Map(
      (mapSpec.points?.feature ? [] : (mapSpec.geo.insets ?? [])).map((inset) => [
        inset.id,
        selectGeoInsetPoints(mapSpec.points?.data ?? [], inset, mapSpec.points?.key?.field),
      ]),
    );
    const removedPointRows = new Set(
      (mapSpec.geo.insets ?? [])
        .filter((inset) => inset.removeFromMain !== false)
        .flatMap((inset) => insetPointRows.get(inset.id) ?? []),
    );
    if (removedPointRows.size)
      pointMarks = pointMarks.filter((mark) => !removedPointRows.has(mark.data));
    const viewBorders = (features: GeoJSON.Feature[], path: ReturnType<typeof geoPath>) => {
      const ids = new Set(features.map(sourceFeatureId));
      const includes = (geometry: unknown) => ids.has(sourceFeatureId(geometry as GeoJSON.Feature));
      return {
        ...borders,
        interiorPath:
          path(
            topoMesh(
              topology,
              topology.objects[objectKey] as GeometryCollection,
              (a, b) => a !== b && includes(a) && includes(b),
            ),
          ) ?? '',
        outlinePath:
          path(
            topoMesh(topology, topology.objects[objectKey] as GeometryCollection, (a, b) =>
              a === b ? includes(a) : includes(a) !== includes(b),
            ),
          ) ?? '',
      };
    };
    const rootBorders = viewBorders(insetSelection.root, pathGen);
    Object.assign(borders, rootBorders);
    viewProjections.set('root', projection);
    viewFeatures.set('root', insetSelection.root);
    views = [
      {
        viewId: 'root',
        frame: rootViewport,
        viewport: rootViewport,
        mapSize: { width: rootViewport.width, height: rootViewport.height },
        ...zoomLimit,
        features: featureMarks,
        borders,
        pointMarks,
        lineMarks,
        focus: resolveFocus(mapSpec.geo.focus, featureMarks, pointMarks, []),
        detailLayers: projectGeoDetailLayers(
          mapSpec.geo.detailLayers ?? [],
          projection,
          viewSources.context,
          topologyOptions,
        ),
        projectionContext: viewSources.context,
      },
    ];
    for (const placement of viewFrame.insets) {
      const authored = mapSpec.geo.insets!.find((inset) => inset.id === placement.viewId)!;
      const source = insetSelection.views.get(authored.id)!;
      const context = resolveGeoInsetProjection(authored, viewSources.context);
      const fitted = createPointPaddedProjection(
        authored.projection ?? context.projection,
        placement.viewport.width,
        placement.viewport.height,
        { type: 'FeatureCollection', features: source },
        pointInset,
      );
      const path = geoPath(fitted);
      viewProjections.set(authored.id, fitted);
      viewFeatures.set(authored.id, source);
      const marks = isBasemapOnly
        ? buildBasemapMarks({
            geoFeatures: source,
            pathGen: path,
            neutralFill,
            droppedFeatures: [],
          })
        : isQuantitative
          ? buildQuantitativeMarks({
              geoFeatures: source,
              pathGen: path,
              joined,
              colorField: colorEncoding.field,
              colorScale: featureColorScale,
              neutralFill,
              noDataPattern,
              formatter,
              droppedFeatures: [],
            }).marks
          : buildCategoricalMarks({
              geoFeatures: source,
              pathGen: path,
              joined,
              colorField: colorEncoding.field,
              colorScale: colorEncoding.scale,
              isDarkMode: !!isDarkMode,
              neutralFill,
              noDataPattern,
              theme,
              palette: lightPalette,
              fullArea,
              mapAreaHeight,
              legendReserveGap,
              legendPosition,
              showLegend: false,
              droppedFeatures: [],
            }).marks;
      if (marks.length !== source.length)
        throw new GeoViewGeometryError(
          'GEO_INSET_COVERAGE',
          `Inset ${authored.id} cannot project every explicitly requested feature.`,
        );
      const { points, dropped } = projectGeoInsetPoints(
        pointViewTemplates,
        source,
        insetPointRows.get(authored.id),
        fitted,
        authored.id,
      );
      for (const point of dropped) droppedPoints.add(point);
      const caption = insetFit!.captions.get(authored.id)!;
      views.push({
        viewId: authored.id,
        frame: placement.frame,
        viewport: placement.viewport,
        labelBounds: placement.labelBounds,
        label: caption.label,
        coverage: `${authored.label}. Separate scale. Coverage: ${caption.coverage}.`,
        mapSize: { width: placement.viewport.width, height: placement.viewport.height },
        ...zoomLimit,
        features: marks,
        borders: viewBorders(source, path),
        pointMarks: points.sort(comparePointMarkAreas).map((mark, index) => ({
          ...positionPointMark(mark, mark.cx, mark.cy),
          animationIndex: index,
        })),
        focus: null,
        detailLayers: [],
        projectionContext: context,
      });
    }
  }

  // A point drawn in both the main view and an inset is one point to a reader.
  const drawnPointRows = new Set<unknown>();
  const allPointMarks = (views?.flatMap((view) => view.pointMarks) ?? pointMarks).filter((mark) => {
    if (drawnPointRows.has(mark.data)) return false;
    drawnPointRows.add(mark.data);
    return true;
  });

  // Accessibility
  const readingOrder = views
    ? pointReadingOrder(coordinateTooltipMarks, allPointMarks)
    : allPointMarks;
  const a11yDataField = colorEncoding?.field;
  const rawText = (value: unknown, quantitative: boolean) =>
    typeof value === 'number' ||
    (quantitative && typeof value === 'string' && finiteNumber(value) !== undefined)
      ? formatRawNumber(value, theme.locale)
      : String(value ?? '');
  const lineTableRows = buildLineDescriptors(
    lines,
    lineMarks,
    formatOverlayValue,
    tooltipDescriptors,
  );
  const a11y = {
    altText:
      authoredDescription ??
      describeGeoMap(
        drawnRegionCount(views?.flatMap((view) => view.features) ?? featureMarks),
        colorEncoding,
        allPointMarks.length,
        lineMarks.length,
      ),
    dataTableFallback: [
      ...featureMarksBeforeViews
        .filter((m) => m.data)
        .map((m) => [
          m.name ?? String(m.id),
          a11yDataField
            ? rawText(m.data?.[a11yDataField], colorEncoding?.type === 'quantitative')
            : '',
        ]),
      ...readingOrder.map((pm) => [
        pm.key,
        pointColor ? rawText(pm.data[pointColor.field], pointColor.type === 'quantitative') : '',
      ]),
      ...lineTableRows,
    ],
    role: 'img' as const,
    keyboardNavigable:
      featureMarksBeforeViews.length > 0 || allPointMarks.length > 0 || lineMarks.length > 0,
  };

  if (!authoredDescription) {
    if (showChoroplethLegend && featureColorScale) {
      const format = featureClasses
        ? (buildD3Formatter(colorEncoding?.format) ?? formatNumber)
        : formatter;
      a11y.altText = appendSentence(
        a11y.altText,
        `${mapColorScaleDescription(featureColorScale, format)}.`,
      );
    }
    if (showPointColorLegend && pointColorScale?.kind === 'continuous')
      a11y.altText += ` ${mapColorScaleDescription(pointColorScale, pointFormatter)} for points.`;
  }

  // Match points across views for diagnostics. Each view fits its own projected coordinates.
  const resolvedFocus = resolveFocus(
    mapSpec.geo.focus,
    featureMarksBeforeViews,
    allPointMarks,
    compileWarnings,
  );

  // Point tooltips (keyed with 'point:' prefix to disambiguate from feature IDs)
  const tooltipPointMarks = mapSpec.points?.feature ? allPointMarks : coordinateTooltipMarks;
  if (mapSpec.points && tooltipPointMarks.length > 0) {
    const ptTooltipChannels = mapSpec.points.tooltip
      ? Array.isArray(mapSpec.points.tooltip)
        ? mapSpec.points.tooltip
        : [mapSpec.points.tooltip]
      : null;

    for (const pm of tooltipPointMarks) {
      const fields: TooltipField[] = [];
      if (ptTooltipChannels) {
        for (const ch of ptTooltipChannels) {
          const val = pm.data[ch.field];
          if (val != null || ch.type === 'quantitative') {
            fields.push({
              label: ch.title ?? ch.field,
              role: 'value',
              source: { field: ch.field, channel: 'tooltip' },
              value: ch.type === 'quantitative' ? formatOverlayValue(ch, val) : String(val),
            });
          }
        }
      } else {
        // Auto-populate from key, color, and size channels
        const pts = mapSpec.points!;
        if (pts.key) {
          const val = pm.data[pts.key.field];
          if (val != null)
            fields.push({
              label: pts.key.title ?? pts.key.field,
              value: String(val),
              role: 'series',
              source: { field: pts.key.field, channel: 'key' },
            });
        }
        if (pointColor) {
          const val = pm.data[pointColor.field];
          if (val != null || pointColor.type === 'quantitative')
            fields.push({
              label: pointColor.title ?? pointColor.field,
              role: 'value',
              source: { field: pointColor.field, channel: 'color' },
              value:
                pointColor.type === 'quantitative'
                  ? formatOverlayValue(pointColor, val)
                  : String(val),
            });
        }
        if (pts.size) {
          const val = pm.data[pts.size.field];
          fields.push({
            label: pts.size.title ?? pts.size.field,
            value: formatOverlayValue(pts.size, val),
            role: 'value',
            source: { field: pts.size.field, channel: 'size' },
          });
        }
      }
      if (fields.length > 0) {
        tooltipDescriptors.set(`point:${pm.key}`, { fields });
      }
    }
  }

  if (droppedPoints.size) {
    const undrawn = undrawnPoints(droppedPoints, allPointMarks);
    if (undrawn.size) compileWarnings.push(pointProjectionWarning(undrawn));
  }
  let colorKeys: import('@opendata-ai/openchart-core').GeoColorKeyDescriptor | undefined;
  if ((featureKeyExtra || pointKeyExtra) && !bandLegendDropped) {
    const featureGroups = new Map<string, GeoJSON.Feature[]>();
    for (const feature of geoFeatures) {
      const id = String(feature.id);
      const group = featureGroups.get(id) ?? [];
      group.push(feature);
      featureGroups.set(id, group);
    }
    const representedFeatureIds = new Set(
      (views?.flatMap((view) => view.features) ?? featureMarks).map((mark) => String(mark.id)),
    );
    const countedFeatures = [...featureGroups.values()]
      .filter((group) => group.length === 1 && representedFeatureIds.has(String(group[0].id)))
      .map((group) => joined.get(group[0].id as string | number) ?? null);
    if (
      mapSpec.colorKey?.distribution &&
      [...featureGroups.values()].some((group) => group.length > 1)
    )
      labelDiagnostic(
        'GEO_COLOR_KEY_AMBIGUOUS_ID',
        'Distribution excludes ambiguous duplicate feature identities; each canonical region is counted at most once.',
        '/colorKey/distribution',
      );

    const features = buildGeoColorKey(
      mapSpec.colorKey,
      colorEncoding,
      continuousLegend ?? categoricalLegend,
      countedFeatures,
      featureColorScale,
      theme.fonts.sizes.small,
      featureKeyExtra,
      featureActivePlan,
    );
    const representedPointRows: Array<Record<string, unknown>> = [];
    const retainedPointOccurrences = new Map<Record<string, unknown>, number>();
    for (const marks of views?.map((view) => view.pointMarks) ?? [pointMarks]) {
      const occurrences = new Map<Record<string, unknown>, number>();
      for (const mark of marks) {
        const count = (occurrences.get(mark.data) ?? 0) + 1;
        occurrences.set(mark.data, count);
        if (count <= (retainedPointOccurrences.get(mark.data) ?? 0)) continue;
        retainedPointOccurrences.set(mark.data, count);
        representedPointRows.push(mark.data);
      }
    }
    const colorLegend = pointColorChannel ? pointContinuousLegend : pointCategoricalLegend;
    const points = buildGeoColorKey(
      mapSpec.colorKey,
      legendPointColor,
      colorLegend?.type === 'categorical' &&
        shapeChannel &&
        categoricalPointColor?.field !== shapeChannel.field
        ? { ...colorLegend, entries: colorLegend.entries.slice(0, pointColorCategories.length) }
        : colorLegend,
      representedPointRows,
      pointColorScale,
      theme.fonts.sizes.small,
      pointKeyExtra,
      pointActivePlan,
    );
    if (features || points)
      colorKeys = { ...(features ? { features } : {}), ...(points ? { points } : {}) };
  }

  const scopedPrepared = (viewId: string) => {
    if (!preparedLabels || !views) return preparedLabels;
    const view = views.find((view) => view.viewId === viewId)!;
    const ids = new Set(view.features.map((mark) => String(mark.id))),
      points = new Set(view.pointMarks.map((mark) => String(mark.key)));
    return {
      ...preparedLabels,
      lineCandidates: viewId === 'root' ? preparedLabels.lineCandidates : [],
      candidates: preparedLabels.candidates.filter((candidate) => {
        if (candidate.anchor.viewId)
          return (
            candidate.anchor.viewId === viewId ||
            (viewId === 'root' && !views!.some((view) => view.viewId === candidate.anchor.viewId))
          );
        if (candidate.anchor.kind === 'feature')
          return candidate.anchor.layerId
            ? viewId === 'root'
            : ids.has(String(candidate.anchor.id)) ||
                (viewId === 'root' &&
                  !geoFeatures.some(
                    (feature) =>
                      String(feature.id) ===
                      String(candidate.anchor.kind === 'feature' ? candidate.anchor.id : ''),
                  ));
        if (candidate.anchor.kind === 'point')
          return (
            points.has(String(candidate.anchor.id)) ||
            (viewId === 'root' &&
              !pointViewTemplates.some(
                ({ mark }) =>
                  String(mark.key) ===
                  String(candidate.anchor.kind === 'point' ? candidate.anchor.id : ''),
              ))
          );
        return viewId === 'root';
      }),
    };
  };
  const labelFeatures = (viewId: string) => {
    const features = viewFeatures.get(viewId) ?? geoFeatures;
    if (viewId !== 'root') return features;
    return [
      ...features,
      ...(mapSpec.geo.detailLayers ?? []).flatMap((layer) => {
        const decoded = decodeGeoViewSource(layer.features, layer.objectKey, topologyOptions)
          .collection.features;
        const counts = new Map<string, number>();
        for (const feature of decoded)
          if (feature.id !== undefined)
            counts.set(String(feature.id), (counts.get(String(feature.id)) ?? 0) + 1);
        return decoded
          .filter((feature) => feature.id !== undefined && counts.get(String(feature.id)) === 1)
          .map((feature) => ({ ...feature, id: `${layer.id}:${String(feature.id)}` }));
      }),
    ];
  };
  const periodLabelBounds = scope?.reservePeriodLabel?.({
    area: mapArea,
    features: featureMarks,
    theme,
  });
  const rootPrepared = scopedPrepared('root');
  const labels = rootPrepared
    ? compilePreparedGeoLabels(
        rootPrepared,
        labelFeatures('root'),
        projection,
        pointMarks,
        lineMarks,
        { ...mapArea, width: rootViewport.width, height: rootViewport.height },
        [
          periodLabelBounds,
          zoomControlBounds,
          continuousLegend?.bounds,
          categoricalLegend?.bounds,
          pointContinuousLegend?.bounds,
          pointCategoricalLegend?.bounds,
          pointSizeLegend?.bounds,
          lineContinuousLegend?.bounds,
          lineCategoricalLegend?.bounds,
          lineSizeLegend?.bounds,
        ].filter((bounds): bounds is NonNullable<typeof bounds> => !!bounds),
        fullArea.y + fullArea.height - mapArea.y,
        labelDiagnostic,
        'root',
        new Set((mapSpec.geo.detailLayers ?? []).map((layer) => layer.id)),
        preparedLabels?.lineCandidates.length
          ? frozenPointFootprints?.map(pointLabelObstacle)
          : undefined,
      )
    : undefined;
  if (views) {
    views[0].labels = labels;
    for (const view of views.slice(1)) {
      const prepared = scopedPrepared(view.viewId);
      if (prepared)
        view.labels = compilePreparedGeoLabels(
          prepared,
          labelFeatures(view.viewId),
          viewProjections.get(view.viewId),
          view.pointMarks,
          [],
          {
            x: mapArea.x + view.viewport.x,
            y: mapArea.y + view.viewport.y,
            width: view.viewport.width,
            height: view.viewport.height,
          },
          [
            periodLabelBounds,
            showZoomControls
              ? geoMapZoomControlsBounds({
                  x: mapArea.x + view.viewport.x,
                  y: mapArea.y + view.viewport.y,
                  width: view.viewport.width,
                  height: view.viewport.height,
                })
              : undefined,
          ].filter((bounds): bounds is Rect => !!bounds),
          fullArea.y + fullArea.height - mapArea.y - view.viewport.y,
          labelDiagnostic,
          view.viewId,
        );
    }
  }
  if (labels) {
    for (const diagnostic of labels.initialOverlay.diagnostics ?? [])
      options.onDiagnostic?.(diagnostic);
  }

  // 21. Anchor bottom chrome below the map + legend, then compute total height
  chrome.bottomAnchorY = fullArea.y + fullArea.height + noteHeight;
  const contentHeight =
    fullArea.y +
    (sideFrame ? fullArea.height : mapAreaHeight + legendReserveGap + legendBlockHeight) +
    chrome.bottomHeight +
    padding +
    noteHeight;

  // 22. Emit compile warnings
  reportMapWarnings(options, compileWarnings);

  return {
    area: mapArea,
    ...(labels ? { labels } : {}),
    ...(views ? { views } : {}),
    ...(colorKeys ? { colorKeys } : {}),
    chrome,
    features: featureMarks,
    borders,
    continuousLegend,
    categoricalLegend,
    pointMarks,
    pointCategoricalLegend,
    pointContinuousLegend,
    pointSizeLegend,
    lineMarks,
    lineSizeLegend,
    lineCategoricalLegend,
    lineContinuousLegend,
    tooltipDescriptors,
    a11y,
    theme,
    width: options.width,
    height: contentHeight,
    animation: resolvedAnimation,
    watermark,
    measureText:
      options.measureText ??
      ((text, fontSize) => ({ width: estimateTextWidth(text, fontSize), height: fontSize })),
    warnings: compileWarnings,
    mapSize: views ? views[0].mapSize : { width: frame.area.width, height: mapAreaHeight },
    ...zoomLimit,
    focus: views ? views[0].focus : resolvedFocus,
  };
}

// ---------------------------------------------------------------------------
// Basemap-only marks (neutral fill, no color encoding)
// ---------------------------------------------------------------------------

function pointReadingOrder(
  beforeInsets: GeoMapPointMark[],
  drawn: GeoMapPointMark[],
): GeoMapPointMark[] {
  const byRow = new Map(drawn.map((mark) => [mark.data, mark]));
  const ordered = beforeInsets.flatMap(({ data }) => {
    const mark = byRow.get(data);
    byRow.delete(data);
    return mark ? [mark] : [];
  });
  return [...ordered, ...[...byRow.values()].sort(comparePointMarkAreas)];
}

function undrawnPoints(dropped: Set<PointViewTemplate>, pointMarks: GeoMapPointMark[]) {
  const drawnRows = new Set(pointMarks.map(({ data }) => data));
  return new Set([...dropped].filter(({ mark }) => !drawnRows.has(mark.data)));
}

/** Describe the point rows reported as dropped by the projection. */
function pointProjectionWarning(dropped: Set<PointViewTemplate>): CompileWarning {
  const samples = Array.from(dropped)
    .slice(0, 5)
    .map(({ location }) => (Array.isArray(location) ? location : String(location.id)));
  const sample = samples
    .slice(0, 3)
    .map((location) => (Array.isArray(location) ? `[${location.join(', ')}]` : location))
    .join(', ');
  return {
    code: 'POINT_NULL_PROJECTION',
    message:
      `${dropped.size} point(s) project to null and were dropped (e.g. ${sample}). ` +
      'This is common with albersUsa which excludes territories. ' +
      'Consider using projection: "mercator" or "equalEarth".',
    context: { count: dropped.size, samples },
  };
}

interface BasemapOptions {
  geoFeatures: GeoJSON.Feature[];
  pathGen: ReturnType<typeof geoPath>;
  neutralFill: string;
  droppedFeatures: GeoJSON.Feature[];
}

function buildBasemapMarks(opts: BasemapOptions): GeoMapFeatureMark[] {
  const { geoFeatures, pathGen, neutralFill, droppedFeatures } = opts;
  const marks: GeoMapFeatureMark[] = [];
  let animIndex = 0;

  for (const feat of geoFeatures) {
    const pathD = pathGen(feat);
    if (!pathD) {
      droppedFeatures.push(feat);
      continue;
    }

    const featureId = feat.id as string | number;
    const props = feat.properties as Record<string, unknown> | null;
    const name = (props?.name as string) ?? (props?.NAME as string);

    const b = pathGen.bounds(feat);
    const bx = Number.isFinite(b[0][0]) ? b[0][0] : 0;
    const by = Number.isFinite(b[0][1]) ? b[0][1] : 0;
    const bw = Number.isFinite(b[1][0]) ? b[1][0] - bx : 0;
    const bh = Number.isFinite(b[1][1]) ? b[1][1] - by : 0;
    const bounds = { x: bx, y: by, width: bw, height: bh };
    const rawCentroid = pathGen.centroid(feat);
    const cx = Number.isFinite(rawCentroid[0]) ? rawCentroid[0] : bx + bw / 2;
    const cy = Number.isFinite(rawCentroid[1]) ? rawCentroid[1] : by + bh / 2;

    marks.push({
      type: 'map-feature',
      path: pathD,
      fill: neutralFill,
      // The border meshes draw every line on this map. A per-feature stroke on
      // top of them double-draws each shared edge into a visible wash.
      stroke: 'none',
      strokeWidth: 0,
      id: featureId,
      name,
      data: null,
      aria: { role: 'img', label: name ?? String(featureId) },
      animationIndex: animIndex++,
      bounds,
      centroid: [cx, cy],
    });
  }

  return marks;
}

// ---------------------------------------------------------------------------
// Quantitative marks (sequential color scale)
// ---------------------------------------------------------------------------

interface QuantitativeOptions {
  geoFeatures: GeoJSON.Feature[];
  pathGen: ReturnType<typeof geoPath>;
  joined: Map<string | number, Record<string, unknown>>;
  colorField: string;
  /** The resolved scale, absent when the color field has no finite values. */
  colorScale: MapColorScale | undefined;
  neutralFill: string;
  noDataPattern: ResolvedFillPattern;
  formatter: (n: number) => string;
  droppedFeatures: GeoJSON.Feature[];
}

function buildQuantitativeMarks(opts: QuantitativeOptions): {
  marks: GeoMapFeatureMark[];
} {
  const {
    geoFeatures,
    pathGen,
    joined,
    colorField,
    colorScale,
    neutralFill,
    noDataPattern,
    formatter,
    droppedFeatures,
  } = opts;

  const marks: GeoMapFeatureMark[] = [];
  let animIndex = 0;
  const paint = colorScale && mapColorPaint(colorScale);

  for (const feat of geoFeatures) {
    const pathD = pathGen(feat);
    if (!pathD) {
      droppedFeatures.push(feat);
      continue;
    }

    const featureId = feat.id as string | number;
    const dataRow = joined.get(featureId) ?? null;

    let fill = neutralFill;
    let binIndex: number | undefined;
    // A value of exactly 0 is data. Only a missing row, a null cell or a
    // non-numeric cell counts as a hole.
    const value = finiteNumber(dataRow?.[colorField]);
    const hasValue = value !== undefined;
    if (value !== undefined && paint) {
      fill = paint(value);
      if (colorScale?.kind === 'classed') binIndex = colorScale.classes.binIndex(value);
    }

    const props = feat.properties as Record<string, unknown> | null;
    const name = (props?.name as string) ?? (props?.NAME as string);

    // Compute projected geometry (guard non-finite bounds from degenerate features)
    const b = pathGen.bounds(feat);
    const bx = Number.isFinite(b[0][0]) ? b[0][0] : 0;
    const by = Number.isFinite(b[0][1]) ? b[0][1] : 0;
    const bw = Number.isFinite(b[1][0]) ? b[1][0] - bx : 0;
    const bh = Number.isFinite(b[1][1]) ? b[1][1] - by : 0;
    const bounds = { x: bx, y: by, width: bw, height: bh };
    const rawCentroid = pathGen.centroid(feat);
    const cx = Number.isFinite(rawCentroid[0]) ? rawCentroid[0] : bx + bw / 2;
    const cy = Number.isFinite(rawCentroid[1]) ? rawCentroid[1] : by + bh / 2;

    marks.push({
      type: 'map-feature',
      path: pathD,
      fill,
      stroke: 'none',
      strokeWidth: 0,
      id: featureId,
      name,
      data: dataRow,
      aria: {
        role: 'img',
        label: name
          ? `${name}: ${value !== undefined ? formatter(value) : 'no data'}`
          : String(featureId),
      },
      animationIndex: animIndex++,
      bounds,
      centroid: [cx, cy],
      ...(colorScale?.kind === 'continuous' ? {} : { binIndex }),
      ...(hasValue ? {} : { noData: true, pattern: noDataPattern }),
    });
  }

  return { marks };
}

// ---------------------------------------------------------------------------
// Categorical marks (distinct fill colors)
// ---------------------------------------------------------------------------

interface CategoricalOptions {
  palette: string[];
  geoFeatures: GeoJSON.Feature[];
  pathGen: ReturnType<typeof geoPath>;
  joined: Map<string | number, Record<string, unknown>>;
  colorField: string;
  colorScale?: { domain?: unknown; range?: unknown };
  isDarkMode: boolean;
  neutralFill: string;
  noDataPattern: ResolvedFillPattern;
  theme: ResolvedTheme;
  fullArea: { x: number; y: number; width: number; height: number };
  mapAreaHeight: number;
  legendReserveGap: number;
  legendPosition: 'top' | 'bottom';
  showLegend: boolean;
  droppedFeatures: GeoJSON.Feature[];
}

function buildCategoricalMarks(opts: CategoricalOptions): {
  marks: GeoMapFeatureMark[];
  legend: CategoricalLegendLayout | null;
} {
  const {
    geoFeatures,
    pathGen,
    joined,
    colorField,
    colorScale: scaleConfig,
    isDarkMode,
    neutralFill,
    noDataPattern,
    theme,
    fullArea,
    mapAreaHeight,
    legendReserveGap,
    legendPosition,
    showLegend,
    droppedFeatures,
  } = opts;

  // Collect unique categories: honor scale.domain for order, then append any unseen from data
  const categories = collectCategories(joined.values(), colorField, scaleConfig?.domain);

  const explicitRange = scaleConfig?.range;
  const colorSource = explicitRange && Array.isArray(explicitRange) ? explicitRange : opts.palette;
  const categoryColors = new Map<string, string>();
  for (let i = 0; i < categories.length; i++) {
    categoryColors.set(categories[i], colorSource[i % colorSource.length]);
  }

  const marks: GeoMapFeatureMark[] = [];
  let animIndex = 0;

  for (const feat of geoFeatures) {
    const pathD = pathGen(feat);
    if (!pathD) {
      droppedFeatures.push(feat);
      continue;
    }

    const featureId = feat.id as string | number;
    const dataRow = joined.get(featureId) ?? null;
    const hasData = dataRow !== null;

    let fill = neutralFill;
    // A missing row or a null cell is a hole; any present category (including
    // an empty string or "0") is data.
    let hasValue = false;
    if (hasData) {
      const raw = dataRow[colorField];
      if (raw != null) {
        const cat = String(raw);
        hasValue = true;
        fill = categoryColors.get(cat) ?? neutralFill;
      }
    }

    const props = feat.properties as Record<string, unknown> | null;
    const name = (props?.name as string) ?? (props?.NAME as string);

    // Compute projected geometry (guard non-finite bounds from degenerate features)
    const b = pathGen.bounds(feat);
    const bx = Number.isFinite(b[0][0]) ? b[0][0] : 0;
    const by = Number.isFinite(b[0][1]) ? b[0][1] : 0;
    const bw = Number.isFinite(b[1][0]) ? b[1][0] - bx : 0;
    const bh = Number.isFinite(b[1][1]) ? b[1][1] - by : 0;
    const bounds = { x: bx, y: by, width: bw, height: bh };
    const rawCentroid = pathGen.centroid(feat);
    const cx = Number.isFinite(rawCentroid[0]) ? rawCentroid[0] : bx + bw / 2;
    const cy = Number.isFinite(rawCentroid[1]) ? rawCentroid[1] : by + bh / 2;

    marks.push({
      type: 'map-feature',
      path: pathD,
      fill,
      stroke: 'none',
      strokeWidth: 0,
      id: featureId,
      name,
      data: dataRow,
      aria: {
        role: 'img',
        label: name
          ? `${name}: ${hasData ? String(dataRow[colorField]) : 'no data'}`
          : String(featureId),
      },
      animationIndex: animIndex++,
      bounds,
      centroid: [cx, cy],
      ...(hasValue ? {} : { noData: true, pattern: noDataPattern }),
    });
  }

  // Legend
  let legend: CategoricalLegendLayout | null = null;
  if (showLegend && categories.length > 0) {
    const labelStyle = categoricalLegendLabelStyle(theme);

    const entries: LegendEntry[] = categories.map((cat) => ({
      label: cat,
      color: categoryColors.get(cat)!,
      shape: 'square' as const,
    }));

    // Honor legend.position like the continuous path does. The map drawing
    // area (mapAreaY in compileGeoMap) already shifts down for top legends, so
    // the legend row here must agree with it — a bottom-anchored legend with
    // a top-shifted map is how legends used to land on top of Alaska.
    const legendX = fullArea.x;
    const legendY =
      legendPosition === 'bottom'
        ? fullArea.y + mapAreaHeight + legendReserveGap
        : fullArea.y + legendReserveGap;
    const legendWidth = fullArea.width;
    const swatchSize = CATEGORICAL_SWATCH_SIZE;
    const swatchGap = CATEGORICAL_SWATCH_GAP;
    const entryGap = CATEGORICAL_ENTRY_GAP;

    // Entries wrap once they run past the frame, so the engine resolves the
    // positions itself rather than letting the renderer's fallback guess -- the
    // "no data" swatch has to know where the last entry actually landed.
    const entryWidths = entries.map((e) => categoricalEntryWidth(e.label, labelStyle));
    const placed = wrapCategoricalEntries(entryWidths, legendWidth);
    const entryPositions = placed.map((p, i) => {
      const x = legendX + p.x;
      const y = legendY + p.row * CATEGORICAL_ROW_HEIGHT;
      return {
        x,
        y,
        labelX: x + swatchSize + swatchGap,
        labelY: y + swatchSize / 2,
        width: entryWidths[i],
        row: p.row,
      };
    });
    let rows = placed.length > 0 ? placed[placed.length - 1].row + 1 : 1;

    // Unjoined features are hatched, so the hatch needs a key of its own --
    // detached after the last entry, never as one more category. Only drawn
    // when the map actually has holes, and only when it fits (wrapping to a row
    // of its own when the entries filled the last one).
    const hasUnmatched = marks.some((m) => m.noData);
    const last = placed[placed.length - 1];
    const blockWidth = noDataBlockWidth(labelStyle);
    let noDataOffsetX = last ? last.x + entryWidths[entryWidths.length - 1] : 0;
    let noDataRow = last ? last.row : 0;
    if (noDataOffsetX + blockWidth > legendWidth) {
      noDataOffsetX = 0;
      noDataRow += 1;
    }
    const noDataX = legendX + noDataOffsetX;
    const noDataY = legendY + noDataRow * CATEGORICAL_ROW_HEIGHT;
    // Match the entry chips: a rounded 6px square centered in the 10px slot,
    // label on the slot's centerline.
    const chipSize = Math.round(swatchSize * 0.6);
    const noData =
      hasUnmatched && blockWidth <= legendWidth
        ? {
            x: noDataX + (swatchSize - chipSize) / 2,
            y: noDataY + swatchSize / 2 - chipSize / 2,
            size: chipSize,
            fill: neutralFill,
            // The same hatch the no-data features carry, so the key matches
            // what is on the map.
            pattern: noDataPattern,
            label: 'No data',
            labelX: noDataX + swatchSize + NO_DATA_LABEL_GAP,
            labelY: noDataY + swatchSize / 2,
          }
        : undefined;
    if (noData) rows = Math.max(rows, noDataRow + 1);

    legend = {
      type: 'categorical',
      position: legendPosition,
      bounds: {
        x: legendX,
        y: legendY,
        width: legendWidth,
        height: rows * CATEGORICAL_ROW_HEIGHT,
      },
      labelStyle,
      entries,
      entryPositions,
      rowHeight: CATEGORICAL_ROW_HEIGHT,
      swatchSize,
      swatchGap,
      entryGap,
      swatchChipFill: isDarkMode ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)',
      noData,
    };
  }

  return { marks, legend };
}

// ---------------------------------------------------------------------------
// Focus resolution
// ---------------------------------------------------------------------------

function resolveFocus(
  focus: GeoMapFocus | null,
  features: GeoMapFeatureMark[],
  pointMarks: GeoMapPointMark[],
  warnings: CompileWarning[],
): GeoMapFocusLayout | null {
  if (focus === null || focus === undefined) return null;

  // Points form fits the union of the point layer's circle bounds (cx +/- r)
  // rather than any feature. Use it when the points cluster in a small part of a
  // large feature, so fitting the feature would leave the cluster small and
  // off-center. `points: true` fits every point; `points: { field, value }`
  // fits only the matching subset, so a story can pan between sub-clusters.
  if (typeof focus === 'object' && !Array.isArray(focus) && 'points' in focus) {
    const filter = focus.points;
    const matched =
      filter === true
        ? pointMarks
        : pointMarks.filter((p) => p.data[filter.field] === filter.value);

    if (matched.length === 0) {
      const detail =
        filter === true
          ? 'the map has no points to fit'
          : `no points match { field: "${filter.field}", value: ${JSON.stringify(filter.value)} }`;
      warnings.push({
        code: 'FOCUS_UNMATCHED',
        message: `geo.focus.points is set but ${detail}`,
        context: {},
      });
      return null;
    }
    const padding = focus.padding ?? 16;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of matched) {
      // Use center points only, not cx ± r: the camera counter-scales point
      // radii to constant screen size, so the base radius doesn't occupy
      // projected space after the transform. Including it inflates the
      // bounding box and produces a much shallower zoom than expected.
      minX = Math.min(minX, p.cx);
      minY = Math.min(minY, p.cy);
      maxX = Math.max(maxX, p.cx);
      maxY = Math.max(maxY, p.cy);
    }
    // Guard against degenerate bounding box (single point or coincident points)
    const w = Math.max(maxX - minX, 1);
    const h = Math.max(maxY - minY, 1);
    return {
      target: { x: minX, y: minY, width: w, height: h, padding },
      // No feature ids: focus-dim is a feature concept, so a points focus
      // dims no features (there are no "other" features to mute).
      ids: [],
    };
  }

  // Normalize to { ids, padding }
  let ids: Array<string | number>;
  let padding = 16;

  if (typeof focus === 'string' || typeof focus === 'number') {
    ids = [focus];
  } else if (Array.isArray(focus)) {
    ids = focus;
  } else {
    // Object form: { features, padding? }
    const feats = focus.features;
    ids = typeof feats === 'string' || typeof feats === 'number' ? [feats] : feats;
    padding = focus.padding ?? 16;
  }

  // Find matching features and compute union bounds
  const idSet = new Set(ids.map(String));
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const matchedIds: Array<string | number> = [];

  for (const f of features) {
    if (idSet.has(String(f.id))) {
      matchedIds.push(f.id);
      minX = Math.min(minX, f.bounds.x);
      minY = Math.min(minY, f.bounds.y);
      maxX = Math.max(maxX, f.bounds.x + f.bounds.width);
      maxY = Math.max(maxY, f.bounds.y + f.bounds.height);
    }
  }

  // Warn on unmatched ids
  const unmatchedIds = ids.filter((id) => !matchedIds.some((m) => String(m) === String(id)));
  if (unmatchedIds.length > 0) {
    warnings.push({
      code: 'FOCUS_UNMATCHED',
      message: `geo.focus references feature id(s) not found in the map: ${unmatchedIds.join(', ')}`,
      context: { unmatchedIds },
    });
  }

  if (matchedIds.length === 0) return null;

  return {
    target: {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
      padding,
    },
    ids: matchedIds,
  };
}

// ---------------------------------------------------------------------------
// Empty layout fallback
// ---------------------------------------------------------------------------

/** How many distinct regions a map draws, and how many of them carry color data. */
interface DrawnRegions {
  regions: number;
  /** Regions whose rendered mark is not flagged noData. */
  covered: number;
}

/**
 * Counts the regions on the map: projection-dropped features are absent and a region
 * drawn in both the main map and an inset counts once, for both totals.
 */
function drawnRegionCount(marks: GeoMapFeatureMark[]): DrawnRegions {
  const distinctIds = (subset: GeoMapFeatureMark[]) =>
    new Set(subset.map((mark) => String(mark.id))).size;
  return {
    regions: distinctIds(marks),
    covered: distinctIds(marks.filter((mark) => !mark.noData)),
  };
}

/**
 * Alt text naming the map's regions, color data, point markers and flow lines.
 * When only some regions carry color data, the text says how many do, so a reader
 * can tell geographic context apart from observed values. A bare region count (the
 * unprojected empty frame) has no coverage to report.
 */
function describeGeoMap(
  drawn: DrawnRegions | number,
  color: EncodingChannel | undefined,
  points: number,
  lines = 0,
): string {
  const { regions, covered } =
    typeof drawn === 'number' ? { regions: drawn, covered: drawn } : drawn;
  const dataKind = color?.type === 'quantitative' ? 'quantitative' : 'categorical';
  const partial = color !== undefined && covered < regions;
  const colorData = color && !partial ? ` with ${dataKind} data` : '';
  const joinWord = (hasEarlierPhrase: boolean) => (hasEarlierPhrase ? ' and' : ' with');
  const pointText = points ? `${joinWord(!!colorData)} ${points} point markers` : '';
  const lineText = lines
    ? `${joinWord(!!colorData || !!points)} ${lines} flow ${lines === 1 ? 'line' : 'lines'}`
    : '';
  const overview = `Map showing ${regions} regions${colorData}${pointText}${lineText}`;
  if (!partial) return overview;
  return `${overview}. ${covered} ${covered === 1 ? 'has' : 'have'} ${dataKind} data.`;
}

/** Joins a sentence onto alt text, adding the period the text may not already end with. */
function appendSentence(text: string, sentence: string): string {
  return text.endsWith('.') ? `${text} ${sentence}` : `${text}. ${sentence}`;
}

function reportMapWarnings(
  options: CompileOptions & { [WARNINGS]?: WarningScope },
  warnings: CompileWarning[],
): void {
  warnings.forEach(({ code, message }, occurrence) => {
    if (options[WARNINGS]) options[WARNINGS].report({ code, path: '/geo', message, occurrence });
    else options.onWarn?.(message);
  });
}

function emptyLayout(
  chrome: ReturnType<typeof computeChrome>,
  theme: ResolvedTheme,
  options: CompileOptions,
  watermark: boolean,
  altText: string,
  warnings: CompileWarning[],
): GeoMapLayout {
  reportMapWarnings(options, warnings);
  return {
    area: { x: 0, y: 0, width: 0, height: 0 },
    chrome,
    features: [],
    borders: {
      interiorPath: '',
      outlinePath: '',
      interiorStroke: 'rgba(0,0,0,0.25)',
      outlineStroke: 'rgba(0,0,0,0.55)',
      interiorWidth: 0.6,
      outlineWidth: 1.1,
    },
    continuousLegend: null,
    categoricalLegend: null,
    pointMarks: [],
    pointCategoricalLegend: null,
    pointContinuousLegend: null,
    pointSizeLegend: null,
    lineMarks: [],
    lineSizeLegend: null,
    lineCategoricalLegend: null,
    lineContinuousLegend: null,
    tooltipDescriptors: new Map(),
    a11y: {
      altText,
      dataTableFallback: [],
      role: 'img',
      keyboardNavigable: false,
    },
    theme,
    width: options.width,
    height: options.height,
    animation: undefined,
    watermark,
    measureText:
      options.measureText ??
      ((text, fontSize) => ({ width: estimateTextWidth(text, fontSize), height: fontSize })),
    warnings,
    mapSize: { width: 0, height: 0 },
    focus: null,
  };
}
