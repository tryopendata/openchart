/** Moving a saved race's timing into `playback`, and the review report for what cannot move. */
import { describe, expect, it } from 'vitest';
import { migrateRaceTiming, type SpecRepair } from '../../index';
import { hasEntryAt } from '../document';

const base = {
  type: 'race',
  mark: 'bar',
  data: [
    { year: 2023, country: 'Chad', gdp: 18 },
    { year: 2024, country: 'Chad', gdp: 20 },
  ],
  encoding: {
    time: { field: 'year', type: 'temporal' },
    key: { field: 'country' },
    value: { field: 'gdp' },
  },
};

const created: SpecRepair = {
  path: '/playback',
  from: undefined,
  to: {},
  reason: 'Created a playback block for the race timing.',
};
const emptied: SpecRepair = {
  path: '/race',
  from: {},
  to: undefined,
  reason: 'Removed the race block because every option in it moved to playback.',
};

function move(field: string, value: unknown): SpecRepair[] {
  return [
    {
      path: `/race/${field}`,
      from: value,
      to: undefined,
      reason: `Race timing belongs in playback. The value moved to playback.${field}.`,
    },
    {
      path: `/playback/${field}`,
      from: undefined,
      to: value,
      reason: `Holds the value moved from race.${field}.`,
    },
  ];
}

function duplicate(field: string) {
  return {
    code: 'INVALID_VALUE',
    path: `/playback/${field}`,
    message: `Spec error: ${field} is set in both race and playback`,
    suggestion: `Keep the value you want in playback.${field} and remove race.${field}.`,
  };
}

function rivals(raceField: string, playbackField: string) {
  return {
    code: 'INVALID_VALUE',
    path: `/playback/${playbackField}`,
    message: `Spec error: duration and step are mutually exclusive across race and playback (race.${raceField}, playback.${playbackField})`,
    suggestion: `Keep duration for the whole race or step for each period, in playback. Remove race.${raceField}.`,
  };
}

/** Undo a report by writing each original value back, last change first. */
function rollBack(spec: unknown, repairs: SpecRepair[]): unknown {
  const restored = structuredClone(spec) as Record<string, Record<string, unknown>>;
  for (const { path, from } of [...repairs].reverse()) {
    const [block, field] = path.slice(1).split('/');
    const owner: Record<string, unknown> = field ? restored[block] : restored;
    if (from === undefined) delete owner[field ?? block];
    else owner[field ?? block] = structuredClone(from);
  }
  return restored;
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

describe('migrateRaceTiming', () => {
  it('moves timing and keeps ranking options, as in the migration guide', () => {
    const input = deepFreeze({
      ...base,
      race: { top: 8, duration: 12000, swap: 400, controls: true },
    });
    expect(migrateRaceTiming(input)).toStrictEqual({
      spec: {
        ...base,
        race: { top: 8, swap: 400 },
        playback: { duration: 12000, controls: true },
      },
      valid: true,
      repairs: [created, ...move('duration', 12000), ...move('controls', true)],
      errors: [],
    });
  });

  it('keeps explicit false and zero values and removes a race block with nothing left', () => {
    const race = {
      step: 700,
      gaps: 'drop',
      holdEnd: 0,
      loop: false,
      autoplay: false,
      controls: false,
      period: false,
    };
    expect(migrateRaceTiming({ ...base, race })).toStrictEqual({
      spec: { ...base, playback: race },
      valid: true,
      repairs: [
        created,
        ...Object.entries(race).flatMap(([field, value]) => move(field, value)),
        emptied,
      ],
      errors: [],
    });
  });

  it('merges into a playback block whose options do not overlap', () => {
    const input = deepFreeze({
      ...base,
      race: { rescale: { min: 5 }, summary: 'sum', loop: true, period: { format: '%Y' } },
      playback: { step: 300 },
    });
    expect(migrateRaceTiming(input)).toStrictEqual({
      spec: {
        ...base,
        race: { rescale: { min: 5 }, summary: 'sum' },
        playback: { step: 300, loop: true, period: { format: '%Y' } },
      },
      valid: true,
      repairs: [...move('loop', true), ...move('period', { format: '%Y' })],
      errors: [],
    });
  });

  it.each([
    ['only timing', { race: { duration: 9000, loop: false } }],
    ['mixed options', { race: { top: 3, holdEnd: 0, period: {} }, playback: { step: 90 } }],
    ['a conflict', { race: { duration: 9000, loop: true }, playback: { duration: 9000 } }],
  ])('restores the original from its repairs and changes nothing on a second run: %s', (_, blocks) => {
    const input = { ...base, ...blocks };
    const first = migrateRaceTiming(input);
    expect(first.repairs.length).toBeGreaterThan(0);
    expect(rollBack(first.spec, first.repairs)).toStrictEqual(input);
    expect(migrateRaceTiming(first.spec)).toStrictEqual({ ...first, repairs: [] });
  });

  it.each([
    [
      'equal durations',
      { duration: 12000 },
      { duration: 12000 },
      [duplicate('duration')],
      [['duration', '12000', 'playback.duration is also set']],
    ],
    [
      'a zero hold and a longer one',
      { holdEnd: 0 },
      { holdEnd: 900 },
      [duplicate('holdEnd')],
      [['holdEnd', '0', 'playback.holdEnd is also set']],
    ],
    [
      'duration with a playback step',
      { duration: 12000 },
      { step: 500 },
      [rivals('duration', 'step')],
      [['duration', '12000', 'playback.step is also set']],
    ],
    [
      'step with a playback duration',
      { step: 500 },
      { duration: 12000 },
      [rivals('step', 'duration')],
      [['step', '500', 'playback.duration is also set']],
    ],
    [
      'two period settings',
      { period: { format: '%Y' } },
      { period: false },
      [duplicate('period')],
      [['period', '{ format: "%Y" }', 'playback.period is also set']],
    ],
    [
      'three run lengths',
      { duration: 12000, step: 500 },
      { duration: 12000 },
      [
        {
          code: 'INVALID_VALUE',
          path: '/race',
          message: 'Spec error: race.duration and race.step are mutually exclusive',
          suggestion:
            'Keep duration for the whole race or step for each period. Remove the other option.',
        },
        rivals('step', 'duration'),
        duplicate('duration'),
      ],
      [
        ['duration', '12000', 'race.step and playback.duration are also set'],
        ['step', '500', 'race.duration and playback.duration are also set'],
      ],
    ],
  ])('leaves %s for review and still moves the rest', (_, race, playback, errors, notices) => {
    const input = deepFreeze({ ...base, race: { ...race, loop: false }, playback });
    expect(migrateRaceTiming(input)).toStrictEqual({
      spec: { ...base, race, playback: { ...playback, loop: false } },
      valid: false,
      repairs: move('loop', false),
      errors,
      notices: notices.map(([field, value, reason]) => ({
        path: `/race/${field}`,
        message: `race.${field} (${value}) was not moved: ${reason}. Keep the value you want in playback and remove the others.`,
      })),
    });
  });

  it('leaves a race that sets duration and step together untouched', () => {
    const input = { ...base, race: { duration: 12000, step: 500 } };
    const report = migrateRaceTiming(input);
    expect(report).toMatchObject({ spec: input, valid: false, repairs: [] });
    expect(report.errors.map(({ path }) => path)).toEqual(['/race']);
    expect(report.notices?.map(({ path }) => path)).toEqual(['/race/duration', '/race/step']);
  });

  it('does not turn a period position that race rejects into a playback one', () => {
    const input = { ...base, race: { period: { format: '%Y', position: 'center' } } };
    expect(migrateRaceTiming(input)).toStrictEqual({
      spec: input,
      valid: false,
      repairs: [],
      errors: [
        {
          code: 'INVALID_VALUE',
          path: '/race/period/position',
          message: 'Unknown field "position" at /race/period',
          suggestion: 'Remove it. Allowed fields: format.',
        },
      ],
      notices: [
        {
          path: '/race/period',
          message:
            'race.period (an object) was not moved: a race period is false or an object with only a format. Correct it, then move it to playback.period.',
        },
      ],
    });
  });

  it('leaves the timing in race when playback is not an object', () => {
    const input = { ...base, race: { loop: true }, playback: null };
    const report = migrateRaceTiming(input);
    expect(report).toMatchObject({ spec: input, valid: false, repairs: [] });
    expect(report.errors.map(({ path }) => path)).toEqual(['/playback']);
    expect(report.notices).toEqual([
      {
        path: '/playback',
        message:
          'The race timing was not moved because playback is not a plain object. Correct playback, then migrate again.',
      },
    ]);
  });

  it('edits only the root blocks when a row or the encoding shares them', () => {
    const race = { top: 1, loop: true };
    const playback = { holdEnd: 0 };
    const input = deepFreeze({
      ...base,
      data: [{ ...base.data[0], race, playback }, base.data[1]],
      race,
      playback,
    });
    const report = migrateRaceTiming(input);
    expect(report.spec).toStrictEqual({
      ...input,
      race: { top: 1 },
      playback: { holdEnd: 0, loop: true },
    });
    expect(input.race).toBe(race);
  });

  it('reports one object used as both blocks without editing it', () => {
    const shared = { loop: true };
    const report = migrateRaceTiming({ ...base, race: shared, playback: shared });
    expect(report).toMatchObject({
      spec: { ...base, race: { loop: true }, playback: { loop: true } },
      valid: false,
      repairs: [],
      errors: [duplicate('loop')],
    });
    expect(shared).toEqual({ loop: true });
  });

  it('migrates a cyclic document without following or changing the cycle', () => {
    const input: Record<string, unknown> = { ...base, race: { duration: 9000 } };
    const row: Record<string, unknown> = { ...base.data[0], owner: input };
    input.data = [row, base.data[1]];
    const report = migrateRaceTiming(input);
    expect(report.repairs).toStrictEqual([created, ...move('duration', 9000), emptied]);
    expect(hasEntryAt(report.spec, '/race')).toBe(false);
    expect(report.spec).toHaveProperty('playback', { duration: 9000 });
    // The row still holds the document as authored. Only the root is migrated.
    const { data } = report.spec as { data: Record<string, unknown>[] };
    expect(data[0].owner).toHaveProperty('race', { duration: 9000 });
    expect(data[0].owner).not.toHaveProperty('playback');
    expect(input.race).toEqual({ duration: 9000 });
    expect(input).not.toHaveProperty('playback');
    expect(row.owner).toBe(input);
  });

  it.each([
    ['no race block', base],
    ['an authored empty race block', { ...base, race: {} }],
    ['ranking options only', { ...base, race: { top: 1 }, playback: { loop: true } }],
    [
      'a chart whose playback and race column look like timing',
      {
        mark: 'bar',
        data: [{ race: 'A', duration: 3 }],
        encoding: {
          x: { field: 'duration', type: 'quantitative' },
          y: { field: 'race', type: 'nominal' },
        },
      },
    ],
  ])('returns an unchanged copy for %s', (_, input) => {
    const report = migrateRaceTiming(input);
    expect(report).toStrictEqual({ spec: input, valid: true, repairs: [], errors: [] });
    expect(report.spec).not.toBe(input);
  });

  it('leaves a race block on another family alone', () => {
    const input = { ...base, type: 'table', race: { loop: true } };
    expect(migrateRaceTiming(input)).toMatchObject({ spec: input, valid: false, repairs: [] });
  });

  it.each([
    null,
    undefined,
    'race',
    7,
    [{ race: { loop: true } }],
  ])('reports %j as an invalid document without repairs', (input) => {
    const report = migrateRaceTiming(input);
    expect(report).toMatchObject({ spec: input, valid: false, repairs: [] });
    expect(report.errors.length).toBeGreaterThan(0);
    expect(report).not.toHaveProperty('notices');
  });

  it('keeps the repairs apart from the returned document', () => {
    const report = migrateRaceTiming({ ...base, race: { period: { format: '%Y' } } });
    const spec = report.spec as { playback: { period: { format: string } } };
    spec.playback.period.format = 'edited';
    expect(report.repairs).toEqual([created, ...move('period', { format: '%Y' }), emptied]);
  });

  it('explains timing left in a race block that is a class instance', () => {
    class Timing {
      loop = true;
    }
    const report = migrateRaceTiming({ ...base, race: new Timing() });
    expect(report.repairs).toEqual([]);
    expect(report.notices).toEqual([
      {
        path: '/race',
        message:
          'The race timing was not moved because race is not a plain object. Correct race, then migrate again.',
      },
    ]);
  });

  it('checks a sequence companion as a companion and never edits it', () => {
    const step = { id: 'first', atMs: 500, durationMs: 300, spec: { annotations: [{ ref: 'a' }] } };
    const companion = { version: 1, steps: [step] };
    expect(migrateRaceTiming(companion, { kind: 'sequence' })).toStrictEqual({
      spec: companion,
      valid: true,
      repairs: [],
      errors: [],
    });
    const race = { ...base, race: { loop: true } };
    expect(migrateRaceTiming(race, { kind: 'sequence' })).toMatchObject({
      spec: race,
      valid: false,
      repairs: [],
    });
  });
});
