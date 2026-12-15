import { expect, it } from 'vitest';
import { prepareSequence } from '../../index';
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
