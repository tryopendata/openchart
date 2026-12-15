import { expect, it } from 'vitest';
import { resolveDomains } from '../domains';
import { context, north, sequence, value, zoom } from './rates';

it('fits before zoom and preserves inherited axes', () => {
  const c = context();
  expect(value(resolveDomains(c, north(), sequence().steps[2].spec))).toEqual(zoom);
  expect(value(resolveDomains(c, north(), {}))).toEqual(c.base.domains);
});
