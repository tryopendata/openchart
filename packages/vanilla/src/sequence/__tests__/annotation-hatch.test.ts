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
    label: 'Forecast',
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
  const rect = svg.querySelector('.oc-annotations-under > rect.oc-ghost.oc-annotation-range')!;
  expect(rect).not.toBeNull();
  expect(rect.hasAttribute('data-annotation-index')).toBe(false);
  expect(svg.querySelector('.oc-annotations .oc-ghost text')?.textContent).toBe('Forecast');
  expect(svg.querySelector('.oc-annotations rect.oc-annotation-range')).toBeNull();
  expect(
    svg
      .querySelector('.oc-annotations-under,.oc-gridline')
      ?.classList.contains('oc-annotations-under'),
  ).toBe(true);
  for (const t of [0, 0.75, 0.25, 1]) {
    painter.paint(t);
    expect(rect.getAttribute('fill')).toBe(`url(#${pattern.id})`);
    expect(Number(rect.getAttribute('opacity'))).toBeCloseTo(1 - t);
  }
  painter.dispose();
  expect(
    svg.querySelector('.oc-ghost, pattern, rect.oc-annotation-range, .oc-annotations-under'),
  ).toBeNull();
});

it('crossfades the outgoing and replacement hatches independently at the same index', () => {
  const timeline = sequence();
  Object.assign(timeline.annotations![0], { fillPattern: 'hatch' });
  timeline.annotations!.push({
    id: 'summer',
    type: 'range',
    x1: '2024-07-01',
    x2: '2024-09-01',
    label: 'Summer',
    fillPattern: 'hatch',
    fill: '#086592',
  });
  timeline.steps[3].spec.annotations = [{ ref: 'summer' }];
  const plan = value(prepareSequence(rates(), timeline, { width: 680, height: 420 }));
  const from = value(plan.resolveStep('band'));
  const to = value(plan.resolveStep('return'));
  const draw = (view: typeof from) => renderChartSVG(view.layout, document.createElement('div'));
  const svg = draw(to);
  const live = svg.querySelector('.oc-annotations-under > rect')!;
  const id = svg.querySelector('pattern')!.id;
  const painter = prepareAnnotations({ from, to, source: draw(from), svg });
  const exit = svg.querySelector('.oc-annotations-under > rect.oc-ghost')!;
  for (const t of [0.8, 0.3, 1]) {
    painter.paint(t);
    expect(Number(live.getAttribute('opacity'))).toBeCloseTo(t);
    expect(Number(exit.getAttribute('opacity'))).toBeCloseTo(1 - t);
    expect(Number(live.getAttribute('x'))).toBeCloseTo(to.layout.annotations[0].rect!.x);
    expect(Number(exit.getAttribute('x'))).toBeCloseTo(from.layout.annotations[0].rect!.x);
  }
  painter.dispose();
  expect(Array.from(svg.querySelectorAll('pattern'), (p) => p.id)).toEqual([id]);
  expect(svg.querySelector('.oc-annotations-under > rect')?.getAttribute('fill')).toBe(
    `url(#${id})`,
  );
  expect(svg.querySelector('.oc-annotations text')?.textContent).toBe('Summer');
  expect(svg.querySelector('.oc-ghost')).toBeNull();
});
