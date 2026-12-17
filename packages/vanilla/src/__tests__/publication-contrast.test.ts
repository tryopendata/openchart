/** Contrast at the live, detached and static publication boundaries. */
import { contrastRatio, type GeoMapSpec, type TableSpec } from '@opendata-ai/openchart-core';
import { afterEach, expect, it } from 'vitest';
import countries from 'world-atlas/countries-110m.json';
import { createContainer } from '../__test-fixtures__/dom';
import { createGeoMap } from '../map-mount';
import { renderStaticSVG } from '../static';
import { createTable } from '../table-mount';

const regions: GeoMapSpec = {
  type: 'map',
  animation: false,
  geo: {
    projection: 'identity',
    features: {
      type: 'Topology',
      objects: {
        regions: {
          type: 'GeometryCollection',
          geometries: [
            { type: 'Polygon', id: 'a', properties: { name: 'North' }, arcs: [[0, 1]] },
            { type: 'Polygon', id: 'b', properties: { name: 'Central' }, arcs: [[2, 3, 4, -1]] },
            { type: 'Polygon', id: 'c', properties: { name: 'South' }, arcs: [[-4, 5]] },
          ],
        },
      },
      arcs: [
        [
          [0, 1],
          [1, 1],
        ],
        [
          [1, 1],
          [1, 0],
          [0, 0],
          [0, 1],
        ],
        [
          [0, 1],
          [0, 2],
        ],
        [
          [0, 2],
          [1, 2],
        ],
        [
          [1, 2],
          [1, 1],
        ],
        [
          [0, 2],
          [0, 3],
          [1, 3],
          [1, 2],
        ],
      ],
    },
  },
  data: [
    { id: 'a', rate: 0 },
    { id: 'b', rate: 10 },
  ],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'rate', type: 'quantitative', scale: { range: ['#e2eff5', '#08456e'] } },
  },
};
const table: TableSpec = {
  type: 'table',
  animation: false,
  search: true,
  columns: [
    { key: 'name', label: 'City', sortable: true },
    { key: 'rate', label: 'Rate' },
  ],
  data: [{ name: 'Oslo', rate: 0 }],
};
const modes = [
  ['off', '#ffffff', '#71717a'],
  ['force', '#09090b', '#a1a1aa'],
] as const;

afterEach(() => document.body.replaceChildren());

function parse(svg: string) {
  return new DOMParser().parseFromString(svg, 'image/svg+xml');
}

function over(ink: string, surface: string, alpha: number) {
  const channel = (color: string, index: number) =>
    Number.parseInt(color.slice(index, index + 2), 16);
  const rgb = [1, 3, 5].map((i) =>
    Math.round(channel(ink, i) * alpha + channel(surface, i) * (1 - alpha)),
  );
  return `rgb(${rgb.join(',')})`;
}

function checkMap(root: ParentNode, surface: string) {
  const features = [...root.querySelectorAll('.oc-map-feature')];
  expect(features.map((f) => f.getAttribute('aria-label'))).toEqual([
    'North: 0',
    'Central: 10',
    'South: no data',
  ]);
  const pattern = root.querySelector('pattern')!;
  const hatch = pattern.querySelector('path')!;
  const base = pattern.querySelector('rect')!.getAttribute('fill')!;
  const stripe = over(
    hatch.getAttribute('stroke')!,
    base,
    Number(hatch.getAttribute('stroke-opacity')),
  );
  expect(contrastRatio(stripe, base)).toBeGreaterThanOrEqual(3);
  const fills = features.map((f) => f.getAttribute('fill'));
  expect(fills).toEqual(['#e2eff5', '#08456e', `url(#${pattern.id})`]);
  expect(root.querySelector('.oc-legend-nodata')!.getAttribute('fill')).toBe(fills[2]);
  for (const role of ['interior', 'outline']) {
    const border = root.querySelector(`.oc-map-border-${role}`)!;
    const path = border.querySelector('path')!;
    expect(path.getAttribute('d')).toMatch(/^M/);
    const width = role === 'interior' ? 0.6 : 1.1;
    expect(
      [...border.querySelectorAll('use')].map((line) => [
        line.getAttribute('href'),
        Number(line.getAttribute('stroke-width')),
      ]),
    ).toEqual([
      [`#${path.id}`, width + 1],
      [`#${path.id}`, width],
    ]);
    const inks = [...border.querySelectorAll('[stroke]')].map((p) => p.getAttribute('stroke')!);
    for (const fill of ['#e2eff5', '#08456e', base, surface]) {
      expect(
        Math.max(...inks.map((ink) => contrastRatio(ink, fill))),
        `${role} on ${fill}`,
      ).toBeGreaterThanOrEqual(3);
    }
  }
}

it.each(
  modes,
)('separates adjacent bins, zero and missing regions in %s mode', async (darkMode, surface) => {
  const host = createContainer(330, 360);
  host.style.backgroundColor = surface;
  const options = {
    width: 330,
    height: 360,
    darkMode,
    theme: { colors: { background: 'transparent' } },
  };
  const map = createGeoMap(host, regions, { ...options, autoResize: false });
  try {
    checkMap(host, surface);
    checkMap(parse((await map.export('svg')) as string), surface);
    checkMap(parse(renderStaticSVG(regions, options)), surface);
  } finally {
    map.destroy();
  }
});

const world: GeoMapSpec = {
  ...regions,
  geo: { features: countries, projection: 'equalEarth' },
  data: [
    { id: '372', rate: 0 },
    { id: '246', rate: 10 },
  ],
};

function boundaryPaint(root: ParentNode) {
  return [...root.querySelectorAll('.oc-map-borders [stroke]')].map((line) => ({
    color: line.getAttribute('stroke'),
    width: Number(line.getAttribute('stroke-width')),
  }));
}

it.each(modes)('leaves room for small projected fills in %s mode', async (darkMode) => {
  // The legend and chrome can leave a small projection even on a wide desktop.
  const options = { width: 1000, height: 300, darkMode };
  const host = createContainer(options.width, options.height);
  const map = createGeoMap(host, world, { ...options, autoResize: false });
  try {
    const ink = darkMode === 'off' ? '#3f3f46' : '#d0d6e0';
    const paint = boundaryPaint(host);
    expect(paint.map((line) => line.color)).toEqual([ink, ink]);
    expect(paint[0].width).toBeGreaterThan(0);
    expect(paint[0].width).toBeLessThan(paint[1].width);
    expect(paint[1].width).toBeLessThan(0.4);
    expect(boundaryPaint(parse((await map.export('svg')) as string))).toEqual(paint);
    expect(boundaryPaint(parse(renderStaticSVG(world, options)))).toEqual(paint);
  } finally {
    map.destroy();
  }
});

it('restores the casing gradually as the same geography gets more room', () => {
  const widths = (height: number) => {
    const root = parse(renderStaticSVG(world, { width: 2000, height }));
    return boundaryPaint(root).map((line) => line.width);
  };
  const [innerBand, inner, outerBand, outer] = widths(600);
  expect(inner).toBeGreaterThan(0.3);
  expect(inner).toBeLessThan(0.6);
  expect(outer).toBeGreaterThan(inner);
  expect(outer).toBeLessThan(1.1);
  expect(innerBand - inner).toBeGreaterThan(0);
  expect(innerBand - inner).toBeLessThan(1);
  expect(outerBand - outer).toBeCloseTo(innerBand - inner);
  expect(widths(1200)).toEqual([1.6, 0.6, 2.1, 1.1]);
});

it('preserves each authored border independently on a dense map', async () => {
  const host = createContainer(320, 400);
  host.style.setProperty('--oc-map-outline-border', '#abcdef');
  const map = createGeoMap(host, world, { autoResize: false });
  try {
    const initial = boundaryPaint(host);
    const [interior, outline] = initial;
    expect(outline).toEqual({ color: '#abcdef', width: 1.1 });
    expect(interior.width).toBeLessThan(0.3);
    expect(boundaryPaint(parse((await map.export('svg')) as string))).toEqual(initial);
    host.style.removeProperty('--oc-map-outline-border');
    map.setTheme({ theme: { colors: { mapInteriorBorder: '#123456' } } });
    const paint = boundaryPaint(host);
    expect(paint[0]).toEqual({ color: '#123456', width: 0.6 });
    expect(paint[1].width).toBeLessThan(0.4);
    expect(boundaryPaint(parse((await map.export('svg')) as string))).toEqual(paint);
  } finally {
    map.destroy();
  }
});

it('keeps authored map borders and hatch while restyling a focused map', async () => {
  const host = createContainer(680, 420);
  const map = createGeoMap(host, regions, { autoResize: false });
  try {
    host.querySelector<SVGElement>('[data-feature-id="b"]')!.focus();
    const camera = map.getCamera();
    map.setTheme({
      darkMode: 'force',
      theme: {
        colors: {
          mapInteriorBorder: '#123456',
          mapOutlineBorder: '#abcdef',
          mapNoDataHatch: '#fedcba',
        },
      },
    });
    expect(document.activeElement?.getAttribute('data-feature-id')).toBe('b');
    expect(map.getCamera()).toEqual(camera);
    for (const root of [host, parse((await map.export('svg')) as string)]) {
      expect(
        [...root.querySelectorAll('.oc-map-borders [stroke]')].map((p) => p.getAttribute('stroke')),
      ).toEqual(['#123456', '#abcdef']);
      expect(root.querySelector('pattern path')!.getAttribute('stroke')).toBe('#fedcba');
    }
  } finally {
    map.destroy();
  }
});

it.each(
  modes,
)('keeps the live header ink in detached and static %s tables', async (darkMode, surface, ink) => {
  const host = createContainer(680, 420);
  host.style.backgroundColor = surface;
  const options = { width: 680, darkMode };
  const instance = createTable(host, table, { ...options, autoResize: false });
  try {
    expect([...host.querySelectorAll('th')].map((th) => th.textContent)).toEqual(['City', 'Rate']);
    expect(contrastRatio(ink, surface)).toBeGreaterThanOrEqual(4.5);
    for (const svg of [
      await instance.export('svg', { embedFonts: false }),
      renderStaticSVG(table, options),
    ]) {
      expect(
        [...parse(svg).querySelectorAll('.oc-table-header text')].map((t) => [
          t.textContent,
          t.getAttribute('fill'),
        ]),
      ).toEqual([
        ['CITY', ink],
        ['RATE', ink],
      ]);
    }
    instance.setTheme({ theme: { colors: { axis: '#8b4364' } } });
    const exported = parse(await instance.export('svg', { embedFonts: false }));
    expect(
      [...exported.querySelectorAll('.oc-table-header text')].map((t) => t.getAttribute('fill')),
    ).toEqual(['#8b4364', '#8b4364']);
  } finally {
    instance.destroy();
  }
});

it('keeps the quiet mesh when regions are only a basemap', () => {
  const basemap: GeoMapSpec = {
    type: 'map',
    geo: regions.geo,
    data: [],
    encoding: {},
    points: {
      data: [{ lat: 1, lon: 0.5 }],
      latitude: { field: 'lat', type: 'quantitative' },
      longitude: { field: 'lon', type: 'quantitative' },
    },
  };
  const root = parse(renderStaticSVG(basemap, { width: 330, height: 360 }));
  expect(
    [...root.querySelectorAll('.oc-map-borders [stroke]')].map((p) => p.getAttribute('stroke')),
  ).toEqual(['rgba(0,0,0,0.14)', 'rgba(0,0,0,0.40)']);
});

it('keeps the default hatch legible over a dark authored missing fill on a light map', () => {
  const options = { width: 330, height: 360, theme: { colors: { mapNoDataFill: '#162940' } } };
  const root = parse(renderStaticSVG(regions, options));
  const base = root.querySelector('pattern rect')!.getAttribute('fill')!;
  const hatch = root.querySelector('pattern path')!;
  expect(base).toBe('#162940');
  expect(
    contrastRatio(
      over(hatch.getAttribute('stroke')!, base, Number(hatch.getAttribute('stroke-opacity'))),
      base,
    ),
  ).toBeGreaterThanOrEqual(3);
});

it('uses the publisher border colors in map geometry, live paint and the export', async () => {
  const host = createContainer(680, 420);
  host.style.setProperty('--oc-map-interior-border', '#123456');
  host.style.setProperty('--oc-map-outline-border', '#abcdef');
  const map = createGeoMap(host, regions, { autoResize: false });
  try {
    const { borders, features } = map.layout;
    const expected = ['#123456', '#abcdef'];
    expect([borders.interiorStroke, borders.outlineStroke]).toEqual(expected);
    for (const root of [host, parse((await map.export('svg')) as string)]) {
      expect(
        [...root.querySelectorAll('.oc-map-borders [stroke]')].map((p) => p.getAttribute('stroke')),
      ).toEqual(expected);
      expect(root.querySelector('pattern path')!.getAttribute('stroke')).toBe(
        features.find((f) => f.pattern)!.pattern!.line,
      );
    }
  } finally {
    map.destroy();
  }
});

it('gives gridline defaults from the publisher and overrides the same table borders', () => {
  const host = createContainer(680, 420);
  host.style.setProperty('--oc-gridline', '#122334');
  const mount = createTable(host, table, { autoResize: false });
  const borders = () => {
    const wrapper = host.querySelector<HTMLElement>('.oc-table-wrapper')!;
    return ['--_oc-border', '--_oc-table-control-border'].map((key) =>
      wrapper.style.getPropertyValue(key),
    );
  };
  try {
    expect(borders()).toEqual(['#122334', '#122334']);
    mount.setTheme({ theme: { colors: { gridline: '#453627' } } });
    expect(borders()).toEqual(['#453627', '#453627']);
    mount.setTheme({});
    expect(borders()).toEqual(['#122334', '#122334']);
  } finally {
    mount.destroy();
  }
});
