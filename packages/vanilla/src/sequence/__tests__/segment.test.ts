/** Sample real SVG label columns and compact keys independently of the playback clock. */
import { prepareSequence } from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import { rates, sequence } from '../../../../../examples/src/data/chart-sequences';
import { example, scene, value } from '../../../test/sequence-scenes';
import { renderChartSVG } from '../../svg-renderer';
import { createSegment } from '../segment';

function opacity(node: Element) {
  return Number(node.getAttribute('opacity') ?? 1);
}

function textPaint(svg: SVGElement, selector: string) {
  return Array.from(svg.querySelectorAll(selector), (el) => [el.textContent, opacity(el)]);
}

it('installs the source immediately, tracks exits and restores a clean destination on cancellation', () => {
  const pair = scene('band', 'focus');
  const { svg, source } = pair;
  const still = svg.outerHTML;
  const marker = '[data-endpoint-key="North"] .oc-endpoint-marker';
  const north = svg.querySelector(marker)!;
  const y = Number(source.querySelector(marker)!.getAttribute('cy'));
  const end = Number(north.getAttribute('cy'));
  const segment = createSegment(pair, example().schedule.intervals[2], []);
  expect(svg.classList.contains('oc-transitioning')).toBe(true);
  expect(Number(north.getAttribute('cy'))).toBeCloseTo(y);
  const exits = '.oc-endpoint-label-entry.oc-ghost';
  expect(textPaint(svg, exits)).toEqual([
    ['South128', 1],
    ['West23', 1],
  ]);
  for (const ghost of svg.querySelectorAll(exits)) {
    expect(ghost.getAttribute('aria-hidden')).toBe('true');
    expect(ghost.getAttribute('pointer-events')).toBe('none');
    expect(ghost.matches('[id],[data-endpoint-key],[data-endpoint-index],[tabindex]')).toBe(false);
  }
  for (const p of [0.25, 1, 0.25]) {
    segment.paint(p);
    expect(Number(north.getAttribute('cy'))).toBeCloseTo(y + (end - y) * p);
    expect(textPaint(svg, exits)).toEqual([
      ['South128', 0],
      ['West23', 0],
    ]);
  }
  segment.dispose();
  segment.paint(0);
  expect(svg.outerHTML).toBe(still);
});

it('keeps the incoming marker on June while December leaves the plot', () => {
  const pair = scene('focus', 'zoom');
  const { svg, from, to } = pair;
  const start = from.drawMarks.find((m) => m.type === 'line')!.points[5];
  const end = to.drawMarks.find((m) => m.type === 'line')!.points[5];
  const marker = svg.querySelector('.oc-endpoint-marker')!;
  const before = Number(pair.source.querySelector('.oc-endpoint-value')!.getAttribute('y'));
  const after = Number(svg.querySelector('.oc-endpoint-value')!.getAttribute('y'));
  const segment = createSegment(pair, example().schedule.intervals[3], []);
  for (const p of [0, 0.75, 0.5, 0.25, 1]) {
    segment.paint(p);
    expect(Number(marker.getAttribute('cx'))).toBeCloseTo(start.x + (end.x - start.x) * p);
    expect(Number(marker.getAttribute('cy'))).toBeCloseTo(start.y + (end.y - start.y) * p);
    expect(opacity(marker)).toBe(p);
    expect(textPaint(svg, '.oc-endpoint-value')).toEqual([
      ['51', Math.max(0, 2 * p - 1)],
      ['58', Math.max(0, 1 - 2 * p)],
    ]);
    for (const value of svg.querySelectorAll('.oc-endpoint-value')) {
      if (opacity(value) > 0)
        expect(Number(value.getAttribute('y'))).toBeCloseTo(before + (after - before) * p);
    }
    expect(textPaint(svg, '.oc-endpoint-label')).toEqual([['North', 1]]);
    expect(opacity(svg.querySelector('.oc-endpoint-marker.oc-ghost')!)).toBe(p === 0 ? 1 : 0);
  }
  segment.dispose();
  expect(textPaint(svg, '.oc-endpoint-value')).toEqual([['51', 1]]);
});

function unequalEnds() {
  const spec = rates(true);
  spec.data = spec.data.filter(
    (row) => row.Region !== 'West' || !['2024-12-01', '2024-06-01'].includes(String(row.Date)),
  );
  spec.endpointLabels = { ends: 'both', showLeader: true };
  const timeline = sequence();
  timeline.steps = [
    timeline.steps[0],
    {
      id: 'zoom',
      atMs: 7000,
      durationMs: 1000,
      spec: { encoding: { x: { scale: { domain: ['2024-03-01', '2024-06-01'] } } } },
    },
  ];
  const plan = value(prepareSequence(spec, timeline, { width: 880, height: 420 }));
  const from = value(plan.resolveStep('band'));
  const to = value(plan.resolveStep('zoom'));
  const draw = (view: typeof from) => renderChartSVG(view.layout, document.createElement('div'));
  const svg = draw(to);
  return { pair: { svg, source: draw(from), from, to }, interval: plan.schedule.intervals[2] };
}

it('keeps dates beside their values and separates leading and trailing observations', () => {
  const { pair, interval } = unequalEnds();
  const { svg } = pair;
  const segment = createSegment(pair, interval, []);
  segment.paint(0.25);
  const west = '[data-endpoint-key="West"]';
  const trailing = `${west}[data-endpoint-side="trailing"] `;
  const swatch = svg.querySelector(`${trailing}.oc-endpoint-swatch-line`)!;
  const leader = svg.querySelector(`${trailing}.oc-endpoint-leader`)!;
  const marker = svg.querySelector(`${trailing}.oc-endpoint-marker`)!;
  for (const axis of ['x', 'y']) {
    expect(leader.getAttribute(`${axis}1`)).toEqual(swatch.getAttribute(`${axis}1`));
    expect(leader.getAttribute(`${axis}2`)).toEqual(marker.getAttribute(`c${axis}`));
  }
  expect(textPaint(svg, `${trailing}.oc-endpoint-date`)).toEqual([
    ['May 2024', 0],
    ['Nov 2024', 0.5],
  ]);
  expect(textPaint(svg, `${trailing}.oc-endpoint-value`)).toEqual([
    ['10', 0],
    ['22', 0.5],
  ]);
  expect(textPaint(svg, `${west}[data-endpoint-side="leading"] .oc-endpoint-value`)).toEqual([
    ['12', 0],
    ['16', 0.5],
  ]);
  segment.dispose();
});

it('interpolates compact legend visibility without dimming the surviving series', () => {
  const pair = scene('band', 'focus', 320);
  const still = pair.svg.outerHTML;
  const segment = createSegment(pair, example().schedule.intervals[2], []);
  const entries = () => textPaint(pair.svg, '.oc-legend-entry');
  expect(entries()).toEqual([
    ['South', 1],
    ['North', 1],
    ['West', 1],
  ]);
  segment.paint(0.5);
  expect(entries()).toEqual([
    ['South', 0.65],
    ['North', 1],
    ['West', 0.65],
  ]);
  segment.dispose();
  expect(pair.svg.outerHTML).toBe(still);
});

it('leaves identical labels untouched and releases custom paint on immediate disposal', () => {
  const pair = scene('intro', 'band');
  const labels = () => pair.svg.querySelector('.oc-endpoint-labels')!.outerHTML;
  const still = labels();
  const segment = createSegment(pair, example().schedule.intervals[1], [
    ({ svg }) => ({
      paint(p) {
        svg.setAttribute('data-sample', String(p));
      },
      dispose() {
        svg.removeAttribute('data-sample');
      },
    }),
  ]);
  expect(pair.svg.getAttribute('data-sample')).toBe('0');
  expect(labels()).toBe(still);
  segment.dispose();
  expect(pair.svg.hasAttribute('data-sample')).toBe(false);
  expect(labels()).toBe(still);
});

it('returns all endpoint labels within the interval and cleans up when reversed', () => {
  const pair = scene('zoom', 'return');
  const { svg } = pair;
  const still = svg.outerHTML;
  const segment = createSegment(pair, example().schedule.intervals[4], []);
  const labels = () =>
    Array.from(svg.querySelectorAll('[data-endpoint-key]'), (group) => [
      group.querySelector('.oc-endpoint-label')!.textContent,
      opacity(group),
    ]);
  expect(labels()).toEqual([
    ['South', 0],
    ['North', 1],
    ['West', 0],
  ]);
  for (const p of [0.75, 0.25, 1]) {
    segment.paint(p);
    expect(labels()).toEqual([
      ['South', p === 1 ? 1 : 0],
      ['North', 1],
      ['West', p === 1 ? 1 : 0],
    ]);
    expect(textPaint(svg, '[data-endpoint-key="North"] .oc-endpoint-value')).toEqual([
      ['58', Math.max(0, 2 * p - 1)],
      ['51', Math.max(0, 1 - 2 * p)],
    ]);
  }
  segment.paint(0.2);
  segment.dispose();
  expect(svg.outerHTML).toBe(still);
});

it('fades a departing legend and subtitle while a mark label enters on the same sample', () => {
  const spec = { ...rates(), endpointLabels: false, chrome: { subtitle: 'All regions' } };
  const plan = value(prepareSequence(spec, sequence(), { width: 640, height: 420 }));
  const from = value(plan.resolveStep('band'));
  const to = value(example().resolveStep('focus'));
  const source = renderChartSVG(from.layout, document.createElement('div'));
  const marks = to.drawMarks.map((mark) =>
    mark.type === 'line'
      ? {
          ...mark,
          label: {
            x: mark.points[0].x,
            y: mark.points[0].y,
            text: 'January',
            style: to.layout.endpointLabels!.labelStyle,
            visible: true,
          },
        }
      : mark,
  );
  const svg = renderChartSVG({ ...to.layout, marks }, document.createElement('div'));
  const still = svg.outerHTML;
  const segment = createSegment({ from, to, source, svg }, plan.schedule.intervals[2], []);
  for (const p of [0, 0.5, 1, 0.25]) {
    segment.paint(p);
    expect(textPaint(svg, '.oc-subtitle')).toEqual([['All regions', 1 - p]]);
    expect(textPaint(svg, '.oc-legend-entry')).toEqual([
      ['South', 1 - p],
      ['North', 1 - p],
      ['West', 1 - p],
    ]);
    expect(
      svg.querySelector('[data-legend-index], [data-chrome-key="subtitle"], .oc-ghost[tabindex]'),
    ).toBeNull();
    expect(textPaint(svg, '.oc-mark-label')).toEqual([['January', p]]);
  }
  segment.dispose();
  expect(svg.outerHTML).toBe(still);
});

it('samples endpoint labels and every custom track at the same progress without a tail', () => {
  const pair = scene('band', 'focus');
  const marker = pair.svg.querySelector('[data-endpoint-key="North"] .oc-endpoint-marker');
  const source = pair.source.querySelector('[data-endpoint-key="North"] .oc-endpoint-marker');
  const y1 = Number(source?.getAttribute('cy'));
  const y2 = Number(marker?.getAttribute('cy'));
  const sample = createSegment(pair, example().schedule.intervals[2], [
    ({ svg }) => ({
      paint(p) {
        svg.setAttribute('data-progress', String(p));
      },
      dispose() {
        svg.removeAttribute('data-progress');
      },
    }),
  ]);
  sample.paint(0.3);
  expect(pair.svg.getAttribute('data-progress')).toBe('0.3');
  expect(y1).not.toBe(y2);
  expect(Number(marker?.getAttribute('cy'))).toBeCloseTo(y1 + (y2 - y1) * 0.3, 2);
  sample.dispose();
  expect(pair.svg.hasAttribute('data-progress')).toBe(false);
});
