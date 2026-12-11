import type {
  GeoLabelsInput,
  GeoMapLineMark,
  GeoMapSpec,
  Point,
  Rect,
} from '@opendata-ai/openchart-core';
import { estimateTextWidth } from '@opendata-ai/openchart-core';
import states from 'us-atlas/states-10m.json';
import { expect, it } from 'vitest';
import { irsStateFlows } from '../../../../../examples/src/data/irs-state-flows';
import { compileGeoMapPlayback } from '../../playback/map-playback';
import { compileGeoMap, compileGeoMapFrame } from '../compile-geo-map';
import { captureGeoLineLabelGeometry, segmentClearsBox, segmentDistance } from '../label-geometry';
import { flowPathEnd, flowShapeFromPath } from '../line-geometry';
import { resolveGeoOverlay } from '../overlay-layout';

const quantitative = (field: string) => ({ field, type: 'quantitative' as const });
const nominal = (field: string) => ({ field, type: 'nominal' as const });
const people = { ...quantitative('people'), format: ',' };
const options = { width: 680, height: 420 };
const stateSpec = {
  type: 'map',
  geo: { features: states, projection: 'albersUsa', idField: 'name' },
  data: [],
  encoding: {},
  lines: {
    data: irsStateFlows.data,
    feature: { ...nominal('from'), title: 'From' },
    feature2: { ...nominal('to'), title: 'To' },
    size: { ...people, title: 'People' },
    text: people,
    arrow: true,
  },
  chrome: {
    title: "California's Biggest Exodus Heads to Texas",
    subtitle: `The 15 largest state-to-state moves, IRS filing year ${irsStateFlows.year}. Line width shows people moving.`,
    source: irsStateFlows.source,
  },
} satisfies GeoMapSpec;

function tip(mark: GeoMapLineMark) {
  return mark.head?.[1] ?? flowPathEnd(mark.centerline)!.tip;
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function distanceToBox(point: { x: number; y: number }, box: Rect): number {
  return Math.hypot(
    Math.max(0, box.x - point.x, point.x - box.x - box.width),
    Math.max(0, box.y - point.y, point.y - box.y - box.height),
  );
}

function inventoryEntry(key: string, text: string, visible = true) {
  return {
    id: `line:${key}`,
    anchor: { kind: 'line', key },
    kind: 'text',
    text,
    visibility: visible ? 'visible' : 'collision',
    presentation: visible ? 'label' : 'none',
  };
}

function segmentBoxGap(a: Point, b: Point, box: Rect): number {
  if (!segmentClearsBox(a, b, box, 0)) return 0;
  const corners = [
    box,
    { x: box.x + box.width, y: box.y },
    { x: box.x, y: box.y + box.height },
    { x: box.x + box.width, y: box.y + box.height },
  ];
  return Math.min(
    distanceToBox(a, box),
    distanceToBox(b, box),
    ...corners.map((corner) => segmentDistance(corner, a, b)),
  );
}

function labelBesideFlow({
  k = 1,
  bundled = false,
  y,
  reversed = false,
  path = `M ${reversed ? 100 : 24} ${y} L ${reversed ? 24 : 100} ${y}`,
  width = 16,
  startWidth = width / 4,
  arrow = false,
  outline,
  malformedRecipe,
  boxOnMap = { x: 20 + 4 / k, y: 25 / k },
  viewportWidth = 180,
  labelWidth = 20,
  labelHeight = 10,
}: {
  k?: number;
  bundled?: boolean;
  y: number;
  path?: string;
  reversed?: boolean;
  width?: number;
  startWidth?: number;
  arrow?: boolean;
  outline?: 'legacy' | 'malformed';
  malformedRecipe?: 'path' | 'width';
  boxOnMap?: { x: number; y: number };
  viewportWidth?: number;
  labelWidth?: number;
  labelHeight?: number;
}) {
  const start = reversed ? 100 : 24;
  const end = reversed ? 24 : 100;
  const obstacle = captureGeoLineLabelGeometry({
    type: 'map-line',
    key: 'obstacle',
    centerline: path,
    ...flowShapeFromPath(path, { width, startWidth, arrow }),
    startWidth,
    strokeWidth: width,
    arrow,
    bundled,
    x1: start,
    y1: y,
    x2: end,
    y2: y,
    curve: 'straight',
    stroke: 'black',
    strokeOpacity: 1,
    casing: 'white',
    length: Math.abs(end - start),
    animationIndex: 0,
    aria: { role: 'img', label: 'Route' },
    data: {},
  });
  // The host only has vertical room for the forward position. The candidate's
  // own zero-width line is provided in the older serialized layout format.
  const tx = 24 - boxOnMap.x * k;
  const ty = 25 - boxOnMap.y * k;
  const anchorY = 25 + labelHeight / 2;
  const tip = { x: (20 - tx) / k, y: (anchorY - ty) / k };
  const block = { width: labelWidth, height: labelHeight, lines: [] };
  const input: GeoLabelsInput = {
    viewport: { x: 0, y: 24.99, width: viewportWidth, height: labelHeight + 0.02 },
    obstacles: [],
    geometries: [],
    noteSlots: [],
    candidates: [
      {
        id: 'line:label',
        kind: 'text',
        anchor: { kind: 'line', key: 'label' },
        text: 'Label',
        block,
        priority: 0,
        resolvedAnchor: tip,
      },
    ],
    lineGeometry: [
      {
        key: 'label',
        tip,
        direction: { x: 1, y: 0 },
        strokeWidth: 0,
        strokeSamples: [],
        strokeBounds: { ...tip, width: 0, height: 0 },
      },
      obstacle,
    ],
  };
  const payload = JSON.parse(JSON.stringify(input));
  if (outline === 'legacy') {
    payload.lineGeometry[1] = {
      key: 'obstacle',
      tip: { x: end, y },
      direction: { x: end - start, y: 0 },
      strokeWidth: width,
      bundled,
      strokeBounds: { x: Math.min(start, end), y, width: Math.abs(end - start), height: 0 },
      strokeSamples: [
        [
          { x: start, y },
          { x: end, y },
        ],
      ],
    };
  }
  if (outline === 'malformed')
    payload.lineGeometry[1].outline = [[null, { x: 1, y: 2 }, { x: 4, y: 3 }]];
  if (malformedRecipe === 'path') payload.lineGeometry[1].centerline = 'M 24 15 L invalid';
  if (malformedRecipe === 'width') payload.lineGeometry[1].startWidth = -1;
  const result = resolveGeoOverlay(payload, { k, tx, ty });
  const visible = {
    labels: [
      {
        id: 'line:label',
        anchor: { x: 20, y: anchorY },
        bounds: { x: 24, y: 25, width: labelWidth, height: labelHeight },
        block,
      },
    ],
    leaders: [],
    markers: [],
    notes: [],
    inventory: [inventoryEntry('label', 'Label')],
  };
  const hidden = { ...visible, labels: [], inventory: [inventoryEntry('label', 'Label', false)] };
  return { result, visible, hidden, outline: obstacle.outline };
}

it('places a label beside the tapered origin and rejects the same box beside the wider body', () => {
  const origin = labelBesideFlow({ y: 40 });
  const body = labelBesideFlow({ y: 40, reversed: true });
  expect(origin.result).toEqual(origin.visible);
  expect(body.result).toEqual(body.hidden);
});

it.each(
  [330, 360, 680].flatMap((viewportWidth) =>
    [12, 14].map((axisTick) => ({ viewportWidth, axisTick })),
  ),
)('rejects the preferred label box when only the integrated head reaches it at $viewportWidth px with $axisTick px ticks', ({
  viewportWidth,
  axisTick,
}) => {
  const line = {
    y: 32 + axisTick,
    width: 8,
    boxOnMap: { x: 80, y: 25 },
    viewportWidth,
    labelHeight: axisTick,
    labelWidth: estimateTextWidth('Label', axisTick, 400),
  };
  const body = labelBesideFlow(line);
  const arrow = labelBesideFlow({ ...line, arrow: true });
  expect(body.result).toEqual(body.visible);
  expect(arrow.result).toEqual(arrow.hidden);
});

it('uses the flat end of an arrowless flow where the legacy round cap would block a label', () => {
  const { result, visible } = labelBesideFlow({ y: 37, path: 'M 30 90 L 30 37' });
  expect(result).toEqual(visible);
});

it('rejects a label entirely enclosed by the flow fill', () => {
  const { result, hidden } = labelBesideFlow({
    y: 30,
    path: 'M 0 30 L 100 30',
    width: 80,
    startWidth: 80,
  });
  expect(result).toEqual(hidden);
});

it('keeps a one-pixel outline at k=2 while only the bundled fill scales', () => {
  const line = { y: 18.875, width: 2, startWidth: 2 };
  // At k=2 the line center is 2.75 px from the box, then 3.25 px from it.
  const base = labelBesideFlow({ ...line, y: 37.75, bundled: true });
  const zoom = labelBesideFlow({ ...line, k: 2 });
  const covered = labelBesideFlow({ ...line, k: 2, bundled: true });
  const clear = labelBesideFlow({ ...line, y: 19.125, k: 2, bundled: true });
  expect(base.result).toEqual(base.visible);
  expect(zoom.result).toEqual(zoom.visible);
  expect(covered.result).toEqual(covered.hidden);
  expect(clear.result).toEqual(clear.visible);
});

it('keeps the bundled legacy stroke casing to one screen pixel at k=2', () => {
  const line = { k: 2, bundled: true, width: 2, outline: 'legacy' } as const;
  const covered = labelBesideFlow({ ...line, y: 18.875 });
  const clear = labelBesideFlow({ ...line, y: 19.125 });
  expect(covered.result).toEqual(covered.hidden);
  expect(clear.result).toEqual(clear.visible);
});

it('ignores an empty flow shape even when the hit path crosses the label', () => {
  const { result, visible } = labelBesideFlow({ y: 30, width: 0 });
  expect(result).toEqual(visible);
});

it('keeps a zoomed label out of the full curve when the saved outline needs simplification', () => {
  const line = {
    k: 12,
    y: 20,
    path: 'M 0 20 Q 300 140 600 20',
    width: 8,
    startWidth: 2,
    bundled: true,
  };
  // These boxes straddle the one-pixel edge at k=12. The first also falls
  // outside the simplified outline's casing, so it needs the full curve.
  const covered = labelBesideFlow({ ...line, boxOnMap: { x: 24, y: 31.11328125 } });
  const clear = labelBesideFlow({ ...line, boxOnMap: { x: 24, y: 31.125 } });
  expect(covered.outline!.flat().length).toBeLessThanOrEqual(256);
  expect(covered.result).toEqual(covered.hidden);
  expect(clear.result).toEqual(clear.visible);
});

it.each([
  'legacy',
  'malformed',
] as const)('falls back to the width and stroke for a %s overlay payload', (outline) => {
  const { result, hidden } = labelBesideFlow({ y: 40, outline });
  expect(result).toEqual(hidden);
});

it.each([
  'path',
  'width',
] as const)('preserves the painted obstacle when a serialized camera recipe has a malformed %s', (malformedRecipe) => {
  const { result, hidden } = labelBesideFlow({ k: 2, y: 15, width: 2, malformedRecipe });
  expect(result).toEqual(hidden);
});

it.each(
  [330, 360, 680].flatMap((width) => [12, 14].map((axisTick) => ({ width, axisTick }))),
)('keeps bundled IRS labels at their own heads without leaders at $width, axisTick $axisTick', ({
  width,
  axisTick,
}) => {
  const layout = compileGeoMap(
    { ...stateSpec, lines: { ...stateSpec.lines, bundle: true } },
    {
      ...options,
      width,
      theme: { fonts: { sizes: { axisTick, small: axisTick } } },
    },
  );
  const { labels, leaders, inventory } = layout.labels!.initialOverlay;
  expect(leaders).toEqual([]);
  const texas = labels.find(({ id }) => id === 'line:California|Texas');
  expect(texas?.block.lines.map(({ text }) => text)).toEqual(['82,481']);
  expect(inventory.find(({ id }) => id === texas?.id)).toEqual(
    inventoryEntry('California|Texas', '82,481'),
  );
  for (const [index, { id, anchor, bounds }] of labels.entries()) {
    const mark = layout.lineMarks.find(({ key }) => `line:${key}` === id)!;
    expect(anchor).toEqual(mark.head?.[1]);
    const gap = Math.min(...mark.head!.map((point) => distanceToBox(point, bounds)));
    expect(gap, id).toBeGreaterThan(0);
    expect(gap, id).toBeLessThanOrEqual(4);
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(layout.area.width);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(layout.area.height);
    expect(labels.slice(index + 1).some((other) => overlaps(bounds, other.bounds))).toBe(false);
  }
});

it('anchors the flow label and its clearance to the integrated head', () => {
  const { lineMarks } = compileGeoMap(stateSpec, options);
  const mark = lineMarks.find(({ key }) => key === 'California|Texas')!;
  const [left, end, right] = mark.head!;
  const geometry = captureGeoLineLabelGeometry(mark);
  expect({ tip: geometry.tip, corners: geometry.headCorners }).toEqual({
    tip: end,
    corners: [left, right],
  });
});

function planarSpec(data: NonNullable<GeoMapSpec['lines']>['data']): GeoMapSpec {
  return {
    type: 'map',
    geo: {
      projection: 'identity',
      features: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            id: 'frame',
            properties: {},
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [0, 0],
                  [0, 100],
                  [100, 100],
                  [100, 0],
                  [0, 0],
                ],
              ],
            },
          },
        ],
      },
    },
    data: [],
    encoding: {},
    lines: {
      data,
      key: nominal('id'),
      longitude: quantitative('x'),
      latitude: quantitative('y'),
      longitude2: quantitative('endX'),
      latitude2: quantitative('endY'),
      text: nominal('label'),
      curve: 'straight',
      arrow: true,
    },
  };
}

const largeLabel = 'Largest flow destination';
const smallLabel = 'Smaller flow destination';
function collisionSpec(priority = false, largePriority: unknown = 1): GeoMapSpec {
  const spec = planarSpec([
    {
      id: 'large',
      x: 50,
      y: 90,
      endX: 50,
      endY: 50,
      volume: 100,
      rank: largePriority,
      label: largeLabel,
    },
    { id: 'small', x: 50, y: 90, endX: 50, endY: 50, volume: 1, rank: 2, label: smallLabel },
  ]);
  return {
    ...spec,
    lines: {
      ...spec.lines!,
      size: { ...quantitative('volume'), legend: null },
      ...(priority ? { textPriority: quantitative('rank') } : {}),
    },
  };
}
const collisionOptions = {
  width: 330,
  height: 240,
  // Both labels fit beyond their shared tip. There is no room to either side.
  theme: { fonts: { sizes: { small: 28 } } },
};

it('keeps the larger flow label when the two labels collide', () => {
  const overlay = compileGeoMap(collisionSpec(), collisionOptions).labels!.initialOverlay;
  expect(overlay.inventory).toEqual([
    inventoryEntry('large', largeLabel),
    inventoryEntry('small', smallLabel, false),
  ]);
  expect(overlay.labels.map(({ id }) => id)).toEqual(['line:large']);
});

it('uses explicit textPriority before size when labels collide', () => {
  const overlay = compileGeoMap(collisionSpec(true), collisionOptions).labels!.initialOverlay;
  expect(overlay.inventory).toEqual([
    inventoryEntry('large', largeLabel, false),
    inventoryEntry('small', smallLabel),
  ]);
  expect(overlay.labels.map(({ id }) => id)).toEqual(['line:small']);
});

it('uses zero for a nonnumeric textPriority instead of falling back to size', () => {
  const layout = compileGeoMap(collisionSpec(true, 'bad rank'), collisionOptions);
  expect(layout.labels!.candidates.map(({ id, priority }) => [id, priority])).toEqual([
    ['line:large', 0],
    ['line:small', 2],
  ]);
  expect(layout.labels!.initialOverlay.inventory).toEqual([
    inventoryEntry('large', largeLabel, false),
    inventoryEntry('small', smallLabel),
  ]);
});

it('omits null, missing and invalid text and preserves the warning for an unplaced line', () => {
  const coordinates = { x: 25, y: 50, endX: 75, endY: 50 };
  const spec = planarSpec([
    { ...coordinates, id: 'null', label: null },
    { ...coordinates, id: 'missing' },
    { ...coordinates, id: 'invalid', label: { toString: 3 } },
    { ...coordinates, id: 'unplaced', endX: null, label: 'Nowhere' },
  ]);
  const diagnostics: unknown[] = [];
  const layout = compileGeoMap(spec, {
    ...options,
    onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
  });
  expect(layout.labels!.initialOverlay.inventory).toEqual([]);
  expect(layout.lineMarks.map(({ key }) => key)).toEqual(['null', 'missing', 'invalid']);
  expect(layout.warnings).toEqual([
    {
      code: 'UNPLACED_LINES',
      message: '1 flow line row(s) could not be drawn. Keys: unplaced.',
      context: { count: 1, keys: ['unplaced'] },
    },
  ]);
  expect(diagnostics).toEqual([]);
});

it('uses the default number format when a line text format is not a string', () => {
  const spec = planarSpec([{ id: 'east', x: 20, y: 50, endX: 50, endY: 50, label: 82 }]);
  const layout = compileGeoMap(
    { ...spec, lines: { ...spec.lines, text: { ...quantitative('label'), format: {} } } },
    options,
  );
  expect(layout.labels!.initialOverlay.inventory).toEqual([inventoryEntry('east', '82')]);
  expect(layout.labels!.initialOverlay.labels.map(({ block }) => block.lines[0].text)).toEqual([
    '82',
  ]);
});

it('places identical text for two distinct line keys, including authored key suffixes', () => {
  const layout = compileGeoMap(
    planarSpec([
      { id: 'same', x: 25, y: 20, endX: 75, endY: 20, label: 'Repeat' },
      { id: 'same', x: 25, y: 80, endX: 75, endY: 80, label: 'Repeat' },
    ]),
    options,
  );
  const overlay = layout.labels!.initialOverlay;
  expect(overlay.inventory).toEqual([
    inventoryEntry('same', 'Repeat'),
    inventoryEntry('same#2', 'Repeat'),
  ]);
  expect(overlay.labels.map(({ id }) => id)).toEqual(['line:same', 'line:same#2']);
});

it('labels the drawn end of a line without an arrow and favors the arriving direction', () => {
  const spec = planarSpec([{ id: 'east', x: 20, y: 50, endX: 50, endY: 50, label: 'East' }]);
  const layout = compileGeoMap({ ...spec, lines: { ...spec.lines!, arrow: false } }, options);
  const [mark] = layout.lineMarks;
  const {
    labels: [label],
    leaders,
  } = layout.labels!.initialOverlay;
  expect(label.anchor).toEqual(tip(mark));
  expect(label.bounds.x).toBeGreaterThan(label.anchor.x + 1);
  expect(distanceToBox(label.anchor, label.bounds)).toBeLessThanOrEqual(4);
  expect(leaders).toEqual([]);
});

it('fits text immediately beyond a wide flat cap at the viewport edge', () => {
  const spec = planarSpec([
    { id: 'east', x: 20, y: 50, endX: 50, endY: 50, label: 'East', size: 16 },
  ]);
  const layout = compileGeoMap(
    {
      ...spec,
      lines: {
        ...spec.lines!,
        arrow: false,
        size: { ...quantitative('size'), scale: { range: [16, 16] }, legend: null },
      },
    },
    options,
  );
  const [candidate] = layout.labels!.candidates;
  const end = tip(layout.lineMarks[0]);
  const result = resolveGeoOverlay(
    {
      ...layout.labels!,
      viewport: {
        ...layout.labels!.viewport,
        width: end.x + candidate.block.width + 5,
      },
    },
    { k: 1, tx: 0, ty: 0 },
  );
  expect(result.inventory).toEqual([inventoryEntry('east', 'East')]);
  const [label] = result.labels;
  expect(label.anchor).toEqual(end);
  expect(label.bounds.x - end.x).toBeGreaterThan(1);
  expect(label.bounds.x - end.x).toBeLessThanOrEqual(4);
  expect(label.bounds.y + label.bounds.height / 2).toBeCloseTo(end.y);
});

it('places a label beyond a wide diagonal flat cap', () => {
  const spec = planarSpec([
    { id: 'southeast', x: 20, y: 20, endX: 50, endY: 50, label: 'Southeast', volume: 16 },
  ]);
  const layout = compileGeoMap(
    {
      ...spec,
      lines: {
        ...spec.lines!,
        arrow: false,
        size: { ...quantitative('volume'), scale: { range: [16, 16] }, legend: null },
      },
    },
    options,
  );
  const [mark] = layout.lineMarks;
  const { labels, leaders, inventory } = layout.labels!.initialOverlay;
  expect(inventory).toEqual([inventoryEntry('southeast', 'Southeast')]);
  expect(labels.map(({ id }) => id)).toEqual(['line:southeast']);
  expect(leaders).toEqual([]);
  const anchor = tip(mark);
  const { bounds } = labels[0];
  expect(bounds.x).toBeGreaterThan(anchor.x);
  expect(bounds.y).toBeGreaterThan(anchor.y);
  const gap = distanceToBox(anchor, bounds);
  expect(gap).toBeGreaterThan(1);
  expect(gap).toBeLessThanOrEqual(4);
});

it('keeps an arrowless bundled label outside its scaled flat cap at camera settle', () => {
  const spec = planarSpec([
    { id: 'east', x: 20, y: 45, endX: 70, endY: 50, label: 'East' },
    { id: 'other', x: 20, y: 45, endX: 75, endY: 36, label: null },
  ]);
  const layout = compileGeoMap(
    { ...spec, lines: { ...spec.lines!, arrow: false, bundle: true, curve: 'arc' } },
    options,
  );
  const [mark] = layout.lineMarks;
  expect([mark.key, mark.bundled]).toEqual(['east', true]);
  const end = tip(mark);
  const anchor = { x: layout.area.width / 2, y: layout.area.height / 2 };
  const k = 4;
  const overlay = resolveGeoOverlay(layout.labels!, {
    k,
    tx: anchor.x - end.x * k,
    ty: anchor.y - end.y * k,
  });
  expect(overlay.labels.map(({ id }) => id)).toEqual(['line:east']);
  expect(overlay.inventory).toEqual([inventoryEntry('east', 'East')]);
  expect(overlay.leaders).toEqual([]);
  const gap = distanceToBox(anchor, overlay.labels[0].bounds) - 1;
  expect(gap).toBeGreaterThan(0);
  expect(gap).toBeLessThanOrEqual(4);
});

it('places a bundled arrow label beyond the painted casing at eight times zoom', () => {
  const spec = planarSpec([
    { id: 'east', x: 20, y: 45, endX: 70, endY: 50, label: 'East' },
    { id: 'other', x: 20, y: 45, endX: 75, endY: 36, label: null },
  ]);
  const layout = compileGeoMap(
    { ...spec, lines: { ...spec.lines!, bundle: true, curve: 'arc' } },
    options,
  );
  const [mark] = layout.lineMarks;
  expect([mark.key, mark.bundled]).toEqual(['east', true]);
  const end = tip(mark);
  const anchor = { x: layout.area.width / 2, y: layout.area.height / 2 };
  const k = 8;
  const { labels, leaders, inventory } = resolveGeoOverlay(layout.labels!, {
    k,
    tx: anchor.x - end.x * k,
    ty: anchor.y - end.y * k,
  });
  expect(inventory).toEqual([inventoryEntry('east', 'East')]);
  expect(labels.map(({ id }) => id)).toEqual(['line:east']);
  expect(leaders).toEqual([]);
  const gap = distanceToBox(anchor, labels[0].bounds) - 1;
  expect(gap).toBeGreaterThan(0);
  expect(gap).toBeLessThanOrEqual(4);
});

it.each([
  { description: 'an empty array', corners: [] },
  { description: 'a null corner', corners: [null, { x: 1, y: 2 }] },
  {
    description: 'a nonnumeric corner',
    corners: [
      { x: '1', y: 2 },
      { x: 2, y: 3 },
    ],
  },
  { description: 'missing corners from an older layout', corners: undefined },
])('uses the recorded head disc for $description in a serialized overlay', ({ corners }) => {
  const spec = planarSpec([{ id: 'east', x: 20, y: 50, endX: 50, endY: 50, label: 'East' }]);
  const layout = compileGeoMap(spec, options);
  const payload = JSON.parse(JSON.stringify(layout.labels));
  payload.lineGeometry[0].headCorners = corners;
  const { labels, leaders, inventory } = resolveGeoOverlay(payload, { k: 1, tx: 0, ty: 0 });
  expect(inventory).toEqual([inventoryEntry('east', 'East')]);
  expect(labels.map(({ id }) => id)).toEqual(['line:east']);
  expect(leaders).toEqual([]);
  const gap =
    distanceToBox(tip(layout.lineMarks[0]), labels[0].bounds) - payload.lineGeometry[0].headRadius;
  expect(gap).toBeGreaterThan(0);
  expect(gap).toBeLessThanOrEqual(4);
});

it('keeps a flow with a blocked tip neighborhood only in the collision inventory', () => {
  const spec = planarSpec([{ id: 'east', x: 20, y: 50, endX: 50, endY: 50, label: 'East' }]);
  const layout = compileGeoMapFrame(spec, options);
  const { x, y } = tip(layout.lineMarks[0]);
  // The blocker covers the tip and both base corners with 4 px to spare.
  // The wide legacy gap still leaves room for a label just outside it.
  const result = resolveGeoOverlay(
    {
      ...layout.labels!,
      obstacles: [{ x: x - 12, y: y - 8, width: 17, height: 16 }],
    },
    { k: 1, tx: 0, ty: 0 },
  );
  expect(result).toEqual({
    labels: [],
    leaders: [],
    markers: [],
    notes: [],
    inventory: [inventoryEntry('east', 'East', false)],
  });
});

it('chooses an alternative when another stroke crosses the preferred label position', () => {
  const east = { id: 'east', x: 20, y: 50, endX: 50, endY: 50, label: 'East' };
  const clear = compileGeoMap(planarSpec([east]), options).labels!.initialOverlay.labels[0];
  const crossing = { id: 'crossing', x: 55, y: 15, endX: 55, endY: 85, label: null };
  const blocked = compileGeoMap(planarSpec([east, crossing]), options);
  const [label] = blocked.labels!.initialOverlay.labels;
  const crossX = blocked.lineMarks.find(({ key }) => key === 'crossing')!.x1;
  expect(crossX).toBeGreaterThan(clear.bounds.x);
  expect(crossX).toBeLessThan(clear.bounds.x + clear.bounds.width);
  expect(label.id).toBe('line:east');
  expect(label.bounds.x + label.bounds.width).toBeLessThan(crossX);
});

it('places flow text clear of a point and its label beside the destination', () => {
  const spec = planarSpec([{ id: 'east', x: 20, y: 50, endX: 50, endY: 50, label: 'East' }]);
  const layout = compileGeoMap(
    {
      ...spec,
      points: {
        data: [{ name: 'Hub', x: 56, y: 50 }],
        longitude: quantitative('x'),
        latitude: quantitative('y'),
        key: nominal('name'),
        text: nominal('name'),
      },
    },
    options,
  );
  const [point] = layout.pointMarks;
  const { labels, leaders } = layout.labels!.initialOverlay;
  expect(labels.map(({ id }) => id).sort()).toEqual(['line:east', 'point:Hub']);
  expect(leaders).toEqual([
    {
      id: 'point:Hub',
      from: { x: point.cx, y: point.cy },
      to: { x: expect.any(Number), y: expect.any(Number) },
    },
  ]);
  expect(overlaps(labels[0].bounds, labels[1].bounds)).toBe(false);
  for (const { bounds } of labels) {
    expect(distanceToBox({ x: point.cx, y: point.cy }, bounds)).toBeGreaterThan(point.r);
  }
});

it('keeps labels on the atlas root when Alaska has its own view', () => {
  const layout = compileGeoMap(
    {
      ...stateSpec,
      lines: { ...stateSpec.lines, data: [irsStateFlows.data[0]] },
      geo: {
        ...stateSpec.geo,
        insets: [
          {
            id: 'alaska',
            label: 'Alaska',
            featureIds: ['02'],
            placement: 'bottom-left',
            width: 150,
          },
        ],
      },
    },
    options,
  );
  expect(
    layout.views?.map(({ viewId, labels }) => [viewId, labels?.initialOverlay.inventory ?? []]),
  ).toEqual([
    ['root', [inventoryEntry('California|Texas', '82,481')]],
    ['alaska', []],
  ]);
  expect(
    layout.views?.find(({ viewId }) => viewId === 'alaska')?.features.map(({ id }) => id),
  ).toEqual(['02']);
});

it('keeps flow text and placement fixed across map playback frames', () => {
  const spec = {
    ...planarSpec([{ id: 'fixed', x: 20, y: 50, endX: 50, endY: 50, label: 'Fixed' }]),
    data: [
      { id: 'frame', year: 2022, total: 100 },
      { id: 'frame', year: 2023, total: 200 },
    ],
    encoding: {
      key: nominal('id'),
      color: quantitative('total'),
      time: quantitative('year'),
    },
  };
  const first = compileGeoMap(spec, { ...options, playbackT: 0 });
  const last = compileGeoMap(spec, { ...options, playbackT: 1 });
  expect(first.features.map(({ data }) => data)).toEqual([spec.data[0]]);
  expect(last.features.map(({ data }) => data)).toEqual([spec.data[1]]);
  expect(first.labels!.initialOverlay.inventory).toEqual([inventoryEntry('fixed', 'Fixed')]);
  expect(first.labels!.initialOverlay.leaders).toEqual([]);
  expect(last.labels!.initialOverlay).toEqual(first.labels!.initialOverlay);
});

it('keeps a flow label clear of the largest timed point throughout playback', () => {
  const spec: GeoMapSpec = {
    ...planarSpec([{ id: 'east', x: 20, y: 50, endX: 50, endY: 50, label: 'East' }]),
    points: {
      data: [
        { x: 64, y: 50, id: 'hub', volume: 100, year: 2022 },
        { x: 64, y: 50, id: 'hub', volume: 1, year: 2023 },
      ],
      longitude: quantitative('x'),
      latitude: quantitative('y'),
      key: nominal('id'),
      size: { ...quantitative('volume'), legend: null, scale: { range: [1, 32] } },
      time: quantitative('year'),
    },
    playback: { period: false },
  };
  const first = compileGeoMap(spec, { ...options, playbackT: 0 });
  const last = compileGeoMap(spec, { ...options, playbackT: 1 });
  const playback = compileGeoMapPlayback(spec, options);
  const [label] = playback.base.labels!.initialOverlay.labels;
  const [point] = playback.base.pointMarks;
  const [largest] = playback.pointsAt(0);
  expect(label.id).toBe('line:east');
  expect(distanceToBox({ x: point.cx, y: point.cy }, label.bounds)).toBeGreaterThan(largest.r);
  expect(last.labels!.initialOverlay.labels).toEqual(first.labels!.initialOverlay.labels);
  expect(playback.base.labels!.initialOverlay.labels).toEqual(first.labels!.initialOverlay.labels);
});

it('keeps the centered playback period clear of the flow label at both playheads', () => {
  const spec: GeoMapSpec = {
    ...planarSpec([{ id: 'east', x: 20, y: 33, endX: 50, endY: 33, label: 'East' }]),
    data: [
      { id: 'frame', year: 2022, total: 100 },
      { id: 'frame', year: 2023, total: 200 },
    ],
    encoding: { key: nominal('id'), color: quantitative('total'), time: quantitative('year') },
    playback: { period: { position: 'center' } },
  };
  const playback = compileGeoMapPlayback(spec, options);
  const labels = playback.base.labels!.initialOverlay.labels;
  expect(labels.map(({ id }) => id)).toEqual(['line:east']);
  for (const [index, text] of ['2022', '2023'].entries()) {
    const [period] = playback.overlaysAt(index);
    expect(period.text).toBe(text);
    const width = estimateTextWidth(text, period.fontSize, period.fontWeight);
    const periodBox = {
      x: period.x - playback.base.area.x - width / 2,
      y: period.y - playback.base.area.y - period.fontSize / 2,
      width,
      height: period.fontSize,
    };
    expect(overlaps(periodBox, labels[0].bounds)).toBe(false);
    const frame = compileGeoMap(spec, { ...options, playbackT: index });
    expect(frame.labels!.initialOverlay.labels).toEqual(labels);
  }
});

function wideArrowAtRightEdge(k = 4, width = options.width, axisTick = 12) {
  const spec = planarSpec([
    { id: 'east', x: 17, y: 33, endX: 92, endY: 65, label: 'Wide', size: 30 },
  ]);
  const layout = compileGeoMap(
    {
      ...spec,
      lines: {
        ...spec.lines!,
        size: { ...quantitative('size'), legend: null, scale: { range: [30, 30] } },
      },
    },
    { ...options, width, height: 330, theme: { fonts: { sizes: { axisTick, small: axisTick } } } },
  );
  const [mark] = layout.lineMarks;
  const anchor = tip(mark);
  const affine = {
    k,
    tx: layout.area.width - 7 - k * anchor.x,
    ty: layout.area.height / 2 - k * anchor.y,
  };
  return { mark, affine, overlay: resolveGeoOverlay(layout.labels!, affine) };
}

it.each(
  [2, 4].flatMap((k) =>
    [330, 360, 680].flatMap((width) => [12, 14].map((axisTick) => ({ k, width, axisTick }))),
  ),
)('keeps a label within 4 px of the non-bundled head at k=$k, $width px, axisTick $axisTick', ({
  k,
  width,
  axisTick,
}) => {
  const { mark, affine, overlay } = wideArrowAtRightEdge(k, width, axisTick);
  const [label] = overlay.labels;
  expect(label.id).toBe('line:east');
  const paintedHead = flowShapeFromPath(mark.centerline, {
    width: mark.strokeWidth,
    startWidth: mark.startWidth,
    arrow: mark.arrow,
    scale: affine.k,
  }).head!;
  const head = paintedHead.map(({ x, y }) => ({
    x: x * affine.k + affine.tx,
    y: y * affine.k + affine.ty,
  }));
  const gap = Math.min(
    ...head.map((point, i) => segmentBoxGap(point, head[(i + 1) % head.length], label.bounds)),
  );
  expect(gap).toBeGreaterThan(1);
  expect(gap).toBeLessThanOrEqual(4);
  expect(overlay.leaders).toEqual([]);
});

it('positions text beside an authored arrow that first gains a head at camera settle', () => {
  const spec = planarSpec([{ id: 'short', x: 45, y: 50, endX: 46.5, endY: 50, label: 'Short' }]);
  const layout = compileGeoMap(spec, options);
  const [mark] = layout.lineMarks;
  expect(mark.head).toBeUndefined();
  const k = 2;
  const glyph = flowShapeFromPath(mark.centerline, {
    width: mark.strokeWidth,
    startWidth: mark.startWidth,
    arrow: true,
    scale: k,
  });
  const [, end, lowerCorner] = glyph.head!;
  const affine = {
    k,
    tx: layout.area.width - 22 - k * end.x,
    ty: layout.area.height / 2 - k * end.y,
  };
  const overlay = resolveGeoOverlay(layout.labels!, affine);
  expect(overlay.inventory).toEqual([inventoryEntry('short', 'Short')]);
  const [{ anchor, bounds }] = overlay.labels;
  const corner = { x: lowerCorner.x * k + affine.tx, y: lowerCorner.y * k + affine.ty };
  expect(anchor).toEqual({ x: end.x * k + affine.tx, y: end.y * k + affine.ty });
  expect(bounds.x + bounds.width / 2).toBeCloseTo(corner.x);
  expect(bounds.y - corner.y).toBeGreaterThan(1);
  expect(bounds.y - corner.y).toBeLessThanOrEqual(4);
  expect(overlay.leaders).toEqual([]);
});

it('omits a backward leader through the arrowhead while keeping the fallback text', () => {
  const { overlay } = wideArrowAtRightEdge();
  const [label] = overlay.labels;
  expect(label.bounds.x + label.bounds.width).toBeLessThan(label.anchor.x);
  expect(overlay.inventory).toEqual([inventoryEntry('east', 'Wide')]);
  expect(overlay.leaders).toEqual([]);
});

it('keeps the preferred label position at zoom when a diagonal stroke passes beside it', () => {
  const east = { id: 'east', x: 20, y: 50, endX: 50, endY: 50, label: 'East' };
  const diagonal = { id: 'cross', x: 14.25, y: 13, endX: 84.25, endY: 83, label: null };
  const withoutArrows = (data: NonNullable<GeoMapSpec['lines']>['data']) => {
    const spec = planarSpec(data);
    return compileGeoMap({ ...spec, lines: { ...spec.lines!, arrow: false } }, options);
  };
  const clear = withoutArrows([east]);
  const anchor = tip(clear.lineMarks[0]);
  const affine = { k: 8, tx: 250 - 8 * anchor.x, ty: 180 - 8 * anchor.y };
  const labels = resolveGeoOverlay(clear.labels!, affine).labels;
  expect(labels.map(({ id }) => id)).toEqual(['line:east']);
  expect(resolveGeoOverlay(withoutArrows([east, diagonal]).labels!, affine).labels).toEqual(labels);
});

it('keeps a region label clear of an arrow whose text is null', () => {
  const spec = {
    ...planarSpec([{ id: 'east', x: 20, y: 50, endX: 49, endY: 50, label: null }]),
    data: [{ id: 'frame', name: 'Region' }],
    encoding: { key: nominal('id'), text: nominal('name') },
  };
  const layout = compileGeoMap(spec, options);
  const [mark] = layout.lineMarks;
  const labels = layout.labels!.initialOverlay.labels;
  expect(labels.map(({ id }) => id)).toEqual(['feature:frame']);
  const head = mark.head!;
  expect(
    Math.min(
      ...head.map((point, i) =>
        segmentBoxGap(point, head[(i + 1) % head.length], labels[0].bounds),
      ),
    ),
  ).toBeGreaterThan(1);
});

it('keeps the fallback note while hiding its marker over a painted flow head', () => {
  const spec = planarSpec([{ id: 'east', x: 20, y: 50, endX: 50, endY: 50, label: null }]);
  const layout = compileGeoMap(
    {
      ...spec,
      callouts: [
        {
          id: 'port',
          text: 'The destination port',
          anchor: { kind: 'coordinate', space: 'source', x: 50, y: 50 },
        },
      ],
    },
    options,
  );
  const [candidate] = layout.labels!.candidates;
  const anchor = candidate.resolvedAnchor!;
  const input = {
    ...layout.labels!,
    viewport: { x: anchor.x - 7, y: anchor.y - 7, width: 14, height: 14 },
    markerRadius: 5,
    obstacles: [],
  };
  const affine = { k: 1, tx: 0, ty: 0 };
  const clear = resolveGeoOverlay({ ...input, lineGeometry: [] }, affine);
  expect(clear.markers).toEqual([{ id: candidate.id, anchor, number: 1 }]);
  expect(clear.inventory).toEqual([
    {
      id: candidate.id,
      kind: 'callout',
      anchor: candidate.anchor,
      text: candidate.text,
      presentation: 'note',
      visibility: 'collision',
    },
  ]);
  expect(resolveGeoOverlay(input, affine)).toEqual({ ...clear, markers: [] });
});

it('points both candidate budget diagnostics to the flow text channel', () => {
  const spec = planarSpec(
    Array.from({ length: 201 }, (_, index) => ({
      id: String(index).padStart(3, '0'),
      x: 20,
      y: 50,
      endX: 50,
      endY: 50,
      label: 'East',
    })),
  );
  const diagnostics: Array<{ code: string; path?: string }> = [];
  const layout = compileGeoMap(spec, {
    ...options,
    onDiagnostic: ({ code, path }) => diagnostics.push({ code, path }),
  });
  expect(diagnostics).toEqual([
    { code: 'MAP_LABEL_CANDIDATE_BUDGET', path: '/lines/text' },
    { code: 'GEO_LABEL_CANDIDATE_LIMIT', path: '/lines/text' },
  ]);
  expect(
    layout.labels!.initialOverlay.diagnostics?.map(({ code, path }) => ({ code, path })),
  ).toEqual([{ code: 'GEO_LABEL_CANDIDATE_LIMIT', path: '/lines/text' }]);
  expect(layout.labels!.initialOverlay.inventory.at(-1)).toEqual({
    ...inventoryEntry('200', 'East', false),
    visibility: 'geometry-budget',
    limitation: 'candidate-limit',
  });
});

it('keeps warnings for a map with no drawable area independent of flow text', () => {
  const spec = planarSpec([{ id: 'east', x: 20, y: 50, endX: 50, endY: 50, label: 'East' }]);
  const { text: label, ...lines } = spec.lines!;
  const compileEmpty = (withText: boolean) => {
    const diagnostics: string[] = [];
    const layout = compileGeoMap(
      { ...spec, lines: withText ? { ...lines, text: label } : lines },
      { width: 4, height: 4, onDiagnostic: ({ code }) => diagnostics.push(code) },
    );
    return {
      diagnostics,
      warnings: layout.warnings,
      lines: layout.lineMarks,
      inventory: layout.labels?.initialOverlay.inventory ?? [],
    };
  };
  expect(compileEmpty(true)).toEqual(compileEmpty(false));
});
