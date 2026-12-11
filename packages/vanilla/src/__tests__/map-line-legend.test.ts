import type {
  CategoricalLegendLayout,
  ContinuousLegendLayout,
  GeoMapLayout,
  GeoMapLineMark,
  GeoMapLineSizeLegendLayout,
  GeoMapSpec,
  TextStyle,
} from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import usStates from 'us-atlas/states-10m.json';
import { describe, expect, it } from 'vitest';
import { renderMapGraphic, renderMapSVG } from '../map-renderer';
import { createRenderContext } from '../render-context';
import { type StaticElement, serialize, staticFactory } from '../static-dom';

const SIZE = { width: 640, height: 420 };
const VIEWS_SIZE = { width: 960, height: 720 };

const TWO_REGIONS: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: 'west',
      properties: { name: 'West' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-120, 35],
            [-110, 35],
            [-110, 45],
            [-120, 45],
            [-120, 35],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'east',
      properties: { name: 'East' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-85, 35],
            [-75, 35],
            [-75, 45],
            [-85, 45],
            [-85, 35],
          ],
        ],
      },
    },
  ],
};

function baseMapSpec(): GeoMapSpec {
  return {
    type: 'map',
    geo: {
      projection: 'mercator',
      features: TWO_REGIONS,
    },
    data: [],
    encoding: {},
    points: {
      data: [
        { id: 'w', lon: -115, lat: 40 },
        { id: 'e', lon: -80, lat: 40 },
      ],
      key: { field: 'id', type: 'nominal' },
      longitude: { field: 'lon', type: 'quantitative' },
      latitude: { field: 'lat', type: 'quantitative' },
    },
    legend: { show: false },
    watermark: false,
    animation: false,
  };
}

function pointColorMaps(): {
  continuous: ContinuousLegendLayout;
  categorical: CategoricalLegendLayout;
  size: NonNullable<GeoMapLayout['pointSizeLegend']>;
  base: GeoMapLayout;
} {
  const contLayout = compileGeoMap(
    {
      ...baseMapSpec(),
      legend: { show: true },
      points: {
        data: [
          { id: 'w', lon: -115, lat: 40, score: 10 },
          { id: 'e', lon: -80, lat: 40, score: 90 },
        ],
        key: { field: 'id', type: 'nominal' },
        longitude: { field: 'lon', type: 'quantitative' },
        latitude: { field: 'lat', type: 'quantitative' },
        color: { field: 'score', type: 'quantitative', title: 'Point score' },
      },
    },
    SIZE,
  );
  const catLayout = compileGeoMap(
    {
      ...baseMapSpec(),
      legend: { show: true },
      points: {
        data: [
          { id: 'w', lon: -115, lat: 40, group: 'Hub', pop: 100 },
          { id: 'e', lon: -80, lat: 40, group: 'Spoke', pop: 500 },
        ],
        key: { field: 'id', type: 'nominal' },
        longitude: { field: 'lon', type: 'quantitative' },
        latitude: { field: 'lat', type: 'quantitative' },
        color: { field: 'group', type: 'nominal', title: 'Point group' },
        size: { field: 'pop', type: 'quantitative', title: 'Population' },
      },
    },
    SIZE,
  );
  if (
    !contLayout.pointContinuousLegend ||
    !catLayout.pointCategoricalLegend ||
    !catLayout.pointSizeLegend
  ) {
    throw new Error('Expected compiled point legends');
  }
  return {
    continuous: contLayout.pointContinuousLegend,
    categorical: catLayout.pointCategoricalLegend,
    size: catLayout.pointSizeLegend,
    base: compileGeoMap(baseMapSpec(), SIZE),
  };
}

function viewsMapSpec(): GeoMapSpec {
  return {
    type: 'map',
    geo: {
      features: usStates,
      objectKey: 'states',
      projection: 'albersUsa',
      insets: [
        {
          id: 'alaska',
          label: 'Alaska',
          featureIds: ['02'],
          pointIds: ['anchorage'],
          placement: 'bottom-left',
          width: 140,
        },
      ],
    },
    data: [],
    encoding: {},
    points: {
      data: [
        { id: 'anchorage', lon: -149.9003, lat: 61.2181 },
        { id: 'austin', lon: -97.7431, lat: 30.2672 },
      ],
      key: { field: 'id', type: 'nominal' },
      longitude: { field: 'lon', type: 'quantitative' },
      latitude: { field: 'lat', type: 'quantitative' },
    },
    legend: { show: false },
    watermark: false,
    animation: false,
  };
}

const LABEL_STYLE: TextStyle = {
  fontFamily: 'Inter, sans-serif',
  fontSize: 11,
  fontWeight: 400,
  fill: '#222222',
  lineHeight: 1.3,
  fontVariant: 'tabular-nums',
};

const TITLE_STYLE: TextStyle = {
  fontFamily: 'Inter, sans-serif',
  fontSize: 11,
  fontWeight: 600,
  fill: '#555555',
  lineHeight: 1.3,
};

function makeLineSizeLegend(
  overrides: Partial<GeoMapLineSizeLegendLayout> = {},
): GeoMapLineSizeLegendLayout {
  return {
    type: 'line-size',
    position: 'bottom-right',
    bounds: { x: 450, y: 260, width: 110, height: 74 },
    stroke: '#1f77b4',
    labelStyle: LABEL_STYLE,
    title: 'Annual movers',
    titleStyle: TITLE_STYLE,
    titleY: 11,
    samples: [
      { value: 1000, label: '1K', strokeWidth: 1, x1: 0, x2: 24, y: 24, labelX: 32, labelY: 28 },
      { value: 10000, label: '10K', strokeWidth: 4, x1: 0, x2: 24, y: 44, labelX: 32, labelY: 48 },
      { value: 50000, label: '50K', strokeWidth: 7, x1: 0, x2: 24, y: 66, labelX: 32, labelY: 70 },
    ],
    ...overrides,
  };
}

const SAMPLE_LINE_MARK: GeoMapLineMark = {
  type: 'map-line',
  key: 'W|E',
  curve: 'arc',
  arrow: false,
  path: 'M120,200 Q260,160 400,200',
  centerline: 'M120,200 Q260,160 400,200',
  startWidth: 1,
  shape: 'M120 199.5 L400 198 L400 202 L120 200.5 Z',
  x1: 120,
  y1: 200,
  x2: 400,
  y2: 200,
  length: 288,
  stroke: '#1f77b4',
  strokeWidth: 4,
  strokeOpacity: 0.85,
  casing: '#ffffff',
  data: { from: 'west', to: 'east', volume: 10000 },
  aria: { label: 'West to East: 10,000' },
  animationIndex: 0,
};

function sampleWidth(path: Element, x: number): number {
  const points = [...(path.getAttribute('d') ?? '').matchAll(/[ML] ([\d.-]+) ([\d.-]+)/g)];
  const ys = points.filter((point) => Number(point[1]) === x).map((point) => Number(point[2]));
  return Math.max(...ys) - Math.min(...ys);
}

function backdropRects(svg: ParentNode) {
  return [...svg.querySelectorAll('rect')]
    .filter((rect) => (rect.getAttribute('fill') ?? '').startsWith('rgba('))
    .map((rect) => ({
      x: Number(rect.getAttribute('x')),
      y: Number(rect.getAttribute('y')),
      width: Number(rect.getAttribute('width')),
      height: Number(rect.getAttribute('height')),
      rx: Number(rect.getAttribute('rx')),
      fill: rect.getAttribute('fill'),
    }));
}

function makeLineContinuous(
  base: ContinuousLegendLayout,
  overrides: Partial<ContinuousLegendLayout> = {},
): ContinuousLegendLayout {
  return {
    ...base,
    title: 'Flow rate',
    titleY: base.titleY ?? base.bar.y - 6,
    textRows: base.textRows?.map((row) =>
      row.role === 'title' ? { ...row, text: 'Flow rate' } : row,
    ),
    bins: base.bins.map((bin, index) => ({
      ...bin,
      color: ['#fde0dd', '#fa9fb5', '#c51b8a'][index % 3],
    })),
    ticks: base.ticks.map((tick, index) => ({
      ...tick,
      label: index === 0 ? 'Low flow' : index === base.ticks.length - 1 ? 'High flow' : tick.label,
    })),
    ...overrides,
  };
}

function makeLineCategorical(
  base: CategoricalLegendLayout,
  overrides: Partial<CategoricalLegendLayout> = {},
): CategoricalLegendLayout {
  return {
    ...base,
    entries: [
      { label: 'Inbound', color: '#0f766e', shape: 'line' },
      { label: 'Outbound', color: '#c2410c', shape: 'line' },
    ],
    textRows: base.textRows?.map((row) =>
      row.role === 'title' ? { ...row, text: 'Direction' } : row,
    ),
    ...overrides,
  };
}

describe('map flow-line legends', () => {
  it('draws the line width key group, title, tapered samples with exact end widths, and labels in order', () => {
    const base = compileGeoMap(baseMapSpec(), SIZE);
    const lineSizeLegend = makeLineSizeLegend();
    const svg = renderMapSVG({ ...base, lineSizeLegend });

    const group = svg.querySelector('.oc-map-line-size-legend');
    expect(group).not.toBeNull();
    expect(group?.getAttribute('class')).toBe('oc-legend oc-map-line-size-legend');
    expect(group?.getAttribute('data-legend-channel')).toBe('size');
    expect(group?.getAttribute('aria-hidden')).toBe('true');
    // Absolute coordinates (bounds at 450,260), no group transform.
    expect(group?.getAttribute('transform')).toBeNull();
    expect(group?.querySelector('[data-legend-index]')).toBeNull();

    const title = group?.querySelector('.oc-legend-title');
    expect(title?.textContent).toBe('Annual movers');
    expect(title?.getAttribute('x')).toBe('450');
    expect(title?.getAttribute('y')).toBe('271');
    expect(title?.getAttribute('text-anchor')).toBe('start');
    expect((title as SVGElement).style.getPropertyValue('fill')).toBe('#555555');
    expect((title as SVGElement).style.getPropertyValue('font-size')).toBe('11px');
    expect((title as SVGElement).style.getPropertyValue('font-weight')).toBe('600');
    expect((title as SVGElement).style.getPropertyValue('font-family')).toBe('Inter, sans-serif');

    const samples = [...group!.querySelectorAll('.oc-map-line-size-sample')].map((body) => ({
      start: sampleWidth(body, 450),
      end: sampleWidth(body, 474),
      fill: body.getAttribute('fill'),
      stroke: body.getAttribute('stroke'),
      casing: body.previousElementSibling?.getAttribute('stroke'),
      casingWidth: body.previousElementSibling?.getAttribute('stroke-width'),
      casingFollowsBody: body.previousElementSibling?.getAttribute('d') === body.getAttribute('d'),
    }));
    expect(samples).toEqual(
      [
        [0.75, 1],
        [1, 4],
        [1.75, 7],
      ].map(([start, end]) => ({
        start,
        end,
        fill: '#1f77b4',
        stroke: null,
        casing: base.theme.colors.neutral.surface,
        casingWidth: '2',
        casingFollowsBody: true,
      })),
    );

    const labels = [...group!.querySelectorAll('text:not(.oc-legend-title)')].map((text) => ({
      text: text.textContent,
      x: Number(text.getAttribute('x')),
      y: Number(text.getAttribute('y')),
      fill: (text as SVGElement).style.getPropertyValue('fill'),
      fontSize: (text as SVGElement).style.getPropertyValue('font-size'),
      fontWeight: (text as SVGElement).style.getPropertyValue('font-weight'),
      fontVariant: text.getAttribute('font-variant'),
    }));
    expect(labels).toEqual([
      {
        text: '1K',
        x: 482,
        y: 288,
        fill: '#222222',
        fontSize: '11px',
        fontWeight: '400',
        fontVariant: 'tabular-nums',
      },
      {
        text: '10K',
        x: 482,
        y: 308,
        fill: '#222222',
        fontSize: '11px',
        fontWeight: '400',
        fontVariant: 'tabular-nums',
      },
      {
        text: '50K',
        x: 482,
        y: 330,
        fill: '#222222',
        fontSize: '11px',
        fontWeight: '400',
        fontVariant: 'tabular-nums',
      },
    ]);
  });

  it('falls back to labelStyle when titleStyle is omitted on the line width key', () => {
    const base = compileGeoMap(baseMapSpec(), SIZE);
    const svg = renderMapSVG({
      ...base,
      lineSizeLegend: makeLineSizeLegend({ titleStyle: undefined }),
    });
    const title = svg.querySelector('.oc-map-line-size-legend .oc-legend-title') as SVGElement;
    expect(title).not.toBeNull();
    expect(title.style.getPropertyValue('fill')).toBe('#222222');
    expect(title.style.getPropertyValue('font-weight')).toBe('400');
  });

  it('draws line color keys after point color keys in document order with distinct entries', () => {
    const { base, continuous, categorical, size } = pointColorMaps();
    const lineContinuous = makeLineContinuous(continuous);
    const lineCategorical = makeLineCategorical(categorical);

    const layout: GeoMapLayout = {
      ...base,
      pointContinuousLegend: continuous,
      pointCategoricalLegend: categorical,
      pointSizeLegend: size,
      lineContinuousLegend: lineContinuous,
      lineCategoricalLegend: lineCategorical,
      lineSizeLegend: makeLineSizeLegend(),
    };

    // Interactive DOM path: continuous keys stay in .oc-graphic, categorical keys
    // lift together in order; each line color key follows its point counterpart.
    const svg = renderMapSVG(layout);
    const continuousLegends = [...svg.querySelectorAll('.oc-legend--continuous')];
    expect(
      continuousLegends.map((legend) =>
        [...legend.querySelectorAll('text')].map((text) => text.textContent),
      ),
    ).toEqual([
      expect.arrayContaining(['Point score']),
      expect.arrayContaining(['Flow rate', 'Low flow', 'High flow']),
    ]);

    const categoricalLegends = [...svg.querySelectorAll('.oc-legend[role="group"]')];
    expect(
      categoricalLegends.map((legend) =>
        [...legend.querySelectorAll('.oc-legend-entry')].map((entry) => ({
          label: entry.getAttribute('data-legend-label'),
          swatch:
            entry.querySelector('line.oc-legend-swatch-line')?.getAttribute('stroke') ??
            entry.querySelector('circle, rect:not(.oc-legend-hit), path')?.getAttribute('fill'),
        })),
      ),
    ).toEqual([
      [
        { label: 'Hub', swatch: categorical.entries[0].color },
        { label: 'Spoke', swatch: categorical.entries[1].color },
      ],
      [
        { label: 'Inbound', swatch: '#0f766e' },
        { label: 'Outbound', swatch: '#c2410c' },
      ],
    ]);

    // Non-interactive (static) path: no legends are lifted, so the full paint
    // sequence is directly observable: point color keys, line color keys, point size key, line size key.
    const staticSvg = renderMapSVG(layout, {
      animate: false,
      context: createRenderContext({ interactive: false }),
    });
    const orderedKeys = [...staticSvg.querySelectorAll('.oc-legend')].map((legend) => {
      if (legend.classList.contains('oc-map-line-size-legend')) return 'line-size';
      if (legend.classList.contains('oc-legend--size')) return 'point-size';
      if (legend.classList.contains('oc-legend--continuous')) {
        return legend.textContent?.includes('Flow rate') ? 'line-continuous' : 'point-continuous';
      }
      const labels = [...legend.querySelectorAll('.oc-legend-entry')].map((e) =>
        e.getAttribute('data-legend-label'),
      );
      return labels.includes('Inbound') ? 'line-categorical' : 'point-categorical';
    });
    expect(orderedKeys).toEqual([
      'point-continuous',
      'point-categorical',
      'line-continuous',
      'line-categorical',
      'point-size',
      'line-size',
    ]);
  });

  it('draws backdrop rects for top-left line color keys and in-area width keys with overMarks alpha', () => {
    const { base, continuous, categorical } = pointColorMaps();
    const topLeftBounds = { x: 24, y: 36, width: 120, height: 32 };
    const topLeftLineCat = makeLineCategorical(categorical, {
      position: 'top-left',
      bounds: topLeftBounds,
    });
    const topLeftLineCont = makeLineContinuous(continuous, {
      position: 'top-left',
      bounds: { x: 24, y: 84, width: 140, height: 30 },
    });
    const inAreaSizeBounds = {
      x: base.area.x + base.area.width - 120,
      y: base.area.y + base.area.height - 80,
      width: 100,
      height: 60,
    };

    const clearSvg = renderMapSVG({
      ...base,
      lineContinuousLegend: topLeftLineCont,
      lineCategoricalLegend: topLeftLineCat,
      lineSizeLegend: makeLineSizeLegend({
        bounds: inAreaSizeBounds,
        overMarks: false,
      }),
    });
    expect(backdropRects(clearSvg)).toEqual([
      {
        x: topLeftLineCont.bounds.x - 10,
        y: topLeftLineCont.bounds.y - 8,
        width: topLeftLineCont.bounds.width + 20,
        height: topLeftLineCont.bounds.height + 16,
        rx: 4,
        fill: 'rgba(255,255,255,0.5)',
      },
      {
        x: topLeftBounds.x - 10,
        y: topLeftBounds.y - 8,
        width: topLeftBounds.width + 20,
        height: topLeftBounds.height + 16,
        rx: 4,
        fill: 'rgba(255,255,255,0.5)',
      },
      {
        x: inAreaSizeBounds.x - 10,
        y: inAreaSizeBounds.y - 10,
        width: inAreaSizeBounds.width + 20,
        height: inAreaSizeBounds.height + 20,
        rx: 6,
        fill: 'rgba(255,255,255,0.5)',
      },
    ]);

    const overMarksSvg = renderMapSVG({
      ...base,
      lineSizeLegend: makeLineSizeLegend({
        bounds: inAreaSizeBounds,
        overMarks: true,
      }),
    });
    expect(backdropRects(overMarksSvg)).toEqual([
      {
        x: inAreaSizeBounds.x - 10,
        y: inAreaSizeBounds.y - 10,
        width: inAreaSizeBounds.width + 20,
        height: inAreaSizeBounds.height + 20,
        rx: 6,
        fill: 'rgba(255,255,255,0.8)',
      },
    ]);

    // Non-top-left line color keys and an out-of-area width key get no backdrop.
    const gutterSvg = renderMapSVG({
      ...base,
      lineContinuousLegend: makeLineContinuous(continuous, { position: 'top' }),
      lineCategoricalLegend: makeLineCategorical(categorical, { position: 'right' }),
      lineSizeLegend: makeLineSizeLegend({
        position: 'right',
        bounds: { x: base.area.x + base.area.width + 12, y: base.area.y, width: 100, height: 60 },
        overMarks: true,
      }),
    });
    expect(backdropRects(gutterSvg)).toEqual([]);
  });

  it('clips .oc-map-group to the viewport when only a line key occupies the right side gutter', () => {
    const { base, continuous, categorical } = pointColorMaps();
    const gutterBounds = {
      x: base.area.x + base.area.width + 12,
      y: base.area.y + 10,
      width: 100,
      height: 60,
    };

    const baselineSvg = renderMapSVG({
      ...base,
      lineSizeLegend: null,
      lineCategoricalLegend: null,
      lineContinuousLegend: null,
    });
    expect(baselineSvg.querySelector('.oc-map-group')?.getAttribute('clip-path')).toBeNull();

    const cases: Array<[string, Partial<GeoMapLayout>]> = [
      [
        'right lineSizeLegend',
        { lineSizeLegend: makeLineSizeLegend({ position: 'right', bounds: gutterBounds }) },
      ],
      [
        'bottom-right gutter lineSizeLegend',
        { lineSizeLegend: makeLineSizeLegend({ position: 'bottom-right', bounds: gutterBounds }) },
      ],
      [
        'right lineCategoricalLegend',
        {
          lineCategoricalLegend: makeLineCategorical(categorical, {
            position: 'right',
            bounds: gutterBounds,
          }),
        },
      ],
      [
        'right lineContinuousLegend',
        {
          lineContinuousLegend: makeLineContinuous(continuous, {
            position: 'right',
            bounds: gutterBounds,
          }),
        },
      ],
    ];

    for (const [label, patch] of cases) {
      const svg = renderMapSVG({ ...base, ...patch });
      const clipPathAttr = svg.querySelector('.oc-map-group')?.getAttribute('clip-path') ?? '';
      const match = /^url\(#(.+)\)$/.exec(clipPathAttr);
      expect(match, `${label} should clip .oc-map-group`).not.toBeNull();
      const clipRect = svg.querySelector(`defs clipPath[id="${match![1]}"] rect`);
      expect(clipRect?.getAttribute('x')).toBe('0');
      expect(clipRect?.getAttribute('y')).toBe('0');
      expect(Number(clipRect?.getAttribute('width'))).toBe(base.area.width);
      expect(Number(clipRect?.getAttribute('height'))).toBe(base.area.height);
    }
  });

  it('treats a lines-only map as navigable on both single-view and views paths', () => {
    const base = compileGeoMap(baseMapSpec(), SIZE);
    const pointMark = base.pointMarks[0];
    expect(pointMark).toBeDefined();

    const parentOfMapGroup = (layout: GeoMapLayout) => {
      const { svg } = renderMapGraphic(layout, {
        context: createRenderContext({ navigable: true }),
      });
      const group = svg.querySelector('.oc-map-group');
      return group?.parentElement === svg ? 'root' : group?.parentElement?.getAttribute('class');
    };

    const pointsOnly = parentOfMapGroup({
      ...base,
      features: [],
      pointMarks: [pointMark],
      lineMarks: [],
    });
    const linesOnly = parentOfMapGroup({
      ...base,
      features: [],
      pointMarks: [],
      lineMarks: [SAMPLE_LINE_MARK],
    });
    const empty = parentOfMapGroup({
      ...base,
      features: [],
      pointMarks: [],
      lineMarks: [],
    });

    expect(pointsOnly).toBe('root');
    expect(linesOnly).toBe(pointsOnly);
    expect(empty).toBe('oc-graphic');

    // Views path: view.lineMarks alone makes the views navigable.
    const viewsBase = compileGeoMap(viewsMapSpec(), VIEWS_SIZE);
    const parentOfRootView = (layout: GeoMapLayout) => {
      const { svg } = renderMapGraphic(layout, {
        context: createRenderContext({ navigable: true }),
      });
      const rootView = svg.querySelector('[data-geo-view-id="root"]');
      return rootView?.parentElement === svg
        ? 'root'
        : rootView?.parentElement?.getAttribute('class');
    };

    const viewsLinesOnly = parentOfRootView({
      ...viewsBase,
      features: [],
      pointMarks: [],
      lineMarks: [],
      views: viewsBase.views!.map((view, index) => ({
        ...view,
        features: [],
        pointMarks: [],
        lineMarks: index === 0 ? [SAMPLE_LINE_MARK] : [],
      })),
    });
    const viewsEmpty = parentOfRootView({
      ...viewsBase,
      features: [],
      pointMarks: [],
      lineMarks: [],
      views: viewsBase.views!.map((view) => ({
        ...view,
        features: [],
        pointMarks: [],
        lineMarks: [],
      })),
    });

    expect(viewsLinesOnly).toBe('root');
    expect(viewsEmpty).toBe('oc-graphic');
  });

  it('draws line keys outside views and serializes cleanly via static export', () => {
    const { continuous, categorical } = pointColorMaps();
    const viewsBase = compileGeoMap(viewsMapSpec(), VIEWS_SIZE);
    const layout: GeoMapLayout = {
      ...viewsBase,
      lineContinuousLegend: makeLineContinuous(continuous),
      lineCategoricalLegend: makeLineCategorical(categorical),
      lineSizeLegend: makeLineSizeLegend(),
    };

    const { svg } = renderMapGraphic(layout);
    const sizeKey = svg.querySelector('.oc-map-line-size-legend');
    expect(sizeKey).not.toBeNull();
    expect(sizeKey?.closest('[data-geo-view-id]')).toBeNull();

    const staticSvg = renderMapSVG(layout, {
      animate: false,
      context: createRenderContext({ factory: staticFactory, interactive: false }),
    });
    const markup = serialize(staticSvg as unknown as StaticElement, { precision: null });
    expect(markup).not.toMatch(/NaN|Infinity/);
    const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml');
    expect(
      [...parsed.querySelectorAll('.oc-map-line-size-sample')].map((line) =>
        sampleWidth(line, 474),
      ),
    ).toEqual([1, 4, 7]);
    expect(
      [...parsed.querySelectorAll('.oc-legend-entry')].map((entry) =>
        entry.getAttribute('data-legend-label'),
      ),
    ).toEqual(['Inbound', 'Outbound']);
  });

  it('leaves output unchanged when all three line keys are null', () => {
    const base = compileGeoMap(baseMapSpec(), SIZE);
    const renderStatic = (layout: GeoMapLayout) => {
      const svg = renderMapSVG(layout, {
        animate: false,
        context: createRenderContext({ factory: staticFactory, interactive: false }),
      });
      return serialize(svg as unknown as StaticElement, { precision: null });
    };

    expect(
      renderStatic({
        ...base,
        lineSizeLegend: null,
        lineCategoricalLegend: null,
        lineContinuousLegend: null,
      }),
    ).toBe(renderStatic(base));
  });

  describe('invalid and edge inputs', () => {
    it('draws only the title without throwing when samples is empty', () => {
      const base = compileGeoMap(baseMapSpec(), SIZE);
      const svg = renderMapSVG({
        ...base,
        lineSizeLegend: makeLineSizeLegend({ samples: [] }),
      });
      const group = svg.querySelector('.oc-map-line-size-legend');
      expect(group).not.toBeNull();
      expect(group?.querySelector('path')).toBeNull();
      expect(group?.querySelector('.oc-legend-title')?.textContent).toBe('Annual movers');
      expect(group?.querySelectorAll('text')).toHaveLength(1);
    });

    it('draws a sample with strokeWidth 0 without throwing', () => {
      const base = compileGeoMap(baseMapSpec(), SIZE);
      const svg = renderMapSVG({
        ...base,
        lineSizeLegend: makeLineSizeLegend({
          samples: [
            { value: 0, label: '0', strokeWidth: 0, x1: 0, x2: 24, y: 24, labelX: 32, labelY: 28 },
          ],
        }),
      });
      const line = svg.querySelector('.oc-map-line-size-sample');
      expect(line?.getAttribute('d')).toBe('');
      expect(
        svg.querySelector('.oc-map-line-size-legend text:not(.oc-legend-title)')?.textContent,
      ).toBe('0');
    });

    it('omits the title element when title is missing, empty, or lacks titleY', () => {
      const base = compileGeoMap(baseMapSpec(), SIZE);
      for (const patch of [
        { title: undefined, titleY: undefined },
        { title: '', titleY: 11 },
        { title: 'Annual movers', titleY: undefined },
      ]) {
        const svg = renderMapSVG({
          ...base,
          lineSizeLegend: makeLineSizeLegend(patch),
        });
        const group = svg.querySelector('.oc-map-line-size-legend');
        expect(group?.querySelector('.oc-legend-title')).toBeNull();
        expect(
          [...group!.querySelectorAll('.oc-map-line-size-sample')].map((line) =>
            sampleWidth(line, 474),
          ),
        ).toEqual([1, 4, 7]);
      }
    });
  });
});
