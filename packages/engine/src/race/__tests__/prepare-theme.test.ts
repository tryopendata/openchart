/**
 * `raceFrameAt` is a direct, viewport-free projection, so the model must carry the colors of
 * the whole theme scope it was prepared with: option theme, host snapshot and dark mode,
 * resolved through the same checked path `layoutRace` uses.
 */
import type {
  CompileWarning,
  DesignDiagnostic,
  HostThemeDefaults,
  RaceSpec,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import fixtures from '../../../../../scripts/verification/inputs.json';
import { layoutRace, prepareRace, raceFrameAt } from '../../index';
import type { RaceModel } from '../types';

const race = fixtures.find((row) => row.id === 'change-over-time/race')?.spec as RaceSpec;
const VIEWPORT = { width: 680, height: 420 };
const HOST: HostThemeDefaults = { '--oc-series-1': '#123456' };

function frameColors(model: RaceModel, t = 0): Record<string, string> {
  return Object.fromEntries(raceFrameAt(model, t).items.map(({ key, color }) => [key, color]));
}

/** The on-screen colors a layout with the same theme sources gives the same keys. */
function layoutColors(
  model: RaceModel,
  options: { theme?: ThemeConfig; hostTheme?: HostThemeDefaults; darkMode?: boolean },
  t = 0,
): Record<string, string> {
  const { colors } = layoutRace(model, { ...VIEWPORT, ...options });
  return Object.fromEntries(
    raceFrameAt(model, t).items.map(({ key }) => [key, colors[model.matrix.keys.indexOf(key)]]),
  );
}

describe('prepared race theme scope', () => {
  it('projects direct frames with the dark palette', () => {
    const light = frameColors(prepareRace(race, {}));
    const model = prepareRace(race, { darkMode: true });

    expect(frameColors(model)).toEqual(layoutColors(model, { darkMode: true }));
    expect(frameColors(model)).not.toEqual(light);
  });

  it('projects direct frames with host series slots in both modes', () => {
    for (const darkMode of [false, true]) {
      const model = prepareRace(race, { hostTheme: HOST, darkMode });
      const colors = frameColors(model);

      expect(colors).toEqual(layoutColors(model, { hostTheme: HOST, darkMode }));
      expect(Object.values(colors)).toContain('#123456');
    }
  });

  it('keeps slots and recolors a reused model for a new mode and palette length', () => {
    const palette = ['#aa3300', '#0033aa', '#118833'];
    const first = prepareRace(race, { theme: { colors: { categorical: palette } } });
    const dark = prepareRace(race, { previousModel: first, darkMode: true });

    expect(dark.timeline).toBe(first.timeline);
    expect(frameColors(dark)).toEqual(layoutColors(dark, { darkMode: true }));

    const back = prepareRace(race, {
      previousModel: dark,
      theme: { colors: { categorical: palette } },
    });
    expect(back.timeline).toBe(first.timeline);
    expect(frameColors(back)).toEqual(frameColors(first));
  });

  it('keeps slots for surviving keys when a rebuilt model changes mode', () => {
    const first = prepareRace(race, {});
    // Dropping the leader shifts first-appearance order, so fresh slots would differ.
    const leader = raceFrameAt(first, 0).items[0].key;
    const rows = race.data as Record<string, unknown>[];
    const edited = { ...race, data: rows.filter((row) => row.country !== leader) } as RaceSpec;
    const dark = prepareRace(edited, { previousModel: first, darkMode: true });

    expect(dark.timeline).not.toBe(first.timeline);
    const darkPalette = layoutRace(prepareRace(race, {}), { ...VIEWPORT, darkMode: true }).theme
      .colors.categorical;
    const lightPalette = layoutRace(first, VIEWPORT).theme.colors.categorical;
    const before = frameColors(first);
    const after = frameColors(dark);
    const shared = Object.keys(after).filter((key) => key in before);
    expect(shared.length).toBeGreaterThan(3);
    for (const key of shared) {
      expect(darkPalette.indexOf(after[key])).toBe(lightPalette.indexOf(before[key]));
    }
  });

  it('honors a constant color and an authored palette over host slots in dark mode', () => {
    const constant = prepareRace(
      { ...race, encoding: { ...race.encoding, color: { value: '#ff00aa' } } },
      { hostTheme: HOST, darkMode: true },
    );
    expect(new Set(Object.values(frameColors(constant)))).toEqual(new Set(['#ff00aa']));

    const theme: ThemeConfig = { colors: { categorical: ['#aa3300', '#0033aa', '#118833'] } };
    const authored = prepareRace(race, { theme, hostTheme: HOST, darkMode: true });
    expect(frameColors(authored)).toEqual(
      layoutColors(authored, { theme, hostTheme: HOST, darkMode: true }),
    );
    expect(Object.values(frameColors(authored))).not.toContain('#123456');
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
    expect(Object.values(frameColors(model))).toContain('#112233');
    expect(Object.values(frameColors(model))).not.toContain('not a color');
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
