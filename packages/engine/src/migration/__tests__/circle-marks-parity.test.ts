/** Compiled layouts, and playback frames, before and after `migrateCircleMarks`. */
import { dotChart } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileChartPlayback, migrateCircleMarks } from '../../index';

type Fields = Record<string, unknown>;

const wins = [
  { team: 'Blue', wins: 8, season: 'Home', league: 'East', year: 2020 },
  { team: 'Gold', wins: -5, season: 'Home', league: 'East', year: 2020 },
  { team: 'Rose', wins: 3, season: 'Home', league: 'West', year: 2020 },
  { team: 'Blue', wins: 2, season: 'Away', league: 'East', year: 2021 },
  { team: 'Gold', wins: 6, season: 'Away', league: 'East', year: 2021 },
  { team: 'Rose', wins: 9, season: 'Away', league: 'West', year: 2021 },
];
const home = wins.slice(0, 3);
const x = { field: 'wins', type: 'quantitative' };
const y = { field: 'team', type: 'nominal' };
const byTeam = { field: 'team', type: 'nominal' };
const bySeason = { field: 'season', type: 'nominal' };
const chrome = { title: 'Wins', source: 'Source: League office' };

const single = { mark: 'circle', data: home, encoding: { x, y } };
const colored = { ...single, encoding: { x, y, color: byTeam } };
const pairs = { ...single, data: wins, encoding: { x, y, color: bySeason } };

const with_ = (spec: Fields, encoding: Fields, rest: Fields = {}) => ({
  ...spec,
  ...rest,
  encoding: { ...(spec.encoding as Fields), ...encoding },
});
const onX = (axis: unknown) => ({ x: { ...x, axis } });

const charts: Record<string, Fields> = {
  'stems from zero': single,
  'stems with a title, a source and an object mark': {
    ...single,
    mark: { type: 'circle', opacity: 0.8 },
    chrome,
  },
  'pairs connected by series': pairs,
  'a legend that repeats the categories': colored,
  'color by value': with_(single, { color: { field: 'wins', type: 'quantitative' } }),
  'dotChart() output': dotChart(home, 'wins', 'team', { color: 'team' }) as unknown as Fields,
  'an authored axis title': with_(single, onX({ title: 'Games won', format: '.1f' })),
  'an authored axis line': with_(colored, onX({ domain: true })),
  'a hidden axis line': with_(single, onX({ domain: false, grid: true })),
  'a hidden axis': with_(single, onX(false)),
  'an axis hidden with null': with_(single, onX(null)),
  'an authored legend': with_(colored, {}, { legend: { position: 'bottom' } }),
  'a hidden legend': with_(colored, {}, { legend: { show: false } }),
  'an authored color legend': with_(single, {
    color: { ...byTeam, legend: { position: 'right' } },
  }),
  'a hidden color legend': with_(single, { color: { ...byTeam, legend: null } }),
  'row facets': with_(pairs, { row: { field: 'league', type: 'nominal' } }),
  'wrapped facets with repeated colors': with_(
    colored,
    { facet: { field: 'league', type: 'nominal' } },
    { data: wins.slice(0, 3) },
  ),
  'column facets with independent scales': with_(
    colored,
    { column: { field: 'league', type: 'nominal' } },
    { resolve: { scale: { x: 'independent', y: 'independent' } } },
  ),
  'a breakpoint that adds an axis title': {
    ...single,
    overrides: { compact: { encoding: { x: { axis: { title: 'Won' } } } } },
  },
  'breakpoints that restore a hidden axis': {
    ...with_(single, onX(false)),
    overrides: {
      compact: { encoding: { x: { axis: { title: 'Won' } } } },
      medium: { encoding: { x: { axis: { domain: true } } } },
    },
  },
  'a breakpoint that hides the axis': {
    ...colored,
    overrides: { compact: { encoding: { x: { axis: false } }, legend: { show: false } } },
  },
  'a breakpoint that colors by category': {
    ...pairs,
    overrides: { medium: { encoding: { color: { field: 'team' } } } },
  },
  'a breakpoint that stops coloring by category': {
    ...with_(colored, {}, { data: wins }),
    overrides: { compact: { encoding: { color: { field: 'season' } } } },
  },
  'a breakpoint that colors by category over a constant color': {
    ...with_(single, { color: { value: 'red' } }),
    overrides: { full: { encoding: { color: { field: 'team' } } } },
  },
  'a color channel that only a breakpoint names, which the compiler ignores': {
    ...single,
    overrides: { full: { encoding: { color: byTeam } } },
  },
  'aggregated rows': {
    ...with_(colored, {}, { data: wins }),
    transform: [{ aggregate: [{ op: 'mean', field: 'wins', as: 'wins' }], groupby: ['team'] }],
  },
  'a fixed size': { ...colored, width: 500, height: 300 },
  'stems that reach a refline and callout': {
    ...single,
    annotations: [
      { type: 'refline', x: 4, label: 'Average' },
      { type: 'text', x: 8, y: 'Blue', text: 'Best', id: 'best' },
    ],
  },
  'an animated chart with a hidden series': { ...pairs, animation: true, hiddenSeries: ['Away'] },
};

const ticks = { mark: 'tick', data: home, encoding: { x, y } };
const layers: Record<string, Fields> = {
  'a circle under ticks': { layer: [colored, ticks] },
  'a circle over ticks': { layer: [ticks, colored] },
  'a circle over a lollipop and under points': {
    layer: [{ ...single, mark: 'lollipop' }, colored, { ...single, mark: 'point' }],
  },
  'inherited data and encoding': {
    data: home,
    encoding: { x: { ...x, axis: { title: 'Won' } }, y, color: byTeam },
    layer: [{ mark: 'circle' }, { mark: 'tick' }],
  },
  'a nested first layer': {
    data: home,
    encoding: { y },
    layer: [
      {
        encoding: { x },
        layer: [{ mark: 'circle' }, { mark: 'circle', encoding: { color: byTeam } }],
      },
      { mark: 'tick', encoding: { x } },
    ],
  },
  'an inherited axis with a breakpoint': {
    data: home,
    encoding: { x, y },
    layer: [
      { mark: 'circle', overrides: { compact: { encoding: { x: { axis: { title: 'Won' } } } } } },
      { mark: 'tick' },
    ],
  },
  'a figure legend': { legend: { position: 'bottom' }, layer: [colored, ticks] },
  'a single layer': { layer: [colored] },
  'a nested layer whose own height is ignored': { layer: [{ height: 160, layer: [single] }] },
  'a sparkline chart on the second y scale of a full-size layer': {
    display: 'full',
    resolve: { scale: { y: 'independent' } },
    layer: [single, { ...colored, display: 'sparkline' }],
  },
  'a sparkline chart in a full-size layer': {
    display: 'full',
    layer: [{ ...colored, display: 'sparkline' }, ticks],
  },
  'a sized point beside the circle': {
    layer: [
      colored,
      {
        mark: 'point',
        data: home,
        encoding: { x, y, size: { field: 'year', type: 'quantitative' } },
      },
    ],
  },
  'independent y scales': {
    resolve: { scale: { y: 'independent' } },
    layer: [colored, { ...colored, data: wins.slice(3) }],
  },
};

const small: Record<string, Fields> = {
  'a sparkline': { ...colored, display: 'sparkline' },
  'a sparkline with an axis': {
    ...with_(colored, onX({ title: 'Won' })),
    display: 'sparkline',
    legend: { position: 'top' },
  },
  'a sparkline layer': { display: 'sparkline', layer: [colored, ticks] },
  'a fixed short chart': { ...colored, height: 160 },
  'a fixed short layer': { height: 160, layer: [colored, ticks] },
  'a chart at the shortest height that draws axes': { ...colored, height: 200 },
  'a fixed width whose breakpoint authors the axis': {
    ...single,
    width: 400,
    overrides: { medium: { encoding: { x: { axis: { orient: 'top' } } } } },
  },
  'a short chart whose breakpoint adds an axis': {
    ...single,
    height: 160,
    overrides: { compact: { encoding: { x: { axis: { title: 'Won' } } } } },
  },
};

const teams = ['Blue', 'Gold', 'Rose'];
const codes: Record<string, string> = { Blue: 'b', Gold: 'g', Rose: 'r' };
const timed = {
  ...single,
  data: wins.map((row) => ({ ...row, code: codes[row.team] })),
  encoding: { x, y, key: { field: 'team' }, time: { field: 'year', type: 'ordinal' } },
  playback: { step: 500 },
};

/** What the mixed-display notice says to add to each full-display breakpoint. */
const handPin = { encoding: { x: { axis: { domain: false } } }, legend: { show: true } };

/** The two marks have different names, and nothing else may differ. */
function comparable(value: unknown): unknown {
  if (typeof value === 'function') return '[function]';
  if (value instanceof Map) return comparable([...value]);
  if (Array.isArray(value)) return value.map(comparable);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key,
      key === 'markType' && child === 'lollipop'
        ? 'circle'
        : key === 'altText'
          ? String(child).replaceAll('Lollipop chart', 'Dot plot')
          : comparable(child),
    ]),
  );
}

const sizes = [330, 560, 900].flatMap((width) => [
  { width, height: 420 },
  { width, height: 210 },
]);
const themes = [
  undefined,
  { fonts: { sizes: { axisTick: 14 } } },
  { fonts: { sizes: { axisTick: 12 } } },
];

function layoutsOf(spec: unknown, at = sizes) {
  return at.flatMap((size) =>
    themes.map((theme) => {
      const onWarn = () => {};
      return comparable(compileChart(spec, { ...size, theme, onWarn } as never));
    }),
  );
}

const marksIn = (spec: unknown) =>
  [...JSON.stringify(spec).matchAll(/"(?:mark|type)":"(circle|lollipop)"/g)].map((m) => m[1]);

/** The result of a migration that must rewrite every circle. */
function migrated(spec: unknown) {
  const result = migrateCircleMarks(spec);
  expect(result).toMatchObject({ valid: true, errors: [] });
  expect(marksIn(result.spec)).toEqual(marksIn(spec).map(() => 'lollipop'));
  return result.spec;
}

describe('migrateCircleMarks parity', () => {
  it.each(Object.entries({ ...charts, ...layers }))('draws the same chart: %s', (_name, spec) => {
    expect(layoutsOf(migrated(spec))).toStrictEqual(layoutsOf(spec));
  });

  it.each(Object.entries(small))('draws the same small chart: %s', (_name, spec) => {
    const at = [...sizes, { width: 330, height: 160 }, { width: 900, height: 160 }];
    expect(layoutsOf(migrated(spec), at)).toStrictEqual(layoutsOf(spec, at));
  });

  it.each([
    ['the axis line', single],
    ['the repeated legend', with_(colored, onX({ domain: false }))],
  ])('sees %s change when only the mark is renamed', (_name, spec) => {
    expect(layoutsOf({ ...spec, mark: 'lollipop' })).not.toStrictEqual(layoutsOf(spec));
  });

  it('keeps the x axis in a short container until the added setting is removed', () => {
    const at = [{ width: 560, height: 160 }];
    const tall = [{ width: 560, height: 200 }];
    const spec = migrated(single) as { encoding: { x: Fields } };
    expect(layoutsOf(spec, at)).not.toStrictEqual(layoutsOf(single, at));
    expect(layoutsOf(spec, tall)).toStrictEqual(layoutsOf(single, tall));
    delete spec.encoding.x.axis;
    expect(layoutsOf(spec, at)).toStrictEqual(layoutsOf(single, at));
    expect(layoutsOf(spec, tall)).not.toStrictEqual(layoutsOf(single, tall));
  });

  it.each([
    [
      'a compact sparkline',
      { ...colored, overrides: { compact: { display: 'sparkline' } } },
      { medium: handPin, full: handPin },
    ],
    [
      'a sparkline that is full-size when wide',
      { ...colored, display: 'sparkline', overrides: { full: { display: 'full' } } },
      { full: { display: 'full', ...handPin } },
    ],
  ])('draws the same chart when settings are added by hand to %s', (_name, spec, overrides) => {
    const byHand = {
      ...spec,
      mark: 'lollipop',
      overrides: { ...spec.overrides, ...overrides },
    };
    expect(migrateCircleMarks(spec).repairs).toEqual([]);
    expect(layoutsOf(byHand)).toStrictEqual(layoutsOf(spec));
  });

  it('converts a mixed-display chart with axis settings by hand, with the line hidden there', () => {
    const spec = {
      ...with_(colored, onX({ title: 'Won' })),
      overrides: { compact: { display: 'sparkline' } },
    };
    const legend = { show: true };
    const byHand = {
      ...with_(spec, onX({ title: 'Won', domain: false })),
      mark: 'lollipop',
      overrides: { ...spec.overrides, medium: { legend }, full: { legend } },
    };
    expect(migrateCircleMarks(spec).repairs).toEqual([]);
    expect(layoutsOf(byHand)).toStrictEqual(layoutsOf(spec));
  });

  it.each([
    ['stems', timed, teams],
    [
      'stems colored by value',
      with_(timed, { color: { field: 'wins', type: 'quantitative' } }),
      teams,
    ],
    [
      'stems colored by group',
      with_(timed, { color: { field: 'league', type: 'nominal' } }),
      teams,
    ],
    ['stems colored by category', with_(timed, { color: byTeam }), teams],
    ['stems keyed by another field', with_(timed, { key: { field: 'code' } }), ['b', 'g', 'r']],
  ])('plays the same frames for timed %s', (_name, spec, keys) => {
    const frames = (input: unknown) => {
      const options = { width: 560, height: 360, onWarn: () => {} };
      const run = compileChartPlayback(input as never, options);
      const { base, frame, periods, periodLabels, timing, keys, warnings } = run;
      const { layout, pointOpacity } = frame;
      return comparable({
        still: { base, layout, pointOpacity, periods, periodLabels, timing, keys, warnings },
        frames: [0, 0.25, 0.5, 1, 0.5].map((t) => ({
          marks: run.marksAt(t),
          overlays: run.overlaysAt(t),
          trails: run.trailsAt(t),
          text: run.describe(t),
          observed: run.keys.map((key) => run.observedAt(key, t)),
        })),
        drawn: compileChart(input, options),
      });
    };
    const before = frames(spec);
    expect(frames(migrated(spec))).toStrictEqual(before);
    const { frames: at, still } = before as {
      frames: { marks: { key: string; mark: { key: string } }[] }[];
      still: { base: { marks: { type: string; key?: string }[] } };
    };
    for (const { marks } of at)
      expect(marks.map(({ key, mark }) => [key, mark.key])).toEqual(keys.map((k) => [k, k]));
    const dots = still.base.marks.filter(({ type }) => type === 'point');
    expect(dots.map(({ key }) => key)).toEqual(keys);
    expect(at[0].marks).not.toEqual(at[1].marks);
  });
});
