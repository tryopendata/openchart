/**
 * Horizontal legend rows as the renderer draws them: engine-placed entries
 * land where the engine put them, and the fallback wrap for a layout without
 * entry positions advances rows by the engine's row height.
 */

import type { CategoricalLegendLayout, ChartSpec } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../mount';
import { renderLegend } from '../renderers/legend';
import { renderChartSVG } from '../svg-renderer';

const COUNTRIES = [
  'United States of America',
  'United Kingdom',
  'Federal Republic of Germany',
  'French Republic',
  'Kingdom of Spain',
  'Republic of Italy',
  'Kingdom of Netherlands',
  'Swiss Confederation',
];

/** Label text, x and y of every drawn legend entry, in DOM order. */
function drawnEntries(root: Element) {
  return [...root.querySelectorAll('.oc-legend-entry')].map((entry) => {
    const text = entry.querySelector('text');
    return [text?.textContent, Number(text?.getAttribute('x')), Number(text?.getAttribute('y'))];
  });
}

/** The same triple from the engine's resolved positions. */
function placedEntries(legend: CategoricalLegendLayout) {
  return legend.entries.map((entry, i) => {
    const position = legend.entryPositions?.[i];
    return [entry.label, position?.labelX, position?.labelY];
  });
}

function lineSpec(legend: ChartSpec['legend'], small = 12): ChartSpec {
  return {
    mark: 'line',
    data: COUNTRIES.flatMap((country, i) => [
      { date: '2020-01-01', value: 10 + i, country },
      { date: '2021-01-01', value: 20 + i, country },
    ]),
    encoding: {
      x: { field: 'date', type: 'temporal' },
      y: { field: 'value', type: 'quantitative' },
      color: { field: 'country', type: 'nominal' },
    },
    legend,
    theme: { fonts: { sizes: { axisTick: small, small } } },
  };
}

function render(spec: ChartSpec, width: number) {
  const layout = compileChart(spec, { width, height: 400 });
  const legend = layout.legend as CategoricalLegendLayout;
  const svg = renderChartSVG(layout, document.createElement('div'));
  return { legend, drawn: drawnEntries(svg.querySelector('.oc-legend') as Element) };
}

describe('rendered legend rows', () => {
  it.each(
    [330, 360, 680].flatMap((width) => [12, 14].map((small) => ({ width, small }))),
  )('draws each entry at its engine position at $width px with $small px labels', ({
    width,
    small,
  }) => {
    const { legend, drawn } = render(lineSpec({ position: 'top', maxRows: 4 }, small), width);
    const rows = new Set(legend.entryPositions?.map((position) => position.row));
    // The sweep only proves something when the legend actually wraps.
    expect(rows.size).toBeGreaterThan(1);
    expect(drawn).toEqual(placedEntries(legend));
    const padding = width < 420 ? 2 : 8;
    expect(legend.bounds.height).toBe(rows.size * (legend.rowHeight ?? 0) + padding * 2);
    expect(new Set(drawn.map(([, , y]) => y)).size).toBe(rows.size);
  });

  it('draws two entries per row for columns: 2, top to bottom in data order', () => {
    const { legend, drawn } = render(lineSpec({ position: 'top', columns: 2 }), 680);
    expect(legend.entryPositions?.map((position) => position.row)).toEqual([
      0, 0, 1, 1, 2, 2, 3, 3,
    ]);
    expect(drawn).toEqual(placedEntries(legend));
    expect(drawn.map(([label]) => label)).toEqual(COUNTRIES);
    const rowStarts = drawn.filter((_, i) => i % 2 === 0).map(([, x]) => x);
    expect(new Set(rowStarts)).toEqual(new Set([rowStarts[0]]));
  });

  it('keeps the overflow chip inside the row limit', () => {
    const { legend, drawn } = render(lineSpec({ position: 'top', maxRows: 2 }), 360);
    const labels = drawn.map(([label]) => label);
    const shown = labels.length - 1;
    expect(labels).toEqual([...COUNTRIES.slice(0, shown), `+${COUNTRIES.length - shown} more`]);
    expect(Math.max(...(legend.entryPositions ?? []).map((position) => position.row))).toBe(1);
    expect(drawn).toEqual(placedEntries(legend));
  });

  it('keeps the overflow chip out of keyboard navigation and series toggles', ({
    onTestFinished,
  }) => {
    const host = createContainer(360, 400);
    onTestFinished(() => host.remove());
    const onLegendToggle = vi.fn();
    const chart = createChart(
      host,
      { ...lineSpec({ position: 'top', show: true, maxRows: 2 }), animation: false },
      { autoResize: false, onLegendToggle },
    );
    onTestFinished(() => chart.destroy());
    const series = () =>
      chart.layout.marks.flatMap((mark) => (mark.type === 'line' ? [mark.seriesKey] : []));
    const entries = [...host.querySelectorAll('.oc-legend-entry')];
    const chip = entries.at(-1)!;
    expect(chip.getAttribute('data-legend-overflow')).toBe('true');
    expect(chip.getAttribute('opacity')).toBe('0.5');
    expect(chip.matches('[role], [tabindex], [aria-pressed]')).toBe(false);
    expect(series()).toEqual(COUNTRIES);
    chip.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    chip.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onLegendToggle.mock.calls).toEqual([]);
    expect(series()).toEqual(COUNTRIES);

    entries[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onLegendToggle.mock.calls).toEqual([[COUNTRIES[0], false]]);
    expect(series()).toEqual(COUNTRIES.slice(1));
  });
});

describe('fallback legend wrap', () => {
  it('matches compiled label positions when the renderer has to wrap the rows', () => {
    const { legend } = render(lineSpec({ position: 'top', maxRows: 8 }), 360);
    expect(new Set(legend.entryPositions?.map((pos) => pos.row)).size).toBeGreaterThan(2);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    renderLegend(svg, { ...legend, entryPositions: undefined, rowHeight: undefined });
    expect(drawnEntries(svg)).toEqual(placedEntries(legend));
  });

  it('uses the supplied row height when a layout omits its entry positions', () => {
    const { legend } = render(lineSpec({ position: 'top', maxRows: 8 }), 360);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    renderLegend(svg, { ...legend, entryPositions: undefined, rowHeight: 24 });
    const ys = drawnEntries(svg).map(([, , y]) => y);
    const first = legend.bounds.y + legend.swatchSize / 2;
    expect(ys).toEqual(legend.entryPositions?.map(({ row }) => first + row * 24));
  });
});
