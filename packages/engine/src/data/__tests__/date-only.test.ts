import { describe, expect, it } from 'vitest';
import { isDateOnlyField } from '../date-only';

describe('date-only fields', () => {
  it('ignores missing, blank and unparseable strings', () => {
    expect(
      isDateOnlyField(
        [
          { date: '2021' },
          { date: '2020-03' },
          { date: '2021-01-01' },
          { date: null },
          {},
          { date: '' },
          { date: '  \t' },
          { date: 'n/a' },
          { date: '2021-99' },
        ],
        'date',
      ),
    ).toBe(true);
  });

  it('returns false when no usable values remain', () => {
    expect(
      isDateOnlyField([{ date: null }, {}, { date: '' }, { date: '  ' }, { date: 'n/a' }], 'date'),
    ).toBe(false);
    expect(isDateOnlyField([], 'date')).toBe(false);
  });

  it.each([
    new Date('2021-01-01T00:00:00Z'),
    1609459200000,
    '2021-01-01T00:00',
    {},
    false,
  ])('rejects a usable non-date-only value %s', (value) => {
    expect(isDateOnlyField([{ date: '2021-01-01' }, { date: value }], 'date')).toBe(false);
  });
});
