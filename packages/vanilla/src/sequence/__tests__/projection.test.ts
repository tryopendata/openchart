/** Exercise actual prepared SVG pairs, including direct samples after a later frame. */
import type { LineMark, SequenceSpec } from '@opendata-ai/openchart-core';
import { prepareSequence, type SequenceTarget } from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import { rates, sequence } from '../../../../../examples/src/data/chart-sequences';
import { scene, value } from '../../../test/sequence-scenes';
import { renderChartSVG } from '../../svg-renderer';
import { prepareAnnotations } from '../annotations';
import { prepareClip } from '../clip';
import { prepareIntro } from '../intro';
import type { MotionScene } from '../types';

function custom(
  spec: SequenceSpec,
  width = 640,
  axisTick = 12,
  axes = true,
  height = 420,
): MotionScene {
  const chart = rates(true);
  if (!axes && chart.mark === 'line') {
    chart.encoding.x!.axis = false;
    chart.encoding.y!.axis = false;
  }
  const plan = value(
    prepareSequence(chart, spec, { width, height, theme: { fonts: { sizes: { axisTick } } } }),
  );
  const from = value(plan.resolveStep('focus'));
  const to = value(plan.resolveStep('zoom'));
  const draw = (view: SequenceTarget) =>
    renderChartSVG({ ...view.layout, marks: view.drawMarks }, document.createElement('div'), {
      plotClip: view.plotClip,
      interactive: false,
    });
  return { from, to, source: draw(from), svg: draw(to) };
}

function attr(el: Element, key: string) {
  return Number(el.getAttribute(key) ?? Number.NaN);
}

function north(pair: MotionScene, month: number, p: number) {
  const point = (target: SequenceTarget) =>
    target.drawMarks.find((m): m is LineMark => m.type === 'line' && m.key === 'North')!.points[
      month - 1
    ];
  const a = point(pair.from),
    b = point(pair.to);
  return { x: a.x * (1 - p) + b.x * p, y: a.y * (1 - p) + b.y * p };
}

it('traces a leader outward from the ring before settling the text and plate together', () => {
  const spec = sequence();
  Object.assign(spec.annotations![1], { background: true, opacity: 0.6 });
  const pair = custom(spec);
  const group = pair.svg.querySelector<SVGElement>('[data-annotation-id="low"]')!;
  const dot = group.querySelector('circle')!;
  const line = group.querySelector('line')!;
  // Placement may choose a shorter leader at a different tick size. The trace
  // must still start at the ring and cover the same fraction of its length.
  const length = attr(line, 'y2') - attr(line, 'y1');
  const text = group.querySelector('text')!;
  const bg = group.querySelector('rect')!;
  const before = group.outerHTML;
  const frames = prepareAnnotations(pair);
  frames.paint(0.15);
  expect(attr(dot, 'opacity')).toBeCloseTo(1 / 3);
  expect(Number(group.style.getPropertyValue('--oc-note-scale'))).toBeCloseTo(0.9);
  expect(attr(text, 'opacity')).toBe(0);
  expect(attr(line, 'opacity')).toBeGreaterThan(0);
  expect(attr(line, 'y2') - attr(line, 'y1')).toBeCloseTo(((length - 3) * (0.15 - 0.08)) / 0.72, 2);
  frames.paint(0.61);
  expect(attr(dot, 'opacity')).toBe(1);
  expect(attr(line, 'y2')).toBeCloseTo(attr(dot, 'cy') - 8);
  expect(attr(line, 'y2') - attr(line, 'y1')).toBeCloseTo(
    ((length - 1.5) * (0.61 - 0.08)) / 0.72,
    2,
  );
  expect(attr(text, 'opacity')).toBeCloseTo(0.5);
  expect(attr(bg, 'opacity')).toEqual(attr(text, 'opacity'));
  expect(parseFloat(group.style.getPropertyValue('--oc-note-dy'))).toBeCloseTo(1.5);
  expect(attr(group.querySelector('.oc-annotation-opacity')!, 'opacity')).toBe(0.6);
  expect(attr(text.querySelector('tspan')!, 'x')).toBeCloseTo(attr(bg, 'x') + 3);
  const paused = group.outerHTML;
  frames.paint(1);
  frames.paint(0.61);
  expect(group.outerHTML).toBe(paused);
  frames.dispose();
  expect(group.outerHTML).toBe(before);
});

it('keeps Spring on both dates without re-fading the retained fill or its label', () => {
  for (const [start, end] of [
    ['intro', 'band'],
    ['band', 'focus'],
    ['focus', 'zoom'],
  ]) {
    const pair = scene(start, end);
    const frames = prepareAnnotations(pair);
    const rect = pair.svg.querySelector('rect.oc-annotation-range')!;
    const label = pair.svg.querySelector('.oc-annotation-range text')!;
    for (const p of [0.1, 0.85, 0.35]) {
      frames.paint(p);
      const left = north(pair, 3, p).x,
        right = north(pair, 6, p).x;
      expect(attr(rect, 'x')).toBeCloseTo(left);
      expect(attr(rect, 'width')).toBeCloseTo(right - left);
      expect(attr(label.querySelector('tspan')!, 'x')).toBeCloseTo(left + 6);
      expect(attr(rect, 'fill-opacity')).toBe(0.065);
      if (start === 'intro') {
        expect(attr(rect, 'opacity')).toBeCloseTo(p);
        expect(attr(label, 'opacity')).toBeLessThan(p);
      } else {
        expect([rect.getAttribute('opacity'), label.getAttribute('opacity')]).toEqual([null, null]);
      }
    }
    frames.dispose();
  }
});

it('returns both notes on the moving observations, rewinds the inert copies and removes them', () => {
  const pair = scene('zoom', 'return');
  const frames = prepareAnnotations(pair);
  for (const p of [0, 0.9, 0.25, 0.8]) {
    frames.paint(p);
    const group = pair.svg.querySelector('.oc-ghost.oc-annotation-text')!;
    expect(group).not.toBeNull();
    expect([
      group.getAttribute('aria-hidden'),
      group.getAttribute('pointer-events'),
      group.getAttribute('data-annotation-index'),
    ]).toEqual(['true', 'none', null]);
    const marker = group.querySelector('circle')!,
      text = group.querySelector('text')!;
    const april = north(pair, 4, p);
    expect(attr(marker, 'cx')).toBeCloseTo(april.x);
    expect(attr(marker, 'cy')).toBeCloseTo(april.y);
    expect(attr(marker, 'opacity')).toBeGreaterThan(0);
    expect(attr(text, 'opacity')).toBeCloseTo(Math.max(0, 1 - p / 0.78));
    const range = pair.svg.querySelector('rect.oc-annotation-range')!;
    expect(attr(range, 'opacity')).toBeCloseTo(1 - p);
    expect(attr(range, 'x')).toBeCloseTo(north(pair, 3, p).x);
    expect(attr(range, 'x') + attr(range, 'width')).toBeCloseTo(north(pair, 6, p).x);
  }
  frames.dispose();
  expect(pair.svg.querySelector('.oc-ghost, .oc-annotations, [data-oc-note-motion]')).toBeNull();
});

it('projects incoming and departing y values with their inline ticks and full grid span', () => {
  const pair = scene('band', 'focus');
  const frames = prepareAnnotations(pair);
  for (const p of [0.4, 0.95, 0.45]) {
    frames.paint(p);
    const y = north(pair, 4, p).y;
    const tick = pair.svg.querySelector('.oc-axis-tick[data-tick-key="42"]')!;
    const grid = pair.svg.querySelector('.oc-gridline[data-tick-key="42"]')!;
    expect(attr(tick, 'y')).toBeCloseTo(y - 6);
    expect(attr(tick, 'opacity')).toBeGreaterThan(0);
    expect(attr(grid, 'y1')).toBeCloseTo(y);
    expect(attr(grid, 'y2')).toBeCloseTo(y);
    expect(attr(grid, 'x2')).toBeCloseTo(north(pair, 12, p).x);
    const old = Array.from(pair.svg.querySelectorAll('.oc-axis-tick.oc-ghost')).find(
      (el) => el.textContent === '40',
    )!;
    const projected = y + ((y - north(pair, 5, p).y) * 2) / 3;
    expect(attr(old, 'y')).toBeCloseTo(projected - 6);
    const oldGrid = Array.from(pair.svg.querySelectorAll('.oc-gridline.oc-ghost')).find(
      (el) => Math.abs(attr(el, 'y1') - projected) < 0.01,
    )!;
    expect(attr(oldGrid, 'y2')).toBeCloseTo(projected);
    expect(attr(oldGrid, 'opacity')).toEqual(attr(old, 'opacity'));
    if (p === 0.95) expect(attr(old, 'opacity')).toBe(0);
    else expect(attr(old, 'opacity')).toBeGreaterThan(0);
  }
  frames.dispose();
});

it('keeps date labels inside the view as tick spacing changes across widths and fonts', () => {
  for (const width of [330, 360, 680])
    for (const size of [12, 14]) {
      const pair = custom(sequence(), width, size);
      const frames = prepareAnnotations(pair);
      for (const p of [0.05, 0.5, 0.95, 0.25]) {
        frames.paint(p);
        const march = pair.svg.querySelector(`[data-tick-key="${Date.UTC(2024, 2, 1)}"]`)!;
        expect(attr(march, 'x')).toBeCloseTo(north(pair, 3, p).x);
        const visible = Array.from(
          pair.svg.querySelectorAll<SVGElement>('.oc-axis-x text.oc-axis-tick'),
        ).filter((el) => attr(el, 'opacity') !== 0);
        for (const el of visible) {
          expect(attr(el, 'x')).toBeGreaterThanOrEqual(0);
          expect(attr(el, 'x')).toBeLessThanOrEqual(width);
          expect(el.style.fontSize).toBe(`${size}px`);
        }
      }
      frames.dispose();
    }
});

it('holds an incoming date label until the projected axis has room for it', () => {
  // At 330px the zoom's monthly labels arrive packed into the focus scale's
  // span; May and June wait while their projected gap is too tight, March doesn't.
  const pair = scene('focus', 'zoom', 330);
  const frames = prepareAnnotations(pair);
  const label = (text: string) =>
    Array.from(pair.svg.querySelectorAll<SVGElement>('.oc-axis-x text.oc-axis-tick')).find(
      (el) => el.textContent === text && !el.classList.contains('oc-ghost'),
    )!;
  const dates = ['Mar 2024', 'May 2024', 'Jun 2024'];
  const display = () => dates.map((date) => label(date).getAttribute('display'));
  const opacity = () => dates.map((date) => attr(label(date), 'opacity'));
  frames.paint(0.3);
  expect(display()).toEqual([null, 'none', 'none']);
  expect(opacity()).toEqual([expect.closeTo(0.263, 2), 0, 0]);
  frames.paint(0.7);
  expect(display()).toEqual([null, null, null]);
  // At the 13px tick size the close pair starts fading later than March.
  expect(opacity()).toEqual([
    expect.closeTo(0.684, 2),
    expect.closeTo(0.267, 2),
    expect.closeTo(0.267, 2),
  ]);
  frames.paint(1);
  expect(opacity()).toEqual([1, 1, 1]);
  frames.dispose();
});

it('keeps the compact number and its footnote in sync on entry and departure', () => {
  const spec = sequence();
  spec.annotations!.push({
    id: 'other',
    type: 'text',
    x: '2024-05-01',
    y: 45,
    text: 'Another note',
    priority: -1,
  });
  spec.steps[2].spec.annotations!.push({ ref: 'other' });
  const pair = custom(spec, 330);
  for (const exit of [false, true]) {
    const view = exit ? { from: pair.to, to: pair.from, source: pair.svg, svg: pair.source } : pair;
    const frames = prepareAnnotations(view);
    frames.paint(exit ? 0.39 : 0.61);
    const circle = view.svg.querySelector('.oc-annotation-footnote-marker')!;
    const number = view.svg.querySelector('.oc-annotation-footnote-number')!;
    const footer = view.svg.querySelector('.oc-footnotes')!;
    const april = north(pair, 4, 0.61);
    const dot = circle.closest('.oc-annotation')!.querySelector('.oc-annotation-dot')!;
    expect(attr(dot, 'cx')).toBeCloseTo(april.x);
    expect(attr(dot, 'cy')).toBeCloseTo(april.y);
    expect(attr(circle, 'cx')).toBeCloseTo(april.x + 15);
    expect(attr(circle, 'cy')).toBeCloseTo(april.y - 9);
    expect(attr(number, 'x')).toBeCloseTo(april.x + 15);
    expect(attr(number, 'y')).toBeCloseTo(april.y - 9);
    expect([
      number.textContent,
      footer.querySelector('.oc-footnote-number')!.textContent,
      footer.querySelector('.oc-footnote-body')!.textContent,
    ]).toEqual(['1', '1', 'April low']);
    expect(attr(footer, 'opacity')).toBeCloseTo(0.5);
    frames.dispose();
    if (exit)
      expect(view.svg.querySelector('.oc-footnotes,.oc-annotation-footnote-number')).toBeNull();
  }
});

it('moves rich text with no axes, dot or leader and leaves hidden notes out', () => {
  const spec = sequence();
  Object.assign(spec.annotations![1], {
    connector: false,
    dot: false,
    subtitle: '**Real** low',
    responsive: false,
  });
  Object.assign(spec.annotations![0], { responsive: 'hide' });
  const pair = custom(spec, 330, 12, false);
  const frames = prepareAnnotations(pair);
  const note = pair.svg.querySelector('.oc-annotation-text')!;
  const label = note.querySelector('.oc-annotation-label')!;
  const dx = attr(label, 'x') - north(pair, 4, 1).x;
  frames.paint(0.25);
  expect(
    pair.svg.querySelector(
      '.oc-axis,.oc-annotation-range,.oc-annotation-dot,.oc-annotation-connector',
    ),
  ).toBeNull();
  const sub = note.querySelector('.oc-annotation-subtitle')!;
  expect(sub.textContent).toBe('Real low');
  for (const el of [label, sub, sub.querySelector('tspan')!])
    expect(attr(el, 'x')).toBeCloseTo(north(pair, 4, 0.25).x + dx);
  expect(attr(sub, 'opacity')).toEqual(attr(label, 'opacity'));
  frames.dispose();
});

it('draws the curve from the arrow base without adding a ring or moving the tip off April', () => {
  const spec = sequence();
  Object.assign(spec.annotations![1], {
    connector: { type: 'curve', arrow: true },
    offset: { dx: 40, dy: -80 },
  });
  const pair = custom(spec);
  const group = pair.svg.querySelector('.oc-annotation-text')!;
  const path = group.querySelector('path')!;
  const arrow = group.querySelector('polyline')!;
  const before = group.outerHTML;
  const frames = prepareAnnotations(pair);
  for (const p of [0.4, 0.82, 0.2]) {
    frames.paint(p);
    const [x1, y1, x, y, x2, y2] = arrow.getAttribute('points')!.split(/[ ,]/).map(Number);
    const [endX, endY] = path.getAttribute('d')!.split(' ').slice(-2).map(Number);
    const april = north(pair, 4, p);
    expect(Math.hypot(x - april.x, y - april.y)).toBeCloseTo(2);
    expect(endX).toBeCloseTo((x1 + x2) / 2);
    expect(endY).toBeCloseTo((y1 + y2) / 2);
    expect(attr(arrow, 'opacity')).toEqual(attr(path, 'opacity'));
    expect(group.querySelector('circle')).toBeNull();
  }
  frames.dispose();
  expect(group.outerHTML).toBe(before);
});

it('hides a departing January note and band at the moving left edge, including on rewind', () => {
  const spec = sequence();
  spec.annotations!.push(
    { type: 'text', id: 'jan', x: '2024-01-01', y: 51, text: 'Start' },
    { type: 'range', id: 'early', x1: '2024-01-01', x2: '2024-02-01', label: 'Winter' },
  );
  spec.steps[1].spec.annotations = [{ ref: 'jan' }, { ref: 'early' }];
  spec.steps[2].spec.annotations = [];
  const pair = custom(spec);
  const frames = prepareAnnotations(pair);
  const dot = pair.svg.querySelector('.oc-annotation-dot')!;
  const band = pair.svg.querySelector('rect.oc-annotation-range')!;
  for (const p of [0.7, 0, 0.55]) {
    frames.paint(p);
    expect(attr(dot, 'opacity')).toBe(p === 0 ? 1 : 0);
    expect(attr(band, 'opacity')).toBe(p === 0 ? 1 : 0);
    expect(attr(band, 'x')).toBeGreaterThanOrEqual(
      pair.from.plotClip.x * (1 - p) + pair.to.plotClip.x * p - 0.01,
    );
  }
  frames.dispose();
});

it('uses only the moving clip when interpolating between different plot heights', () => {
  const spec = sequence();
  const pair = custom(spec, 330);
  const taller = custom(spec, 330, 12, true, 470);
  pair.from = taller.from;
  pair.source = taller.source;
  expect(pair.from.plotClip.height).toBeGreaterThan(pair.to.plotClip.height);
  const moving = prepareClip(pair);
  moving.paint(0);
  const mark = pair.svg.querySelector('.oc-mark-line path')!;
  const bottom = pair.from.plotClip.y + pair.from.plotClip.height;
  for (
    let group = mark.closest('[clip-path]');
    group;
    group = group.parentElement?.closest('[clip-path]') ?? null
  ) {
    const rect = pair.svg.querySelector(`${group.getAttribute('clip-path')!.slice(4, -1)} rect`)!;
    expect(attr(rect, 'y') + attr(rect, 'height')).toBeGreaterThanOrEqual(bottom - 0.01);
  }
  moving.dispose();
});

it('reveals a compact footnote with its marker on a seekable fade intro', () => {
  const spec = sequence();
  spec.annotations!.push({
    id: 'other',
    type: 'text',
    x: '2024-05-01',
    y: 45,
    text: 'Another note',
    priority: -1,
  });
  spec.steps[2].spec.annotations!.push({ ref: 'other' });
  const { svg, to } = custom(spec, 330);
  const foot = svg.querySelector<SVGElement>('.oc-footnotes')!;
  const notes = svg.querySelector<SVGElement>('.oc-annotations')!;
  const fade = prepareIntro(svg, to, 'fade');
  for (const p of [0, 0.8, 0.2]) {
    fade.paint(p);
    expect([foot.style.opacity, notes.style.opacity]).toEqual([String(p), String(p)]);
  }
  fade.dispose();
  expect([foot.style.opacity, notes.style.opacity]).toEqual(['', '']);
});

it.each([
  undefined,
  'top',
  'left',
  'right',
] as const)('keeps a clipped range and its %s label attached when seeking in either direction', (labelAnchor) => {
  const spec = sequence();
  if (labelAnchor) Object.assign(spec.annotations![0], { labelAnchor });
  spec.steps[2].spec.encoding!.x!.scale!.domain = ['2024-04-01', '2024-05-15'];
  const pair = custom(spec);
  const rect = pair.svg.querySelector('rect.oc-annotation-range')!;
  const frames = prepareAnnotations(pair);
  for (const p of [0.15, 0.93, 0.35, 0, 1]) {
    frames.paint(p);
    const left = Math.max(
      north(pair, 3, p).x,
      (1 - p) * pair.from.plotClip.x + p * pair.to.plotClip.x,
    );
    expect(attr(rect, 'x')).toBeCloseTo(left);
    const right = Math.min(
      north(pair, 6, p).x,
      (1 - p) * (pair.from.plotClip.x + pair.from.plotClip.width) +
        p * (pair.to.plotClip.x + pair.to.plotClip.width),
    );
    expect(attr(rect, 'width')).toBeCloseTo(right - left);
    const label = pair.svg.querySelector('.oc-annotation-range text tspan')!;
    const expected =
      labelAnchor === 'top'
        ? (left + right) / 2
        : labelAnchor === 'right'
          ? right - 4
          : labelAnchor === 'left'
            ? left + 4
            : left + 6;
    expect(attr(label, 'x')).toBeCloseTo(expected);
  }
});

it('projects the authored y band before clipping either end to the moving viewport', () => {
  const spec = sequence();
  spec.annotations![0] = { id: 'spring', type: 'range', y1: 42, y2: 51, label: 'Spring' };
  spec.steps[2].spec.encoding!.y = { scale: { domain: [43, 50] } };
  spec.steps[2].spec.annotations = [{ ref: 'spring' }];
  const pair = custom(spec);
  const rect = pair.svg.querySelector('rect.oc-annotation-range')!;
  const frames = prepareAnnotations(pair);
  for (const p of [0.04, 0.2, 0.94, 0.06]) {
    frames.paint(p);
    const a = pair.from.plotClip,
      b = pair.to.plotClip;
    const top = Math.max(north(pair, 6, p).y, (1 - p) * a.y + p * b.y);
    const bottom = Math.min(north(pair, 4, p).y, (1 - p) * (a.y + a.height) + p * (b.y + b.height));
    expect(attr(rect, 'y')).toBeCloseTo(top);
    expect(attr(rect, 'height')).toBeCloseTo(bottom - top);
    const label = pair.svg.querySelector('.oc-annotation-range text')!;
    expect(attr(label, 'y')).toBeCloseTo(top + 16);
  }
});

it('keeps the incoming ring on April while the x scale is still moving', () => {
  const pair = scene('focus', 'zoom');
  const april = (view: typeof pair.to) => {
    const line = view.drawMarks.find((m) => m.type === 'line')!;
    return line.points[3];
  };
  const frames = prepareAnnotations(pair);
  const dot = pair.svg.querySelector('[data-annotation-id="low"] .oc-annotation-dot')!;
  const before = april(pair.from),
    after = april(pair.to);
  for (const p of [0.15, 0.8, 0.3]) {
    frames.paint(p);
    expect(Number(dot.getAttribute('cx'))).toBeCloseTo(before.x + (after.x - before.x) * p, 1);
    expect(Number(dot.getAttribute('cy'))).toBeCloseTo(before.y + (after.y - before.y) * p, 1);
  }
  frames.dispose();
});

it.each([
  'fade',
  'draw',
] as const)('synchronizes range ink and text during a seekable %s intro', (style) => {
  const { svg, to } = custom(sequence());
  const over = svg.querySelector<SVGElement>('.oc-annotations')!;
  const under = svg.querySelector<SVGElement>('.oc-annotations-under')!;
  expect(under?.querySelector('rect.oc-annotation-range')).toBeTruthy();
  const intro = prepareIntro(svg, to, style);
  for (const p of [0, 0.97, 0.3, 1]) {
    intro.paint(p);
    const fraction = style === 'fade' ? p : Math.max(0, (p - 0.94) / 0.06);
    expect(parseFloat(under.style.opacity)).toBeCloseTo(fraction);
    expect(over.style.opacity).toBe(under.style.opacity);
  }
  intro.dispose();
  expect([under.style.opacity, over.style.opacity]).toEqual(['', '']);
});

it('moves a retained note disc to the opposite side of the point during zoom', () => {
  const spec = sequence();
  spec.annotations!.push({ id: 'june', type: 'text', x: '2024-06-01', y: 51, text: 'June' });
  Object.assign(spec.annotations![1], { priority: -1 });
  for (const i of [1, 2]) spec.steps[i].spec.annotations = [{ ref: 'low' }, { ref: 'june' }];
  const pair = custom(spec, 330);
  const group = pair.svg.querySelector('[data-annotation-id="june"]')!;
  const disc = group.querySelector('.oc-annotation-footnote-marker')!;
  const number = group.querySelector('.oc-annotation-footnote-number')!;
  const dot = group.querySelector('.oc-annotation-dot')!;
  const frames = prepareAnnotations(pair);
  for (const p of [0, 0.8, 0.2, 1]) {
    frames.paint(p);
    const june = north(pair, 6, p);
    expect(attr(dot, 'cx')).toBeCloseTo(june.x);
    expect(attr(disc, 'cx')).toBeCloseTo(june.x + 15 - 30 * p);
    expect(attr(number, 'x')).toBeCloseTo(attr(disc, 'cx'));
    expect(attr(number, 'y')).toBeCloseTo(june.y - 9);
  }
  frames.dispose();
});
