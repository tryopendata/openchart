/**
 * Geo maps and races carry one committed appearance: publisher CSS on the host, explicit theme
 * options and dark mode reach layout, paint and export together, change only when an action is
 * accepted, and never reset the reader's camera, playhead, pause or the entities' colors.
 * Publisher values are inline on the host, because happy-dom resolves custom properties only
 * from an element's own declarations.
 */
import type {
  CompileOptions,
  DesignDiagnostic,
  GeoMapSpec,
  RaceSpec,
} from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createGeoMap, type GeoMapInstance } from '../map-mount';
import { createRace } from '../race-mount';

// Three states as delta-encoded TopoJSON polygons, joined by name.
const TOPOLOGY = {
  type: 'Topology',
  objects: {
    states: {
      type: 'GeometryCollection',
      geometries: [
        { type: 'Polygon', id: '06', properties: { name: 'California' }, arcs: [[0]] },
        { type: 'Polygon', id: '48', properties: { name: 'Texas' }, arcs: [[1]] },
        { type: 'Polygon', id: '36', properties: { name: 'New York' }, arcs: [[2]] },
      ],
    },
  },
  arcs: [
    [
      [-122, 37],
      [4, -3],
      [-3, 2],
      [-1, 1],
    ],
    [
      [-100, 31],
      [6, -1],
      [-3, -4],
      [-3, 5],
    ],
    [
      [-74, 41],
      [1, -1],
      [-3, 2],
      [2, -1],
    ],
  ],
};

const MONTHS = ['2020-01-01', '2020-02-01', '2020-03-01'];
const STATES = ['California', 'Texas', 'New York'];

/** A three-state map, playing over three months when `time` is set. */
function mapSpec(time = false): GeoMapSpec {
  return {
    type: 'map',
    animation: false,
    chrome: { title: 'Unemployment by state' },
    geo: { features: TOPOLOGY, idField: 'name', projection: 'mercator' },
    data: STATES.flatMap((state, index) =>
      (time ? MONTHS : MONTHS.slice(0, 1)).map((month, period) => ({
        state,
        month,
        rate: (1 + index) * (1 + period),
      })),
    ),
    encoding: {
      key: { field: 'state', type: 'nominal' },
      color: { field: 'rate', type: 'quantitative' },
      ...(time ? { time: { field: 'month', type: 'temporal' } } : {}),
    },
    ...(time ? { playback: { autoplay: false } } : {}),
  } as GeoMapSpec;
}

const raceSpec: RaceSpec = {
  type: 'race',
  mark: 'bar',
  animation: false,
  data: [
    { key: 'A', year: 2020, value: 100 },
    { key: 'B', year: 2020, value: 40 },
    { key: 'C', year: 2020, value: 20 },
    { key: 'A', year: 2021, value: 80 },
    { key: 'B', year: 2021, value: 130 },
    { key: 'C', year: 2021, value: 20 },
    { key: 'A', year: 2022, value: 60 },
    { key: 'B', year: 2022, value: 200 },
    { key: 'C', year: 2022, value: 20 },
  ],
  encoding: {
    time: { field: 'year', type: 'ordinal' },
    key: { field: 'key', type: 'nominal' },
    value: { field: 'value', type: 'quantitative' },
  },
  race: { top: 3, duration: 2000, swap: 0, autoplay: false },
  chrome: { title: 'Annual standings' },
};

/** A host inside a publisher scope, with the publisher title size set on it. */
function publisherHost(titleSize = '23px') {
  const scope = document.createElement('section');
  const host = createContainer(680, 480);
  host.style.setProperty('--oc-title-size', titleSize);
  scope.append(host);
  document.body.append(scope);
  return { scope, host };
}

/** Collects what a mount reports, by sink. */
function sinks() {
  const warnings: string[] = [];
  const diagnostics: DesignDiagnostic[] = [];
  const options: Pick<CompileOptions, 'onWarn' | 'onDiagnostic'> = {
    onWarn: (message) => warnings.push(message),
    onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
  };
  return { warnings, diagnostics, options };
}

/** The title as painted: its text and font size. */
function title(host: HTMLElement) {
  const element = host.querySelector<SVGElement>('.oc-title')!;
  return [element.textContent?.trim(), element.style.fontSize];
}

/**
 * Where a reader's free camera sits, relative to the map frame. It keeps that place as a
 * restyle resizes the chrome and with it the frame.
 */
function place(map: GeoMapInstance) {
  const { cx, cy, k } = map.getCamera();
  const { width, height } = map.layout.mapSize;
  return { x: cx / width, y: Number((cy / height).toFixed(6)), k };
}

const isDark = (host: HTMLElement) => host.classList.contains('oc-dark');
const barFill = (host: HTMLElement, key: string) =>
  host.querySelector(`g[data-key="${key}"] rect`)?.getAttribute('fill');

/** Set the publisher's numbered series inputs, from slot one. */
function setPalette(host: HTMLElement, colors: readonly string[]) {
  for (const [slot, color] of colors.entries())
    host.style.setProperty(`--oc-series-${slot + 1}`, color);
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

afterEach(() => {
  document.body.replaceChildren();
});

it.each(['geo map', 'race'])('%s reports a bad option once through passive reflows', (family) => {
  const { host } = publisherHost();
  const reported = sinks();
  const options = {
    autoResize: true,
    theme: { chrome: { title: { fontWeight: 'heavy' } } } as never,
    ...reported.options,
  };
  const view =
    family === 'race'
      ? createRace(host, raceSpec, options)
      : createGeoMap(host, mapSpec(), options);
  view.resize();
  view.resize();
  view.refreshTheme();
  expect(reported.diagnostics.map(({ code, path }) => [code, path])).toEqual([
    ['theme.invalid-override', '/options/theme/chrome/title/fontWeight'],
  ]);
  expect(reported.warnings).toEqual([]);
  view.destroy();
});

it.each([
  'geo map',
  'race',
])('%s reports new issues when an accepted object is edited in place', (family) => {
  const { host } = publisherHost();
  const reported = sinks();
  const spec = structuredClone(family === 'race' ? raceSpec : mapSpec());
  const theme = { chrome: { title: { fontWeight: 500 } } };
  const options = { autoResize: false, theme, ...reported.options };
  const view =
    family === 'race'
      ? createRace(host, spec as never, options)
      : createGeoMap(host, spec as never, options);
  expect(reported.diagnostics).toEqual([]);
  theme.chrome.title.fontWeight = -1;
  spec.chrome = { title: 'Changed title' };
  view.update(spec as never);
  view.resize();
  expect(reported.diagnostics.map(({ code, path }) => [code, path])).toEqual([
    ['theme.invalid-override', '/options/theme/chrome/title/fontWeight'],
  ]);
  view.destroy();
});

describe('geo map', () => {
  it('keeps its appearance, camera and silence through a rejected combined update', () => {
    const { host } = publisherHost();
    const reported = sinks();
    const map = createGeoMap(host, mapSpec(), { autoResize: false, ...reported.options });
    map.setCamera({ ...map.getCamera(), k: 2 });
    const camera = place(map);
    const appearance = { darkMode: 'force', theme: { chrome: { title: { fontSize: 35 } } } };

    expect(() => map.update({ ...mapSpec(), locale: 5 } as never, { appearance } as never)).toThrow(
      /\/locale/,
    );
    expect(title(host)).toEqual(['Unemployment by state', '23px']);
    expect(isDark(host)).toBe(false);
    expect(place(map)).toEqual(camera);
    expect(reported.warnings).toEqual([]);
    expect(reported.diagnostics).toEqual([]);

    map.update({ ...mapSpec(), chrome: { title: 'Retried' } }, { appearance } as never);
    expect(title(host)).toEqual(['Retried', '35px']);
    expect(isDark(host)).toBe(true);
    expect(place(map)).toEqual(camera);
    expect(map.layout.theme.isDark).toBe(true);
  });

  it('keeps the explicit options when an update omits or malforms its appearance', () => {
    const { host } = publisherHost();
    const map = createGeoMap(host, mapSpec(), {
      autoResize: false,
      darkMode: 'force',
      theme: { chrome: { title: { fontSize: 31 } } },
    });
    map.update(mapSpec());
    expect([title(host)[1], isDark(host)]).toEqual(['31px', true]);
    map.update(mapSpec(), { appearance: 'dark' } as never);
    expect([title(host)[1], isDark(host)]).toEqual(['31px', true]);
    map.update(mapSpec(), { appearance: {} });
    expect([title(host)[1], isDark(host)]).toEqual(['23px', false]);
    map.setTheme(null as never);
    expect([title(host)[1], isDark(host)]).toEqual(['23px', false]);
  });

  it('reports each unusable publisher value once, after a layout is accepted', () => {
    const { host } = publisherHost('-4px');
    const reported = sinks();
    const map = createGeoMap(host, mapSpec(), { autoResize: false, ...reported.options });
    const issue = {
      code: 'theme.invalid-override',
      path: '/hostTheme/--oc-title-size',
      viewport: { width: 680, height: map.layout.height },
    };
    expect(reported.diagnostics).toEqual([expect.objectContaining(issue)]);

    map.resize();
    map.setTheme({ darkMode: 'force' });
    expect(reported.diagnostics).toHaveLength(1);

    host.style.setProperty('--oc-title-weight', 'heavy');
    expect(() => map.update({ ...mapSpec(), locale: 5 } as never)).toThrow(/\/locale/);
    expect(reported.diagnostics).toHaveLength(1);
    map.update(mapSpec());
    expect(reported.diagnostics.map((diagnostic) => diagnostic.path)).toEqual([
      '/hostTheme/--oc-title-size',
      '/hostTheme/--oc-title-weight',
    ]);
    expect(reported.warnings).toEqual([]);
  });

  it('keeps the playhead and the reader pause through restyles and publisher changes', async () => {
    const { host, scope } = publisherHost();
    const map = createGeoMap(host, mapSpec(true), { autoResize: false });
    const playback = map.playback!;
    playback.play();
    playback.seek(1.5);
    playback.pause();
    map.setCamera({ ...map.getCamera(), k: 3 });
    const camera = place(map);

    map.setTheme({ darkMode: 'force' });
    host.style.setProperty('--oc-title-size', '29px');
    map.refreshTheme();
    expect([title(host)[1], isDark(host)]).toEqual(['29px', true]);
    expect(playback.getState()).toMatchObject({ t: 1.5, playing: false });
    expect(place(map)).toEqual(camera);

    host.style.setProperty('--oc-title-size', '33px');
    scope.dataset.edition = 'evening';
    await expect.poll(() => title(host)[1]).toBe('33px');
    expect(playback.getState()).toMatchObject({ t: 1.5, playing: false });
    expect(place(map)).toEqual(camera);
    expect(map.layout.theme.chrome.title.fontSize).toBe(33);
  });

  it('refuses to export paint only the page could resolve, after the format check', () => {
    const { host } = publisherHost();
    const unresolved = { ...mapSpec(), theme: { colors: { text: 'var(--ink)' } } };
    const map = createGeoMap(host, unresolved, { autoResize: false });
    expect(host.querySelector('svg.oc-map')).not.toBeNull();

    expect(() => map.export('bmp' as never)).toThrow(
      expect.objectContaining({ name: 'ExportRequestError', code: 'UNKNOWN_FORMAT' }),
    );
    expect(() => map.export('svg')).toThrow(/\/theme\/colors\/text \("var\(--ink\)"\)/);
    expect(() => map.export('png')).toThrow(/\/theme\/colors\/text/);

    map.update({ ...mapSpec(), theme: { colors: { text: 'var(--ink, #222)' } } });
    expect(map.export('svg')).toContain('class="oc-title"');
  });

  it('stops following the publisher and leaves the host clean after destroy', async () => {
    const { host, scope } = publisherHost();
    const map = createGeoMap(host, mapSpec(), { autoResize: false });
    map.destroy();
    host.style.setProperty('--oc-title-size', '30px');
    scope.dataset.edition = 'morning';
    await nextFrame();
    await nextFrame();
    expect(host.innerHTML).toBe('');
    expect(() => map.refreshTheme()).not.toThrow();
    expect(host.innerHTML).toBe('');
  });
});

describe('race', () => {
  it('repaints each entity in its slot of the new palette without moving the playhead', async () => {
    const { host, scope } = publisherHost();
    host.style.setProperty('--oc-series-1', '#aa2200');
    host.style.setProperty('--oc-series-2', '#0044aa');
    const race = createRace(host, raceSpec, { autoResize: false });
    race.seek(1.5);
    race.pause();
    const before = ['A', 'B', 'C'].map((key) => barFill(host, key));
    expect(before.slice(0, 2).sort()).toEqual(['#0044aa', '#aa2200']);

    host.style.setProperty('--oc-series-1', '#117733');
    race.refreshTheme();
    const swapped = before.map((fill) => (fill === '#aa2200' ? '#117733' : fill));
    expect(['A', 'B', 'C'].map((key) => barFill(host, key))).toEqual(swapped);
    expect(race.getState()).toMatchObject({ t: 1.5, playing: false });

    host.style.setProperty('--oc-title-size', '31px');
    scope.dataset.edition = 'evening';
    await expect.poll(() => title(host)[1]).toBe('31px');
    expect(['A', 'B', 'C'].map((key) => barFill(host, key))).toEqual(swapped);
    expect(race.getState()).toMatchObject({ t: 1.5, playing: false });
    race.destroy();
  });

  it('keeps each entity in its color when an update with a new appearance adds a leader', () => {
    const { host } = publisherHost();
    const palette = ['#aa2200', '#0044aa', '#117733', '#886600'];
    setPalette(host, palette);
    const race = createRace(host, raceSpec, { autoResize: false });
    const before = ['A', 'B', 'C'].map((key) => barFill(host, key));
    const withLeader = {
      ...raceSpec,
      race: { ...raceSpec.race, top: 4 },
      data: [
        ...raceSpec.data,
        ...[2020, 2021, 2022].map((year) => ({ key: 'Z', year, value: 500 })),
      ],
    };

    race.update(withLeader, { appearance: { theme: { chrome: { title: { fontSize: 27 } } } } });
    expect(title(host)[1]).toBe('27px');
    expect(['A', 'B', 'C'].map((key) => barFill(host, key))).toEqual(before);
    expect(palette.filter((color) => !before.includes(color))).toContain(barFill(host, 'Z'));
    race.destroy();

    // A fresh race of the same data colors by first appearance, so the kept slots differ.
    const fresh = publisherHost().host;
    setPalette(fresh, palette);
    const control = createRace(fresh, withLeader, { autoResize: false });
    expect(['A', 'B', 'C'].map((key) => barFill(fresh, key))).not.toEqual(before);
    control.destroy();
  });

  it('keeps its appearance, playhead and silence through a rejected combined update', () => {
    const { host } = publisherHost();
    const reported = sinks();
    const race = createRace(host, raceSpec, { autoResize: false, ...reported.options });
    race.seek(1.25);
    const appearance = { darkMode: 'force', theme: { chrome: { title: { fontSize: 35 } } } };

    expect(() => race.update({ ...raceSpec, locale: 5 } as never, { appearance } as never)).toThrow(
      /\/locale/,
    );
    expect(title(host)).toEqual(['Annual standings', '23px']);
    expect(host.querySelector('.oc-race-root')!.classList.contains('oc-dark')).toBe(false);
    expect(race.getState()).toMatchObject({ t: 1.25, playing: false });
    expect([reported.warnings, reported.diagnostics]).toEqual([[], []]);

    race.update({ ...raceSpec, chrome: { title: 'Retried' } }, { appearance } as never);
    expect(title(host)).toEqual(['Retried', '35px']);
    expect(host.querySelector('.oc-race-root')!.classList.contains('oc-dark')).toBe(true);
    expect(race.getState()).toMatchObject({ t: 1.25, playing: false });
    race.destroy();
  });

  it('reports an invalid option or publisher leaf once, from the layout that used it', () => {
    const { host } = publisherHost('-4px');
    const theme = { chrome: { title: { fontWeight: 'heavy' } } } as never;
    const structured = sinks();
    const race = createRace(host, raceSpec, {
      autoResize: false,
      theme,
      onDiagnostic: structured.options.onDiagnostic,
    });
    expect(
      structured.diagnostics.map(({ code, path, viewport }) => [code, path, viewport]),
    ).toEqual([
      [
        'theme.invalid-override',
        '/options/theme/chrome/title/fontWeight',
        { width: 640, height: 476 },
      ],
      ['theme.invalid-override', '/hostTheme/--oc-title-size', { width: 640, height: 476 }],
    ]);
    race.destroy();

    const plain = sinks();
    createRace(createContainer(680, 480), raceSpec, {
      autoResize: false,
      theme,
      onWarn: plain.options.onWarn,
    });
    expect(plain.warnings).toEqual([
      'Ignored theme override at /options/theme/chrome/title/fontWeight: chrome.title.fontWeight must be a finite number from 1 to 1000. Use a font weight such as 400 or 600.',
    ]);
  });

  it('sets the table and the SVG title in the publisher font', () => {
    const { host } = publisherHost();
    host.style.setProperty('--oc-font-family', 'Georgia, serif');
    const race = createRace(host, { ...raceSpec, mark: 'table' }, { autoResize: false });
    const root = () => host.querySelector<HTMLElement>('.oc-race-root')!;
    const svg = () => host.querySelector<SVGSVGElement>('svg.oc-race')!;
    expect(root().style.getPropertyValue('--_oc-font-family')).toBe('Georgia, serif');
    expect(svg().style.fontFamily).toBe('Georgia, serif');
    expect(host.querySelector('.oc-race-table')).not.toBeNull();

    host.style.setProperty('--oc-font-family', 'Charter, serif');
    race.refreshTheme();
    expect(root().style.getPropertyValue('--_oc-font-family')).toBe('Charter, serif');
    expect(svg().style.fontFamily).toBe('Charter, serif');
    expect(host.style.getPropertyValue('--oc-font-family')).toBe('Charter, serif');
    race.destroy();
  });

  it('refuses to export paint only the page could resolve, after the format check', async () => {
    const { host } = publisherHost();
    const race = createRace(
      host,
      { ...raceSpec, theme: { colors: { text: 'var(--ink)' } } },
      { autoResize: false },
    );
    await expect(race.export('png' as never)).rejects.toThrow(/supports "gif" only/);
    await expect(race.export('gif')).rejects.toThrow(/\/theme\/colors\/text \("var\(--ink\)"\)/);
    race.destroy();
  });
});
