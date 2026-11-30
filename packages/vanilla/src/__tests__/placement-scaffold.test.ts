import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { lineSpec } from '../__test-fixtures__/specs';
import { type ChartInstance, createChart, type InteractionMode } from '../mount';

const charts: ChartInstance[] = [];

afterEach(() => {
  for (const chart of charts.splice(0)) chart.destroy();
  document.body.innerHTML = '';
});

describe('placement scaffold', () => {
  it.each<InteractionMode>([
    'read',
    'select',
    'edit',
  ])('reports the mounted %s mode and throws for mode switching', (interaction) => {
    const chart = createChart(createContainer(), lineSpec, {
      interaction,
      autoResize: false,
      onEdit: () => {},
    });
    charts.push(chart);

    expect(chart.getInteraction()).toBe(interaction);
    expect(() => chart.setInteraction('select')).toThrow('setInteraction is not implemented');
    expect(chart.getInteraction()).toBe(interaction);
  });

  it.each<InteractionMode>([
    'read',
    'select',
    'edit',
  ])('stores tools only in edit mode (%s)', (interaction) => {
    const onPlacementToolChange = vi.fn();
    const chart = createChart(createContainer(), lineSpec, {
      interaction,
      autoResize: false,
      onEdit: () => {},
      onPlacementToolChange,
    });
    charts.push(chart);

    expect(chart.getPlacementTool()).toBeNull();
    for (const tool of [
      { type: 'text' },
      { type: 'range', axis: 'x' },
      { type: 'refline' },
    ] as const) {
      chart.setPlacementTool(tool);
      expect(chart.getPlacementTool()).toEqual(interaction === 'edit' ? tool : null);
      chart.update({ ...lineSpec });
      expect(chart.getPlacementTool()).toEqual(interaction === 'edit' ? tool : null);
    }
    chart.setPlacementTool(null);
    expect(chart.getPlacementTool()).toBeNull();
    expect(onPlacementToolChange).not.toHaveBeenCalled();
  });

  it.each<InteractionMode>([
    'read',
    'select',
    'edit',
  ])('guards chrome link navigation only when selectable (%s)', (interaction) => {
    const container = createContainer();
    const chart = createChart(container, lineSpec, {
      interaction,
      autoResize: false,
      onEdit: () => {},
    });
    charts.push(chart);
    const source = container.querySelector('[data-chrome-key="source"]');
    if (!source?.parentNode) throw new Error('Expected source chrome');
    // Link rendering belongs to the next lane; exercise its eventual DOM shape.
    const link = document.createElementNS('http://www.w3.org/2000/svg', 'a');
    link.setAttribute('class', 'oc-chrome-link');
    link.setAttribute('href', 'https://example.com');
    source.parentNode.insertBefore(link, source);
    link.appendChild(source);
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });

    source.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(interaction !== 'read');
    expect(chart.getSelectedElement()).toEqual(
      interaction === 'read' ? null : { type: 'chrome', key: 'source', path: '/chrome/source' },
    );
  });
});
