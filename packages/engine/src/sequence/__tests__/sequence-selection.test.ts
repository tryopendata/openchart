import { expect, it } from 'vitest';
import { sequenceCapability } from '../capability';
import { selectSeries } from '../selection';
import { context, north, rates, sequence, value } from './rates';

it('filters the regional field produced by fold and keeps the base order', () => {
  expect(value(sequenceCapability(rates())).series).toEqual(['South', 'North', 'West']);
  expect(value(selectSeries(context(), sequence().steps[1].spec))).toEqual(north());
});
