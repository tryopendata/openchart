/** Sample complete line segments and their dots through a change of both scales. */
import { buildLinePath, prepareSequence, type SequenceTarget } from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import { rates, sequence, values } from '../../../../../examples/src/data/chart-sequences';
import { scene, value } from '../../../test/sequence-scenes';
import { renderChartSVG } from '../../svg-renderer';
import { prepareLines } from '../lines';
import type { MotionScene } from '../types';

function gappedScene(width: number, curve: 'monotone' | 'step', returning = false): MotionScene {
  const spec = rates(true);
  spec.mark = { type: 'line', interpolate: curve, point: true };
  spec.seriesStyles = {
    North: { lineStyle: 'dotted', strokeWidth: 3 },
    South: { lineStyle: 'dashed', strokeWidth: 4, opacity: 0.4 },
    West: { opacity: 0 },
  };
  spec.encoding.key = { field: 'id', type: 'nominal' };
  for (const row of spec.data) {
    const month = String(row.Date).slice(5, 7);
    if (month === '05' || month === '07') row.Rate = null;
    // The first South dot and the North line deliberately share a key.
    row.id = row.Region === 'South' && month === '01' ? 'North' : row.Region + month;
  }
  const plan = value(prepareSequence(spec, sequence(), { width, height: 420 }));
  const from = value(plan.resolveStep(returning ? 'zoom' : 'band'));
  const to = value(plan.resolveStep(returning ? 'return' : 'zoom'));
  const draw = (endpoint: SequenceTarget) =>
    renderChartSVG(
      { ...endpoint.layout, marks: endpoint.drawMarks },
      document.createElement('div'),
      {
        plotClip: endpoint.plotClip,
        interactive: false,
      },
    );
  return { from, to, source: draw(from), svg: draw(to) };
}

function observation(pair: MotionScene, p: number, month: number, offset = 0) {
  const date = Date.UTC(2024, month - 1);
  const rate = values[month - 1] + offset;
  function position({ domains: { x, y }, plotClip: plot }: SequenceTarget) {
    return {
      x: plot.x + (plot.width * (date - x[0])) / (x[1] - x[0]),
      y: plot.y + (plot.height * (y[1] - rate)) / (y[1] - y[0]),
    };
  }
  const a = position(pair.from);
  const b = position(pair.to);
  return { x: (1 - p) * a.x + p * b.x, y: (1 - p) * a.y + p * b.y };
}

function expectPath(path: Element, pair: MotionScene, p: number, curve: string, offset = 0) {
  // June stands alone between gaps. It has a dot but contributes no stroke.
  const expected = [
    [1, 2, 3, 4],
    [8, 9, 10, 11, 12],
  ]
    .map((months) =>
      buildLinePath(
        months.map((month) => observation(pair, p, month, offset)),
        curve,
      ),
    )
    .join(' ');
  const actual = path.getAttribute('d')!;
  expect(actual.match(/[MLC]/g)).toEqual(expected.match(/[MLC]/g));
  const coordinates = (d: string) =>
    d
      .split(/[MLC, ]+/)
      .slice(1)
      .map(Number);
  expect(coordinates(actual)).toEqual(coordinates(expected).map((n) => expect.closeTo(n, 2)));
  expect(path.closest('[transform]')).toBeNull();
}

function expectDot(dot: Element, position: { x: number; y: number }, opacity: number) {
  expect(Number(dot.getAttribute('cx'))).toBeCloseTo(position.x, 4);
  expect(Number(dot.getAttribute('cy'))).toBeCloseTo(position.y, 4);
  expect(dot.getAttribute('r')).toBe('3');
  expect(Number(dot.getAttribute('opacity') ?? 1)).toBeCloseTo(opacity);
}

it.each([
  320, 640,
])('keeps the entire dotted curve and isolated June dot on rewind at %i px', (width) => {
  const pair = gappedScene(width, 'monotone');
  const path = pair.svg.querySelector('.oc-mark-line[data-key="North"] path')!;
  const june = pair.svg.querySelector('circle[data-key="North06"]')!;
  const target = path.outerHTML;
  const lines = prepareLines(pair);
  for (const p of [0, 0.15, 1, 0.15]) {
    lines.paint(p);
    expectPath(path, pair, p, 'monotone');
    expect([path.getAttribute('stroke-dasharray'), path.getAttribute('stroke-width')]).toEqual([
      '2 3',
      '3',
    ]);
    expectDot(june, observation(pair, p, 6), 1);
  }
  lines.dispose();
  expect(path.outerHTML).toBe(target);
});

it.each([
  320, 640,
])('moves departing steps and dots with the plot until disposal at %i px', (width) => {
  const pair = gappedScene(width, 'step');
  const lines = prepareLines(pair);
  const path = pair.svg.querySelector('.oc-ghost path[stroke-dasharray="6 4"]')!;
  const dot = pair.svg.querySelector('circle.oc-ghost')!;
  for (const p of [0, 0.8, 0.05]) {
    lines.paint(p);
    expectPath(path, pair, p, 'step', 70);
    expect(path.getAttribute('stroke-width')).toBe('4');
    expect(Number(path.getAttribute('opacity'))).toBeCloseTo(0.4 * (1 - p));
    expectDot(dot, observation(pair, p, 1, 70), 1 - p);
  }
  for (const ghost of [path.parentElement!, dot]) {
    expect(ghost.getAttribute('pointer-events')).toBe('none');
    expect(ghost.getAttribute('aria-hidden')).toBe('true');
    expect(ghost.matches('[data-key],[data-mark-id],[data-series],[id],[tabindex]')).toBe(false);
  }
  lines.dispose();
  expect(pair.svg.querySelector('.oc-ghost')).toBeNull();
});

it('brings back the dashed series from the zoom scale without flashing hidden dots or strokes', () => {
  const pair = gappedScene(640, 'monotone', true);
  const path = pair.svg.querySelector('.oc-mark-line[data-key="South"] path')!;
  const west = pair.svg.querySelector('.oc-mark-line[data-key="West"] path')!;
  const january = pair.svg.querySelector('circle[data-key="North"]')!;
  const december = pair.svg.querySelector('circle[data-key="South12"]')!;
  expect(december.getAttribute('opacity')).toBe('0');
  const lines = prepareLines(pair);
  for (const p of [0.5, 0, 0.9, 0.5]) {
    lines.paint(p);
    expectPath(path, pair, p, 'monotone', 70);
    expect(Number(path.getAttribute('opacity'))).toBeCloseTo(0.4 * p);
    expect(west.getAttribute('opacity')).toBe('0');
    expectDot(january, observation(pair, p, 1, 70), p);
    expectDot(december, observation(pair, p, 12, 70), 0);
  }
  lines.dispose();
  expect(path.getAttribute('opacity')).toBe('0.4');
  expectDot(january, observation(pair, 1, 1, 70), 1);
});

it('trades endpoint suppression between April and December without exposing the covered dot', () => {
  const pair = gappedScene(640, 'step', true);
  const april = pair.svg.querySelector('circle[data-key="North04"]')!;
  const december = pair.svg.querySelector('circle[data-key="North12"]')!;
  expect(pair.source.querySelector('circle[data-key="North04"]')!.getAttribute('opacity')).toBe(
    '0',
  );
  expect(december.getAttribute('opacity')).toBe('0');
  const lines = prepareLines(pair);
  const outgoing = pair.svg.querySelector('circle.oc-ghost')!;
  for (const p of [0, 0.75, 0.3]) {
    lines.paint(p);
    expectDot(april, observation(pair, p, 4), p);
    expectDot(december, observation(pair, p, 12), 0);
    expectDot(outgoing, observation(pair, p, 12), 1 - p);
  }
  lines.dispose();
  expect(pair.svg.querySelector('.oc-ghost')).toBeNull();
  expectDot(april, observation(pair, 1, 4), 1);
  expectDot(december, observation(pair, 1, 12), 0);
});

it.each([
  320, 640,
])('projects North from full geometry in either seek direction at %i px', (width) => {
  const pair = scene('focus', 'zoom', width);
  const tween = prepareLines(pair);
  const line = pair.svg.querySelector('.oc-mark-line path')!;
  const first = (view: typeof pair.from) =>
    view.drawMarks.find((m) => m.type === 'line')!.points[0];
  const before = first(pair.from),
    after = first(pair.to);
  for (const p of [0.18, 0.9, 0.18]) {
    tween.paint(p);
    const [x, y] = line
      .getAttribute('d')!
      .slice(1)
      .split(/[, A-Z]/)
      .map(Number);
    expect(x).toBeCloseTo(before.x + (after.x - before.x) * p, 1);
    expect(y).toBeCloseTo(before.y + (after.y - before.y) * p, 1);
  }
  tween.dispose();
});
