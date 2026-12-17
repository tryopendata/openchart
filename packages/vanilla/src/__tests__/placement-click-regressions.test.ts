/**
 * Clicks on an armed placement surface stay with placement: the edit-mode selection
 * handler must not reroute them to the mark underneath, while ordinary clicks keep
 * selecting and forwarding once placement is done.
 */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

const charts: ChartInstance[] = [];
afterEach(() => {
  for (const chart of charts.splice(0)) chart.destroy();
  Reflect.deleteProperty(document, 'elementsFromPoint');
  document.body.replaceChildren();
});

function mount() {
  const container = createContainer();
  const onSelect = vi.fn();
  const onMarkClick = vi.fn();
  const chart = createChart(container, spec, {
    interaction: 'edit',
    autoResize: false,
    onEdit: vi.fn(),
    onSelect,
    onMarkClick,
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
  return { container, chart, onSelect, onMarkClick, bar, surface, stackAt };
}

const rerenders: Record<string, (chart: ChartInstance) => void> = {
  initial: () => {},
  resize: (chart) => chart.resize(),
  update: (chart) => chart.update({ ...spec, chrome: { title: 'Library visits' } }),
};

describe('placement surface clicks', () => {
  it.each(
    Object.keys(rerenders),
  )('are not forwarded to the bar underneath after %s render', (change) => {
    const { chart, onSelect, onMarkClick, bar, surface, stackAt } = mount();
    chart.setPlacementTool({ type: 'text' });
    rerenders[change](chart);
    stackAt(surface, bar);

    surface()!.dispatchEvent(createMouseEvent('click'));

    expect(onSelect).not.toHaveBeenCalled();
    expect(onMarkClick).not.toHaveBeenCalled();
    expect(chart.getPlacementTool()).toEqual({ type: 'text' });
  });

  it('leave ordinary selection working once placement is disarmed', () => {
    const { chart, onSelect, onMarkClick, bar, surface, stackAt } = mount();
    chart.setPlacementTool({ type: 'text' });
    stackAt(surface, bar);
    surface()!.dispatchEvent(createMouseEvent('click'));
    chart.setPlacementTool(null);

    bar().dispatchEvent(createMouseEvent('click'));

    expect(surface()).toBeNull();
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ type: 'series' }));
    expect(onMarkClick).toHaveBeenCalledTimes(1);
  });
});

describe('ordinary clicks outside the placement surface', () => {
  it('select a bar when the browser has no elementsFromPoint', () => {
    const { onSelect, onMarkClick, bar } = mount();
    Reflect.deleteProperty(document, 'elementsFromPoint');

    bar().dispatchEvent(createMouseEvent('click'));

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onMarkClick).toHaveBeenCalledTimes(1);
  });

  it('still forward a bar click from an element covering it', () => {
    const { container, onSelect, onMarkClick, bar, stackAt } = mount();
    const cover = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    container.querySelector('svg')!.append(cover);
    stackAt(() => cover, bar);

    cover.dispatchEvent(createMouseEvent('click'));

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onMarkClick).toHaveBeenCalledTimes(1);
  });
});
