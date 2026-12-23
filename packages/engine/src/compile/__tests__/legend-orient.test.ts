/**
 * `legend.orient` compiles to exactly what the same `legend.position` compiles to, wherever a
 * chart or typed family accepts a legend placement, at wide and compact widths.
 */
import { describe, expect, it } from 'vitest';
import { MINI_TOPO } from '../../geo/__tests__/compile-geo-map.test-support';
import {
  compile,
  compileChart,
  compileChartPlayback,
  compileGeoMap,
  compileSankey,
  compileTileMap,
  validateSpec,
} from '../../index';
import { basicSpec as flow } from '../../sankey/__tests__/sankey.test-support';

type Spec = Record<string, unknown>;
/** Builds a spec whose placements are written by `at`, so both spellings share the rest. */
type Build = (at: (placement: string) => Spec) => Spec;

const rows = ['2020', '2021', '2022'].flatMap((year, i) =>
  ['North', 'South', 'East'].map((region, j) => ({
    year,
    region,
    value: 4 + i * 3 + j * 5,
    size: 1 + i + j,
    panel: i % 2 ? 'Odd' : 'Even',
  })),
);
const x = { field: 'year', type: 'ordinal' };
const y = { field: 'value', type: 'quantitative' };
const color = { field: 'region', type: 'nominal' };
const ramp = { field: 'value', type: 'quantitative' };
const points = { mark: 'point', data: rows, encoding: { x, y, color } };

const position = (placement: string) => ({ position: placement });
const orient = (placement: string) => ({ orient: placement });
const both = (placement: string) => ({ position: placement, orient: placement });

/** Each compile makes new accessor functions, so compare them by source. */
function comparable(value: unknown): unknown {
  if (typeof value === 'function') return value.toString();
  if (Array.isArray(value)) return value.map(comparable);
  if (value === null || typeof value !== 'object') return value;
  if (Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, comparable(item)]));
}

/** Compile each spelling and return the layout they agree on. */
function agreed(build: Build, width: number, compiler: (spec: Spec, width: number) => unknown) {
  const canonical = compiler(build(position), width);
  for (const spelling of [orient, both]) {
    const spec = build(spelling);
    const before = structuredClone(spec);
    expect(validateSpec(spec).errors).toEqual([]);
    expect(comparable(compiler(spec, width))).toEqual(comparable(canonical));
    expect(spec).toEqual(before);
  }
  return canonical;
}

const chart = (spec: Spec, width: number) => compileChart(spec, { width, height: 420 });
const positions = (layout: unknown) =>
  (layout as ReturnType<typeof compileChart>).legends.map((legend) => legend.position);

const WIDTHS = [330, 360, 680];

describe('a chart legend placed by orient', () => {
  it.each(['top', 'right', 'bottom'])('matches position %s on the figure', (placement) => {
    for (const width of WIDTHS) {
      const layout = agreed((at) => ({ ...points, legend: at(placement) }), width, chart);
      expect(positions(layout)).toEqual([placement]);
    }
  });

  it.each(['top', 'right', 'bottom'])('matches position %s on the color channel', (placement) => {
    for (const width of WIDTHS) {
      const layout = agreed(
        (at) => ({
          ...points,
          encoding: { ...points.encoding, color: { ...color, legend: at(placement) } },
        }),
        width,
        chart,
      );
      expect(positions(layout)).toEqual([placement]);
    }
  });

  it.each(['top', 'bottom'])('matches position %s for a gradient key', (placement) => {
    for (const width of WIDTHS) {
      const layout = agreed(
        (at) => ({
          ...points,
          encoding: { ...points.encoding, color: ramp },
          legend: at(placement),
        }),
        width,
        chart,
      );
      expect(positions(layout)).toEqual([placement]);
    }
  });

  it('matches position right on the size channel', () => {
    for (const width of WIDTHS) {
      const layout = agreed(
        (at) => ({
          ...points,
          encoding: {
            x,
            y,
            size: { field: 'size', type: 'quantitative', legend: { ...at('right'), show: true } },
          },
        }),
        width,
        chart,
      );
      expect(positions(layout)).toEqual(['right']);
    }
  });

  it('keeps the other legend settings', () => {
    const layout = agreed(
      (at) => ({
        ...points,
        legend: { ...at('bottom'), symbolLimit: 1, offset: { dx: 6, dy: 2 } },
      }),
      680,
      chart,
    ) as ReturnType<typeof compileChart>;
    const { legend } = layout;
    expect('entries' in legend && legend.entries.map((entry) => entry.label)).toEqual([
      'North',
      '+2 more',
    ]);
    expect(legend.bounds.x).toBeCloseTo(layout.area.x + 6);
  });

  it('matches in facets', () => {
    for (const width of WIDTHS)
      agreed(
        (at) => ({
          ...points,
          encoding: { ...points.encoding, facet: { field: 'panel', type: 'nominal' } },
          legend: at('right'),
        }),
        width,
        chart,
      );
  });

  it('matches in playback', () => {
    const timed: Build = (at) => ({
      mark: 'point',
      data: rows,
      encoding: {
        x: { field: 'size', type: 'quantitative' },
        y,
        color,
        key: { field: 'region' },
        time: { field: 'year', type: 'ordinal' },
      },
      legend: at('bottom'),
    });
    for (const width of WIDTHS) {
      agreed(timed, width, chart);
      const base = agreed(
        timed,
        width,
        (spec) => compileChartPlayback(spec as never, { width, height: 420 }).base,
      );
      expect(positions(base)).toEqual(['bottom']);
    }
  });

  it('is gone from the normalized spec', () => {
    const { spec } = compile({ ...points, legend: { orient: 'bottom' } });
    expect((spec as { legend?: unknown }).legend).toEqual({ position: 'bottom' });
  });
});

describe('breakpoint overrides', () => {
  const override = (base: Spec, compact: Spec) => ({
    ...points,
    legend: base,
    overrides: { compact: { legend: compact } },
  });

  it.each([
    ['orient over position', { position: 'top' }, { orient: 'right' }],
    ['position over orient', { orient: 'top' }, { position: 'right' }],
    ['orient over orient', { orient: 'top' }, { orient: 'right' }],
  ])('lets %s win at its width only', (_name, base, compact) => {
    const spec = override(base, compact);
    const canonical = override({ position: 'top' }, { position: 'right' });
    expect(validateSpec(spec).errors).toEqual([]);
    expect(positions(chart(spec, 330))).toEqual(['right']);
    expect(chart(spec, 330)).toEqual(chart(canonical, 330));
    expect(chart(spec, 680)).toEqual(chart(canonical, 680));
  });
});

describe('hidden legends', () => {
  it.each([
    ['the figure', { ...points, legend: { show: false, orient: 'right' } }],
    [
      'the color channel',
      {
        ...points,
        encoding: { ...points.encoding, color: { ...color, legend: null } },
        legend: { orient: 'right' },
      },
    ],
    [
      'the figure under a compact orient',
      {
        ...points,
        legend: { show: false },
        overrides: { compact: { legend: { orient: 'right' } } },
      },
    ],
  ])('stay hidden by %s', (_name, spec) => {
    const plain = { ...points, legend: { show: false } };
    for (const width of WIDTHS) {
      const layout = chart(spec, width);
      expect(layout.legends).toEqual([]);
      expect(layout.area).toEqual(chart(plain, width).area);
    }
  });
});

describe('a layered legend placed by orient', () => {
  const layers: Record<string, Build> = {
    'the figure': (at) => ({
      data: rows,
      encoding: { x, y, color },
      legend: at('bottom'),
      layer: [{ mark: 'point' }, { layer: [{ mark: 'line' }] }],
    }),
    'one layer': (at) => ({
      data: rows,
      encoding: { x, y },
      layer: [{ mark: 'line', encoding: { color }, legend: at('bottom') }],
    }),
    'a nested leaf': (at) => ({
      data: rows,
      encoding: { x, y, color },
      layer: [{ layer: [{ mark: 'point', legend: at('bottom') }, { mark: 'point' }] }],
    }),
    'an inherited color channel': (at) => ({
      data: rows,
      layer: [
        {
          encoding: { x, y, color: { ...color, legend: at('bottom') } },
          layer: [{ mark: 'point' }, { mark: 'point' }],
        },
      ],
    }),
    'a layer override': (at) => ({
      data: rows,
      encoding: { x, y, color },
      legend: { position: 'top' },
      layer: [
        {
          mark: 'point',
          overrides: {
            compact: { legend: at('bottom') },
            medium: { legend: at('bottom') },
            full: { legend: at('bottom') },
          },
        },
      ],
    }),
  };
  it.each(Object.entries(layers))('matches position on %s', (_name, build) => {
    for (const width of WIDTHS) expect(positions(agreed(build, width, chart))).toEqual(['bottom']);
  });
});

it('lets a figure orient replace a layer position, as a figure position does', () => {
  const build: Build = (at) => ({
    data: rows,
    encoding: { x, y, color },
    legend: at('bottom'),
    layer: [{ mark: 'point', legend: { position: 'top' } }],
  });
  for (const width of WIDTHS) expect(positions(agreed(build, width, chart))).toEqual(['bottom']);
});

it('writes a layered orient as position in the normalized spec', () => {
  const layered = (at: (placement: string) => Spec) => ({
    data: rows,
    encoding: { x, y },
    layer: [
      {
        mark: 'point',
        encoding: { color: { ...color, legend: at('bottom') } },
        legend: at('bottom'),
        overrides: { compact: { legend: at('bottom') } },
      },
    ],
  });
  const figure = (at: (placement: string) => Spec) => ({
    data: rows,
    encoding: { x, y, color },
    legend: at('bottom'),
    layer: [{ mark: 'point' }],
  });
  const inherited = (at: (placement: string) => Spec) => ({
    data: rows,
    encoding: { x, y, color: { ...color, legend: at('bottom') } },
    layer: [{ mark: 'point' }],
  });
  for (const build of [layered, figure, inherited]) {
    const { spec } = compile(build(orient));
    expect(spec).toEqual(compile(build(position)).spec);
    expect(JSON.stringify(spec)).not.toContain('"orient"');
  }
});

describe('typed families', () => {
  const size = (width: number) => ({ width, height: 400 });

  it.each(['top', 'right', 'bottom'])('place a map legend at the same %s', (placement) => {
    for (const width of [330, 1024]) {
      const layout = agreed(
        (at) => ({
          type: 'map',
          geo: { features: MINI_TOPO, projection: 'mercator' },
          data: [
            { fips: '06', value: 0 },
            { fips: '48', value: 20 },
          ],
          encoding: { key: { field: 'fips', type: 'nominal' }, color: ramp },
          legend: at(placement),
        }),
        width,
        (spec) => compileGeoMap(spec, size(width)),
      ) as ReturnType<typeof compileGeoMap>;
      if (width === 1024) expect(layout.continuousLegend?.position).toBe(placement);
    }
  });

  it('names orient when a side map legend does not fit', () => {
    const placed = (legend: Spec) => {
      const paths: string[] = [];
      compileGeoMap(
        {
          type: 'map',
          geo: { features: MINI_TOPO, projection: 'mercator' },
          data: [{ fips: '06', value: 0 }],
          encoding: { key: { field: 'fips', type: 'nominal' }, color: ramp },
          legend,
        },
        {
          width: 240,
          height: 400,
          onDiagnostic: ({ code, path }) => {
            if (code === 'MAP_SIDE_LEGEND_FALLBACK') paths.push(path);
          },
        },
      );
      return paths;
    };
    expect(placed({ orient: 'right' })).toEqual(['/legend/orient']);
    expect(placed({ position: 'right' })).toEqual(['/legend/position']);
  });

  it('accept the one place a sankey or tile map draws its legend', () => {
    for (const width of [330, 680]) {
      agreed(
        (at) => ({
          ...flow,
          encoding: { ...flow.encoding, color: { field: 'from', type: 'nominal' } },
          legend: at('top'),
        }),
        width,
        (spec) => compileSankey(spec, size(width)),
      );
      agreed(
        (at) => ({ type: 'tilemap', data: { CA: 5, TX: 4, NY: 3 }, legend: at('bottom') }),
        width,
        (spec) => compileTileMap(spec, size(width)),
      );
    }
  });
});
