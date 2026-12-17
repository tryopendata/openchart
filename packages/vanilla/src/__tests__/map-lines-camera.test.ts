import type {
  GeoMapLayout,
  GeoMapLineMark,
  GeoMapSpec,
  GeoViewLayout,
} from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import { cubicPath, flowShapeFromPath } from '@opendata-ai/openchart-engine/internal';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { installFrameClock } from '../__test-fixtures__/graph-frame-clock';
import { applyMapCamera, counterScaleLines } from '../map-camera';
import { createGeoMap, type GeoMapInstance } from '../map-mount';
import { renderMapSVG } from '../map-renderer';
import { findGeoViewScene, geoViewMapLayout } from '../map-view-renderer';
import { renderStaticSVG } from '../static';

const SIZE = { width: 600, height: 400 };

function square(id: string, x: number): GeoJSON.Feature {
  return {
    type: 'Feature',
    id,
    properties: { name: id },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [x, 0],
          [x, 10],
          [x + 10, 10],
          [x + 10, 0],
          [x, 0],
        ],
      ],
    },
  };
}

const boundaries: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [square('A', 0), square('B', 40), square('C', 80)],
};

function baseSpec(overrides?: Partial<GeoMapSpec>): GeoMapSpec {
  return {
    type: 'map',
    geo: {
      features: boundaries,
      projection: 'identity',
    },
    data: [
      { id: 'A', value: 1 },
      { id: 'B', value: 2 },
      { id: 'C', value: 3 },
    ],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
    legend: { show: false },
    watermark: false,
    animation: false,
    ...overrides,
  };
}

const thinLine: GeoMapLineMark = {
  type: 'map-line',
  key: 'A|B',
  curve: 'arc',
  arrow: false,
  centerline: 'M50,200 Q150,150 250,200',
  startWidth: 0.75,
  ...flowShapeFromPath('M50,200 Q150,150 250,200', { width: 2, arrow: false }),
  x1: 50,
  y1: 200,
  x2: 250,
  y2: 200,
  length: 210,
  stroke: '#0a879e',
  strokeWidth: 2,
  strokeOpacity: 0.85,
  data: { from: 'A', to: 'B', volume: 10 },
  aria: { label: 'A to B: 10' },
  casing: '#ffffff',
  animationIndex: 0,
};

const wideLineWithArrow: GeoMapLineMark = {
  type: 'map-line',
  key: 'B|C',
  curve: 'arc',
  arrow: true,
  centerline: 'M250,200 Q350,150 450,200',
  startWidth: 3,
  ...flowShapeFromPath('M250,200 Q350,150 450,200', { width: 12, arrow: true }),
  x1: 250,
  y1: 200,
  x2: 450,
  y2: 200,
  length: 215,
  stroke: '#d97706',
  strokeWidth: 12,
  strokeOpacity: 0.85,
  data: { from: 'B', to: 'C', volume: 100 },
  aria: { label: 'B to C: 100' },
  casing: '#ffffff',
  animationIndex: 1,
};

function linePaint(scope: ParentNode) {
  const casings = [...scope.querySelectorAll('.oc-map-line-casing')];
  return [...scope.querySelectorAll('.oc-map-line')].map((group) => {
    const key = group.getAttribute('data-line-key');
    const casing = casings.find((path) => path.getAttribute('data-line-key') === key);
    const hit = group.querySelector('.oc-map-line-hit');
    return {
      key,
      centerline: hit?.getAttribute('d'),
      hit: Number(hit?.getAttribute('stroke-width')),
      outline: Number(casing?.getAttribute('stroke-width')),
      casing: casing?.getAttribute('d'),
      body: group.querySelector('.oc-map-line-path')?.getAttribute('d'),
    };
  });
}

function expectedLine(mark: GeoMapLineMark, zoom: number) {
  const shape =
    zoom === 1 || mark.bundled
      ? mark.shape
      : flowShapeFromPath(mark.centerline, {
          width: mark.strokeWidth,
          startWidth: mark.startWidth,
          arrow: mark.arrow,
          scale: zoom,
        }).shape;
  return {
    key: mark.key,
    centerline: mark.centerline,
    hit: Math.max(8, mark.strokeWidth) / zoom,
    outline: 2 / zoom,
    casing: shape,
    body: shape,
  };
}

const cleanupMaps: GeoMapInstance[] = [];
const cleanupContainers: HTMLElement[] = [];
afterEach(() => {
  for (const map of cleanupMaps.splice(0)) map.destroy();
  for (const el of cleanupContainers.splice(0)) el.remove();
  vi.restoreAllMocks();
});

function mockReducedMotion() {
  return vi.spyOn(window, 'matchMedia').mockImplementation(
    (q) =>
      ({
        matches: q.includes('reduced-motion'),
        media: '',
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }) as MediaQueryList,
  );
}

function denseFlowSpec(): GeoMapSpec & { lines: NonNullable<GeoMapSpec['lines']> } {
  return {
    ...baseSpec(),
    lines: {
      data: Array.from({ length: 61 }, (_, volume) => ({ from: 'A', to: 'C', volume })),
      feature: { field: 'from', type: 'nominal' },
      feature2: { field: 'to', type: 'nominal' },
      size: { field: 'volume', type: 'quantitative', scale: { domain: [0, 100] } },
      arrow: true,
    },
  };
}

describe('map flow lines camera counter-scaling', () => {
  it.each([
    'update',
    'resize',
    'setTheme',
    'font reload',
  ])('paints dense outlines at the current zoom during %s', async (redraw) => {
    const clock = installFrameClock();
    const host = createContainer(SIZE.width, SIZE.height);
    cleanupContainers.push(host);
    const spec = denseFlowSpec();
    const fontsDescriptor = Object.getOwnPropertyDescriptor(document, 'fonts');
    const fonts = Promise.withResolvers<void>();
    if (redraw === 'font reload') {
      Object.defineProperty(document, 'fonts', {
        configurable: true,
        value: { check: () => false, ready: fonts.promise },
      });
    }
    try {
      const map = createGeoMap(host, spec, { autoResize: false });
      cleanupMaps.push(map);
      map.setCamera({ ...map.getCamera(), k: 4 });
      clock.pump(16);
      clock.pump(32);
      const expectPaint = () =>
        expect(linePaint(host)).toEqual(map.layout.lineMarks.map((mark) => expectedLine(mark, 4)));
      expectPaint();

      if (redraw === 'update') {
        map.update({
          ...spec,
          lines: {
            ...spec.lines,
            data: spec.lines.data.map((row) => ({ ...row, volume: Number(row.volume) + 1 })),
          },
        });
      } else if (redraw === 'resize') {
        map.resize();
      } else if (redraw === 'setTheme') {
        map.setTheme({ darkMode: true });
      } else {
        expect(host.dataset.ocFontsState).toBe('pending');
        fonts.resolve();
        await fonts.promise;
        expect(host.dataset.ocFontsState).toBe('ready');
      }
      expect(map.getCamera().k).toBe(4);
      expectPaint();
    } finally {
      if (redraw === 'font reload') {
        if (fontsDescriptor) Object.defineProperty(document, 'fonts', fontsDescriptor);
        else Reflect.deleteProperty(document, 'fonts');
      }
      clock.restore();
    }
  });

  it.each([
    false,
    true,
  ])('paints dense outlines on the first focused frame with reduced motion %s', (reducedMotion) => {
    const clock = installFrameClock();
    const host = createContainer(SIZE.width, SIZE.height);
    cleanupContainers.push(host);
    if (reducedMotion) mockReducedMotion();
    const spec = denseFlowSpec();
    try {
      const map = createGeoMap(
        host,
        {
          ...spec,
          animation: reducedMotion ? { enter: true } : false,
          geo: { ...spec.geo, focus: { features: ['A'], padding: 0 } },
        },
        { autoResize: false },
      );
      cleanupMaps.push(map);
      const { k } = map.getCamera();
      expect(k).toBeGreaterThan(1);
      expect(linePaint(host)).toEqual(map.layout.lineMarks.map((mark) => expectedLine(mark, k)));
    } finally {
      clock.restore();
    }
  });

  it.each([
    ['added', false],
    ['removed', true],
  ])('paints dense outlines when focus is %s under reduced motion', (_label, initiallyFocused) => {
    const clock = installFrameClock();
    const host = createContainer(SIZE.width, SIZE.height);
    cleanupContainers.push(host);
    mockReducedMotion();
    const spec = denseFlowSpec();
    const focused = { ...spec, geo: { ...spec.geo, focus: { features: ['A'], padding: 0 } } };
    try {
      const map = createGeoMap(host, initiallyFocused ? focused : spec, { autoResize: false });
      cleanupMaps.push(map);
      const initialZoom = map.getCamera().k;
      map.update(initiallyFocused ? spec : focused);
      const { k } = map.getCamera();
      if (initiallyFocused) expect(k).toBe(1);
      else expect(k).toBeGreaterThan(initialZoom);
      expect(linePaint(host)).toEqual(map.layout.lineMarks.map((mark) => expectedLine(mark, k)));
    } finally {
      clock.restore();
    }
  });

  it.each([60, 61])('settles centered wheel zoom for %i unbundled flow shapes', (count) => {
    const clock = installFrameClock();
    const host = createContainer(SIZE.width, SIZE.height);
    const map = createGeoMap(
      host,
      baseSpec({
        geo: { features: boundaries, projection: 'identity', zoom: true },
        lines: {
          feature: { field: 'from', type: 'nominal' },
          feature2: { field: 'to', type: 'nominal' },
          data: Array.from({ length: count }, () => ({ from: 'A', to: 'C' })),
          arrow: true,
        },
      }),
      { autoResize: false },
    );
    const svg = host.querySelector('svg')!;
    const { area, lineMarks } = map.layout;
    const expectPaint = (zoom: number, strokeZoom = zoom) =>
      expect(linePaint(svg)).toEqual(
        lineMarks.map((mark) => ({
          ...expectedLine(mark, zoom),
          hit: Math.max(8, mark.strokeWidth) / strokeZoom,
          outline: 2 / strokeZoom,
        })),
      );
    const wheel = (deltaY: number) => {
      const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY });
      Object.defineProperties(event, {
        ctrlKey: { value: true },
        clientX: { value: area.x + area.width / 2 },
        clientY: { value: area.y + area.height / 2 },
      });
      svg.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    };
    try {
      expectPaint(1);
      wheel(-500);
      wheel(-500);
      expect(map.getCamera().k).toBe(4);
      clock.pump(16);
      expectPaint(count === 60 ? 4 : 1, 4);
      wheel(-500);
      clock.pump(32);
      expectPaint(count === 60 ? 8 : 1, 8);
      expect(map.getCamera().k).toBe(8);
      const exported = new DOMParser().parseFromString(map.export('svg'), 'image/svg+xml');
      expect(linePaint(exported.documentElement)).toEqual(
        lineMarks.map((mark) => expectedLine(mark, 8)),
      );
      clock.pump(48);
      expectPaint(8);
      wheel(500);
      map.destroy();
      clock.pump(64);
      expectPaint(count === 60 ? 4 : 8, 4);
    } finally {
      map.destroy();
      host.remove();
      clock.restore();
    }
  });

  it('paints dense outlines after a camera flight stops changing zoom', () => {
    const clock = installFrameClock();
    const host = createContainer(SIZE.width, SIZE.height);
    const map = createGeoMap(
      host,
      baseSpec({
        lines: {
          feature: { field: 'from', type: 'nominal' },
          feature2: { field: 'to', type: 'nominal' },
          data: Array.from({ length: 61 }, () => ({ from: 'A', to: 'C' })),
          arrow: true,
        },
      }),
      { autoResize: false },
    );
    const body = () => linePaint(host).map(({ body }) => body);
    try {
      const rest = body();
      map.zoomTo('A', { duration: 96 });
      for (const time of [16, 32, 48, 64, 80]) {
        clock.pump(time);
        expect(body()).toEqual(rest);
      }
      expect(map.getCamera().k).toBeGreaterThan(1);
      for (const time of [96, 112, 128]) clock.pump(time);
      expect(body()).toEqual(
        map.layout.lineMarks.map((mark) => expectedLine(mark, map.getCamera().k).body),
      );
    } finally {
      map.destroy();
      host.remove();
      clock.restore();
    }
  });

  it('counter-scales unbundled shapes and keeps bundled shapes intact through zoom, pan and reset', () => {
    const bundled = { ...wideLineWithArrow, key: 'bundle', bundled: true };
    const marks = [thinLine, wideLineWithArrow, bundled];
    const layout = { ...compileGeoMap(baseSpec(), SIZE), lineMarks: marks };
    const svg = renderMapSVG(layout);
    const center = { cx: layout.mapSize.width / 2, cy: layout.mapSize.height / 2 };
    for (const zoom of [4, 2, 2, 1]) {
      applyMapCamera(svg, { ...center, cx: center.cx + zoom, k: zoom }, layout);
      expect(linePaint(svg)).toEqual(marks.map((mark) => expectedLine(mark, zoom)));
      center.cx += 2;
    }
  });

  it('adds a screen-sized head when zoom makes an authored arrow long enough to fit', () => {
    const centerline = cubicPath([
      { x: 50, y: 100 },
      { x: 52, y: 100 },
      { x: 54, y: 100 },
      { x: 56, y: 100 },
    ]);
    const options = { width: 2, startWidth: 0.75, arrow: true };
    const rest = flowShapeFromPath(centerline, options);
    const zoomed = flowShapeFromPath(centerline, { ...options, scale: 2 });
    expect(rest.head).toBeUndefined();
    expect(zoomed.head?.[1]).toEqual({ x: 56, y: 100 });
    const short = { ...thinLine, ...rest, centerline, arrow: true };
    const layout = { ...compileGeoMap(baseSpec(), SIZE), lineMarks: [short] };
    const svg = renderMapSVG(layout);
    expect(svg.querySelector('.oc-map-line')?.getAttribute('data-arrow')).toBe('true');
    expect(linePaint(svg)).toEqual([expectedLine(short, 1)]);

    applyMapCamera(svg, { cx: 100, cy: 100, k: 2 }, layout);
    expect(linePaint(svg)).toEqual([expectedLine(short, 2)]);
    applyMapCamera(svg, { cx: 100, cy: 100, k: 1 }, layout);
    expect(linePaint(svg)).toEqual([expectedLine(short, 1)]);
  });

  it.each([
    ['data-width', 'NaN'],
    ['data-start-width', 'NaN'],
    ['data-start-width', ''],
  ])('hides body and casing when %s is %j while keeping the hit path', (attr, value) => {
    const layout = { ...compileGeoMap(baseSpec(), SIZE), lineMarks: [wideLineWithArrow] };
    const svg = renderMapSVG(layout);
    svg.querySelector('.oc-map-line')!.setAttribute(attr, value);
    applyMapCamera(svg, { cx: 300, cy: 200, k: 2 }, layout);
    expect(linePaint(svg)).toEqual([{ ...expectedLine(wideLineWithArrow, 1), hit: 6 }]);
    expect(
      [...svg.querySelectorAll('.oc-map-line-casing, .oc-map-line-path')].map((path) =>
        path.getAttribute('display'),
      ),
    ).toEqual(['none', 'none']);
  });

  it('hides invalid paint during a same-scale pan and restores it when the width is readable', () => {
    const layout = { ...compileGeoMap(baseSpec(), SIZE), lineMarks: [wideLineWithArrow] };
    const svg = renderMapSVG(layout);
    const line = svg.querySelector('.oc-map-line')!;
    const render = (cx: number) => applyMapCamera(svg, { cx, cy: 100, k: 2 }, layout);
    const visibility = () =>
      [...svg.querySelectorAll('.oc-map-line-casing, .oc-map-line-path')].map((path) =>
        path.getAttribute('display'),
      );
    render(100);
    line.setAttribute('data-width', 'NaN');
    render(120);
    expect(visibility()).toEqual(['none', 'none']);
    expect(line.querySelector('.oc-map-line-hit')?.getAttribute('stroke-width')).toBe('6');

    line.setAttribute('data-width', '12');
    render(140);
    expect(visibility()).toEqual([null, null]);
    expect(linePaint(svg)).toEqual([expectedLine(wideLineWithArrow, 2)]);
  });

  it('preserves the last hit width when its base-width attribute is blank', () => {
    const layout = { ...compileGeoMap(baseSpec(), SIZE), lineMarks: [thinLine] };
    const svg = renderMapSVG(layout);
    svg.querySelector('.oc-map-line-hit')!.setAttribute('data-base-stroke-width', '');
    applyMapCamera(svg, { cx: 100, cy: 100, k: 2 }, layout);
    expect(linePaint(svg)).toEqual([{ ...expectedLine(thinLine, 2), hit: 8 }]);
  });

  it('ignores non-positive or non-finite zoom values in counterScaleLines', () => {
    const layout = { ...compileGeoMap(baseSpec(), SIZE), lineMarks: [thinLine, wideLineWithArrow] };
    const svg = renderMapSVG(layout);
    const cameraGroup = svg.querySelector('[data-oc-map-camera]')!;
    for (const invalidZoom of [0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
      counterScaleLines(cameraGroup, invalidZoom);
      expect(linePaint(svg)).toEqual(layout.lineMarks.map((mark) => expectedLine(mark, 1)));
    }
  });

  it('counter-scales lines per view on initial renderGeoMapViews focus and isolated view camera moves', () => {
    const base = compileGeoMap(baseSpec(), SIZE);
    const makeView = (
      viewId: string,
      x: number,
      focus: GeoViewLayout['focus'],
      lineMarks: GeoMapLineMark[],
    ): GeoViewLayout => ({
      viewId,
      frame: { x, y: 0, width: 200, height: 160 },
      viewport: { x, y: 20, width: 200, height: 140 },
      mapSize: { width: 200, height: 140 },
      features: base.features,
      borders: base.borders,
      pointMarks: [],
      lineMarks,
      focus,
      detailLayers: [],
      projectionContext: { projection: 'identity', space: 'source' },
    });

    const layout: GeoMapLayout = {
      ...base,
      views: [
        makeView(
          'root',
          0,
          {
            ids: ['A'],
            target: { x: 0, y: 0, width: 50, height: 35, padding: 0 },
          },
          [thinLine],
        ),
        makeView('island', 220, null, [wideLineWithArrow]),
      ],
    };

    const svg = renderMapSVG(layout, { animate: false });
    const rootScene = findGeoViewScene(svg, 'root')!;
    const islandScene = findGeoViewScene(svg, 'island')!;

    expect(linePaint(rootScene)).toEqual([expectedLine(thinLine, 4)]);
    expect(linePaint(islandScene)).toEqual([expectedLine(wideLineWithArrow, 1)]);

    applyMapCamera(
      islandScene,
      { cx: 100, cy: 70, k: 2 },
      geoViewMapLayout(layout, layout.views![1]),
    );
    expect(linePaint(rootScene)).toEqual([expectedLine(thinLine, 4)]);
    expect(linePaint(islandScene)).toEqual([expectedLine(wideLineWithArrow, 2)]);
  });

  it('counter-scales flow lines during reader zoom (geo.zoom) and static export with geo.focus', () => {
    mockReducedMotion();
    const flowSpec: GeoMapSpec = baseSpec({
      geo: {
        features: boundaries,
        projection: 'identity',
        zoom: true,
      },
      lines: {
        data: [
          { from: 'A', to: 'B', volume: 10 },
          { from: 'B', to: 'C', volume: 100 },
        ],
        feature: { field: 'from', type: 'nominal' },
        feature2: { field: 'to', type: 'nominal' },
        size: {
          field: 'volume',
          type: 'quantitative',
          scale: { domain: [0, 100], range: [2, 12] },
        },
        arrow: true,
      },
    });

    const container = createContainer(600, 400);
    cleanupContainers.push(container);
    const map = createGeoMap(container, flowSpec, { autoResize: false });
    cleanupMaps.push(map);

    const { lineMarks } = compileGeoMap(flowSpec, SIZE);
    const expectZoom = (zoom: number) => {
      expect(map.getCamera().k).toBe(zoom);
      expect(linePaint(container)).toEqual(lineMarks.map((mark) => expectedLine(mark, zoom)));
    };
    expectZoom(1);
    container.querySelector<HTMLButtonElement>('[data-zoom="in"]')!.click();
    expectZoom(2);

    const svg = container.querySelector('svg')!;
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));
    expectZoom(4);
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: '0', bubbles: true }));
    expectZoom(1);
    map.destroy();

    // Authored geo.focus via mounted createGeoMap and static SSR export (StaticElement path).
    const focusSpec: GeoMapSpec = {
      ...flowSpec,
      geo: {
        features: boundaries,
        projection: 'identity',
        focus: { features: ['A'], padding: 0 },
      },
    };
    const focusedContainer = createContainer(600, 400);
    cleanupContainers.push(focusedContainer);
    const focusedMap = createGeoMap(focusedContainer, focusSpec, { autoResize: false });
    cleanupMaps.push(focusedMap);
    const focusedK = focusedMap.getCamera().k;
    expect(focusedK).toBeGreaterThan(1);

    const expected = compileGeoMap(focusSpec, SIZE).lineMarks.map((mark) =>
      expectedLine(mark, focusedK),
    );
    expect(linePaint(focusedContainer)).toEqual(expected);
    const liveExport = new DOMParser().parseFromString(focusedMap.export('svg'), 'image/svg+xml');
    const ssr = new DOMParser().parseFromString(
      renderStaticSVG(focusSpec, { ...SIZE, precision: null }),
      'image/svg+xml',
    );
    expect(linePaint(liveExport)).toEqual(expected);
    expect(linePaint(ssr)).toEqual(expected);
  });
});
