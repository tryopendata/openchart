/**
 * Horizontal legend rows as the renderer draws them: engine-placed entries
 * land where the engine put them, and the fallback wrap for a layout without
 * entry positions advances rows by the engine's row height.
 */

import type { CategoricalLegendLayout, ChartSpec } from '@opendata-ai/openchart-core';
import { estimateTextWidth } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
    const first = legend.entryPositions![0].labelY;
    expect(ys).toEqual(legend.entryPositions?.map(({ row }) => first + row * 24));
  });
});

describe('names wider than their room', () => {
  const SERIES = [
    'Información demográfica',
    'Renseignements généraux',
    'Données économiques',
    'Sales Q1',
    'United Kingdom Economic Growth Summary',
    'Federal Republic of Germany Statistics',
  ];
  const barSpec = (legend: ChartSpec['legend']): ChartSpec => ({
    mark: 'bar',
    data: ['North', 'South', 'East'].flatMap((name, i) =>
      SERIES.map((series, k) => ({ name, value: 10 + i + k, series })),
    ),
    encoding: {
      x: { field: 'value', type: 'quantitative' },
      y: { field: 'name', type: 'nominal' },
      color: { field: 'series', type: 'nominal' },
    },
    legend,
  });

  /** Name, accessible name, drawn text, hover title and drawn text end of every entry. */
  function shown(root: Element) {
    return [...root.querySelectorAll('.oc-legend-entry')].map((entry) => {
      const text = entry.querySelector('text') as SVGTextElement;
      const drawn = text.firstChild?.nodeValue ?? '';
      return {
        name: entry.getAttribute('data-legend-label'),
        aria: entry.getAttribute('aria-label'),
        drawn,
        title: text.querySelector('title')?.textContent ?? null,
        end: Number(text.getAttribute('x')) + estimateTextWidth(drawn, 12, 400),
      };
    });
  }

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it.each([
    'right',
    'bottom-right',
  ] as const)('shortens names past the %s column and keeps each full name for hover and aria', (position) => {
    const layout = compileChart(barSpec({ position }), { width: 960, height: 400 });
    const { bounds } = layout.legend as CategoricalLegendLayout;
    const entries = shown(renderChartSVG(layout, document.createElement('div')));
    expect(entries.map((entry) => entry.name)).toEqual(SERIES);
    expect(entries.map((entry) => entry.aria)).toEqual(SERIES.map((name) => `${name}: visible`));
    // Sales Q1 fits the 120px column and is drawn whole, with no title.
    expect(entries[3]).toMatchObject({ drawn: 'Sales Q1', title: null });
    for (const entry of entries.filter((_, i) => i !== 3)) {
      expect(entry.drawn).toMatch(/…$/);
      expect(entry.name?.startsWith(entry.drawn.slice(0, -1).trimEnd())).toBe(true);
      expect(entry.drawn.length).toBeGreaterThan(8);
      expect(entry.title).toBe(entry.name);
    }
    for (const entry of entries) expect(entry.end).toBeLessThanOrEqual(bounds.x + bounds.width);
    expect(new Set(entries.map((entry) => entry.drawn)).size).toBe(SERIES.length);
  });

  it('draws names that fit their row whole, without a title', () => {
    const layout = compileChart(barSpec({ position: 'top' }), { width: 960, height: 400 });
    const entries = shown(renderChartSVG(layout, document.createElement('div')));
    expect(entries.map((entry) => [entry.drawn, entry.title])).toEqual(
      SERIES.map((name) => [name, null]),
    );
  });

  it('shortens the one kept name beside the chip for maxRows: 1', () => {
    const names = [
      'Organization for Economic Cooperation and Development average',
      ...COUNTRIES.slice(0, 5),
    ];
    const layout = compileChart(
      {
        ...lineSpec({ position: 'top', maxRows: 1 }),
        data: names.flatMap((country, i) => [
          { date: '2020-01-01', value: 10 + i, country },
          { date: '2021-01-01', value: 20 + i, country },
        ]),
      },
      { width: 330, height: 400 },
    );
    const svg = renderChartSVG(layout, document.createElement('div'));
    const entries = shown(svg);
    expect(entries.map((entry) => [entry.name, entry.title])).toEqual([
      [names[0], names[0]],
      ['+5 more', null],
    ]);
    expect(entries[0].drawn).toMatch(/^Organization for Economic .+…$/);
    const ys = drawnEntries(svg.querySelector('.oc-legend') as Element).map(([, , y]) => y);
    expect(new Set(ys).size).toBe(1);
    const chipX = (layout.legend as CategoricalLegendLayout).entryPositions?.[1]?.x ?? 0;
    expect(entries[0].end).toBeLessThanOrEqual(chipX - 10);
    // The click target ends with the drawn name, short of the chip.
    const hit = svg.querySelector('.oc-legend-entry .oc-legend-hit') as Element;
    expect(Number(hit.getAttribute('x')) + Number(hit.getAttribute('width'))).toBeLessThan(chipX);
  });

  it('fits a multiline series name as one SVG line and keeps its original identity', () => {
    const name = 'United Kingdom\nEnergy demand';
    const layout = compileChart(
      {
        mark: 'area',
        data: ['2024', '2025'].flatMap((year) =>
          [name, 'Sales'].map((series, i) => ({ year, series, value: i + 1 })),
        ),
        encoding: {
          x: { field: 'year', type: 'ordinal' },
          y: { field: 'value', type: 'quantitative', stack: 'zero' },
          color: { field: 'series', type: 'nominal' },
        },
        legend: { position: 'right' },
      },
      { width: 960, height: 400 },
    );
    const entries = shown(renderChartSVG(layout, document.createElement('div')));
    expect(entries.map(({ name, drawn, title, aria }) => ({ name, drawn, title, aria }))).toEqual([
      { name, drawn: 'United Kingdom…', title: name, aria: `${name}: visible` },
      { name: 'Sales', drawn: 'Sales', title: null, aria: 'Sales: visible' },
    ]);
  });

  it('fits names with the measure the layout was sized with', () => {
    // A face a quarter wider than the estimate: the column must hold its text.
    const measureText = (text: string, size: number, weight?: number) => ({
      width: estimateTextWidth(text, size, weight) * 1.25,
      height: size,
    });
    const layout = compileChart(barSpec({ position: 'right' }), {
      width: 960,
      height: 400,
      measureText,
    });
    const { bounds } = layout.legend as CategoricalLegendLayout;
    const entries = shown(renderChartSVG(layout, document.createElement('div')));
    expect(entries.map((entry) => entry.title)).toEqual(
      SERIES.map((name, i) => (i === 3 ? null : name)),
    );
    for (const entry of entries) {
      const x = entry.end - estimateTextWidth(entry.drawn, 12, 400);
      expect(x + measureText(entry.drawn, 12).width).toBeLessThanOrEqual(bounds.x + bounds.width);
    }
  });

  it('toggles the full series when a shortened entry is clicked', () => {
    const onLegendToggle = vi.fn();
    createChart(createContainer(960, 400), barSpec({ position: 'right' }), { onLegendToggle });
    const name = SERIES[4];
    const entry = () => document.querySelector(`.oc-legend [data-legend-label="${name}"]`);
    expect(shown(document.body)[4].drawn).toMatch(/…$/);
    entry()?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(onLegendToggle).toHaveBeenLastCalledWith(name, false);
    expect(entry()?.getAttribute('aria-pressed')).toBe('false');
    expect(entry()?.getAttribute('aria-label')).toBe(`${name}: hidden`);
    expect(entry()?.querySelector('title')?.textContent).toBe(name);
  });
});
