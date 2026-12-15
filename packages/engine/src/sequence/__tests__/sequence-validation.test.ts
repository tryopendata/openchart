import { expect, it } from 'vitest';
import { validateSequence } from '../validate';
import { sequence } from './rates';

it('accepts a portable companion and refuses overlaps at the authored step', () => {
  const input = sequence();
  expect(validateSequence(input)).toEqual({ ok: true, value: input, warnings: [] });
  input.steps[2].atMs = 5500;
  expect(validateSequence(input)).toEqual({
    ok: false,
    diagnostics: [
      {
        stepId: 'zoom',
        code: expect.any(String),
        path: 'steps[2].atMs',
        message: expect.any(String),
        suggestion: expect.stringContaining('5800'),
      },
    ],
  });
});
