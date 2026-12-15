/** Static entry has no browser globals or scheduled work. */
import { expect, it } from 'vitest';
import { rates, sequence } from '../../../../../examples/src/data/chart-sequences';
import { renderSequenceStepSVG } from '../../../dist/static.js';

it('renders a requested still in Node and locates a missing step', () => {
  const result = renderSequenceStepSVG(rates(), sequence(), 'zoom', {
    idPrefix: 'report',
    width: 320,
    height: 420,
  });
  if (!result.ok) throw Error(JSON.stringify(result.diagnostics));
  expect(result.value).toContain('April low');
  expect(result.value).toContain('data-oc-plot-clip');
  expect(result.value).toContain('report');
  expect(result.value).not.toContain('oc-animate');
  expect(renderSequenceStepSVG(rates(), sequence(), 'bogus')).toMatchObject({
    ok: false,
    diagnostics: [{ code: 'unknown-step', path: 'id' }],
  });
});
