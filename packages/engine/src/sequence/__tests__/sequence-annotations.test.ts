/** Sequence notes: base-relative visibility and observation binding at each destination. */

import type {
  Annotation,
  ChartSpec,
  SequenceAnnotation,
  SequenceReference,
} from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart } from '../../compile';
import { resolveSequenceAnnotations } from '../annotations';
import { prepareBase } from '../base';
import { context, north, rates, sequence, value, zoom } from './rates';

it('resolves the note against the selected April observation after folding', () => {
  const notes = value(
    resolveSequenceAnnotations(context(), north(), zoom, sequence().annotations!, [{ ref: 'low' }]),
  );
  expect(notes.map((n) => (n.type === 'text' ? [n.id, n.x, n.y, n.text] : n))).toEqual([
    ['low', '2024-04-01', 42, 'April low'],
  ]);
});

function freeze<T>(input: T): T {
  if (input && typeof input === 'object' && !Object.isFrozen(input)) {
    Object.freeze(input);
    for (const child of Object.values(input)) freeze(child);
  }
  return input;
}

const april = '2024-04-01';
const fixed = { id: 'fixed', type: 'text', x: april, y: 42, text: 'Original' } as const;
const low = { id: 'low', type: 'text', x: april, y: 42, text: 'April low' } as const;
const definitions = freeze(sequence().annotations!);
const spring = {
  id: 'spring',
  type: 'range',
  x1: '2024-03-01',
  x2: '2024-06-01',
  label: 'Spring',
  opacity: 0.1,
};
const selected = freeze(north());
const source = freeze(context());

function resolve(
  refs: SequenceReference[],
  notes = definitions,
  chart = source,
  selection = selected,
  domains = structuredClone(zoom),
) {
  return resolveSequenceAnnotations(
    chart,
    freeze(selection),
    freeze(domains),
    freeze(notes),
    freeze(refs),
  );
}

function chartWith(annotations: Annotation[], compact?: Annotation[], width = 640) {
  const spec = { ...rates(), annotations, overrides: { compact: { annotations: compact } } };
  return freeze(value(prepareBase(freeze(spec), { width, height: 420 })));
}

function problem(code: string, path: string) {
  return {
    ok: false,
    diagnostics: [
      { code, path, message: expect.stringMatching(/\S/), suggestion: expect.stringMatching(/\S/) },
    ],
  };
}

it('starts and returns with only base notes, applying intro visibility by ID in authored order', () => {
  const other = { ...fixed, id: 'constructor', x: '2024-06-01' };
  const chart = chartWith([other, fixed]);
  const destination = (refs: SequenceReference[]) => resolve(refs, definitions, chart);
  const initial = { ok: true, value: [other, fixed], warnings: [] };
  expect(destination([])).toEqual(initial);
  expect(
    destination([{ ref: 'fixed' }, { ref: 'constructor' }, { ref: 'low', visible: false }]),
  ).toEqual(initial);
  expect(
    destination([{ ref: 'low' }, { ref: 'fixed', visible: false }, { ref: 'spring' }]),
  ).toEqual({ ok: true, value: [other, spring, low], warnings: [] });
  expect(destination([])).toEqual(initial);
});

it('normalizes the active replacement and permits the same base ID across widths', () => {
  const mobile = { type: 'range', id: 'fixed', x1: april, x2: '2024-05-01' } as const;
  const chart = chartWith([fixed], [mobile], 320);
  expect(resolve([{ ref: 'fixed' }], definitions, chart)).toEqual({
    ok: true,
    value: [{ ...mobile, opacity: 0.1 }],
    warnings: [],
  });
});

it('reports an absent reference even when the step requests hiding it', () => {
  expect(
    resolve(
      [{ ref: 'low' }, { ref: 'fixed', visible: false }],
      definitions,
      chartWith([fixed], [], 320),
    ),
  ).toEqual(problem('unknown-annotation', 'spec.annotations[1].ref'));
});

it('rejects contradictory references at the second occurrence', () => {
  expect(resolve([{ ref: 'low' }, { ref: 'low', visible: false }])).toEqual(
    problem('duplicate-reference', 'spec.annotations[1].ref'),
  );
});

it.each([
  ['top-level', chartWith([low], [], 320)],
  ['compact', chartWith([], [low])],
] as const)('reserves IDs in inactive %s annotations even without references', (_, chart) => {
  expect(resolve([], definitions, chart)).toEqual(
    problem('annotation-collision', 'annotations[1].id'),
  );
});

it.each([
  ['missing', undefined],
  ['blank', '  '],
] as const)('requires stable base IDs (%s)', (_, id) => {
  const chart = chartWith([{ ...fixed, id } as Annotation]);
  expect(resolve([], [], chart)).toEqual(
    problem('invalid-annotation-id', 'base.annotations[0].id'),
  );
});

it('rejects a non-string annotation ID before resolving any sequence step', () => {
  const input = { ...rates(), annotations: [{ ...fixed, id: 12 }] };
  const result = prepareBase(freeze(input), { width: 640, height: 420 });
  expect(result).toMatchObject({
    ok: false,
    diagnostics: [
      {
        code: 'invalid-base',
        path: 'base',
        message: 'Invalid spec:\nExpected string at /annotations/0/id, got 12',
      },
    ],
  });
});

it('locates a duplicate at its authored breakpoint', () => {
  expect(resolve([], [], chartWith([], [fixed, fixed], 320))).toEqual(
    problem('duplicate-annotation-id', 'base.overrides.compact.annotations[1].id'),
  );
});

it('rejects duplicate temporary IDs before any note is shown', () => {
  expect(resolve([], [fixed, fixed])).toEqual(
    problem('duplicate-annotation-id', 'annotations[1].id'),
  );
});

it('resolves refreshed long rows without moving a literal note', () => {
  const spec = rates(true);
  for (const row of spec.data) if (row.Region === 'North' && row.Date === april) row.Rate = 44;
  const chart = freeze(value(prepareBase(freeze(spec))));
  const selection = {
    ...selected,
    rows: chart.prepared.chartSpec.data.filter((row) => row.Region === 'North'),
  };
  expect(
    resolve([{ ref: 'low' }, { ref: 'fixed' }], [...definitions, fixed], chart, selection),
  ).toEqual({ ok: true, value: [{ ...low, y: 44 }, fixed], warnings: [] });
});

it('matches only plotted rows, including both domain edges, using the actual fields', () => {
  const spec: ChartSpec = {
    mark: 'line',
    data: rates(true).data.map(({ Date: when, Rate, Region }) => ({
      when,
      amount: String(Rate),
      Region,
    })),
    encoding: {
      x: { field: 'when', type: 'temporal' },
      y: { field: 'amount', type: 'quantitative' },
      color: { field: 'Region', type: 'nominal' },
    },
  };
  const chart = freeze(value(prepareBase(freeze(spec))));
  const point = { field: 'amount', range: [7, 58] as [number, number] };
  const notes: SequenceAnnotation[] = [{ id: 'low', type: 'text', text: 'April low', point }];
  const selection = { series: chart.base.series, hidden: [], rows: chart.prepared.chartSpec.data };
  const domains = {
    x: [Date.UTC(2024, 3, 1), Date.UTC(2024, 4, 1)],
    y: [20, 42],
  } satisfies typeof zoom;
  expect(resolve([{ ref: 'low' }], notes, chart, selection, domains)).toEqual({
    ok: true,
    value: [low],
    warnings: [],
  });
});

it.each([
  ['missing', selected.rows.filter((row) => row.Date !== april)],
  ['nonfinite', [{ Date: april, Region: 'North', Rate: Infinity }]],
  ['gap', [{ Date: april, Region: 'North', Rate: null }]],
  ['outside y', [{ Date: april, Region: 'North', Rate: 60 }]],
] as const)('reports the definition for an unusable observation (%s)', (_, rows) => {
  const selection = { ...selected, rows: [...rows] };
  expect(resolve([{ ref: 'low' }], definitions, source, selection)).toEqual(
    problem('unresolved-point', 'annotations[1].point'),
  );
});

it('excludes a filtered series even when its point lies within the axes', () => {
  const rows = source.prepared.chartSpec.data.filter((row) => row.Region === 'West');
  const west = { series: ['West'], hidden: ['South', 'North'], rows };
  expect(resolve([{ ref: 'low' }], definitions, source, west, source.base.domains)).toEqual(
    problem('unresolved-point', 'annotations[1].point'),
  );
});

it('refuses to choose between duplicate plotted observations', () => {
  const rows = [...selected.rows, { Date: april, Region: 'North', Rate: 44 }];
  expect(resolve([{ ref: 'low' }], definitions, source, { ...selected, rows })).toEqual(
    problem('ambiguous-point', 'annotations[1].point'),
  );
});

it('preserves normalization warnings at the definition index', () => {
  const note = { ...fixed, connector: { type: 'straight', bend: 0.5 } } as const;
  expect(resolve([{ ref: 'fixed' }], [...definitions, note])).toEqual({
    ok: true,
    value: [note],
    warnings: [
      {
        code: 'chart-warning',
        path: 'annotations[2]',
        message: 'Annotation connector.bend is ignored unless connector.type is curve.',
        suggestion: expect.stringMatching(/\S/),
      },
    ],
  });
});

for (const axisTick of [12, 14]) {
  it.each([
    330, 360, 680,
  ])(`preserves phone hiding and compact demotion at %i (ticks ${axisTick})`, (width) => {
    const notes: SequenceAnnotation[] = [{ ...definitions[0], responsive: 'hide' }, definitions[1]];
    const annotations = value(resolve([{ ref: 'low' }, { ref: 'spring' }], notes));
    const chart = compileChart(
      freeze({ ...rates(), annotations, responsive: { compactAnnotationLimit: 0 } }),
      { width, height: 420, theme: { fonts: { sizes: { axisTick } } } },
    );
    expect(chart.annotations.map((note) => [note.id, note.footnoteIndex])).toEqual(
      width < 400
        ? [['low', 1]]
        : [
            ['spring', undefined],
            ['low', undefined],
          ],
    );
    expect(chart.chrome.footnotes?.map((n) => [n.specIndex, n.text]) ?? []).toEqual(
      width < 400 ? [[1, 'April low']] : [],
    );
  });
}
