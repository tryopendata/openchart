/**
 * Tooltip and graph legend swatches take their color through the CSSOM on a
 * created element, never through a `style="background:…"` HTML string, so a
 * hostile color string cannot add declarations.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createGraphLegend } from '../graph/legend';
import { createTooltipManager } from '../tooltip';

afterEach(() => document.body.replaceChildren());

function host(): HTMLDivElement {
  const element = document.createElement('div');
  document.body.append(element);
  return element;
}

const legendCallbacks = {
  interactive: false,
  counts: false,
  onToggle: () => {},
  onHover: () => {},
};

describe('tooltip swatches', () => {
  it('sets the single-series header dot through style.background', () => {
    const container = host();
    const tooltip = createTooltipManager(container);
    tooltip.show(
      { title: 'March', fields: [{ label: 'Sales', value: '12', color: '#ff0000' }] },
      10,
      10,
    );
    const dot = container.querySelector<HTMLElement>('.oc-tooltip-dot');
    expect(dot?.style.background).toMatch(/#ff0000|rgb\(255, 0, 0\)/);
    expect(container.innerHTML).not.toContain('style="background:#ff0000');
    tooltip.destroy();
  });

  it('sets per-row swatches through style.background', () => {
    const container = host();
    const tooltip = createTooltipManager(container);
    tooltip.show(
      {
        title: 'March',
        fields: [
          { label: 'North', value: '1', color: '#00ff00' },
          { label: 'South', value: '2', color: '#0000ff' },
        ],
      },
      10,
      10,
    );
    const swatches = [...container.querySelectorAll<HTMLElement>('.oc-tooltip-row-swatch')];
    expect(swatches).toHaveLength(2);
    expect(swatches[0]?.style.background).toMatch(/#00ff00|rgb\(0, 255, 0\)/);
    expect(swatches[1]?.style.background).toMatch(/#0000ff|rgb\(0, 0, 255\)/);
    tooltip.destroy();
  });

  it('adds no declarations from a hostile color', () => {
    const container = host();
    const tooltip = createTooltipManager(container);
    tooltip.show(
      { title: 'X', fields: [{ label: 'A', value: '1', color: 'red;position:fixed;inset:0' }] },
      10,
      10,
    );
    const dot = container.querySelector<HTMLElement>('.oc-tooltip-dot');
    expect(dot?.style.position).toBe('');
    expect(dot?.getAttribute('style') ?? '').not.toContain('position');
    tooltip.destroy();
  });
});

describe('graph legend swatches', () => {
  it('sets node and edge swatch colors through style.background', () => {
    const container = host();
    const legend = createGraphLegend(
      container,
      {
        nodes: [{ label: 'People', color: '#ff0000', active: true }],
        edges: [{ label: 'Knows', color: '#0000ff' }],
      },
      legendCallbacks,
    );
    const [node, edge] = [...container.querySelectorAll<HTMLElement>('.oc-graph-legend-swatch')];
    expect(node?.style.background).toMatch(/#ff0000|rgb\(255, 0, 0\)/);
    expect(edge?.style.background).toMatch(/#0000ff|rgb\(0, 0, 255\)/);
    expect(edge?.classList.contains('oc-graph-legend-swatch--line')).toBe(true);
    legend.destroy();
  });

  it('adds no declarations from a hostile color', () => {
    const container = host();
    const legend = createGraphLegend(
      container,
      { nodes: [{ label: 'P', color: 'red;position:fixed;inset:0', active: true }], edges: [] },
      legendCallbacks,
    );
    const swatch = container.querySelector<HTMLElement>('.oc-graph-legend-swatch');
    expect(swatch?.style.position).toBe('');
    expect(swatch?.getAttribute('style') ?? '').not.toContain('position');
    legend.destroy();
  });
});
