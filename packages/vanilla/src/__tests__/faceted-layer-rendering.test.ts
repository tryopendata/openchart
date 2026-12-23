import type { LayerSpec, MarkFocusEvent } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it } from 'vitest';
import { createAutoHeightContainer, createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../index';
import { renderStaticSVG } from '../static';

const rows = [
  { region: 'North', x: 0, v: 11, team: 'A' },
  { region: 'North', x: 10, v: 12, team: 'A' },
  { region: 'South', x: 0, v: 43, team: 'A' },
  { region: 'South', x: 10, v: 44, team: 'A' },
];
const figure = (extra: object = {}): LayerSpec =>
  ({
    data: rows,
    animation: false,
    encoding: {
      x: { field: 'x', type: 'quantitative' },
      y: { field: 'v', type: 'quantitative' },
      facet: { field: 'region', type: 'nominal' },
    },
    layer: [{ mark: 'line' }, { mark: 'point' }],
    ...extra,
  }) as unknown as LayerSpec;

const REGIONS = ['North', 'South'];
const panelOf = (root: ParentNode, region: string) =>
  root.querySelector(`[data-facet="${region}"]`)!;
const circles = (root: ParentNode) => [
  ...root.querySelectorAll<SVGCircleElement>('circle.oc-mark-point'),
];
const number = (element: Element, name: string) => Number(element.getAttribute(name));

/** The line in a panel starts at its first circle and ends at its last. */
function expectLineThroughCircles(root: ParentNode, region: string) {
  const panel = panelOf(root, region);
  const [first, last] = circles(panel);
  expect(circles(panel)).toHaveLength(2);
  const paths = [...panel.querySelectorAll('.oc-mark-line path')].filter((path) =>
    path.getAttribute('d'),
  );
  expect(paths.length).toBeGreaterThan(0);
  const numbers = paths[0]
    .getAttribute('d')!
    .match(/-?\d+(\.\d+)?/g)!
    .map(Number);
  expect(numbers.slice(0, 2)).toEqual([
    expect.closeTo(number(first, 'cx'), 1),
    expect.closeTo(number(first, 'cy'), 1),
  ]);
  expect(numbers.slice(-2)).toEqual([
    expect.closeTo(number(last, 'cx'), 1),
    expect.closeTo(number(last, 'cy'), 1),
  ]);
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('faceted layers on the page', () => {
  it.each(['facet', 'row', 'column'])('draws every layer in each %s panel', (channel) => {
    const { facet, ...position } = figure().encoding as Record<string, unknown>;
    const host = createContainer();
    const chart = createChart(host, figure({ encoding: { ...position, [channel]: facet } }));
    for (const region of REGIONS) expectLineThroughCircles(host, region);
    chart.destroy();
  });

  it('inspects the hovered or focused panel point and reaches every one by keyboard', () => {
    const host = createContainer();
    const events: MarkFocusEvent[] = [];
    const clicks: unknown[] = [];
    const chart = createChart(host, figure(), {
      onMarkFocus: (event) => events.push(event),
      onMarkClick: (event) => clicks.push(event.datum),
    });
    const tooltip = () => host.querySelector('[role="tooltip"]')!.textContent;
    const points = REGIONS.flatMap((region) => circles(panelOf(host, region)));
    for (const [index, point] of points.entries()) {
      point.dispatchEvent(new MouseEvent('mouseenter'));
      expect(tooltip()).toContain(rows[index].region);
      expect(tooltip()).toContain(String(rows[index].v));
      point.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      point.dispatchEvent(new MouseEvent('mouseleave'));
    }
    expect(clicks).toEqual(rows);

    events.length = 0;
    host.dispatchEvent(new FocusEvent('focus'));
    const reached = new Set<unknown>();
    for (let step = 0; step < 12; step++) {
      host.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
      const { element, datum } = events.at(-1)!;
      if (!points.includes(element as SVGCircleElement)) continue;
      reached.add(datum);
      expect(tooltip()).toContain(String((datum as (typeof rows)[number]).v));
      expect(datum).toBe(rows[points.indexOf(element as SVGCircleElement)]);
    }
    expect([...reached]).toEqual(expect.arrayContaining(rows));
    chart.destroy();
  });

  it('lays the panels out again on resize and stacks them on a phone', () => {
    let width = 680;
    const host = createAutoHeightContainer(() => width);
    const chart = createChart(host, figure());
    const left = () => REGIONS.map((region) => number(circles(panelOf(host, region))[0], 'cx'));
    expect(left()[1]).toBeGreaterThan(left()[0] + 200);
    width = 330;
    chart.resize();
    expect(left()[1]).toBeCloseTo(left()[0], 1);
    for (const region of REGIONS) expectLineThroughCircles(host, region);
    chart.destroy();
  });

  it('hides a toggled series in every layer and panel and brings it back', () => {
    const host = createContainer();
    const data = rows.flatMap((row) => [row, { ...row, v: row.v + 5, team: 'B' }]);
    const encoding = { ...figure().encoding, color: { field: 'team', type: 'nominal' } };
    const chart = createChart(host, figure({ data, encoding }));
    const shown = () =>
      REGIONS.map((region) => {
        const panel = panelOf(host, region);
        return [panel.querySelectorAll('.oc-mark-line').length, circles(panel).length];
      });
    const toggle = () =>
      host
        .querySelector('[data-legend-label="A"]')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(shown()).toEqual([
      [2, 4],
      [2, 4],
    ]);
    toggle();
    expect(shown()).toEqual([
      [1, 2],
      [1, 2],
    ]);
    toggle();
    expect(shown()).toEqual([
      [2, 4],
      [2, 4],
    ]);
    chart.destroy();
  });

  it('exports the same panels as SVG, on the server and as CSV rows', () => {
    const host = createContainer();
    const chart = createChart(host, figure());
    const exported = chart.export('svg');
    const server = renderStaticSVG(figure(), { width: 600, height: 400 });
    for (const markup of [exported, server]) {
      const root = new DOMParser().parseFromString(markup, 'image/svg+xml');
      for (const region of REGIONS) expectLineThroughCircles(root, region);
    }
    const csv = chart.export('csv');
    for (const { region, x, v } of rows) {
      const line = csv.split('\n').find((row) => row.includes(region) && row.includes(String(v)));
      expect(line?.split(',').map((cell) => cell.trim())).toEqual(
        expect.arrayContaining([region, String(x), String(v)]),
      );
    }
    chart.destroy();
  });

  it('draws as SVG and says so when canvas points are requested', () => {
    const host = createContainer();
    const warnings: string[] = [];
    const chart = createChart(host, figure(), {
      renderer: 'canvas',
      onWarn: (message: string) => warnings.push(message),
    });
    expect(host.querySelector('canvas')).toBeNull();
    for (const region of REGIONS) expectLineThroughCircles(host, region);
    expect(warnings.join('\n')).toMatch(/canvas/i);
    chart.destroy();
  });

  it('draws a panel without rows for its own y axis', () => {
    const { x, y, facet } = figure().encoding as Record<string, object>;
    const host = createContainer();
    const layer = [
      { mark: 'point', data: rows.slice(0, 2), encoding: { y } },
      { mark: 'rule', data: rows },
    ];
    const chart = createChart(host, figure({ encoding: { x, row: facet }, layer }));
    const drawn = REGIONS.map((region) => {
      const panel = panelOf(host, region);
      return ['.oc-mark-rule', '.oc-axis-y'].map(
        (selector) => panel.querySelectorAll(selector).length > 0,
      );
    });
    expect(drawn).toEqual([
      [true, true],
      [true, false],
    ]);
    chart.destroy();
  });
});
