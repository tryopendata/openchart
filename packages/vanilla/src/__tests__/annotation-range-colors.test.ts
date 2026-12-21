/** The committed SVG and the placement preview follow the same publisher paint. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { createContainer, createMouseEvent } from '../__test-fixtures__/dom';
import { type ChartInstance, createChart } from '../mount';

const chart: ChartSpec = {
  mark: 'point',
  animation: false,
  data: [
    { x: 0, y: 1 },
    { x: 10, y: 2 },
  ],
  encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
  annotations: [{ type: 'range', x1: 2, x2: 8, label: 'Average **5.8%**' }],
};

function checkPaint(
  host: HTMLElement,
  instance: ChartInstance,
  fill: string,
  opacity: string,
  ink: string,
) {
  instance.setPlacementTool({ type: 'range', axis: 'x' });
  const surface = host.querySelector('.oc-placement-surface')!;
  surface.dispatchEvent(createMouseEvent('mousedown', 150, 140));
  document.dispatchEvent(createMouseEvent('mousemove', 330, 150));
  const paint = (selector: string) => {
    const rect = host.querySelector(selector)!;
    return [rect.getAttribute('fill'), rect.getAttribute('fill-opacity')];
  };
  expect(paint('rect.oc-annotation-range')).toEqual([fill, opacity]);
  expect(paint('rect.oc-placement-preview')).toEqual([fill, opacity]);
  const label = host.querySelector<SVGTextElement>('.oc-annotation-label')!;
  expect(label.style.getPropertyValue('fill')).toBe(ink);
  expect(
    Array.from(label.querySelectorAll('tspan'), (span) => [
      span.textContent,
      span.getAttribute('font-weight'),
    ]),
  ).toEqual([
    ['Average ', null],
    ['5.8%', '700'],
  ]);
  surface.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  instance.setPlacementTool(null);
}

it('resamples publisher range colors for the SVG and each new drag', () => {
  const host = createContainer();
  host.style.setProperty('--oc-annotation-range-fill', '#09090b');
  const instance = createChart(host, chart, {
    autoResize: false,
    interaction: 'edit',
    onEdit: () => {
      throw new Error('Canceled drags should not commit');
    },
  });
  try {
    checkPaint(host, instance, '#09090b', '0.1', '#1a1a1c');
    host.style.setProperty('--oc-annotation-range-fill', 'rgba(0, 102, 167, 0.3)');
    instance.refreshTheme();
    checkPaint(host, instance, 'rgba(0, 102, 167, 0.3)', '1', '#154362');
    host.style.removeProperty('--oc-annotation-range-fill');
    instance.refreshTheme();
    checkPaint(host, instance, '#09090b', '0.065', '#52525b');
    instance.setTheme({ darkMode: 'force' });
    checkPaint(host, instance, '#fafafa', '0.1', '#9ca3af');
  } finally {
    instance.destroy();
    host.remove();
  }
});
