import { expect, it } from 'vitest';
import { prepareSequence, sequenceCapability } from '../../index';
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

it('refuses a later moving pair whose per-series point keys would change after filtering', () => {
  const base = rates();
  base.mark = { type: 'line', point: true };
  base.encoding.key = { field: 'Date', type: 'temporal' };
  const result = prepareSequence(base, sequence());
  expect(result).toMatchObject({
    ok: false,
    diagnostics: [{ code: 'unsupported-transition', stepId: 'focus', path: 'steps[1].spec' }],
  });
  expect(value(prepareSequence({ ...base, animation: false }, sequence())).motion).toBe(false);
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
