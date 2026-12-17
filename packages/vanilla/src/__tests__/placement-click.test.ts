/**
 * Clicks on an armed placement surface stay with placement: the edit-mode selection
 * handler must not reroute them to the mark underneath, while ordinary clicks keep
 * selecting and forwarding once placement is done.
 */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it } from 'vitest';
import { createContainer, createMouseEvent } from '../__test-fixtures__/dom';
import { type ChartInstance, createChart } from '../mount';

const spec: ChartSpec = {
  mark: 'bar',
  animation: false,
  data: [
    { branch: 'Lake', visits: 3200 },
    { branch: 'Central', visits: 8700 },
  ],
  encoding: {
    x: { field: 'visits', type: 'quantitative' },
    y: { field: 'branch', type: 'nominal' },
  },
};

const ordinary = [
  ['select', { type: 'series', series: null, path: '/mark' }],
  ['mark', { branch: 'Lake', visits: 3200 }],
];
const charts: ChartInstance[] = [];
afterEach(() => {
  for (const chart of charts.splice(0)) chart.destroy();
  Reflect.deleteProperty(document, 'elementsFromPoint');
  document.body.replaceChildren();
});

function mount() {
  const container = createContainer();
  const events: unknown[] = [];
  const chart = createChart(container, spec, {
    interaction: 'edit',
    autoResize: false,
    onEdit: (edit) => events.push(['edit', edit]),
    onSelect: (ref) => events.push(['select', ref]),
    onMarkClick: (event) => events.push(['mark', event.datum]),
  });
  charts.push(chart);
  const bar = () => container.querySelector<SVGElement>('.oc-mark-rect')!;
  const surface = () => container.querySelector<SVGRectElement>('.oc-placement-surface');
  // happy-dom has no hit testing; report the surface stacked over the bar like a browser would.
  const stackAt = (...hits: Array<() => Element | null>) =>
    Object.defineProperty(document, 'elementsFromPoint', {
      value: () => hits.map((hit) => hit()).filter(Boolean),
      configurable: true,
    });
  return { container, chart, events, bar, surface, stackAt };
}

const rerenders: Record<string, (chart: ChartInstance) => void> = {
  initial: () => {},
  theme: (chart) => chart.setTheme({ darkMode: 'force' }),
  resize: (chart) => chart.resize(),
  update: (chart) => chart.update({ ...spec, chrome: { title: 'Library visits' } }),
};

describe('placement surface clicks', () => {
  it.each(
    Object.keys(rerenders),
  )('are not forwarded to the bar underneath after %s render', (change) => {
    const { chart, events, bar, surface, stackAt } = mount();
    chart.setPlacementTool({ type: 'text' });
    rerenders[change](chart);
    stackAt(surface, bar);

    surface()!.dispatchEvent(createMouseEvent('click'));

    expect(events).toEqual([]);
    expect(chart.getPlacementTool()).toEqual({ type: 'text' });
  });

  it('leave ordinary selection working once placement is disarmed', () => {
    const { chart, events, bar, surface, stackAt } = mount();
    chart.setPlacementTool({ type: 'text' });
    stackAt(surface, bar);
    surface()!.dispatchEvent(createMouseEvent('click'));
    chart.setPlacementTool(null);

    bar().dispatchEvent(createMouseEvent('click'));

    expect(surface()).toBeNull();
    expect(events).toEqual(ordinary);
  });
});

describe('ordinary clicks outside the placement surface', () => {
  it('select a bar when the browser has no elementsFromPoint', () => {
    const { events, bar } = mount();
    Object.defineProperty(document, 'elementsFromPoint', { value: undefined, configurable: true });

    bar().dispatchEvent(createMouseEvent('click'));

    expect(events).toEqual(ordinary);
  });

  it('still forward a bar click from an element covering it', () => {
    const { container, events, bar, stackAt } = mount();
    const cover = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    container.querySelector('svg')!.append(cover);
    stackAt(() => cover, bar);

    cover.dispatchEvent(createMouseEvent('click'));

    expect(events).toEqual(ordinary);
  });
});
