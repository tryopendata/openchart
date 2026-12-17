import { expect, it } from 'vitest';
import { prepareSequence } from '../../index';
import { rates, sequence, value } from './rates';

it('resolves source and companion paint in the same scope before projecting steps', () => {
  const base = rates();
  base.theme = { colors: { text: 'var(--ink, #152034)' } };
  const input = sequence();
  const note = input.annotations![0];
  note.fill = 'var(--oc-text)';
  const plan = value(prepareSequence(base, input));
  const zoom = value(plan.resolveStep('zoom'));
  expect([
    plan.base.layout.theme.colors.text,
    zoom.layout.theme.colors.text,
    zoom.annotations[0].fill,
  ]).toEqual(['#152034', '#152034', '#152034']);
  expect([base.theme.colors?.text, note.fill]).toEqual(['var(--ink, #152034)', 'var(--oc-text)']);
});

it('applies option precedence to the shared annotation without changing an external reference', () => {
  const input = sequence();
  input.annotations![0].fill = 'var(--oc-text)';
  input.annotations![1].fill = 'var(--publisher)';
  const plan = value(
    prepareSequence(rates(), input, {
      width: 680,
      height: 420,
      hostTheme: { '--oc-text': '#591823' },
      theme: { colors: { text: '#252932' } },
    }),
  );
  expect(value(plan.resolveStep('zoom')).annotations.map((a) => a.fill)).toEqual([
    '#252932',
    'var(--publisher)',
  ]);
});
