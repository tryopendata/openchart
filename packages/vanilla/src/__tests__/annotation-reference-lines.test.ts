/** Verify reference ink and row geometry on rendered sequence frames. */
import { prepareSequence } from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import { rates, sequence } from '../../../../examples/src/data/chart-sequences';
import { value } from '../../test/sequence-scenes';
import { prepareAnnotations } from '../sequence/annotations';
import { renderChartSVG } from '../svg-renderer';

it('keeps the event rule up to its label through a sequence zoom and disposal', () => {
  const chart = rates();
  chart.annotations = [
    { type: 'refline', id: 'event', x: '2024-04-01', label: 'Event' },
    { type: 'refline', id: 'mean', y: 48, label: 'Average **5.8%**' },
    { type: 'range', id: 'period', x1: '2024-04-01', x2: '2024-05-01', label: 'Average **5.8%**' },
  ];
  const plan = value(prepareSequence(chart, sequence(), { width: 680, height: 440 }));
  const from = value(plan.resolveStep('focus'));
  const to = value(plan.resolveStep('zoom'));
  const draw = (view: typeof from) =>
    renderChartSVG({ ...view.layout, marks: view.drawMarks }, document.createElement('div'), {
      plotClip: view.plotClip,
    });
  const svg = draw(to);
  const line = svg.querySelector('[data-annotation-id="event"] line')!;
  const mean = svg.querySelector('[data-annotation-id="mean"] line')!;
  expect(mean.getAttribute('stroke-linecap')).toBe('round');
  expect(mean.getAttribute('stroke-dasharray')).toBe('0.1 3.4');
  for (const id of ['mean', 'period']) {
    const spans = svg.querySelectorAll(`[data-annotation-id="${id}"] text tspan`);
    expect(Array.from(spans, (s) => [s.textContent, s.getAttribute('font-weight')])).toEqual([
      ['Average ', null],
      ['5.8%', '700'],
    ]);
  }
  const top = (view: typeof from) =>
    view.layout.annotations.find((a) => a.id === 'event')!.bounds!.y;
  expect(top(to)).toBeLessThan(to.layout.area.y);
  const frames = prepareAnnotations({ from, to, source: draw(from), svg });
  frames.paint(0.5);
  expect(Number(line.getAttribute('y1'))).toBeCloseTo((top(from) + top(to)) / 2);
  frames.dispose();
  expect(Number(line.getAttribute('y1'))).toBeCloseTo(top(to));
  expect(Number(line.getAttribute('y2'))).toBeCloseTo(to.layout.area.y + to.layout.area.height);
});
