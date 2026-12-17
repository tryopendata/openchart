/**
 * `raceFrameAt` is a direct, viewport-free projection, so the model must carry the colors of
 * the whole theme scope it was prepared with: option theme, host snapshot and dark mode,
 * resolved through the same checked path `layoutRace` uses.
 */
import {
  adaptTheme,
  CATEGORICAL_PALETTE,
  type CompileWarning,
  type DesignDiagnostic,
  type HostThemeDefaults,
  type RaceSpec,
  resolveTheme,
  type ThemeConfig,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { layoutRace, prepareRace, raceFrameAt, raceGeometryAt } from '../../index';
import type { RaceModel } from '../types';

/** One row per key and period, with all four keys visible in every period. */
function standings(values: Record<string, [number, number, number]>): RaceSpec {
  return {
    type: 'race',
    mark: 'bar',
    data: [2020, 2021, 2022].flatMap((year, period) =>
      Object.entries(values).map(([name, value]) => ({ name, year, value: value[period] })),
    ),
    encoding: {
      time: { field: 'year', type: 'ordinal' },
      key: { field: 'name' },
      value: { field: 'value' },
    },
    race: { top: 4 },
  };
}

// A leads B, C and D in every period, so first appearance is A, B, C, D.
const race = standings({ A: [40, 40, 40], B: [30, 30, 30], C: [20, 20, 20], D: [10, 10, 10] });
const VIEWPORT = { width: 680, height: 420 };
const HOST: HostThemeDefaults = { '--oc-series-2': '#123456' };
const LIGHT = CATEGORICAL_PALETTE;
const DARK = adaptTheme(resolveTheme()).colors.categorical;
const THREE = ['#aa0000', '#00aa00', '#0000aa'];
const TWO = ['#111111', '#222222'];
// Adjacent ranks conflict most, so with three colors B and C take the first two, A avoids its
// neighbor B and D, farthest from A, shares the third color with it. Two colors alternate.
const BY_THREE = { A: THREE[2], B: THREE[0], C: THREE[1], D: THREE[2] };
const BY_TWO = { A: TWO[1], B: TWO[0], C: TWO[1], D: TWO[0] };
const BY_DARK = { A: DARK[0], B: DARK[1], C: DARK[2], D: DARK[3] };

type Sources = { theme?: ThemeConfig; hostTheme?: HostThemeDefaults; darkMode?: boolean };

/** Key to color of the direct, viewport-free frame. */
function frameColors(model: RaceModel, t = 0): Record<string, string> {
  return Object.fromEntries(raceFrameAt(model, t).items.map(({ key, color }) => [key, color]));
}

/** Key to color of the drawn rows, laid out with `sources`. */
function drawnColors(model: RaceModel, sources: Sources, t = 0): Record<string, string> {
  const geometry = raceGeometryAt(model, layoutRace(model, { ...VIEWPORT, ...sources }), t);
  if (geometry.mark !== 'bar') throw new Error('Expected bar geometry');
  return Object.fromEntries(geometry.rows.map(({ key, color }) => [key, color]));
}

describe('prepared race theme scope', () => {
  it('colors keys from the default palette in first-appearance order in each mode', () => {
    expect(DARK.slice(0, 4)).not.toEqual(LIGHT.slice(0, 4));
    const light = { A: LIGHT[0], B: LIGHT[1], C: LIGHT[2], D: LIGHT[3] };

    const model = prepareRace(race, {});
    expect(frameColors(model)).toEqual(light);
    expect(drawnColors(model, {})).toEqual(light);

    const darkModel = prepareRace(race, { darkMode: true });
    expect(frameColors(darkModel)).toEqual(BY_DARK);
    expect(drawnColors(darkModel, { darkMode: true })).toEqual(BY_DARK);
  });

  it('separates neighboring ranks with fewer colors than keys, and re-solves a shorter palette', () => {
    const model = prepareRace(race, { theme: { colors: { categorical: THREE } } });

    expect(frameColors(model)).toEqual(BY_THREE);
    expect(frameColors(model, 2)).toEqual(BY_THREE);
    expect(drawnColors(model, { theme: { colors: { categorical: THREE } } })).toEqual(BY_THREE);
    expect(drawnColors(model, { theme: { colors: { categorical: TWO } } })).toEqual(BY_TWO);
    expect(drawnColors(model, { theme: { colors: { categorical: TWO } } }, 1.5)).toEqual(BY_TWO);
    expect(frameColors(model)).toEqual(BY_THREE);
  });

  it('puts a host series slot on its key in both modes', () => {
    for (const [darkMode, palette] of [
      [false, LIGHT],
      [true, DARK],
    ] as const) {
      const expected = { A: palette[0], B: '#123456', C: palette[2], D: palette[3] };
      const model = prepareRace(race, { hostTheme: HOST, darkMode });

      expect(frameColors(model)).toEqual(expected);
      expect(drawnColors(model, { hostTheme: HOST, darkMode })).toEqual(expected);
    }
  });

  it('honors a constant color and an authored palette over host slots in dark mode', () => {
    const scope = { hostTheme: HOST, darkMode: true };
    const constant = prepareRace(
      { ...race, encoding: { ...race.encoding, color: { value: '#ff00aa' } } },
      scope,
    );
    const pink = { A: '#ff00aa', B: '#ff00aa', C: '#ff00aa', D: '#ff00aa' };
    expect(frameColors(constant)).toEqual(pink);
    expect(drawnColors(constant, scope)).toEqual(pink);

    const theme: ThemeConfig = { colors: { categorical: THREE } };
    const authored = prepareRace(race, { ...scope, theme });
    expect(frameColors(authored)).toEqual(BY_THREE);
    expect(drawnColors(authored, { ...scope, theme })).toEqual(BY_THREE);
  });

  it('recolors a reused model for a new mode and palette length and back', () => {
    const theme: ThemeConfig = { colors: { categorical: THREE } };
    const first = prepareRace(race, { theme });
    const swapped = prepareRace(race, { previousModel: first, darkMode: true });

    expect(frameColors(swapped)).toEqual(BY_DARK);
    expect(drawnColors(swapped, { darkMode: true })).toEqual(BY_DARK);

    const back = prepareRace(race, { previousModel: swapped, theme });
    expect(frameColors(back)).toEqual(BY_THREE);
    expect(drawnColors(back, { theme })).toEqual(BY_THREE);
  });

  it('keeps surviving keys on their colors when a rebuilt model changes mode and rank', () => {
    // A leaves, E arrives last and D climbs from third to first.
    const edited = standings({ B: [30, 30, 30], C: [20, 20, 20], D: [10, 25, 50], E: [5, 5, 5] });
    const order = (model: RaceModel, t: number) =>
      raceFrameAt(model, t).items.map(({ key, rank, color }) => [key, rank, color]);

    // Fresh slots follow the edited first appearance: B, C, D, E.
    const fresh = prepareRace(edited, { darkMode: true });
    expect(order(fresh, 0)).toEqual([
      ['B', 0, DARK[0]],
      ['C', 1, DARK[1]],
      ['D', 2, DARK[2]],
      ['E', 3, DARK[3]],
    ]);

    // B, C and D keep the slots A, B, C, D gave them, and E takes the slot A freed.
    const rebuilt = prepareRace(edited, { previousModel: prepareRace(race, {}), darkMode: true });
    expect(order(rebuilt, 0)).toEqual([
      ['B', 0, DARK[1]],
      ['C', 1, DARK[2]],
      ['D', 2, DARK[3]],
      ['E', 3, DARK[0]],
    ]);
    expect(order(rebuilt, 2)).toEqual([
      ['D', 0, DARK[3]],
      ['B', 1, DARK[1]],
      ['C', 2, DARK[2]],
      ['E', 3, DARK[0]],
    ]);
    expect(drawnColors(rebuilt, { darkMode: true }, 2)).toEqual({
      B: DARK[1],
      C: DARK[2],
      D: DARK[3],
      E: DARK[0],
    });
  });
});

describe('prepared race theme diagnostics', () => {
  const badTheme = { fonts: { sizes: { title: 'big' } } } as unknown as ThemeConfig;
  const badHost = {
    '--oc-series-1': 'not a color',
    '--oc-series-2': '#112233',
  } as unknown as HostThemeDefaults;
  const THEME_PATH = '/options/theme/fonts/sizes/title';
  const HOST_PATH = '/hostTheme/--oc-series-1';

  it('warns a direct caller once per invalid leaf and keeps valid siblings', () => {
    const warnings: CompileWarning[] = [];
    const model = prepareRace(race, {
      theme: badTheme,
      hostTheme: badHost,
      onWarn: (warning) => warnings.push(warning),
    });

    expect(warnings).toEqual([
      { code: 'theme.invalid-override', message: expect.stringContaining(HOST_PATH) },
      { code: 'theme.invalid-override', message: expect.stringContaining(THEME_PATH) },
    ]);
    // The invalid first slot falls back to the default palette; the valid second slot stays.
    expect(frameColors(model)).toEqual({ A: LIGHT[0], B: '#112233', C: LIGHT[2], D: LIGHT[3] });
    expect(model.warnings).toEqual([]);
  });

  it('leaves an invalid option locale to the single locale warning', () => {
    const warnings: CompileWarning[] = [];
    const theme = { locale: 5 } as unknown as ThemeConfig;
    prepareRace(race, { theme, onWarn: (warning) => warnings.push(warning) });

    expect(warnings).toEqual([
      { code: 'RACE_SPEC_WARNING', message: expect.stringMatching(/locale must be a string/) },
    ]);
  });

  it('reports once per public operation, so a silenced prepare loses no layout warning', () => {
    const prepared: string[] = [];
    const laidOut: string[] = [];
    const model = prepareRace(race, {
      theme: badTheme,
      hostTheme: badHost,
      onWarn: ({ message }) => prepared.push(message),
    });
    const silenced = prepareRace(race, { theme: badTheme, hostTheme: badHost, onWarn: () => {} });
    for (const candidate of [model, silenced]) {
      layoutRace(candidate, {
        ...VIEWPORT,
        theme: badTheme,
        hostTheme: badHost,
        onWarn: (message) => laidOut.push(message),
      });
    }

    expect(prepared).toHaveLength(2);
    expect(laidOut).toEqual([...prepared, ...prepared]);
  });

  it('reports layout sources independently of the prepared ones', () => {
    const messages: string[] = [];
    const model = prepareRace(race, { theme: badTheme, onWarn: () => {} });
    layoutRace(model, {
      ...VIEWPORT,
      hostTheme: badHost,
      onWarn: (message) => messages.push(message),
    });

    expect(messages).toEqual([expect.stringContaining(HOST_PATH)]);
  });

  it('leaves structured layout diagnostics with their viewport to layoutRace', () => {
    const diagnostics: DesignDiagnostic[] = [];
    const model = prepareRace(race, { theme: badTheme, onWarn: () => {} });
    layoutRace(model, {
      ...VIEWPORT,
      theme: badTheme,
      onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
    });

    expect(diagnostics).toEqual([
      expect.objectContaining({
        code: 'theme.invalid-override',
        path: THEME_PATH,
        viewport: VIEWPORT,
      }),
    ]);
  });
});
