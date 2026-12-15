/** Live report exports use the requested destination and never borrow an in-flight SVG. */
import { expect, it } from 'vitest';
import { example, value } from '../../../test/sequence-scenes';
import { createContainer } from '../../__test-fixtures__/dom';
import { renderChartSVG } from '../../svg-renderer';
import { exportTargetSVG } from '../export';

it('exports the zoom with clean plot clipping and keeps the original chart intact', () => {
  const plan = example();
  const host = createContainer();
  renderChartSVG(plan.base.layout, host);
  const before = host.innerHTML;
  const svg = value(exportTargetSVG(host, plan, value(plan.resolveStep('zoom'))));
  expect(svg).toContain('April low');
  expect(svg).toContain('data-oc-plot-clip');
  expect(svg).not.toContain('oc-ghost');
  expect(host.innerHTML).toEqual(before);
  host.remove();
});
