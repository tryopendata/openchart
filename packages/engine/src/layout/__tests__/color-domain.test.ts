import { describe, expect, it } from 'vitest';
import { completeColorDomain } from '../color-domain';

describe('complete categorical color domains', () => {
  it('keeps authored order and appends first-seen observed categories', () => {
    expect(completeColorDomain(['B', 'A'], ['A', 'C', 'B', 'D', 'C'])).toEqual([
      'B',
      'A',
      'C',
      'D',
    ]);
  });
  it('deduplicates string representations across authored and observed values', () => {
    expect(completeColorDomain([1, '1', '2'], ['2', 2, 3, '3'])).toEqual(['1', '2', '3']);
  });
  it('handles an empty authored or observed domain', () => {
    expect(completeColorDomain([], ['B', 'A', 'B'])).toEqual(['B', 'A']);
    expect(completeColorDomain(['B', 'A'], [])).toEqual(['B', 'A']);
  });
});
