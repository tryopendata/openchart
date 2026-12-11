import type {
  CategoricalLegendLayout,
  ChromeMode,
  ContinuousLegendLayout,
  GeoMapLineSizeLegendLayout,
  MeasureTextFn,
  Rect,
  SizeLegendLayout,
} from '@opendata-ai/openchart-core';

/**
 * Least map height a reservation may leave: the same 40px floor a chart keeps
 * for its plot (`MIN_CHART_HEIGHT`, layout/stack.ts). Kept here so the geo
 * frame does not import the Cartesian layout stack.
 */
export const MIN_GEO_MAP_HEIGHT = 40;

/** Chrome and padding define the map frame independently of projection aspect ratio. */
export function geoMapFullArea(
  width: number,
  height: number,
  padding: number,
  topHeight: number,
  bottomHeight: number,
  chromeLayout: 'grow' | 'subtract' | 'notes',
): Rect {
  return {
    x: padding,
    y: padding + topHeight,
    width: width - padding * 2,
    height:
      chromeLayout === 'grow'
        ? height - padding * 2
        : height - topHeight - bottomHeight - padding * 2,
  };
}

/**
 * Step authored chrome down (full -> compact -> hidden) while it leaves the map
 * frame under `MIN_GEO_MAP_HEIGHT`, the ladder charts use (layout/budget.ts).
 * The frame measured here holds no legend: the band yields before chrome does
 * (`planGeoMapFrame`), since authored chrome outranks a generated key. A step
 * that frees no height is skipped, and `onReduced` fires once with the mode kept.
 */
export function fitGeoMapChrome<C>(
  chromeAt: (mode: ChromeMode) => C,
  areaFor: (chrome: C) => Rect,
  canReduce: boolean,
  onReduced: (mode: 'compact' | 'hidden') => void,
): { chrome: C; area: Rect } {
  let chrome = chromeAt('full');
  let area = areaFor(chrome);
  if (!canReduce) return { chrome, area };
  let reducedTo: 'compact' | 'hidden' | undefined;
  for (const mode of ['compact', 'hidden'] as const) {
    if (area.height >= MIN_GEO_MAP_HEIGHT) break;
    const next = chromeAt(mode);
    const nextArea = areaFor(next);
    if (nextArea.height <= area.height) continue;
    chrome = next;
    area = nextArea;
    reducedTo = mode;
  }
  if (reducedTo) onReduced(reducedTo);
  return { chrome, area };
}

/** Measured map reservations, resolved before the single projection fit. */
export interface GeoMapFrame {
  area: Rect;
  legendReserveGap: number;
}

/** Preserve the existing top/bottom map frame without coupling maps to Cartesian axes. */
export function reserveGeoMapArea(
  fullArea: Rect,
  legendBlockHeight: number,
  position: 'top' | 'bottom',
): GeoMapFrame {
  const legendReserveGap = legendBlockHeight > 0 ? 8 : 0;
  return {
    area: {
      x: fullArea.x,
      y:
        position === 'top' && legendBlockHeight > 0
          ? fullArea.y + legendBlockHeight + legendReserveGap
          : fullArea.y,
      width: fullArea.width,
      height: fullArea.height - legendBlockHeight - legendReserveGap,
    },
    legendReserveGap,
  };
}

/** A side gutter must leave a useful viewport and contain the entire key stack. */
const SIDE_GUTTER_GAP = 16;

export function maxSideGeoMapKeyWidth(width: number): number {
  return width - SIDE_GUTTER_GAP - Math.min(240, width * 0.6);
}

export function reserveSideGeoMapArea(
  fullArea: Rect,
  keyWidth: number,
  keyHeight: number,
  position: 'right' | 'bottom-right',
): { area: Rect; legend: Rect } | null {
  const remaining = fullArea.width - keyWidth - SIDE_GUTTER_GAP;
  if (keyWidth > maxSideGeoMapKeyWidth(fullArea.width) || keyHeight > fullArea.height) return null;
  return {
    area: { ...fullArea, width: remaining },
    legend: {
      x: fullArea.x + remaining + SIDE_GUTTER_GAP,
      y: position === 'bottom-right' ? fullArea.y + fullArea.height - keyHeight : fullArea.y,
      width: keyWidth,
      height: keyHeight,
    },
  };
}

/** Translate resolved key geometry; renderers never infer a gutter. */
export function moveGeoMapLegend(
  legend:
    | ContinuousLegendLayout
    | CategoricalLegendLayout
    | SizeLegendLayout
    | GeoMapLineSizeLegendLayout,
  x: number,
  y: number,
  position: 'top' | 'top-left' | 'bottom' | 'right' | 'bottom-right',
): void {
  const dx = x - legend.bounds.x;
  const dy = y - legend.bounds.y;
  legend.bounds = { ...legend.bounds, x, y };
  legend.position = position;
  // The stroke samples and their labels use coordinates relative to the box.
  if (legend.type === 'line-size') return;
  if (legend.textRows)
    legend.textRows = legend.textRows.map((row) => ({
      ...row,
      x: row.x + dx,
      y: row.y + dy,
    }));
  if (legend.type === 'continuous') {
    if (legend.rangeEntries)
      legend.rangeEntries = legend.rangeEntries.map((entry) => ({
        ...entry,
        bounds: { ...entry.bounds, x: entry.bounds.x + dx, y: entry.bounds.y + dy },
      }));
    legend.bar = { ...legend.bar, x: legend.bar.x + dx, y: legend.bar.y + dy };
    legend.bins = legend.bins.map((bin) => ({ ...bin, x: bin.x + dx }));
    legend.ticks = legend.ticks.map((tick) => ({ ...tick, x: tick.x + dx }));
    legend.labelY += dy;
    if (legend.titleY !== undefined) legend.titleY += dy;
  } else if (legend.type !== 'size' && legend.entryPositions) {
    legend.entryPositions = legend.entryPositions.map((p) => ({
      ...p,
      x: p.x + dx,
      y: p.y + dy,
      labelX: p.labelX + dx,
      labelY: p.labelY + dy,
    }));
  }
  if ('noData' in legend && legend.noData) {
    legend.noData = {
      ...legend.noData,
      x: legend.noData.x + dx,
      y: legend.noData.y + dy,
      labelX: legend.noData.labelX + dx,
      labelY: legend.noData.labelY + dy,
    };
  }
}

/** Measure a single row of point shapes beside a horizontal color key. */
export function planPointShapeKeyRow({
  availableWidth,
  colorWidth,
  entryWidths,
  caption,
  measureText,
}: {
  availableWidth: number;
  colorWidth: number;
  entryWidths: number[];
  caption: NonNullable<CategoricalLegendLayout['textRows']>;
  measureText: MeasureTextFn;
}): { offset: number; width: number } | undefined {
  // The gap also clears the 10px backdrop on each overlay key.
  const offset = colorWidth + 24;
  const width = Math.max(
    entryWidths.reduce((sum, width) => sum + width, 0),
    ...caption.map(({ text, style }) => measureText(text, style.fontSize, style.fontWeight).width),
  );
  return offset + width <= availableWidth ? { offset, width } : undefined;
}

/** Position the point keys in their top band, sharing a row when space allows. */
export function placeTopOverlayKeys(
  color: ContinuousLegendLayout | null,
  shape: CategoricalLegendLayout | null,
  lines: ContinuousLegendLayout | CategoricalLegendLayout | null,
  x: number,
  bottom: number,
  shapeOffset?: number,
): void {
  if (lines) {
    moveGeoMapLegend(lines, x, bottom - lines.bounds.height - 8, 'top');
    bottom = lines.bounds.y;
  }
  if (shapeOffset !== undefined && color && shape) {
    const y = bottom - Math.max(color.bounds.height, shape.bounds.height) - 8;
    moveGeoMapLegend(color, x, y, 'top');
    moveGeoMapLegend(shape, x + shapeOffset, y, 'top');
    return;
  }
  for (const key of [shape, color]) {
    if (!key) continue;
    moveGeoMapLegend(key, x, bottom - key.bounds.height - 8, 'top');
    bottom = key.bounds.y;
  }
}

type Ring = Array<[number, number]>;

/** Rings of a d3-geo polygon path (absolute `M`/`L`/`Z`). A ring with any other command is skipped. */
export function polygonPathRings(d: string): Ring[] {
  const rings: Ring[] = [];
  for (const part of d.split('M')) {
    const body = part.replace(/Z/g, '').trim();
    if (!body || /[A-DF-KM-Za-df-z]/.test(body)) continue;
    const values = body
      .split(/[\s,L]+/)
      .filter(Boolean)
      .map(Number);
    const ring: Ring = [];
    for (let i = 0; i + 1 < values.length; i += 2) ring.push([values[i], values[i + 1]]);
    if (ring.length >= 3) rings.push(ring);
  }
  return rings;
}

/** Even-odd containment across every ring, so holes stay empty. */
function ringsContain(rings: readonly Ring[], x: number, y: number): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

function overlapArea(a: Rect, b: Rect): number {
  return (
    Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))
  );
}

/** A drawn region: its screen bounds, and its path in coordinates relative to `origin`. */
export interface RegionShape {
  bounds: Rect;
  path: string;
}

/** Check filled regions against a size key, including outlines smaller than a coverage sample. */
export function overlapsGeoRegion(
  rect: Rect,
  region: RegionShape,
  origin: { x: number; y: number },
): boolean {
  if (!overlapArea(rect, region.bounds)) return false;
  const left = rect.x - origin.x;
  const top = rect.y - origin.y;
  const right = left + rect.width;
  const bottom = top + rect.height;
  const rings = polygonPathRings(region.path);
  if (ringsContain(rings, left + rect.width / 2, top + rect.height / 2)) return true;
  const interval = (start: number, end: number, min: number, max: number) => {
    if (start === end)
      return start >= min && start <= max ? [-Infinity, Infinity] : [Infinity, -Infinity];
    const a = (min - start) / (end - start);
    const b = (max - start) / (end - start);
    return [Math.min(a, b), Math.max(a, b)];
  };
  return rings.some((ring) =>
    ring.some(([x, y], index) => {
      const [nextX, nextY] = ring[(index + 1) % ring.length];
      const [xMin, xMax] = interval(x, nextX, left, right);
      const [yMin, yMax] = interval(y, nextY, top, bottom);
      return Math.max(0, xMin, yMin) <= Math.min(1, xMax, yMax);
    }),
  );
}

/**
 * The share of `rect` (0 to 1) drawn over marks: the exact `rects` (point symbols, other
 * keys) or a region's filled outline, sampled on a grid. A region's bounding box alone does
 * not count, so a corner over open water inside a big state's box is free.
 */
export function markCoverage(
  rect: Rect,
  rects: readonly Rect[],
  regions: readonly RegionShape[],
  origin: { x: number; y: number },
  samples = 12,
): number {
  const nearRects = rects.filter((other) => overlapArea(rect, other) > 0);
  const near = regions
    .filter((region) => overlapArea(rect, region.bounds) > 0)
    .map((region) => ({ bounds: region.bounds, rings: polygonPathRings(region.path) }));
  if (!nearRects.length && !near.length) return 0;
  const inside = (box: Rect, x: number, y: number) =>
    x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
  let hits = 0;
  for (let i = 0; i < samples; i++) {
    for (let j = 0; j < samples; j++) {
      const x = rect.x + ((i + 0.5) * rect.width) / samples;
      const y = rect.y + ((j + 0.5) * rect.height) / samples;
      if (
        nearRects.some((box) => inside(box, x, y)) ||
        near.some(
          ({ bounds, rings }) =>
            inside(bounds, x, y) && ringsContain(rings, x - origin.x, y - origin.y),
        )
      )
        hits++;
    }
  }
  return hits / (samples * samples);
}

/**
 * Score complete measured corner keys against occupied screen bounds; first wins ties.
 * With `covers`, a best-scored corner that really draws over marks gives way to the
 * best-scored corner that doesn't, when there is one.
 */
export function occupiedBoundsSizeKeyCandidate(
  area: Rect,
  width: number,
  height: number,
  obstacles: readonly Rect[],
  inset = 18,
  hardObstacles: readonly Rect[] = [],
  covers?: (rect: Rect) => boolean,
): Rect | null {
  if (width + inset * 2 > area.width || height + inset * 2 > area.height) return null;
  const candidates = [
    { x: area.x + area.width - width - inset, y: area.y + area.height - height - inset },
    { x: area.x + inset, y: area.y + area.height - height - inset },
    { x: area.x + area.width - width - inset, y: area.y + inset },
    { x: area.x + inset, y: area.y + inset },
  ].map((point) => ({ ...point, width, height }));
  const overlap = (a: Rect, b: Rect) =>
    Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  const eligible = candidates.filter((candidate) =>
    hardObstacles.every((obstacle) => overlap(candidate, obstacle) === 0),
  );
  if (!eligible.length) return null;
  const score = (rect: Rect) =>
    obstacles.reduce((sum, obstacle) => sum + overlap(rect, obstacle), 0);
  const best = eligible.reduce((top, candidate) =>
    score(candidate) < score(top) ? candidate : top,
  );
  if (!covers || score(best) === 0 || !covers(best)) return best;
  const clear = [...eligible]
    .sort((a, b) => score(a) - score(b))
    .find((candidate) => !covers(candidate));
  return clear ?? best;
}

/** Decide every reservation and fallback before any projection is fitted. */
export function planGeoMapFrame(
  fullArea: Rect,
  legendBlockHeight: number,
  bandPosition: 'top' | 'bottom',
  authoredPosition: string | undefined,
  sideWidth: number,
  sideHeight: number,
  viewport: { width: number; height: number },
  sizeKey?: { width: number; height: number },
): GeoMapFrame & {
  sideLegend?: Rect;
  sizeLegend?: Rect;
  /** The band legend yielded its reservation to the map; draw no band keys. */
  legendDropped?: boolean;
  diagnostics: import('@opendata-ai/openchart-core').DesignDiagnostic[];
} {
  const diagnostics: import('@opendata-ai/openchart-core').DesignDiagnostic[] = [];
  if ((authoredPosition === 'right' || authoredPosition === 'bottom-right') && sideHeight > 0) {
    const side = reserveSideGeoMapArea(fullArea, sideWidth, sideHeight, authoredPosition);
    if (side) return { area: side.area, sideLegend: side.legend, legendReserveGap: 0, diagnostics };
    diagnostics.push({
      code: 'MAP_SIDE_LEGEND_FALLBACK',
      severity: 'warning',
      status: 'failed',
      path: '/legend/position',
      viewport,
      origin: 'author',
      message:
        'The side legend does not fit this viewport; using the top band before fitting the map.',
    });
  }
  if (authoredPosition === 'inline') {
    diagnostics.push({
      code: 'MAP_INLINE_LEGEND_UNSUPPORTED',
      severity: 'warning',
      status: 'failed',
      path: '/legend/position',
      viewport,
      origin: 'author',
      message: 'Inline legends do not apply to maps; using the top band.',
    });
  }
  const fitSizeKey = (frame: GeoMapFrame) => {
    if (!sizeKey) return frame;
    const gutter = reserveSideGeoMapArea(frame.area, sizeKey.width, sizeKey.height, 'right');
    return gutter ? { ...frame, area: gutter.area, sizeLegend: gutter.legend } : frame;
  };
  const band = reserveGeoMapArea(fullArea, legendBlockHeight, bandPosition);
  // The geography outranks its key, as a chart's marks outrank its legend:
  // a band that would squeeze the map under the plot minimum yields the frame.
  if (legendBlockHeight > 0 && band.area.height < MIN_GEO_MAP_HEIGHT) {
    diagnostics.push({
      code: 'MAP_LEGEND_DROPPED',
      severity: 'info',
      status: 'failed',
      path: '/legend',
      viewport,
      origin: 'default',
      message: `The legend would leave the map under ${MIN_GEO_MAP_HEIGHT}px of height; drawing the map without it.`,
    });
    return {
      ...fitSizeKey(reserveGeoMapArea(fullArea, 0, bandPosition)),
      legendDropped: true,
      diagnostics,
    };
  }
  return { ...fitSizeKey(band), diagnostics };
}

/** Complete continuous-key ink extent, measured before choosing a side gutter. */
export function measureGeoContinuousKey(options: {
  content: Pick<
    import('../legend/continuous').ContinuousLegendContent,
    'barWidth' | 'barHeight' | 'ticks'
  >;
  labelStyle: import('@opendata-ai/openchart-core').TextStyle;
  title?: { text: string; weight: number };
  noData?: { label: string; swatchGap: number; labelGap: number };
  measureText: import('@opendata-ai/openchart-core').MeasureTextFn;
}): { width: number; inset: number } {
  const { content, labelStyle, measureText, title, noData } = options;
  let left = 0;
  let right = content.barWidth;
  for (const tick of content.ticks) {
    const width = measureText(tick.label, labelStyle.fontSize, labelStyle.fontWeight).width;
    const x = tick.x - (tick.anchor === 'middle' ? width / 2 : tick.anchor === 'end' ? width : 0);
    left = Math.min(left, x);
    right = Math.max(right, x + width);
  }
  if (title)
    right = Math.max(right, measureText(title.text, labelStyle.fontSize, title.weight).width);
  if (noData) {
    right = Math.max(
      right,
      content.barWidth +
        noData.swatchGap +
        content.barHeight +
        noData.labelGap +
        measureText(noData.label, labelStyle.fontSize, labelStyle.fontWeight).width,
    );
  }
  return { width: Math.ceil(right - left), inset: -left };
}

/** Include every circle, label and title in a map size key's placement extent. */
export function measureGeoSizeKey(
  content: import('../legend/size').SizeLegendContent,
  style: import('@opendata-ai/openchart-core').TextStyle,
  measure: import('@opendata-ai/openchart-core').MeasureTextFn,
  maxWidth = Number.POSITIVE_INFINITY,
): import('../legend/size').SizeLegendContent & { titleLines?: string[]; titleAdvance?: number } {
  const titlePlan = content.title
    ? measureGeoKeyText(content.title, maxWidth, { ...style, fontWeight: 500 }, measure)
    : undefined;
  const oldTitleHeight = content.title ? Math.ceil(style.fontSize * 1.3) + 6 : 0;
  const shift = titlePlan ? titlePlan.height + 6 - oldTitleHeight : 0;
  const circles = content.circles.map((circle) => ({
    ...circle,
    cy: circle.cy + shift,
    labelY: circle.labelY + shift,
  }));
  const first = circles[0];
  const labelX = first.cx + first.radius + 8;
  const width = Math.max(
    ...circles.map(
      (circle) => labelX + measure(circle.label, style.fontSize, style.fontWeight).width,
    ),
    ...(titlePlan?.lines.map((line) => measure(line, style.fontSize, 500).width) ?? [0]),
    ...circles.map((circle) => circle.cx + circle.radius),
  );
  const height = Math.max(
    content.height + shift,
    ...circles.map(
      (circle) =>
        circle.labelY +
        Math.max(
          style.fontSize * 0.5,
          measure(circle.label, style.fontSize, style.fontWeight).height * 0.5,
        ),
    ),
  );
  return {
    ...content,
    circles,
    width: Math.ceil(width),
    height: Math.ceil(height),
    titleLines: titlePlan?.lines,
    titleAdvance: titlePlan?.advance,
  };
}

/** Wrap static key prose using the host's metrics before projection fitting. */
export function measureGeoKeyText(
  text: string,
  width: number,
  style: import('@opendata-ai/openchart-core').TextStyle,
  measure: import('@opendata-ai/openchart-core').MeasureTextFn,
): { lines: string[]; height: number; advance: number } {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    const words = paragraph.split(/\s+/).flatMap((word) => {
      if (measure(word, style.fontSize, style.fontWeight).width <= width) return [word];
      const parts: string[] = [];
      let part = '';
      for (const char of word) {
        if (part && measure(part + char, style.fontSize, style.fontWeight).width > width) {
          parts.push(part);
          part = char;
        } else part += char;
      }
      if (part) parts.push(part);
      return parts;
    });
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (line && measure(next, style.fontSize, style.fontWeight).width > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  const advance = Math.ceil(
    Math.max(style.fontSize * 1.35, measure('Mg', style.fontSize, style.fontWeight).height + 4),
  );
  return { lines, height: lines.length * advance, advance };
}

/** Measure a map key's title and unit for placement together. */
export function measureGeoKeyCaption(
  caption: { title: string; unit?: string } | undefined,
  options: {
    width: number;
    style: import('@opendata-ai/openchart-core').TextStyle;
    titleWeight: number;
    measure: import('@opendata-ai/openchart-core').MeasureTextFn;
  },
) {
  const { width, style, titleWeight, measure } = options;
  const titleStyle = { ...style, fontWeight: titleWeight };
  const title = caption?.title
    ? measureGeoKeyText(caption.title, width, titleStyle, measure)
    : undefined;
  const unit = caption?.unit ? measureGeoKeyText(caption.unit, width, style, measure) : undefined;
  const titleHeight = title?.height ?? 0;
  return {
    height: titleHeight + (unit?.height ?? 0),
    rows: (x: number, y: number) => [
      ...(title?.lines.map((text, index) => ({
        text,
        x,
        y: y + style.fontSize + index * title.advance,
        style: titleStyle,
        role: 'title' as const,
      })) ?? []),
      ...(unit?.lines.map((text, index) => ({
        text,
        x,
        y: y + titleHeight + style.fontSize + index * unit.advance,
        style,
        role: 'unit' as const,
      })) ?? []),
    ],
  };
}

/** Authored callout capacity is fixed before fitting and never follows camera state. */
export function reserveGeoCalloutNotes(
  area: Rect,
  height: number,
  mode: 'grow' | 'subtract' | 'notes',
): Rect {
  return height > 0 && mode === 'subtract' ? { ...area, height: area.height - height } : area;
}

/** Portable bounds of the 3 × 28px zoom buttons, 1px border and 8px inset. */
export function geoMapZoomControlsBounds(area: Rect): Rect {
  return { x: area.x + area.width - 38, y: area.y + 8, width: 30, height: 86 };
}
