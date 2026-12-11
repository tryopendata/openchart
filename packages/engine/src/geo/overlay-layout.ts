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
  flowOutlineObstacle,
  isFlowOutline,
  ringBounds,
  segmentClearsBox,
  segmentIntersectsBox,
} from './label-geometry';
import {
  flattenFlowOutline,
  flattenLinePath,
  flowPathEnd,
  flowShapeFromPath,
} from './line-geometry';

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
  distance: number,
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
  const offset = (component: number, size: number) =>
    component < -1e-9 ? size : component > 1e-9 ? 0 : size / 2;
  return directions.map(({ x, y }) => {
    // The nearest point of the box sits on the outside of a supporting line
    // of the head. Use its furthest vertex in this direction, or the end cap.
    let contact = tip;
    for (const corner of corners ?? []) {
      if ((corner.x - contact.x) * x + (corner.y - contact.y) * y > 1e-9) contact = corner;
    }
    return {
      x: contact.x + x * distance - offset(x, width),
      y: contact.y + y * distance - offset(y, height),
      width,
      height,
    };
  });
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
  const lines = (input.lineGeometry ?? []).map((geometry) => {
    let { tip, headCorners, direction, headRadius } = geometry;
    const { bundled, centerline, startWidth, arrow } = geometry;
    const strokeWidth = Number.isFinite(geometry.strokeWidth)
      ? Math.max(0, geometry.strokeWidth)
      : 0;
    const strokeScale = bundled ? affine.k : 1;
    const zoomed = Number.isFinite(affine.k) && affine.k > 0 && affine.k !== 1;
    let outline = isFlowOutline(geometry.outline) ? geometry.outline : undefined;
    let outlineError = geometry.outlineError ?? 0;
    if (!Number.isFinite(outlineError) || outlineError < 0) outlineError = 0;
    const rebuilt =
      outline?.length &&
      ((!bundled && zoomed) || outlineError > 0) &&
      typeof centerline === 'string' &&
      typeof arrow === 'boolean'
        ? flowShapeFromPath(centerline, {
            width: strokeWidth,
            startWidth,
            arrow,
            scale: !bundled && zoomed ? affine.k : 1,
          })
        : undefined;
    const rebuiltOutline = rebuilt && flattenFlowOutline(rebuilt.shape);
    if (rebuilt && rebuiltOutline?.length) {
      outline = rebuiltOutline;
      outlineError = 0;
      headRadius = undefined;
      if (rebuilt.head) {
        const [left, end, right] = rebuilt.head;
        tip = end;
        headCorners = [left, right];
        direction = { x: right.y - left.y, y: left.x - right.x };
      } else {
        headCorners = undefined;
        direction = flowPathEnd(centerline)?.direction ?? direction;
      }
    }
    // A legacy non-bundled head still keeps its original screen size around the tip.
    const headScale = zoomed && !bundled && !rebuiltOutline?.length ? 1 / affine.k : 1;
    const localCorners =
      Array.isArray(headCorners) &&
      headCorners.length === 2 &&
      headCorners[0] &&
      headCorners[1] &&
      finite(headCorners[0]) &&
      finite(headCorners[1])
        ? headCorners.map(({ x, y }) => ({
            x: tip.x + (x - tip.x) * headScale,
            y: tip.y + (y - tip.y) * headScale,
          }))
        : undefined;
    const center = transform(tip, affine);
    const corners = localCorners?.map((point) => transform(point, affine));
    const arrowRadius =
      typeof headRadius === 'number' && Number.isFinite(headRadius) && headRadius > 0
        ? headRadius * strokeScale
        : undefined;
    const casingRadius = outline ? 1 : 0.5;
    const halfWidth = (strokeWidth / 2) * strokeScale;
    const hasPaintedCap = !!outline?.length && !corners && arrowRadius === undefined;
    const paintRadius =
      corners || hasPaintedCap
        ? casingRadius
        : arrowRadius !== undefined
          ? arrowRadius + casingRadius
          : outline?.length === 0
            ? 0
            : halfWidth + 1;
    const length = direction ? Math.hypot(direction.x, direction.y) : 0;
    const capCorners =
      hasPaintedCap && length > 0
        ? [-halfWidth, halfWidth].map((offset) => ({
            x: center.x + (direction.y * offset) / length,
            y: center.y - (direction.x * offset) / length,
          }))
        : undefined;
    const triangle = localCorners ? [[tip, ...localCorners]] : [];
    const outlineObstacle = outline
      ? flowOutlineObstacle(outline.length ? [...outline, ...triangle] : outline)
      : undefined;
    const legacyHead = !outline || (outline.length > 0 && !corners && arrowRadius !== undefined);
    const strokeSamples = outline
      ? []
      : Array.isArray(geometry.strokeSamples)
        ? geometry.strokeSamples.filter(
            (segment) =>
              Array.isArray(segment) &&
              segment.length === 2 &&
              segment[0] &&
              segment[1] &&
              finite(segment[0]) &&
              finite(segment[1]),
          )
        : flattenLinePath(geometry.strokePath ?? centerline).flatMap((path) =>
            path.slice(1).map((point, i): [Point, Point] => [path[i], point]),
          );
    const strokeBounds = strokeSamples.length ? ringBounds(strokeSamples.flat()) : undefined;
    return {
      key: geometry.key,
      center,
      radius: arrowRadius ?? strokeWidth * strokeScale,
      direction,
      corners: corners ?? capCorners,
      paintRadius,
      labelOffset: paintRadius + (outline && (corners || hasPaintedCap) ? 2.5 : 3),
      legacyHead,
      headObstacle: legacyHead && corners ? flowOutlineObstacle([[center, ...corners]]) : undefined,
      outlineObstacle,
      outlineError,
      strokeSamples,
      strokeBounds,
      strokeWidth,
      bundled,
    };
  });
  const legacyHeads = lines.filter(({ legacyHead }) => legacyHead);
  const nonLineSymbols = [...symbols, ...legacyHeads];
  const lineByKey = new Map(lines.map((line) => [line.key, line]));
  const clearsSymbols = (box: Rect, obstacles = nonLineSymbols) =>
    obstacles.every(({ center, radius }) => {
      const to = nearestPoint(box, center);
      const dx = to.x - center.x;
      const dy = to.y - center.y;
      return dx * dx + dy * dy > (radius + 2) * (radius + 2);
    });
  const clearsLineHeads = (box: Rect) =>
    legacyHeads.every(({ center, paintRadius, headObstacle }) => {
      const padding = paintRadius + 1;
      return headObstacle ? !headObstacle(box, padding) : distanceToBox(center, box) > padding;
    });
  const localBox = (box: Rect): Rect => ({
    x: (box.x - affine.tx) / affine.k,
    y: (box.y - affine.ty) / affine.k,
    width: box.width / affine.k,
    height: box.height / affine.k,
  });
  const clearsOutlines = (box: Rect) =>
    lines.every(
      ({ outlineObstacle, outlineError }) => !outlineObstacle?.(box, 1 / affine.k + outlineError),
    );
  const clearsStrokes = (box: Rect, round: boolean) =>
    lines.every(({ strokeWidth, strokeBounds, strokeSamples, bundled }) => {
      if (!strokeBounds) return true;
      // The bundled body is map-scaled. The casing is one screen pixel either way.
      const radius = strokeWidth / 2 / (bundled ? 1 : affine.k) + 1 / affine.k;
      const padded = {
        x: box.x - radius,
        y: box.y - radius,
        width: box.width + 2 * radius,
        height: box.height + 2 * radius,
      };
      return (
        !overlaps(padded, strokeBounds, 0) ||
        (round
          ? strokeSamples.every(([a, b]) => segmentClearsBox(a, b, box, radius))
          : !strokeSamples.some(([a, b]) => segmentIntersectsBox(a, b, padded)))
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
    const authoredAnchor = candidate.anchor;
    const isLine = authoredAnchor.kind === 'line';
    const head = isLine ? lineByKey.get(authoredAnchor.key) : undefined;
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
          clearsOutlines(localBox(bounds)) &&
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
      : (head?.center ??
        (candidate.resolvedAnchor ? transform(candidate.resolvedAnchor, affine) : undefined));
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
    const positions = isLine
      ? head
        ? lineBoxes(candidate.block, head.center, head.direction, head.corners, head.labelOffset)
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
      const local = localBox(box);
      if (!clearsOutlines(local)) continue;
      if (!isLine) placement ??= box;
      if (clearsStrokes(local, isLine)) {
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
