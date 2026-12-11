import type {
  GeoLabelAffine,
  GeoLabelCandidate,
  GeoLabelGeometry,
  GeoLabelOverlay,
  GeoLabelsInput,
  GeoSymbolObstacle,
  Point,
  Rect,
} from '@opendata-ai/openchart-core';
import {
  clipGeoLabelComponent,
  componentArea,
  findInteriorAnchor,
  ringContains,
  segmentDistance,
} from './label-geometry';

export const GEO_TEXT_CANDIDATE_LIMIT = 200;
export const GEO_CALLOUT_CANDIDATE_LIMIT = 128;
const finite = (p: Point) => Number.isFinite(p.x) && Number.isFinite(p.y);
const within = (p: Point, r: Rect) =>
  p.x >= r.x && p.y >= r.y && p.x <= r.x + r.width && p.y <= r.y + r.height;
const boxWithin = (b: Rect, r: Rect) =>
  within(b, r) && within({ x: b.x + b.width, y: b.y + b.height }, r);
const overlaps = (a: Rect, b: Rect, gap = 2) =>
  a.x < b.x + b.width + gap &&
  a.x + a.width + gap > b.x &&
  a.y < b.y + b.height + gap &&
  a.y + a.height + gap > b.y;
const nearestPoint = (box: Rect, point: Point): Point => ({
  x: Math.max(box.x, Math.min(point.x, box.x + box.width)),
  y: Math.max(box.y, Math.min(point.y, box.y + box.height)),
});
function distanceToBox(point: Point, box: Rect): number {
  const to = nearestPoint(box, point);
  return Math.hypot(to.x - point.x, to.y - point.y);
}
const transform = (p: Point, a: GeoLabelAffine): Point => ({
  x: p.x * a.k + a.tx,
  y: p.y * a.k + a.ty,
});

function lineBoxes(
  { width, height }: GeoLabelCandidate['block'],
  tip: Point,
  direction: Point,
  corners: Point[] | undefined,
  paintRadius: number,
): Rect[] {
  const length = Math.hypot(direction.x, direction.y);
  if (!length) return [];
  const x = direction.x / length;
  const y = direction.y / length;
  const directions = [
    { x, y },
    { x: -y, y: x },
    { x: y, y: -x },
    { x: (-x - y) * Math.SQRT1_2, y: (-y + x) * Math.SQRT1_2 },
    { x: (-x + y) * Math.SQRT1_2, y: (-y - x) * Math.SQRT1_2 },
  ];
  const gap = 3;
  const offset = (component: number, size: number) =>
    component < -1e-9 ? size : component > 1e-9 ? 0 : size / 2;
  return directions.map(({ x, y }) => {
    // The nearest point of the box sits on the outside of a supporting line
    // of the head. Use its furthest vertex in this direction, or the end cap.
    let contact = tip;
    for (const corner of corners ?? []) {
      if ((corner.x - contact.x) * x + (corner.y - contact.y) * y > 0) contact = corner;
    }
    const distance = gap + paintRadius;
    return {
      x: contact.x + x * distance - offset(x, width),
      y: contact.y + y * distance - offset(y, height),
      width,
      height,
    };
  });
}

function strokeIntersectsBox([a, b]: [Point, Point], box: Rect): boolean {
  const [top, bottom] = a.y <= b.y ? [a, b] : [b, a];
  const y0 = Math.max(top.y, box.y);
  const y1 = Math.min(bottom.y, box.y + box.height);
  if (y1 < y0) return false;
  const dy = bottom.y - top.y;
  if (dy === 0) return Math.min(a.x, b.x) <= box.x + box.width && Math.max(a.x, b.x) >= box.x;
  // Look only at the part of the segment crossing the box's vertical band.
  const dx = bottom.x - top.x;
  const x0 = top.x + ((y0 - top.y) / dy) * dx;
  const x1 = top.x + ((y1 - top.y) / dy) * dx;
  return Math.min(x0, x1) <= box.x + box.width && Math.max(x0, x1) >= box.x;
}

function strokeClearsBox(segment: [Point, Point], box: Rect, radius: number): boolean {
  const [a, b] = segment;
  if (
    strokeIntersectsBox(segment, box) ||
    distanceToBox(a, box) <= radius ||
    distanceToBox(b, box) <= radius
  )
    return false;
  // For disjoint shapes the closest points include a segment endpoint or
  // a box corner. This preserves the rounded stroke clearance at corners.
  return [
    box,
    { x: box.x + box.width, y: box.y },
    { x: box.x, y: box.y + box.height },
    { x: box.x + box.width, y: box.y + box.height },
  ].every((corner) => segmentDistance(corner, a, b) > radius);
}

function visibleAnchor(
  geometry: GeoLabelGeometry,
  a: GeoLabelAffine,
  viewport: Rect,
  onIssue: (message: string, searchLimit: boolean) => void,
): Point | undefined {
  if (geometry.mode !== 'retained')
    return geometry.canonicalAnchor ? transform(geometry.canonicalAnchor, a) : undefined;
  const bounds = {
    x: geometry.bounds.x * a.k + a.tx,
    y: geometry.bounds.y * a.k + a.ty,
    width: geometry.bounds.width * a.k,
    height: geometry.bounds.height * a.k,
  };
  if (
    bounds.x + bounds.width < viewport.x ||
    bounds.y + bounds.height < viewport.y ||
    bounds.x > viewport.x + viewport.width ||
    bounds.y > viewport.y + viewport.height
  )
    return undefined;
  // Uniform camera transforms preserve a proven canonical interior. If the entire
  // feature remains visible, its largest valid component cannot have changed.
  if (geometry.mode === 'retained' && geometry.canonicalAnchor) {
    const b = geometry.bounds;
    const visibleBounds = {
      x: b.x * a.k + a.tx,
      y: b.y * a.k + a.ty,
      width: b.width * a.k,
      height: b.height * a.k,
    };
    if (boxWithin(visibleBounds, viewport)) return transform(geometry.canonicalAnchor, a);
  }
  const transformed = (geometry.components ?? []).map((component) => ({
    ...component,
    exterior: component.exterior.map((p) => transform(p, a)),
    holes: component.holes.map((ring) => ring.map((p) => transform(p, a))),
  }));
  let incompleteFill = false;
  const visible = transformed.flatMap((component) =>
    clipGeoLabelComponent(component, viewport, (message) => {
      incompleteFill = true;
      onIssue(message, false);
    }).map((clipped, index) => ({ clipped, original: component.index, index })),
  );
  if (incompleteFill) return undefined;
  visible.sort(
    (x, y) =>
      componentArea(y.clipped) - componentArea(x.clipped) ||
      x.original - y.original ||
      x.index - y.index,
  );
  const workBudget = { remaining: 500_000 };
  for (const { clipped } of visible) {
    const anchor = findInteriorAnchor(clipped, {
      fillComponents: transformed,
      workBudget,
      onDiagnostic: (message) => onIssue(message, true),
    });
    if (anchor) return anchor;
    if (workBudget.remaining <= 0) break;
  }
  return undefined;
}
function boxes(candidate: GeoLabelCandidate, anchor: Point): Rect[] {
  const { width: w, height: h } = candidate.block;
  const radius = Math.max(0, candidate.anchorRadius ?? 0);
  const centered = { x: anchor.x - w / 2, y: anchor.y - h / 2, width: w, height: h };
  const around = (gap: number) => [
    { ...centered, x: anchor.x + gap },
    { ...centered, x: anchor.x - w - gap },
    { ...centered, y: anchor.y - h - gap },
    { ...centered, y: anchor.y + gap },
    { ...centered, x: anchor.x + gap, y: anchor.y - h - gap },
    { ...centered, x: anchor.x - w - gap, y: anchor.y - h - gap },
    { ...centered, x: anchor.x + gap, y: anchor.y + gap },
    { ...centered, x: anchor.x - w - gap, y: anchor.y + gap },
  ];
  const positions = [centered, ...around(radius + 5)];
  if (candidate.kind === 'callout') positions.push(positions.shift()!);
  if (candidate.offset)
    positions.unshift({
      ...centered,
      x: anchor.x + candidate.offset.dx,
      y: anchor.y + candidate.offset.dy,
    });
  return radius > 0
    ? positions.filter((box) => {
        const to = nearestPoint(box, anchor);
        return Math.hypot(to.x - anchor.x, to.y - anchor.y) > radius + 2;
      })
    : positions;
}
/** Stateless settle/export layout. Measurements and authored inventory arrive precompiled. */
export function resolveGeoOverlay(input: GeoLabelsInput, affine: GeoLabelAffine): GeoLabelOverlay {
  const output: GeoLabelOverlay = {
    labels: [],
    leaders: [],
    markers: [],
    notes: [],
    inventory: input.candidates.map((c) => ({
      id: c.id,
      kind: c.kind,
      anchor: c.anchor,
      text: c.text,
      ...(c.subtitle !== undefined ? { subtitle: c.subtitle } : {}),
      visibility: 'unresolved',
      presentation: 'none',
    })),
  };
  const reported = new Set<string>();
  const report = (
    code: string,
    message: string,
    severity: 'warning' | 'error' = 'warning',
    path = '/callouts',
  ) => {
    if (reported.has(code)) return;
    reported.add(code);
    (output.diagnostics ??= []).push({
      code,
      message,
      severity,
      status: 'uncheckable',
      path,
      viewport: { width: input.viewport.width, height: input.viewport.height },
      origin: 'author',
    });
  };
  const inventory = new Map(output.inventory.map((entry) => [entry.id, entry]));
  const geometries = new Map(input.geometries.map((g) => [g.featureId, g]));
  const occupied = [...input.obstacles];
  const projectSymbol = ({ center, radius, offsetY }: GeoSymbolObstacle) => {
    const projected = transform(center, affine);
    if (offsetY !== undefined) projected.y += offsetY;
    return { center: projected, radius };
  };
  const symbols = (input.symbolObstacles ?? []).map(projectSymbol);
  const linePointSymbols = [...symbols, ...(input.linePointObstacles ?? []).map(projectSymbol)];
  const lines = input.lineGeometry ?? [];
  const heads = lines.map((geometry) => {
    const { tip, headRadius, headCorners, strokeWidth, bundled } = geometry;
    const strokeScale = bundled ? affine.k : 1;
    const center = transform(tip, affine);
    const corners =
      Array.isArray(headCorners) &&
      headCorners.length === 2 &&
      headCorners[0] &&
      headCorners[1] &&
      finite(headCorners[0]) &&
      finite(headCorners[1])
        ? headCorners.map((point) => transform(point, affine))
        : undefined;
    const arrowRadius =
      typeof headRadius === 'number' && Number.isFinite(headRadius) && headRadius > 0
        ? headRadius * affine.k
        : undefined;
    const casingRadius = strokeScale / 2;
    const paintRadius = corners
      ? casingRadius
      : arrowRadius !== undefined
        ? arrowRadius + casingRadius
        : (strokeWidth / 2 + 1) * strokeScale;
    const headExtent = corners
      ? Math.max(...corners.map(({ x, y }) => Math.hypot(x - center.x, y - center.y)))
      : 0;
    return {
      key: geometry.key,
      center,
      radius: arrowRadius ?? strokeWidth * strokeScale,
      direction: geometry.direction,
      corners,
      paintRadius,
      headExtent,
    };
  });
  const nonLineSymbols = [...symbols, ...heads];
  const lineByKey = new Map(heads.map((head) => [head.key, head]));
  const clearsSymbols = (box: Rect, obstacles = nonLineSymbols) =>
    obstacles.every(({ center, radius }) => {
      const to = nearestPoint(box, center);
      const dx = to.x - center.x;
      const dy = to.y - center.y;
      return dx * dx + dy * dy > (radius + 2) * (radius + 2);
    });
  const clearsLineHeads = (box: Rect) =>
    heads.every(({ center, corners, paintRadius, headExtent }) => {
      // The casing follows the triangle edges with round joins. Leave a pixel
      // between the paint and the measured box for the text halo.
      const padding = paintRadius + 1;
      if (distanceToBox(center, box) > headExtent + padding) return true;
      if (!corners) return false;
      const [a, b] = corners;
      return (
        !ringContains([center, a, b], box) &&
        strokeClearsBox([center, a], box, padding) &&
        strokeClearsBox([a, b], box, padding) &&
        strokeClearsBox([b, center], box, padding)
      );
    });
  const clearsStrokes = (box: Rect, round: boolean) =>
    lines.every(({ strokeWidth, strokeBounds, strokeSamples, bundled }) => {
      // Check against map-local samples, including the casing.
      const radius = (strokeWidth / 2 + 1) / (bundled ? 1 : affine.k);
      const localBox = {
        x: (box.x - affine.tx) / affine.k,
        y: (box.y - affine.ty) / affine.k,
        width: box.width / affine.k,
        height: box.height / affine.k,
      };
      const padded = {
        x: localBox.x - radius,
        y: localBox.y - radius,
        width: localBox.width + 2 * radius,
        height: localBox.height + 2 * radius,
      };
      return (
        !overlaps(padded, strokeBounds, 0) ||
        (round
          ? strokeSamples.every((sample) => strokeClearsBox(sample, localBox, radius))
          : !strokeSamples.some((sample) => strokeIntersectsBox(sample, padded)))
      );
    });
  const ordered = [...input.candidates].sort(
    (a, b) =>
      (a.kind === 'callout' ? 0 : 1) - (b.kind === 'callout' ? 0 : 1) ||
      b.priority - a.priority ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  let text = 0;
  let callouts = 0;
  const validAffine =
    Number.isFinite(affine.k) &&
    affine.k > 0 &&
    Number.isFinite(affine.tx) &&
    Number.isFinite(affine.ty);
  for (const candidate of ordered) {
    const entry = inventory.get(candidate.id)!;
    const geometry =
      candidate.geometryId === undefined ? undefined : geometries.get(candidate.geometryId);
    let anchor: Point | undefined;
    const note = () => {
      if (candidate.kind !== 'callout' || candidate.noteSlot === undefined) return;
      const slot = input.noteSlots[candidate.noteSlot];
      if (!slot) {
        report(
          'GEO_CALLOUT_NOTE_CAPACITY',
          'A complete callout cannot fit its authored note capacity; its full text remains in the accessible inventory.',
          'error',
        );
        return;
      }
      output.notes.push({ id: candidate.id, slot });
      entry.presentation = 'note';
      if (anchor) {
        const radius = input.markerRadius ?? 7;
        const bounds = {
          x: anchor.x - radius,
          y: anchor.y - radius,
          width: radius * 2,
          height: radius * 2,
        };
        if (
          boxWithin(bounds, input.viewport) &&
          clearsSymbols(bounds) &&
          occupied.every((rect) => !overlaps(bounds, rect))
        ) {
          output.markers.push({ id: candidate.id, anchor, number: slot.number });
          occupied.push(bounds);
        }
      }
    };
    const overLimit =
      candidate.kind === 'text'
        ? text++ >= GEO_TEXT_CANDIDATE_LIMIT
        : callouts++ >= GEO_CALLOUT_CANDIDATE_LIMIT;
    if (
      (candidate.minZoom !== undefined && affine.k < candidate.minZoom) ||
      (candidate.maxZoom !== undefined && affine.k > candidate.maxZoom)
    ) {
      entry.visibility = 'zoom-range';
      continue;
    }
    if (overLimit) {
      entry.visibility = 'geometry-budget';
      entry.limitation = 'candidate-limit';
      report(
        candidate.kind === 'text' ? 'GEO_LABEL_CANDIDATE_LIMIT' : 'GEO_CALLOUT_CANDIDATE_LIMIT',
        candidate.kind === 'text'
          ? 'The map text candidate limit is 200; all omitted names remain in the accessible inventory.'
          : 'The map callout visual-work limit is 128; overflow callouts use their complete fixed note slots.',
        'warning',
        candidate.anchor.kind === 'line' ? '/lines/text' : undefined,
      );
      note();
      continue;
    }
    if (!validAffine) {
      note();
      continue;
    }
    if (geometry?.captureLimited && !geometry.canonicalAnchor) {
      entry.visibility = 'geometry-budget';
      entry.limitation = 'vertex-limit';
      report(
        'GEO_LABEL_CAPTURE_LIMIT',
        'A single feature exceeds the bounded transient polygon capture budget; its full text remains in the inventory and bounded streaming probes could not prove an interior, so no anchor is drawn.',
      );
      note();
      continue;
    }
    if (geometry?.mode === 'fallback') {
      entry.limitation = 'vertex-limit';
      report(
        'GEO_LABEL_VERTEX_LIMIT',
        'The retained polygon vertex budget was exceeded; validated canonical anchors cannot switch to alternate visible components.',
      );
    }
    if (geometry?.searchLimited) {
      entry.limitation = 'search-limit';
      report(
        'GEO_LABEL_SEARCH_LIMIT',
        'The bounded polygon interior search reached its work limit; only proven interior anchors are used.',
      );
    }
    let geometryIssue = false;
    anchor = geometry
      ? visibleAnchor(geometry, affine, input.viewport, (message, searchLimit) => {
          geometryIssue = true;
          if (searchLimit) entry.limitation = 'search-limit';
          report(searchLimit ? 'GEO_LABEL_SEARCH_LIMIT' : 'GEO_LABEL_GEOMETRY_UNRESOLVED', message);
        })
      : candidate.resolvedAnchor
        ? transform(candidate.resolvedAnchor, affine)
        : undefined;
    if (!anchor || !finite(anchor)) {
      entry.visibility = geometryIssue
        ? 'unresolved'
        : geometry?.mode === 'retained'
          ? 'offscreen'
          : 'unresolved';
      note();
      continue;
    }
    if (!within(anchor, input.viewport)) {
      entry.visibility = 'offscreen';
      note();
      continue;
    }
    const authoredAnchor = candidate.anchor;
    const isLine = authoredAnchor.kind === 'line';
    const head = isLine ? lineByKey.get(authoredAnchor.key) : undefined;
    const positions = isLine
      ? head
        ? lineBoxes(candidate.block, head.center, head.direction, head.corners, head.paintRadius)
        : []
      : boxes(candidate, anchor);
    let placement: Rect | undefined;
    for (const box of positions) {
      if (
        !boxWithin(box, input.viewport) ||
        (isLine
          ? !clearsSymbols(box, linePointSymbols) || !clearsLineHeads(box)
          : !clearsSymbols(box)) ||
        occupied.some((obstacle) => overlaps(box, obstacle))
      )
        continue;
      if (!isLine) placement ??= box;
      if (clearsStrokes(box, isLine)) {
        placement = box;
        break;
      }
    }
    if (!placement) {
      entry.visibility = 'collision';
      note();
      continue;
    }
    output.labels.push({ id: candidate.id, anchor, bounds: placement, block: candidate.block });
    occupied.push(placement);
    entry.visibility = 'visible';
    entry.presentation = 'label';
    if (isLine) continue;
    const to = nearestPoint(placement, anchor);
    const dx = to.x - anchor.x;
    const dy = to.y - anchor.y;
    if (candidate.kind === 'callout' || Math.hypot(dx, dy) > 2)
      output.leaders.push({ id: candidate.id, from: anchor, to });
  }
  return output;
}
