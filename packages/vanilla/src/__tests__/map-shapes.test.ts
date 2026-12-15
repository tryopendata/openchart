import {
  evalValueCurve,
  type GeoMapPointMark,
  type GeoMapPointShape,
  type GeoMapPointsLayer,
  type GeoMapSpec,
} from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { pointShapePath } from '../../../engine/src/geo/point-shapes';
import { createContainer } from '../__test-fixtures__/dom';
import { type FrameClock, installFrameClock } from '../__test-fixtures__/graph-frame-clock';
import { createGeoMap, type GeoMapInstance, type GeoMapMountOptions } from '../map-mount';
import { createGeoReader, type GeoReaderController } from '../map-reader';
import { renderStaticSVG } from '../static';
import { roundGeometryValue } from '../static-dom';

const options = { width: 600, height: 400 };
const outline = [
  [0, 0],
  [100, 0],
  [100, 100],
  [0, 100],
  [0, 0],
];
const rows = [
  { id: 'p', x: 25, y: 25, value: 25, category: 'one' },
  { id: 'q', x: 75, y: 75, value: 50, category: 'two' },
];

function spec(shape?: GeoMapPointsLayer['shape']): GeoMapSpec & { points: GeoMapPointsLayer } {
  return {
    type: 'map',
    geo: {
      projection: 'identity',
      zoom: { controls: false },
      features: {
        type: 'Topology',
        objects: { area: { type: 'Polygon', id: 'a', arcs: [[0]] } },
        arcs: [outline],
      },
    },
    data: [],
    encoding: {},
    watermark: false,
    animation: false,
    legend: { show: false },
    points: {
      data: rows,
      longitude: { field: 'x', type: 'quantitative' },
      latitude: { field: 'y', type: 'quantitative' },
      key: { field: 'id', type: 'nominal' },
      size: { field: 'value', type: 'quantitative', scale: { domain: [0, 100], range: [0, 20] } },
      ...(shape === undefined ? {} : { shape }),
    },
  };
}

let clock: FrameClock;
const maps: GeoMapInstance[] = [];
const readers: GeoReaderController[] = [];

beforeEach(() => {
  clock = installFrameClock();
});
afterEach(() => {
  for (const reader of readers.splice(0)) reader.destroy();
  for (const map of maps.splice(0)) map.destroy();
  clock.restore();
  document.body.innerHTML = '';
});

function mount(input: GeoMapSpec, extra?: GeoMapMountOptions) {
  const container = createContainer(options.width, options.height);
  const map = createGeoMap(container, input, { autoResize: false, ...extra });
  maps.push(map);
  return { container, map };
}

const point = (root: ParentNode, key: string) =>
  root.querySelector(`.oc-map-point[data-point-key="${key}"]`)!;

function expectedPoint(mark: GeoMapPointMark, shape: GeoMapPointShape, live = true) {
  const common = {
    class: 'oc-map-point',
    role: 'listitem',
    'data-point-key': mark.key,
    'data-base-stroke-width': String(mark.strokeWidth),
    ...(live ? { 'data-navigation-key': `point:${mark.key}`, tabindex: '-1' } : {}),
    fill: mark.fill,
    'fill-opacity': String(mark.fillOpacity),
    stroke: mark.stroke,
    'stroke-width': String(mark.strokeWidth),
    'aria-label': mark.aria.label,
  };
  const geometry =
    shape === 'circle'
      ? {
          cx: String(mark.cx),
          cy: String(mark.cy),
          r: String(mark.r),
          'data-base-r': String(mark.r),
        }
      : {
          d: mark.path,
          'data-shape': shape,
          'data-base-size': String(mark.height ?? mark.r),
          'data-cx': String(mark.cx),
          'data-cy': String(mark.cy),
        };
  return { tag: shape === 'circle' ? 'circle' : 'path', attributes: { ...common, ...geometry } };
}

function elements(root: ParentNode) {
  return [...root.querySelectorAll('.oc-map-point')].map((el) => ({
    tag: el.localName,
    attributes: Object.fromEntries([...el.attributes].map(({ name, value }) => [name, value])),
  }));
}

const allShapes = ['circle', 'square', 'diamond', 'triangle', 'spike'] satisfies GeoMapPointShape[];

it.each(allShapes)('renders fixed %s points with stable keys, geometry and paint', (shape) => {
  const { container, map } = mount(spec(shape));
  expect(container.querySelector('.oc-map-points')?.getAttribute('role')).toBe('list');
  expect(elements(container)).toEqual(
    map.layout.pointMarks.map((mark) => expectedPoint(mark, shape)),
  );
});

it.each(allShapes)('exports fixed %s points to finite static SVG geometry', (shape) => {
  const input = spec(shape);
  const layout = compileGeoMap(input, options);
  const markup = renderStaticSVG(input, { ...options, precision: null });
  expect(markup).not.toMatch(/NaN|Infinity/);
  const svg = new DOMParser().parseFromString(markup, 'image/svg+xml');
  expect(svg.querySelector('.oc-map-points')?.getAttribute('role')).toBe('list');
  expect(elements(svg)).toEqual(layout.pointMarks.map((mark) => expectedPoint(mark, shape, false)));
});

it('preserves the original SVG circle element and attributes when shape is omitted', () => {
  const { container } = mount(spec());
  const original = [
    { key: 'q', cx: 360, cy: 260, r: 10 * Math.SQRT2 },
    { key: 'p', cx: 200, cy: 100, r: 10 },
  ];
  expect(elements(container)).toEqual(
    original.map(({ key, cx, cy, r }) => ({
      tag: 'circle',
      attributes: {
        class: 'oc-map-point',
        role: 'listitem',
        cx: String(cx),
        cy: String(cy),
        r: String(r),
        fill: '#0a879e',
        'fill-opacity': '0.85',
        stroke: '#ffffff',
        'stroke-width': '1',
        'data-base-r': String(r),
        'data-base-stroke-width': '1',
        'data-point-key': key,
        'data-navigation-key': `point:${key}`,
        tabindex: '-1',
        'aria-label': key,
      },
    })),
  );
});

function pointPath(root: ParentNode, key: string) {
  const d = point(root, key).getAttribute('d');
  expect(d).toEqual(expect.any(String));
  expect(d).not.toMatch(/NaN|Infinity/);
  return d!;
}

const tweens: [GeoMapPointShape, GeoMapPointShape][] = [
  ['square', 'square'],
  ['diamond', 'diamond'],
  ['triangle', 'triangle'],
  ['spike', 'spike'],
  ['circle', 'diamond'],
];

it.each(tweens)('tweens %s to %s using the new shape from the start', (previous, shape) => {
  const before = spec(previous);
  before.animation = { enter: false, update: { duration: 400, ease: 'smooth' } };
  const after = spec(shape);
  after.animation = before.animation;
  after.points.data = rows.map((row) => ({
    ...row,
    x: row.x + 10,
    y: row.y - 5,
    value: row.value * 2,
  }));
  const { container, map } = mount(before);
  const from = new Map(map.layout.pointMarks.map((mark) => [mark.key, mark]));
  map.update(after);
  const to = map.layout.pointMarks;
  const paths = () => to.map(({ key }) => pointPath(container, key));
  const expected = (progress: number) =>
    to.map((mark) => {
      const old = from.get(mark.key)!;
      const between = (a: number, b: number) => a + (b - a) * progress;
      return pointShapePath(
        shape,
        between(old.height ?? old.r, mark.height ?? mark.r),
        between(old.cx, mark.cx),
        between(old.cy, mark.cy),
      );
    });
  expect(paths()).toEqual(expected(0));

  clock.pump(0);
  clock.pump(200);
  const rounded = (path: string) => roundGeometryValue(path, 6);
  expect(paths().map(rounded)).toEqual(expected(evalValueCurve('smooth', 0.5)).map(rounded));
  clock.pump(5000);
  const settled = elements(container).map(({ attributes }) => [
    attributes['data-point-key'],
    attributes.d,
  ]);
  expect(settled).toEqual(to.map(({ key, path }) => [key, path]));
});

it('halves a path size at 2x zoom about its anchor and restores it at full view', () => {
  const { container, map } = mount(spec('square'));
  const full = map.getCamera();
  const marks = map.layout.pointMarks;
  map.setCamera({ ...full, k: 2 });
  expect(map.getCamera()).toEqual({ ...full, k: 2 });
  expect(marks.map(({ key }) => pointPath(container, key))).toEqual(
    marks.map(({ r, cx, cy }) => pointShapePath('square', r / 2, cx, cy)),
  );
  map.setCamera(full);
  expect(marks.map(({ key }) => pointPath(container, key))).toEqual(marks.map(({ path }) => path));
});

type Offset = [number, number];
const hitCases: [GeoMapPointShape, Offset, Offset][] = [
  ['square', [8, 8], [9, 8]],
  ['spike', [0, -19], [0.5, -19]],
];
it.each(
  hitCases,
)('hits a %s beyond its circle radius and misses just outside', (shape, inside, outside) => {
  const input = spec(shape);
  input.points.data = [rows[0]];
  if (shape === 'spike') delete input.points.size;
  const { container, map } = mount(input);
  const reader = createGeoReader(container, map, input, vi.fn());
  readers.push(reader);
  const svg = container.querySelector('svg')!;
  Object.defineProperty(svg, 'getBoundingClientRect', {
    value: () => container.getBoundingClientRect(),
  });
  const { cx, cy } = map.layout.pointMarks[0];
  const { x, y } = map.layout.area;
  function tap([dx, dy]: Offset) {
    const event = { bubbles: true, pointerId: 1, clientX: x + cx + dx, clientY: y + cy + dy };
    svg.dispatchEvent(new PointerEvent('pointerdown', event));
    svg.dispatchEvent(new PointerEvent('pointerup', event));
    return reader.selection.pinned.map(({ observation }) => observation);
  }
  expect(tap([0, -1])).toEqual(['point:p']);
  reader.clear();
  expect([tap(outside), tap(inside)]).toEqual([[], ['point:p']]);
});

it('reports a path point row on hover and clears it on leave', () => {
  const onMarkHover = vi.fn<NonNullable<GeoMapMountOptions['onMarkHover']>>();
  const { container } = mount(spec('triangle'), { onMarkHover });
  const mark = point(container, 'p');
  mark.dispatchEvent(new MouseEvent('mouseenter', { clientX: 50, clientY: 50 }));
  mark.dispatchEvent(new MouseEvent('mouseleave'));
  expect(onMarkHover.mock.calls).toEqual([[{ kind: 'point', id: 'p', data: rows[0] }], [null]]);
  expect(mark.localName).toBe('path');
});

it.each(allShapes.slice(1))('draws the fixed %s size legend paths', (shape) => {
  const { container, map } = mount({ ...spec(shape), legend: { show: true } });
  const key = map.layout.pointSizeLegend!;
  expect(key.shape).toBe(shape);
  expect(
    [...container.querySelectorAll('.oc-legend--size path')].map((path) => path.getAttribute('d')),
  ).toEqual(
    key.circles.map(({ radius, cx, cy }) =>
      pointShapePath(shape, radius, cx + key.bounds.x, cy + key.bounds.y),
    ),
  );
});

it('draws the shape legend swatch beside each category label', () => {
  const domain = ['one', 'two', 'three', 'four'];
  const range: GeoMapPointShape[] = ['circle', 'diamond', 'triangle', 'spike'];
  const input = spec({ field: 'category', type: 'nominal', scale: { domain, range } });
  input.legend = { show: true };
  input.points.data = domain.map((category, i) => ({ ...rows[i % 2], id: category, category }));
  const { container } = mount(input);
  const entries = [...container.querySelectorAll('.oc-legend-entry')];
  expect(entries.map((entry) => entry.getAttribute('data-legend-label'))).toEqual(domain);
  expect(entries.map((entry) => entry.querySelector('circle, path[d]')?.localName)).toEqual([
    'circle',
    'path',
    'path',
    'path',
  ]);
});
