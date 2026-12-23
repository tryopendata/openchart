/** A race plays the same before and after its timing moves from `race` to `playback`. */
import type { RaceConfig, RaceMarkType, RaceSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import {
  layoutRace,
  migrateRaceTiming,
  prepareRace,
  raceFrameAt,
  raceGeometryAt,
} from '../../index';

// Mali has no 2022 row, so the gap policy changes its value and rank there.
const spec: RaceSpec = {
  type: 'race',
  mark: 'bar',
  data: [
    { year: 2021, country: 'Chad', gdp: 10 },
    { year: 2022, country: 'Chad', gdp: 30 },
    { year: 2023, country: 'Chad', gdp: 20 },
    { year: 2021, country: 'Mali', gdp: 20 },
    { year: 2023, country: 'Mali', gdp: 60 },
    { year: 2021, country: 'Togo', gdp: 5 },
    { year: 2022, country: 'Togo', gdp: 15 },
    { year: 2023, country: 'Togo', gdp: 40 },
  ],
  encoding: {
    time: { field: 'year', type: 'quantitative' },
    key: { field: 'country' },
    value: { field: 'gdp' },
  },
};

const marks: RaceMarkType[] = ['bar', 'line', 'table'];
const instants = [0, 0.4, 1, 1.5, 2];

/** Everything a race draws or schedules, sampled across the run. */
function run(candidate: unknown) {
  const model = prepareRace(candidate, {});
  const layout = layoutRace(model, { width: 640, height: 420 });
  return {
    playback: model.playback,
    periodLabels: model.periodLabels,
    warnings: model.warnings,
    samples: instants.map((t) => model.timeline.sample(t)),
    ranked: instants.map((t) => model.timeline.ranked(t)),
    frames: instants.map((t) => raceFrameAt(model, t)),
    geometry: instants.map((t) => raceGeometryAt(model, layout, t)),
    layout: { playback: layout.playback, periods: layout.periods, static: layout.static },
    a11y: layout.a11y,
  };
}

const cases: {
  name: string;
  race: RaceConfig;
  playback: ReturnType<typeof run>['playback'];
  labels: string[];
  middle: [string, number][];
}[] = [
  {
    name: 'every option with a held gap',
    race: {
      top: 2,
      swap: 100,
      rescale: 'fixed',
      summary: 'sum',
      duration: 6000,
      gaps: 'hold',
      holdEnd: 0,
      loop: true,
      autoplay: false,
      controls: false,
      period: { format: '.0f CE' },
    },
    playback: { durationMs: 6000, holdEndMs: 0, loop: true, autoplay: false, controls: false },
    labels: ['2021 CE', '2022 CE', '2023 CE'],
    middle: [
      ['Chad', 30],
      ['Mali', 20],
    ],
  },
  {
    name: 'a step with a dropped gap and no period label',
    race: { step: 500, swap: 0, gaps: 'drop', holdEnd: 250, autoplay: true, period: false },
    playback: { durationMs: 1000, holdEndMs: 250, loop: false, autoplay: true, controls: true },
    labels: ['2021', '2022', '2023'],
    middle: [
      ['Chad', 30],
      ['Togo', 15],
    ],
  },
  {
    name: 'explicit defaults that leave race empty',
    race: { loop: false, controls: true, gaps: 'interpolate', period: {} },
    playback: {
      durationMs: 8000,
      holdEndMs: 1500,
      loop: false,
      autoplay: 'visible',
      controls: true,
    },
    labels: ['2021', '2022', '2023'],
    middle: [
      ['Mali', 40],
      ['Chad', 30],
      ['Togo', 15],
    ],
  },
];

describe('race timing after migration', () => {
  it.each(
    marks.flatMap((mark) => cases.map((row) => ({ ...row, mark }))),
  )('plays the $mark race the same with $name', ({ mark, race, playback, labels, middle }) => {
    const legacy: RaceSpec = { ...spec, mark, race };
    const migrated = migrateRaceTiming(legacy);
    expect(migrated.valid).toBe(true);
    expect(migrated.repairs.length).toBeGreaterThan(0);

    const before = run(legacy);
    expect(before.playback).toEqual(playback);
    expect(before.periodLabels).toEqual(labels);
    expect(before.frames[2].items.map(({ key, value }) => [key, value])).toEqual(middle);
    expect(run(migrated.spec)).toEqual(before);
  });

  it.each(
    marks,
  )('opens the %s race without autoplay in both forms when animation is off', (mark) => {
    const legacy: RaceSpec = { ...spec, mark, animation: false, race: { autoplay: true } };
    const before = run(legacy);
    expect(before.playback.autoplay).toBe(false);
    expect(run(migrateRaceTiming(legacy).spec)).toEqual(before);
  });
});
