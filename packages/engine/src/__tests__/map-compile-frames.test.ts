/**
 * What `compileGeoMap` and `compileTileMap` return and report for static data, one period,
 * several periods, an explicit playhead and malformed input, through the public entries.
 */
import type { CompileOptions, DesignDiagnostic } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileGeoMap, compileTileMap } from '../compile';
import { MINI_TOPO } from '../geo/__tests__/compile-geo-map.test-support';
import type { PlaybackOverlayLayout } from '../playback';

// Six decimal places, like the other layout snapshots.
expect.addSnapshotSerializer({
  test: (value) => typeof value === 'number' && Number.isFinite(value) && !Number.isInteger(value),
  serialize: (value: number) => String(Number(value.toFixed(6))),
});

const SIZE = { width: 600, height: 400 };
/** An option theme with one leaf the engine drops and reports with the compiled viewport. */
const BAD_THEME = { colors: { text: 42 } } as unknown as CompileOptions['theme'];

// New York skips February and Texas stops after it.
const MONTHS = [
  { state: 'California', code: 'CA', month: '2020-01-01', rate: 2, lon: -120, lat: 36 },
  { state: 'Texas', code: 'TX', month: '2020-01-01', rate: 3, lon: -98, lat: 29 },
  { state: 'New York', code: 'NY', month: '2020-01-01', rate: 1, lon: -75, lat: 41 },
  { state: 'California', code: 'CA', month: '2020-02-01', rate: 4, lon: -120, lat: 36 },
  { state: 'Texas', code: 'TX', month: '2020-02-01', rate: 5, lon: -98, lat: 29 },
  { state: 'California', code: 'CA', month: '2020-03-01', rate: 20, lon: -120, lat: 36 },
  { state: 'New York', code: 'NY', month: '2020-03-01', rate: 9, lon: -75, lat: 41 },
];
const JANUARY = MONTHS.slice(0, 3);
const TIME = { field: 'month', type: 'temporal' };

function geoSpec(data: typeof MONTHS, time?: typeof TIME) {
  const timed = time ? { time } : {};
  return {
    type: 'map',
    geo: { features: MINI_TOPO, idField: 'name', projection: 'mercator' },
    data,
    encoding: {
      key: { field: 'state', type: 'nominal' },
      color: { field: 'rate', type: 'quantitative', title: 'Unemployment' },
      ...timed,
    },
    points: {
      data,
      longitude: { field: 'lon', type: 'quantitative' },
      latitude: { field: 'lat', type: 'quantitative' },
      size: { field: 'rate', type: 'quantitative' },
      key: { field: 'state', type: 'nominal' },
      ...timed,
    },
  };
}

function tileSpec(data: typeof MONTHS, time?: typeof TIME) {
  return {
    type: 'tilemap',
    data,
    encoding: {
      state: { field: 'code', type: 'nominal' },
      value: { field: 'rate', type: 'quantitative' },
      ...(time ? { time } : {}),
    },
  };
}

type Case = [name: string, data: typeof MONTHS, time?: typeof TIME, playbackT?: number];
const CASES: Case[] = [
  ['static data', JANUARY],
  ['one period', JANUARY, TIME],
  ['the final period by default', MONTHS, TIME],
  ['an explicit middle period', MONTHS, TIME, 1],
  ['a playhead between periods', MONTHS, TIME, 1.5],
];

/** Compile with an invalid option theme and return the layout with everything it reported. */
function compileReported<T>(
  compile: (spec: unknown, options: CompileOptions) => T,
  spec: unknown,
  playbackT?: number,
) {
  const warnings: string[] = [];
  const diagnostics: DesignDiagnostic[] = [];
  const options = { ...SIZE, playbackT, theme: BAD_THEME };
  const layout = compile(spec, { ...options, onWarn: (message) => warnings.push(message) });
  compile(spec, { ...options, onDiagnostic: (diagnostic) => diagnostics.push(diagnostic) });
  return { layout: layout as T & PlaybackOverlayLayout, warnings, diagnostics };
}

/** The errors a compile throws, and what it reported before throwing. */
function rejection(compile: (spec: unknown, options: CompileOptions) => unknown, spec: unknown) {
  const reported: unknown[] = [];
  const report = (entry: unknown) => reported.push(entry);
  try {
    compile(spec, { ...SIZE, theme: BAD_THEME, onWarn: report, onDiagnostic: report });
  } catch (error) {
    return { message: (error as Error).message, reported };
  }
  throw new Error('Expected the compile to reject this spec.');
}

/** One line per mark or table row, numbers to six decimals, to keep the snapshot readable. */
const line = (values: unknown[]) =>
  values.map((v) => (typeof v === 'number' ? Number(v.toFixed(6)) : (v ?? '-'))).join(' ');

/** Tiles whose tooltips are compared: the three with data, and one without. */
const TOOLTIP_TILES = ['CA', 'TX', 'NY', 'AL'];

const UNKNOWN_FIELD = 'Invalid spec:\n/colour: Unknown field "colour" at the top level';
const NOT_AN_OBJECT = 'Invalid spec:\nSpec error: spec must be a non-null object';

const periodText = (layout: PlaybackOverlayLayout) =>
  layout.playbackOverlays?.map(({ text, x, y }) => ({ text, x, y }));

describe('compileGeoMap frames', () => {
  it.each(CASES)('draws and describes %s on a geo map', (_, data, time, playbackT) => {
    const { layout, ...reports } = compileReported(compileGeoMap, geoSpec(data, time), playbackT);
    expect({
      size: [layout.width, layout.height],
      area: layout.area,
      features: layout.features.map(({ id, fill, noData, binIndex, bounds, data }) => ({
        id,
        fill,
        noData,
        binIndex,
        bounds,
        data,
      })),
      points: layout.pointMarks.map(({ key, cx, cy, r, fill }) => ({ key, cx, cy, r, fill })),
      legend: layout.continuousLegend,
      sizeLegend: layout.pointSizeLegend,
      tooltips: [...layout.tooltipDescriptors],
      a11y: {
        ...layout.a11y,
        dataTableFallback: layout.a11y.dataTableFallback.map(line),
      },
      period: periodText(layout),
      ...reports,
    }).toMatchSnapshot();
  });

  it.each([
    [
      'another family',
      tileSpec(JANUARY),
      'compileGeoMap received a non-map spec. Use compileChart, compileTileMap, compileSankey, or compileBarList instead.',
    ],
    ['a non-object', null, NOT_AN_OBJECT],
    ['an unknown static property', { ...geoSpec(JANUARY), colour: 'red' }, UNKNOWN_FIELD],
    ['an unknown property with time', { ...geoSpec(MONTHS, TIME), colour: 'red' }, UNKNOWN_FIELD],
    [
      'a repeated key and period',
      geoSpec([...MONTHS, MONTHS[0]], TIME),
      "Invalid spec:\n/data: Spec error: 2 rows have state = 'California' and month = '2020-01-01'. Aggregate them first.\n/points/data: Spec error: 2 rows have state = 'California' and month = '2020-01-01'. Aggregate them first.",
    ],
  ])('rejects %s as a geo map without reporting', (_, spec, message) => {
    expect(rejection(compileGeoMap, spec)).toEqual({ message, reported: [] });
  });
});

describe('compileTileMap frames', () => {
  it.each(CASES)('draws and describes %s on a tile map', (_, data, time, playbackT) => {
    const { layout, ...reports } = compileReported(compileTileMap, tileSpec(data, time), playbackT);
    expect({
      size: [layout.width, layout.height],
      area: layout.area,
      tiles: layout.tiles.map(({ stateCode, x, y, size, fill, fillOpacity, valueLabel }) =>
        line([stateCode, x, y, size, fill, fillOpacity, valueLabel.text]),
      ),
      legend: layout.gradientLegend,
      tooltips: TOOLTIP_TILES.map((code) => [code, layout.tooltipDescriptors.get(code)]),
      a11y: {
        ...layout.a11y,
        dataTableFallback: layout.a11y.dataTableFallback.map(line),
      },
      period: periodText(layout),
      ...reports,
    }).toMatchSnapshot();
  });

  it.each([
    [
      'another family',
      geoSpec(JANUARY),
      'compileTileMap received a non-tilemap spec. Use compileChart, compileTable, compileGraph, or compileSankey instead.',
    ],
    ['a non-object', null, NOT_AN_OBJECT],
    ['an unknown static property', { ...tileSpec(JANUARY), colour: 'red' }, UNKNOWN_FIELD],
    ['an unknown property with time', { ...tileSpec(MONTHS, TIME), colour: 'red' }, UNKNOWN_FIELD],
    [
      'a repeated key and period',
      tileSpec([...MONTHS, MONTHS[0]], TIME),
      "Invalid spec:\n/data: Spec error: 2 rows have code = 'CA' and month = '2020-01-01'. Aggregate them first.",
    ],
  ])('rejects %s as a tile map without reporting', (_, spec, message) => {
    expect(rejection(compileTileMap, spec)).toEqual({ message, reported: [] });
  });
});

describe('a playback block without time', () => {
  it('is ignored with one warning in both map families', () => {
    const playback = { loop: true };
    const geo = compileReported(compileGeoMap, { ...geoSpec(JANUARY), playback });
    const tile = compileReported(compileTileMap, { ...tileSpec(JANUARY), playback });
    expect(geo.warnings.filter((text) => text.startsWith('playback'))).toEqual([
      'playback is ignored without encoding.time or points.time',
    ]);
    expect(tile.warnings.filter((text) => text.startsWith('playback'))).toEqual([
      'playback is ignored without encoding.time',
    ]);
  });
});
