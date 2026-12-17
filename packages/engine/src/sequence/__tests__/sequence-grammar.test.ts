import { expect, it } from 'vitest';
import { sequenceGrammarFailure } from '../grammar';
import { validateSequence } from '../validate';
import { sequence } from './rates';

// validateSequence's own checks are stricter than the published grammar for every input
// found so far, so these cases call the grammar step directly to pin its reporting.
it('reports grammar errors with dotted paths, sequence codes and the destination step', () => {
  const input = sequence() as unknown as Record<string, unknown> & ReturnType<typeof sequence>;
  input.intro = { style: 'fade', durationMs: 1.5 };
  input.steps[0].id = ' ';
  input.steps[1].spec.encoding = { y: { scale: { domain: [0, 'x' as unknown as number] } } };
  input['a/b~c'] = 1;
  const before = structuredClone(input);

  expect(sequenceGrammarFailure(input)).toEqual({
    ok: false,
    diagnostics: [
      {
        code: 'invalid-sequence',
        path: 'intro.durationMs',
        message: 'Invalid value at intro.durationMs.',
        suggestion: 'Provide integer here.',
        stepId: 'intro',
      },
      {
        code: 'invalid-sequence',
        path: 'steps[0].id',
        message: 'Invalid value at steps[0].id.',
        suggestion: 'Use text that matches /\\S/.',
      },
      {
        code: 'invalid-sequence',
        path: 'steps[1].spec.encoding.y.scale.domain[1]',
        message: 'Invalid value at steps[1].spec.encoding.y.scale.domain[1].',
        suggestion: 'Provide number here.',
        stepId: 'focus',
      },
      {
        code: 'invalid-sequence',
        path: 'a/b~c',
        message: 'Invalid value at a/b~c.',
        suggestion: 'Remove it. Allowed fields: version, start, intro, annotations or steps.',
      },
    ],
  });
  expect(input).toEqual(before);
});

it('accepts a valid companion and leaves validateSequence returning the original value', () => {
  const input = sequence();
  expect(sequenceGrammarFailure(input as unknown as Record<string, unknown>)).toBeUndefined();
  const result = validateSequence(input);
  expect(result).toEqual({ ok: true, value: input, warnings: [] });
  expect(result.ok && result.value).toBe(input);
});

// The targeted check and the grammar both own this rule; either one keeps it rejected.
it('rejects a non-numeric note font weight at its dotted path', () => {
  const input = sequence();
  input.annotations = [
    { id: 'peak', type: 'text', x: '2024-04-01', y: 50, text: 'Peak', fontWeight: 'bold' as never },
  ];
  expect(validateSequence(input)).toEqual({
    ok: false,
    diagnostics: [
      {
        code: 'invalid-sequence',
        path: 'annotations[0].fontWeight',
        message: 'Invalid value at annotations[0].fontWeight.',
        suggestion: expect.any(String),
      },
    ],
  });
});
