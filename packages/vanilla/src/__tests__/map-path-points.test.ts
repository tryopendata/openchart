/**
 * Path-shaped map points (spikes, diamonds, squares) through the camera,
 * playback, insets, the reader panel and static export: finite geometry, kept
 * screen widths, retargeted shape changes and their own key backdrops.
 */
import type { GeoMapPointsLayer, GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap, pointShapeBounds, pointShapePath } from '@opendata-ai/openchart-engine';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { type FrameClock, installFrameClock } from '../__test-fixtures__/graph-frame-clock';
import { cameraForTarget } from '../map-camera';
import { createGeoMap } from '../map-mount';
import { createGeoReader } from '../map-reader';
import { renderMapSVG } from '../map-renderer';
import { renderStaticSVG } from '../static';
import { roundGeometryValue } from '../static-dom';

const dimensions = { width: 600, height: 400 };
const place = { id: 'p', x: 50, y: 50, value: 25 };

function spec(points: Partial<GeoMapPointsLayer> = {}): GeoMapSpec {
  return {
    type: 'map',
    geo: {
      projection: 'identity',
      zoom: { controls: false },
      features: {
        type: 'Topology',
        objects: { area: { type: 'Polygon', id: 'a', arcs: [[0]] } },
        arcs: [
          [
            [0, 0],
            [100, 0],
            [100, 100],
            [0, 100],
            [0, 0],
          ],
        ],
      },
    },
    data: [],
    encoding: {},
    watermark: false,
    animation: false,
    legend: { show: false },
    points: {
      data: [place],
      longitude: { field: 'x', type: 'quantitative' },
      latitude: { field: 'y', type: 'quantitative' },
      key: { field: 'id', type: 'nominal' },
      size: { field: 'value', type: 'quantitative', scale: { domain: [0, 100], range: [0, 40] } },
      shape: 'spike',
      ...points,
    },
  };
}

let clock: FrameClock;
const cleanup: Array<() => void> = [];

beforeEach(() => {
  clock = installFrameClock();
});

afterEach(() => {
  for (const destroy of cleanup.splice(0).reverse()) destroy();
  clock.restore();
  document.body.replaceChildren();
});

function mount(input: GeoMapSpec) {
  const container = createContainer(dimensions.width, dimensions.height);
  const map = createGeoMap(container, input, { autoResize: false });
  cleanup.push(() => map.destroy());
  return { container, map };
}

const point = (root: ParentNode) => root.querySelector('.oc-map-point[data-point-key="p"]')!;
const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');

function spikeAtTwoTimes(height: number, cx: number, cy: number) {
  return `M${cx} ${cy - height / 2}L${cx + 1.75} ${cy}H${cx - 1.75}Z`;
}

it('rebuilds finite geometry when a shaped layout mark has no path', () => {
  const layout = compileGeoMap(spec({ shape: 'triangle' }), dimensions);
  const [{ path, ...mark }] = layout.pointMarks;
  const rebuilt = point(renderMapSVG({ ...layout, pointMarks: [mark] }));
  expect([rebuilt.localName, rebuilt.getAttribute('d'), rebuilt.getAttribute('transform')]).toEqual(
    ['path', path, null],
  );
  expect(rebuilt.getAttribute('d')).not.toMatch(/NaN|Infinity/);
});

it('preserves a spike’s screen width and interpolated height in zoomed playback and SVG export', () => {
  const input = spec({
    time: { field: 'month', type: 'temporal' },
    data: [
      { ...place, month: '2020-01-01' },
      { ...place, month: '2020-02-01', value: 75 },
    ],
  });
  input.playback = { autoplay: false };
  const { container, map } = mount(input);
  const { cx, cy } = map.layout.pointMarks[0];
  const full = map.getCamera();
  map.setCamera({ ...full, k: 2 });

  const geometry = (root: ParentNode) => {
    const symbol = point(root);
    return [
      symbol.getAttribute('d'),
      symbol.getAttribute('stroke-width'),
      symbol.getAttribute('transform'),
    ];
  };
  const sampled = [0, 0.5, 1].map((t) => {
    map.playback!.seek(t);
    return geometry(container);
  });
  expect(sampled).toEqual(
    [10, 20, 30].map((height) => [spikeAtTwoTimes(height, cx, cy), '0.5', null]),
  );
  expect(geometry(parse(map.export('svg')))).toEqual(sampled[2]);
  map.setCamera(full);
  expect(geometry(container)).toEqual([pointShapePath('spike', 30, cx, cy), '1', null]);
});

it('continues an update through zoom and retargets from its drawn anchor when the shape changes from spike to diamond', () => {
  const initial = spec();
  initial.animation = { enter: false, update: { duration: 400, ease: 'smooth' } };
  const second = {
    ...spec({ data: [{ ...place, x: 70, value: 75 }] }),
    animation: initial.animation,
  };
  const third = { ...spec({ shape: 'diamond' }), animation: initial.animation };
  const { container, map } = mount(initial);
  const from = map.layout.pointMarks[0];
  map.update(second);
  const to = map.layout.pointMarks[0];
  clock.pump(0);
  clock.pump(200);
  map.setCamera({ ...map.getCamera(), k: 2 });
  clock.pump(201);

  // Recover the drawn anchor before the update replaces the spike.
  const d = point(container).getAttribute('d')!;
  const coordinates = d.match(/-?[\d.]+(?:e[+-]?\d+)?/gi)!.map(Number);
  const [cx, , right, cy, left] = coordinates;
  expect([right - cx, cx - left]).toEqual([1.75, 1.75]);
  expect(cx).toBeGreaterThan(from.cx);
  expect(cx).toBeLessThan(to.cx);
  map.update(third);
  expect(roundGeometryValue(point(container).getAttribute('d')!, 9)).toBe(
    roundGeometryValue(pointShapePath('diamond', map.layout.pointMarks[0].r / 2, cx, cy), 9),
  );
  clock.pump(202);
  clock.pump(602);
  const last = map.layout.pointMarks[0];
  expect(point(container).getAttribute('d')).toBe(
    pointShapePath('diamond', last.r / 2, last.cx, last.cy),
  );
});

it('renders and exports copies of a path point in the coordinate space of each inset', () => {
  const input = spec({ shape: 'diamond' });
  input.geo.insets = [
    {
      id: 'island',
      label: 'Island copy',
      featureIds: ['a'],
      pointIds: ['p'],
      placement: 'bottom-left',
      width: 120,
      removeFromMain: false,
    },
  ];
  const { container, map } = mount(input);
  const shapes = (root: ParentNode) =>
    [...root.querySelectorAll('[data-geo-view-id]')].map((scene) => [
      scene.getAttribute('data-geo-view-id'),
      point(scene).localName,
      point(scene).getAttribute('d'),
    ]);
  const views = map.layout.views!;
  expect(shapes(container)).toEqual(
    views.map(({ viewId, pointMarks: [mark] }) => [viewId, 'path', mark.path]),
  );
  const stat = parse(renderStaticSVG(input, { ...dimensions, precision: null }));
  expect(shapes(stat)).toEqual(
    views.map(({ viewId }) => {
      const mark = point(stat.querySelector(`[data-geo-view-id="${viewId}"]`)!);
      return [
        viewId,
        'path',
        pointShapePath(
          'diamond',
          Number(mark.getAttribute('data-base-size')),
          Number(mark.getAttribute('data-cx')),
          Number(mark.getAttribute('data-cy')),
        ),
      ];
    }),
  );

  const island = views.find((view) => view.viewId === 'island')!;
  map.setCamera({ ...map.getCamera('island'), k: 2 }, { viewId: 'island' });
  const { r, cx, cy } = island.pointMarks[0];
  expect(shapes(container)).toEqual(
    views.map(({ viewId, pointMarks: [mark] }) => [
      viewId,
      'path',
      viewId === 'island' ? pointShapePath('diamond', r / 2, cx, cy) : mark.path,
    ]),
  );
  expect(shapes(parse(map.export('svg')))).toEqual(shapes(container));

  const before = shapes(container);
  map.update({
    ...input,
    animation: { enter: false, update: { duration: 400 } },
    points: { ...input.points!, data: [{ ...place, x: 60 }] },
  });
  expect(shapes(container)).toEqual(before);
  clock.pump(0);
  clock.pump(5000);
  expect(shapes(container)).toEqual(shapes(parse(map.export('svg'))));
});

it('selects a spike outline and fits the spike’s full height from the reader panel', () => {
  const input = spec();
  const { container, map } = mount(input);
  const panel = document.createElement('aside');
  const reader = createGeoReader(container, map, input, () => {}, { panel: { container: panel } });
  cleanup.push(() => reader.destroy());
  reader.pin({ kind: 'point', id: 'p', canonicalId: 'p' });

  const { height, r, cx, cy } = map.layout.pointMarks[0];
  const bounds = pointShapeBounds('spike', height ?? r, cx, cy);
  const expected = cameraForTarget(map.layout, { ...bounds, padding: 24 });
  const show = [...panel.querySelectorAll('button')].find(
    (button) => button.textContent === 'Show p on map',
  )!;
  show.click();
  clock.pump(0);
  clock.pump(5000);

  const outline = [...container.querySelectorAll('[data-oc-reader-overlay] g > *')].map(
    (element) => [
      element.localName,
      element.getAttribute('d'),
      element.getAttribute('fill'),
      element.getAttribute('stroke-width'),
    ],
  );
  const { area, mapSize } = map.layout;
  const outlineX = area.x + cx * expected.k + (mapSize.width / 2 - expected.cx * expected.k);
  const outlineY = area.y + cy * expected.k + (mapSize.height / 2 - expected.cy * expected.k);
  expect({ camera: map.getCamera(), outline }).toEqual({
    camera: { ...expected, k: expect.closeTo(expected.k, 12) },
    outline: [
      [
        'path',
        `M${outlineX} ${outlineY - (height ?? r) - 3}L${outlineX + 6.5} ${outlineY}H${outlineX - 6.5}Z`,
        'none',
        '2.5',
      ],
    ],
  });
});

it('renders both static point keys with their own backdrops', () => {
  const input = spec({
    size: undefined,
    shape: { field: 'id', type: 'nominal' },
    color: { field: 'value', type: 'quantitative', scale: { type: 'linear' } },
    data: [place, { ...place, id: 'q', value: 75 }],
  });
  input.legend = { position: 'top-left' };
  const svg = parse(renderStaticSVG(input, dimensions));
  const keys = [...svg.querySelectorAll('.oc-legend')];
  expect(
    keys.map((key) => ({
      gradient: !!key.querySelector('.oc-legend-gradient-bar'),
      entries: [...key.querySelectorAll('.oc-legend-entry text')].map((text) => text.textContent),
      backdrop: [
        key.previousElementSibling?.localName,
        key.previousElementSibling?.getAttribute('rx'),
      ],
    })),
  ).toEqual([
    { gradient: true, entries: [], backdrop: ['rect', '4'] },
    { gradient: false, entries: ['p', 'q'], backdrop: ['rect', '4'] },
  ]);
});

it('draws a full-width square with sharp corners in the mounted shape key', () => {
  const input = spec({
    size: undefined,
    shape: { field: 'id', type: 'nominal', scale: { range: ['square'] } },
  });
  input.legend = { position: 'top-left' };
  const { container, map } = mount(input);
  const { entryPositions, swatchSize } = map.layout.pointCategoricalLegend!;
  const { x, y } = entryPositions![0];
  const entry = container.querySelector('.oc-legend-entry')!;
  expect(
    [...entry.querySelectorAll('path, .oc-legend-swatch-rect')].map((swatch) => [
      swatch.localName,
      swatch.getAttribute('d'),
    ]),
  ).toEqual([['path', `M${x} ${y}H${x + swatchSize}V${y + swatchSize}H${x}Z`]]);
});

it('adds three pixels to the area-equivalent size of a selected path point', () => {
  const input = spec({ shape: 'diamond' });
  const { container, map } = mount(input);
  const reader = createGeoReader(container, map, input, () => {});
  cleanup.push(() => reader.destroy());
  reader.pin({ kind: 'point', id: 'p', canonicalId: 'p' });

  const {
    area,
    pointMarks: [{ r, cx, cy }],
  } = map.layout;
  const outline = container.querySelector('[data-oc-reader-overlay] g > path');
  expect([outline?.getAttribute('d'), outline?.getAttribute('fill')]).toEqual([
    pointShapePath('diamond', r + 3, area.x + cx, area.y + cy),
    'none',
  ]);
});
