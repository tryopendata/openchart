/** The portable v1 sequence boundary and the absolute clock, checked without preparing a chart. */

import { sequenceAt, sequenceSchedule } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { validateSequence } from '../validate';
import { sequence, value } from './rates';

it('accepts a portable companion and refuses overlaps at the authored step', () => {
  const input = sequence();
  expect(validateSequence(input)).toEqual({ ok: true, value: input, warnings: [] });
  input.steps[2].atMs = 5500;
  expect(validateSequence(input)).toEqual({
    ok: false,
    diagnostics: [
      {
        stepId: 'zoom',
        code: 'invalid-timing',
        path: 'steps[2].atMs',
        message: 'The start at 5500 ms overlaps or precedes focus.',
        suggestion: 'Set atMs to 5800 or later.',
      },
    ],
  });
});

function freeze<T>(input: T): T {
  if (input && typeof input === 'object' && !Object.isFrozen(input)) {
    Object.freeze(input);
    for (const child of Object.values(input)) freeze(child);
  }
  return input;
}

/** A structural error: the value at `path` has the wrong shape, type or key. */
function rejects(input: unknown, path: string, stepId?: string) {
  expect(validateSequence(freeze(input))).toStrictEqual({
    ok: false,
    diagnostics: [
      {
        code: 'invalid-sequence',
        path,
        ...(stepId ? { stepId } : {}),
        message: `Invalid value at ${path}.`,
        suggestion: expect.stringMatching(/\S/),
      },
    ],
  });
}

/** A well-formed companion whose timeline the scheduler refuses, with its stated reason. */
function mistimed(
  input: unknown,
  path: string,
  stepId: string | undefined,
  message: string,
  suggestion: string,
) {
  expect(validateSequence(freeze(input))).toStrictEqual({
    ok: false,
    diagnostics: [
      { code: 'invalid-timing', path, ...(stepId ? { stepId } : {}), message, suggestion },
    ],
  });
}

const cut = { id: 'cut', atMs: 0, durationMs: 0, spec: {} };
const timeline = { version: 1, steps: [cut] };
const note = { type: 'text', id: 'n', text: 'Low' };
const literal = { ...note, x: '2024-02-29', y: 0 };
const field = { field: 'Rate' };
const intro = { id: 'intro', atMs: 0, durationMs: 1200, endMs: 1200, ease: 'smooth' };

it('retimes Zoom independently of all other intervals', () => {
  const input = sequence();
  input.steps[2].atMs = 7500;
  expect(sequenceSchedule(freeze(input))).toEqual({
    ok: true,
    warnings: [],
    value: {
      start: 'visible',
      durationMs: 10900,
      intervals: [
        intro,
        { id: 'band', atMs: 3000, durationMs: 400, endMs: 3400, ease: 'smooth' },
        { id: 'focus', atMs: 5000, durationMs: 800, endMs: 5800, ease: 'smooth' },
        { id: 'zoom', atMs: 7500, durationMs: 1000, endMs: 8500, ease: 'smooth' },
        { id: 'return', atMs: 10000, durationMs: 900, endMs: 10900, ease: 'smooth' },
      ],
    },
  });
});

it('seeks around every opening, transition and hold in reverse', () => {
  const schedule = freeze(value(sequenceSchedule(freeze(sequence()))));
  const samples = [
    11000, 10899, 10000, 9999, 8000, 7999, 7000, 6999, 5800, 5799, 5000, 4999, 3400, 3399, 3000,
    2999, 1200, 1199, -1,
  ];
  expect(samples.map((ms) => sequenceAt(schedule, ms))).toEqual(
    [
      [10900, 'zoom', 'return', 'hold', 900, 1],
      [10899, 'zoom', 'return', 'transition', 899, expect.closeTo(0.99998, 8)],
      [10000, 'zoom', 'return', 'transition', 0, 0],
      [9999, 'focus', 'zoom', 'hold', 1000, 1],
      [8000, 'focus', 'zoom', 'hold', 1000, 1],
      [7999, 'focus', 'zoom', 'transition', 999, expect.closeTo(0.999982, 8)],
      [7000, 'focus', 'zoom', 'transition', 0, 0],
      [6999, 'band', 'focus', 'hold', 800, 1],
      [5800, 'band', 'focus', 'hold', 800, 1],
      [5799, 'band', 'focus', 'transition', 799, expect.closeTo(0.9999775, 8)],
      [5000, 'band', 'focus', 'transition', 0, 0],
      [4999, 'intro', 'band', 'hold', 400, 1],
      [3400, 'intro', 'band', 'hold', 400, 1],
      [3399, 'intro', 'band', 'transition', 399, expect.closeTo(0.999955, 8)],
      [3000, 'intro', 'band', 'transition', 0, 0],
      [2999, null, 'intro', 'hold', 1200, 1],
      [1200, null, 'intro', 'hold', 1200, 1],
      [1199, null, 'intro', 'intro', 1199, expect.closeTo(0.999985, 8)],
      [0, null, 'intro', 'intro', 0, 0],
    ].map(([timeMs, fromId, stepId, phase, localMs, progress]) => ({
      timeMs,
      fromId,
      stepId,
      phase,
      localMs,
      progress,
    })),
  );
});

it('reserves intro when absent and gives a cut at zero and adjacent moves their starts', () => {
  const input = {
    ...timeline,
    steps: [
      cut,
      { ...cut, id: 'constructor', atMs: 1, durationMs: 5, ease: 'gentle' },
      { ...cut, id: '__proto__', atMs: 6, durationMs: 2 },
    ],
  };
  const schedule = value(sequenceSchedule(value(validateSequence(freeze(input)))));
  expect(schedule).toEqual({
    start: 'manual',
    durationMs: 8,
    intervals: [
      { ...intro, durationMs: 0, endMs: 0 },
      { id: 'cut', atMs: 0, durationMs: 0, endMs: 0, ease: 'smooth' },
      { id: 'constructor', atMs: 1, durationMs: 5, endMs: 6, ease: 'gentle' },
      { id: '__proto__', atMs: 6, durationMs: 2, endMs: 8, ease: 'smooth' },
    ],
  });
  expect([0, 3.5, 6, 7].map((ms) => sequenceAt(schedule, ms))).toEqual([
    { timeMs: 0, fromId: 'intro', stepId: 'cut', localMs: 0, phase: 'hold', progress: 1 },
    {
      timeMs: 3.5,
      fromId: 'cut',
      stepId: 'constructor',
      localMs: 2.5,
      phase: 'transition',
      progress: 0.9235,
    },
    {
      timeMs: 6,
      fromId: 'constructor',
      stepId: '__proto__',
      localMs: 0,
      phase: 'transition',
      progress: 0,
    },
    {
      timeMs: 7,
      fromId: 'constructor',
      stepId: '__proto__',
      localMs: 1,
      phase: 'transition',
      progress: 0.8778,
    },
  ]);
});

it('accepts a fade alone with opening overrides', () => {
  const input = freeze({
    version: 1,
    intro: {
      style: 'fade',
      durationMs: 1200,
      spec: { annotations: [{ ref: 'base', visible: false }] },
    },
    steps: [],
  });
  expect(validateSequence(input)).toEqual({ ok: true, value: input, warnings: [] });
  expect(value(sequenceSchedule(value(validateSequence(input))))).toEqual({
    start: 'manual',
    durationMs: 1200,
    intervals: [intro],
  });
});

it('preserves names, literal notes, point filters and dates without a chart', () => {
  const input = freeze({
    ...timeline,
    start: 'manual',
    intro: { style: 'none', durationMs: 0 },
    annotations: [
      {
        ...literal,
        connector: { type: 'curve', bend: -1, arrow: true },
        dot: { radius: 4, fill: 'red' },
        maxWidth: null,
        background: true,
        connectorOffset: { from: { dx: -1 }, to: { dy: 2 } },
      },
      {
        ...note,
        id: 'pt',
        point: {
          and: [
            {
              and: [
                { ...field, lt: 2 },
                { ...field, lte: 2 },
              ],
            },
            { ...field, gt: 0 },
            { ...field, gte: 1 },
            { ...field, range: [0, 1] },
            { ...field, valid: true },
          ],
        },
      },
      { id: 'r', type: 'range', y1: 0, y2: 2, labelAnchor: 'auto', fillPattern: 'hatch' },
      { id: 'l', type: 'refline', x: '2024-02-29', strokeDash: [1, 2], labelPlacement: 'outside' },
    ],
    steps: [
      {
        ...cut,
        name: 'intro',
        spec: {
          transform: [{ filter: { field: 'Region', oneOf: ['West', 'North'] } }],
          encoding: {
            x: { scale: { domain: ['2024-02-29T15:00:00+01:00', '2024-02-29T14:01:00Z'] } },
            y: { scale: { domain: [0, 2] } },
          },
        },
      },
      { ...cut, id: 'last', name: 'intro', atMs: Number.MAX_SAFE_INTEGER },
    ],
  });
  expect(validateSequence(input)).toStrictEqual({ ok: true, value: input, warnings: [] });
});

it.each([
  [null, 'sequence'],
  [{ ...timeline, steps: [{ id: 'b', atMs: 1, durationMs: 0 }] }, 'steps[0].spec', 'b'],
  [[], 'sequence'],
  [{}, 'version'],
  [{ version: 1 }, 'steps'],
  [{ ...timeline, steps: null }, 'steps'],
  [{ ...timeline, version: 2 }, 'version'],
  [{ ...timeline, exitMs: 5 }, 'exitMs'],
  [{ ...timeline, steps: [null] }, 'steps[0]'],
  [{ ...timeline, intro: [] }, 'intro', 'intro'],
  [{ ...timeline, intro: { style: 'draw' } }, 'intro.durationMs', 'intro'],
  [
    { ...timeline, intro: { style: 'none', durationMs: 0, spec: { mark: 'bar' } } },
    'intro.spec.mark',
    'intro',
  ],
  [{ ...timeline, annotations: [literal, literal] }, 'annotations[1].id'],
] as const)('rejects invalid companion %# %j', rejects);

const whole = `Use an integer from 0 to ${Number.MAX_SAFE_INTEGER}.`;
const unique = [
  'Destination IDs must be unique.',
  'Choose an unused ID other than intro.',
] as const;
it.each([
  [
    { ...timeline, intro: { style: 'none', durationMs: 0 }, steps: [] },
    'steps',
    undefined,
    'The timeline has no effect.',
    'Add a step or give the opening a positive duration.',
  ],
  [
    { version: 1, steps: [] },
    'steps',
    undefined,
    'The timeline has no effect.',
    'Add a step or give the opening a positive duration.',
  ],
  [
    { ...timeline, start: 'auto' },
    'start',
    undefined,
    'Unknown start mode.',
    'Choose manual or visible.',
  ],
  [
    { ...timeline, intro: { style: 'grow', durationMs: 0 } },
    'intro.style',
    'intro',
    'Unknown opening style.',
    'Choose none, fade or draw.',
  ],
  [
    { ...timeline, intro: { style: 'fade', durationMs: -1 } },
    'intro.durationMs',
    'intro',
    'Expected nonnegative whole milliseconds.',
    whole,
  ],
  [
    { ...timeline, intro: { style: 'draw', durationMs: 2 ** 53 } },
    'intro.durationMs',
    'intro',
    'Expected nonnegative whole milliseconds.',
    whole,
  ],
  [
    { ...timeline, intro: { style: 'none', durationMs: 1 } },
    'intro.durationMs',
    'intro',
    'An opening without motion takes zero time.',
    'Set durationMs to 0 or choose fade or draw.',
  ],
  [
    {
      ...timeline,
      steps: [
        { ...cut, id: '__proto__' },
        { ...cut, id: '__proto__', atMs: 1 },
      ],
    },
    'steps[1].id',
    '__proto__',
    ...unique,
  ],
  [{ ...timeline, steps: [cut, { ...cut, atMs: 1 }] }, 'steps[1].id', 'cut', ...unique],
  [
    { ...timeline, intro: { style: 'draw', durationMs: 1 } },
    'steps[0].atMs',
    'cut',
    'The start at 0 ms overlaps or precedes intro.',
    'Set atMs to 1 or later.',
  ],
  [
    { ...timeline, steps: [cut, { ...cut, id: 'b' }] },
    'steps[1].atMs',
    'b',
    'The start at 0 ms overlaps or precedes cut.',
    'Set atMs to 1 or later.',
  ],
  [
    {
      ...timeline,
      steps: [
        { ...cut, atMs: 2 },
        { ...cut, id: 'b', atMs: 1 },
      ],
    },
    'steps[1].atMs',
    'b',
    'The start at 1 ms overlaps or precedes cut.',
    'Set atMs to 3 or later.',
  ],
] as const)('refuses a mistimed companion %# %j', mistimed);

it.each([
  [{ id: '  ' }, 'id'],
  [{ id: 1 }, 'id'],
  [{ name: false }, 'name'],
  [{ atMs: NaN }, 'atMs'],
  [{ atMs: '0' }, 'atMs'],
  [{ durationMs: Infinity }, 'durationMs'],
  [{ durationMs: null }, 'durationMs'],
  [{ spec: null }, 'spec'],
  [{ exitMs: 5 }, 'exitMs'],
] as const)('rejects invalid step %# %j', (patch, path) => {
  const step = { ...cut, ...patch };
  rejects(
    { ...timeline, steps: [step] },
    `steps[0].${path}`,
    typeof step.id === 'string' && step.id.trim() ? step.id : undefined,
  );
});

it.each([
  [{ id: 'intro' }, 'id', ...unique],
  [{ ease: 'snap' }, 'ease', 'Unknown motion curve.', 'Choose smooth or gentle.'],
  [{ atMs: -1 }, 'atMs', 'Expected nonnegative whole milliseconds.', whole],
  [{ atMs: 2 ** 53 }, 'atMs', 'Expected nonnegative whole milliseconds.', whole],
  [{ durationMs: 0.1 }, 'durationMs', 'Expected nonnegative whole milliseconds.', whole],
  [
    { atMs: Number.MAX_SAFE_INTEGER, durationMs: 1 },
    'durationMs',
    'The end time exceeds the safe integer limit.',
    'Use at most 0 ms.',
  ],
] as const)('refuses a mistimed step %# %j', (patch, path, message, suggestion) => {
  const step = { ...cut, ...patch };
  mistimed({ ...timeline, steps: [step] }, `steps[0].${path}`, step.id, message, suggestion);
});

const transform = (filter: unknown) => ({ transform: [{ filter }] });
const domain = (axis: string, bounds: unknown) => ({
  encoding: { [axis]: { scale: { domain: bounds } } },
});
it.each([
  [{ data: [] }, 'data'],
  [{ encoding: { x: { scale: {} } } }, 'encoding.x.scale.domain'],
  [
    { encoding: { x: { scale: { domain: ['2024-01-01', '2024-01-02'], nice: false } } } },
    'encoding.x.scale.nice',
  ],
  [domain('x', ['2024-02-29T24:00:00Z', '2024-03-02']), 'encoding.x.scale.domain[0]'],
  [domain('x', ['2024-02-29T09:00:00-05:00', '2024-02-29T14:00:00Z']), 'encoding.x.scale.domain'],
  [transform({ ...field, equal: 1, oneOf: [1] }), 'transform[0].filter.oneOf'],
  [{ mark: 'bar' }, 'mark'],
  [{ encoding: [] }, 'encoding'],
  [{ encoding: { color: {} } }, 'encoding.color'],
  [{ encoding: { x: { field: 'Date' } } }, 'encoding.x.field'],
  [{ encoding: { y: { scale: { type: 'log' } } } }, 'encoding.y.scale.type'],
  [{ encoding: { y: { scale: { domain: 'filtered', nice: 'true' } } } }, 'encoding.y.scale.nice'],
  [{ encoding: { y: { scale: { domain: 'filtered', zero: null } } } }, 'encoding.y.scale.zero'],
  [domain('y', [1]), 'encoding.y.scale.domain'],
  [domain('y', [1, 1]), 'encoding.y.scale.domain'],
  [domain('y', [1, Infinity]), 'encoding.y.scale.domain[1]'],
  [domain('y', [-1e308, 1e308]), 'encoding.y.scale.domain'],
  [domain('x', ['2023-02-29', '2024-02-01']), 'encoding.x.scale.domain[0]'],
  [domain('x', ['2024-02-29', '2024-04-31T00:00Z']), 'encoding.x.scale.domain[1]'],
  [domain('x', ['2024-02-29', '03/04/2024']), 'encoding.x.scale.domain[1]'],
  [domain('x', ['2024-03-01', '2024-02-29']), 'encoding.x.scale.domain'],
  [{ transform: [] }, 'transform'],
  [{ transform: [{}, {}] }, 'transform'],
  [{ transform: [{ fold: [] }] }, 'transform[0].fold'],
  [transform({ field: '', equal: 1 }), 'transform[0].filter.field'],
  [transform(field), 'transform[0].filter'],
  [transform({ ...field, gt: 1 }), 'transform[0].filter.gt'],
  [transform({ ...field, equal: null }), 'transform[0].filter.equal'],
  [transform({ ...field, oneOf: [] }), 'transform[0].filter.oneOf'],
  [transform({ ...field, oneOf: [1, {}] }), 'transform[0].filter.oneOf[1]'],
  [{ annotations: [{ ref: ' ' }] }, 'annotations[0].ref'],
  [{ annotations: [{ ref: 'a', visible: 1 }] }, 'annotations[0].visible'],
  [{ annotations: [{ ref: 'a' }, { ref: 'a' }] }, 'annotations[1].ref'],
] as const)('rejects invalid view %# %j', (spec, path) =>
  rejects({ ...timeline, steps: [{ ...cut, spec }] }, `steps[0].spec.${path}`, 'cut'));

it.each([
  [null, ''],
  [{ ...note, x: '2024-03-01' }, '.y'],
  [{ ...literal, connector: { arrow: true } }, '.connector.type'],
  [{ ...literal, dot: { stroke: 'url(https://example.invalid/)' } }, '.dot.stroke'],
  [{ ...literal, maxWidth: 0 }, '.maxWidth'],
  [{ ...literal, subtitle: [] }, '.subtitle'],
  [{ ...literal, halo: 1 }, '.halo'],
  [{ id: 'l', type: 'refline' }, ''],
  [{ id: 'l', type: 'refline', y: 0, labelPlacement: 'left' }, '.labelPlacement'],
  [{ id: 'r', type: 'range', y1: 1, y2: 2, x2: '2024-04-01' }, '.x1'],
  [{ ...literal, id: '' }, '.id'],
  [{ ...literal, type: 'rule' }, '.type'],
  [{ ...literal, text: 2 }, '.text'],
  [{ ...literal, x: '2024-02-30' }, '.x'],
  [{ ...literal, y: 'NaN' }, '.y'],
  [{ ...literal, point: field }, '.x'],
  [{ ...literal, dot: { radius: '1' } }, '.dot.radius'],
  [{ ...literal, connectorOffset: { to: { dz: 2 } } }, '.connectorOffset.to.dz'],
  [{ ...literal, offset: { dx: null } }, '.offset.dx'],
  [{ ...literal, connector: { type: 'curve', bend: 2 } }, '.connector.bend'],
  [{ ...literal, connector: { type: 'curve', arrow: 1 } }, '.connector.arrow'],
  [{ ...literal, opacity: 1.1 }, '.opacity'],
  [{ ...literal, background: false }, '.background'],
  [{ ...literal, fill: 'url(https://invalid.example/)' }, '.fill'],
  [{ ...literal, subtitleFontSize: 0 }, '.subtitleFontSize'],
  [{ ...literal, responsive: 'show' }, '.responsive'],
  [{ id: 'r', type: 'range', y1: 0, y2: 1, fillPattern: 'auto' }, '.fillPattern'],
  [{ id: 'r', type: 'range' }, ''],
  [{ id: 'r', type: 'range', x1: '2024-04-01' }, '.x2'],
  [{ id: 'r', type: 'range', y1: 2, y2: 1 }, '.y2'],
  [{ id: 'l', type: 'refline', x: 2024, y: 2 }, '.y'],
  [{ id: 'l', type: 'refline', y: 2, strokeDash: [1, -1] }, '.strokeDash[1]'],
] as const)('rejects invalid annotation %# %j', (annotation, path) =>
  rejects({ ...timeline, annotations: [annotation] }, `annotations[0]${path}`));

it.each([
  [{}, '.field'],
  [{ and: [{ ...field, oneOf: [false, 'A', Infinity] }] }, '.and[0].oneOf[2]'],
  [{ and: [{ ...field, valid: true }], field: 'Rate' }, '.field'],
  [{ and: [] }, '.and'],
  [{ and: { field } }, '.and'],
  [{ and: [null] }, '.and[0]'],
  [{ and: [{ ...field, valid: 0 }] }, '.and[0].valid'],
  [{ or: [] }, '.or'],
  [{ ...field, equal: 1, lt: 2 }, '.lt'],
  [{ ...field, gte: '3' }, '.gte'],
  [{ ...field, range: [3, 1] }, '.range'],
  [{ ...field, range: [0, NaN] }, '.range[1]'],
] as const)('rejects invalid point %# %j', (point, path) =>
  rejects({ ...timeline, annotations: [{ ...note, point }] }, `annotations[0].point${path}`));

it('rejects excessive point nesting before the recursive evaluator can exhaust its stack', () => {
  let point: unknown = { ...field, equal: 1 };
  for (let depth = 0; depth < 129; depth++) point = { and: [point] };
  rejects(
    { ...timeline, annotations: [{ ...note, point }] },
    `annotations[0].point${'.and[0]'.repeat(129)}`,
  );
});

it.each(['2024', '2024-04'])('accepts a chart literal temporal anchor %s', (x) => {
  const input = sequence();
  input.annotations = [{ type: 'text', id: 'a', text: 'Target', x, y: 20 }];
  expect(validateSequence(input)).toEqual({ ok: true, value: input, warnings: [] });
});
