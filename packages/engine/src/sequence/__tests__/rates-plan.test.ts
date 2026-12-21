import { expect, it } from 'vitest';
import { prepareSequence, sequenceCapability } from '../../index';
import { preflight } from '../preflight';
import { rates, sequence, value, zoom } from './rates';

it.each([true, false])('resolves independent destinations without playback (long=%s)', (long) => {
  const input = sequence();
  const base = rates(long);
  const plan = value(prepareSequence(base, input));
  expect(plan.durationMs).toBe(10900);
  const target = value(plan.resolveStep('zoom'));
  expect([target.domains, target.series, target.layout.annotations.map((a) => a.id)]).toEqual([
    zoom,
    ['North'],
    ['spring', 'low'],
  ]);
  expect(value(plan.resolveStep('return'))).toEqual({ ...plan.base, id: 'return' });
  input.steps.splice(1, 1);
  expect(value(value(prepareSequence(base, input)).resolveStep('zoom')).domains).toEqual(zoom);
});

it('separates unusual step names from object properties and diagnoses a stale selection', () => {
  const input = sequence();
  input.steps[3].id = '__proto__';
  const plan = value(prepareSequence(rates(), input));
  expect(value(plan.resolveStep('__proto__'))).toEqual({ ...plan.base, id: '__proto__' });
  expect(plan.resolveStep('constructor')).toMatchObject({
    ok: false,
    diagnostics: [{ code: 'unknown-step', path: 'id', stepId: 'constructor' }],
  });
  input.steps[2].spec.transform = [{ filter: { field: 'Region', equal: 'East' } }];
  expect(prepareSequence(rates(), input)).toMatchObject({
    ok: false,
    diagnostics: [{ path: expect.stringMatching(/^steps\[2\]\.spec\.transform/), stepId: 'zoom' }],
  });
});

it('uses the current observation after refresh and keeps motion-off destinations addressable', () => {
  const base = rates();
  base.animation = false;
  if (!Array.isArray(base.data)) throw new Error('Expected rows');
  base.data[3].North = 44;
  const plan = value(prepareSequence(base, sequence(), { width: 320, height: 420 }));
  expect(plan.motion).toBe(false);
  expect(value(plan.resolveStep('zoom')).annotations).toContainEqual(
    expect.objectContaining({ id: 'low', x: '2024-04-01', y: 44 }),
  );
});

it('diagnoses an unselectable identity after transforms', () => {
  const base = rates(true);
  if (!Array.isArray(base.data)) throw new Error('Expected rows');
  base.data[0].Region = null;
  expect(prepareSequence(base, sequence())).toMatchObject({
    ok: false,
    diagnostics: [{ code: 'invalid-series', path: 'base.encoding.color.field' }],
  });
});

it('preserves the measurement failure for diagnosis without publishing a partial plan', () => {
  const cause = new Error('lost font context');
  const result = prepareSequence(rates(), sequence(), {
    width: 640,
    height: 420,
    measureText: () => {
      throw cause;
    },
  });
  expect(result).toMatchObject({
    ok: false,
    diagnostics: [{ code: 'invalid-base', path: 'base', message: cause.message, cause }],
  });
});

it('preserves explicit point keys across filtering and refuses an ambiguous pair', () => {
  const base = rates();
  base.mark = { type: 'line', point: true };
  base.encoding.key = { field: 'Date', type: 'temporal' };
  const plan = value(prepareSequence(base, sequence()));
  const focus = value(plan.resolveStep('focus'));
  const keys = (target: typeof focus) =>
    target.drawMarks.flatMap((mark) =>
      mark.type === 'point' && mark.data.Region === 'North' ? [mark.key] : [],
    );
  expect(keys(focus)).toEqual(keys(plan.base));
  const first = plan.base.drawMarks.find((mark) => mark.type === 'point')!;
  const incorrect = focus.drawMarks.map((mark) =>
    mark.type === 'point' && mark.data.Date === '2024-01-01' ? { ...mark, key: first.key } : mark,
  );
  expect(preflight(plan.base, { ...focus, drawMarks: incorrect })).toMatchObject({
    ok: false,
    diagnostics: [{ code: 'unsupported-transition', path: 'spec' }],
  });
});

it('will not bind a point that is isolated by gaps when markers are disabled', () => {
  const base = rates();
  base.mark = { type: 'line', point: false };
  for (const row of base.data)
    if (row.Date === '2024-03-01' || row.Date === '2024-05-01') row.North = null;
  expect(prepareSequence(base, sequence())).toMatchObject({
    ok: false,
    diagnostics: [{ code: 'unresolved-point', stepId: 'zoom', path: 'annotations[1].point' }],
  });
});

it('rechecks effective references when the host narrows and preserves the original plan', () => {
  const base = rates();
  base.annotations = [{ id: 'full', type: 'refline', y: 50 }];
  base.overrides = { compact: { annotations: [] } };
  const input = sequence();
  input.intro!.spec = { annotations: [{ ref: 'full', visible: false }] };
  const wide = value(prepareSequence(base, input));
  expect(prepareSequence(base, input, { width: 320, height: 420 })).toMatchObject({
    ok: false,
    diagnostics: [
      { code: 'unknown-annotation', stepId: 'intro', path: 'intro.spec.annotations[0].ref' },
    ],
  });
  expect(value(wide.resolveStep('intro')).annotations).toEqual([]);
  expect(value(wide.resolveStep('return')).annotations.map((n) => n.id)).toEqual(['full']);
});

it('reports invalid base note IDs during authoring discovery', () => {
  const base = rates();
  base.annotations = [{ type: 'refline', y: 50 }];
  expect(sequenceCapability(base)).toMatchObject({
    ok: false,
    diagnostics: [{ code: 'invalid-annotation-id', path: 'base.annotations[0].id' }],
  });
});

it('rejects a window whose only observation is an isolated point with markers off', () => {
  const base = rates();
  base.mark = { type: 'line', point: false };
  for (const row of base.data)
    if (row.Date === '2024-03-01' || row.Date === '2024-05-01') row.North = null;
  const input = sequence();
  const view = input.steps[2].spec;
  view.annotations = [];
  view.encoding!.x!.scale.domain = ['2024-04-01', '2024-04-02'];
  expect(prepareSequence(base, input)).toMatchObject({
    ok: false,
    diagnostics: [
      { stepId: 'zoom', code: 'empty-window', path: 'steps[2].spec.encoding.x.scale.domain' },
    ],
  });
});

it('reports responsive warnings at the authored definition, even for a subset of notes', () => {
  const input = sequence();
  input.steps[2].spec.annotations = [{ ref: 'low' }];
  input.annotations![1].responsive = 'hide';
  const result = prepareSequence(rates(), input, { width: 320, height: 420 });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  expect(result.warnings).toContainEqual(
    expect.objectContaining({ stepId: 'zoom', code: 'annotation-hidden', path: 'annotations[1]' }),
  );
});

function crossingWindow(noteY: number) {
  const base = rates(true);
  base.data = ['2024-01-01', '2024-02-01'].map((date) => ({ Date: date, Region: 'A', Rate: 50 }));
  base.encoding.y!.scale = { domain: [0, 100] };
  const plan = value(
    prepareSequence(base, {
      version: 1,
      annotations: [{ id: 'a', type: 'text', text: 'January note', x: '2024-01-13', y: noteY }],
      steps: [
        {
          atMs: 1,
          durationMs: 0,
          id: 'step',
          spec: {
            encoding: { x: { scale: { domain: ['2024-01-06', '2024-01-20'] } } },
            annotations: [{ ref: 'a' }],
          },
        },
      ],
    }),
  );
  return value(plan.resolveStep('step'));
}

it('matches the marker to the visible line with both observations off screen', () => {
  const target = crossingWindow(50);
  const line = target.drawMarks.find((m) => m.type === 'line')!;
  expect(target.layout.annotations[0].dot).toMatchObject({
    radius: 4,
    fill: line.stroke,
    stroke: '#ffffff',
    strokeWidth: 2,
  });
  expect(target.layout.marks.find((m) => m.type === 'line')!.points).toEqual([]);
});

it('places a label clear of a line crossing the frame with both observations off screen', () => {
  const target = crossingWindow(40);
  const y = target.drawMarks.find((m) => m.type === 'line')!.points[0].y;
  const bounds = target.layout.annotations[0].label!.bounds;
  expect(bounds.y > y || bounds.y + bounds.height < y).toBe(true);
  expect(target.layout.marks.find((m) => m.type === 'line')!.data).toEqual([]);
});

it.each([
  'base',
  'compact',
])('reports the disposition of %s notes on the opening and empty return view', (source) => {
  const base = rates();
  const note = {
    id: 'peak',
    type: 'text',
    text: 'Peak',
    x: '2024-01-01',
    y: 51,
    responsive: 'hide',
  } as const;
  // A breakpoint replacement is always inline, so exercise an unplaceable anchor there.
  if (source === 'compact')
    base.overrides = { compact: { annotations: [{ ...note, x: 'not a date' }] } };
  else base.annotations = [note];
  const result = prepareSequence(
    base,
    { version: 1, steps: [{ id: 'return', atMs: 100, durationMs: 100, spec: {} }] },
    { width: 320, height: 420 },
  );
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  const path =
    source === 'compact' ? 'base.overrides.compact.annotations[0]' : 'base.annotations[0]';
  const code = source === 'compact' ? 'annotation-unplaced' : 'annotation-hidden';
  expect(result.warnings.filter((d) => d.code === code)).toMatchObject([
    { stepId: 'intro', path },
    { stepId: 'return', path },
  ]);
  expect(value(result.value.resolveStep('return'))).toEqual({ ...result.value.base, id: 'return' });
});

it.each([
  'entering',
  'leaving',
])('refuses nonfinite projection for a line %s the plot but allows a cut', (direction) => {
  const base = rates(true);
  base.data = ['2024-01-01', '2024-02-01'].flatMap((date, i) => [
    { Date: date, Region: 'A', Rate: i },
    { Date: date, Region: 'B', Rate: 1e307 },
  ]);
  base.encoding.y!.scale = { domain: [0, 1e307] };
  const focus = {
    transform: [{ filter: { field: 'Region', equal: 'A' } }],
    encoding: { y: { scale: { domain: [0, 1] } } },
  };
  const entering = direction === 'entering';
  const prepare = (durationMs: number) =>
    prepareSequence(base, {
      version: 1,
      intro: { style: 'none', durationMs: 0, spec: entering ? focus : {} },
      steps: [{ id: 'swap', atMs: 100, durationMs, spec: entering ? {} : focus }],
    });
  const cut = value(prepare(0));
  expect(value(cut.resolveStep('swap')).series).toEqual(entering ? ['A', 'B'] : ['A']);
  const moving = prepare(500);
  expect(!moving.ok && moving.diagnostics).toMatchObject([
    { code: 'unsupported-transition', stepId: 'swap', path: 'steps[0].spec' },
  ]);
});
