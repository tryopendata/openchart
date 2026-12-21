/** An exiting forecast keeps its own hatch while the destination is installed. */
import { prepareSequence } from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import { rates, sequence } from '../../../../../examples/src/data/chart-sequences';
import { value } from '../../../test/sequence-scenes';
import { renderChartSVG } from '../../svg-renderer';
import { prepareAnnotations } from '../annotations';

it('copies a reversible exit hatch into the destination and removes it with the ghost', () => {
  const timeline = sequence();
  timeline.annotations![0] = {
    id: 'spring',
    type: 'range',
    x1: '2024-03-01',
    x2: '2024-06-01',
    fillPattern: 'hatch',
    fill: '#086592',
    opacity: 0.18,
  };
  const plan = value(prepareSequence(rates(), timeline, { width: 680, height: 420 }));
  const from = value(plan.resolveStep('band'));
  const to = value(plan.resolveStep('return'));
  const draw = (view: typeof from) => renderChartSVG(view.layout, document.createElement('div'));
  const source = draw(from);
  const svg = draw(to);
  const painter = prepareAnnotations({ from, to, source, svg });
  const pattern = svg.querySelector('defs > pattern')!;
  expect(pattern.id).not.toBe(source.querySelector('pattern')!.id);
  const line = pattern.querySelector('line')!;
  expect([line.getAttribute('stroke'), line.getAttribute('stroke-opacity')]).toEqual([
    '#086592',
    '0.36',
  ]);
  const rect = svg.querySelector('.oc-ghost rect.oc-annotation-range')!;
  for (const t of [0, 0.75, 0.25, 1]) {
    painter.paint(t);
    expect(rect.getAttribute('fill')).toBe(`url(#${pattern.id})`);
    expect(Number(rect.getAttribute('opacity'))).toBeCloseTo(1 - t);
  }
  painter.dispose();
  expect(svg.querySelector('.oc-ghost, pattern, rect.oc-annotation-range')).toBeNull();
});
