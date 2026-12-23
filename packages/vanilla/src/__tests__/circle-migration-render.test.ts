/** A chart migrated from `circle` to `lollipop` renders, plays, exports and updates alike. */
import type { ChartInput } from '@opendata-ai/openchart-core';
import { migrateCircleMarks } from '@opendata-ai/openchart-engine';
import { afterEach, describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../mount';
import { renderStaticSVG } from '../static';

const wins = [
  { team: 'Blue', wins: 8, year: 2020 },
  { team: 'Gold', wins: 5, year: 2020 },
  { team: 'Blue', wins: 2, year: 2021 },
  { team: 'Gold', wins: 9, year: 2021 },
];
const stems = {
  mark: 'circle',
  data: wins.slice(0, 2),
  encoding: {
    x: { field: 'wins', type: 'quantitative' },
    y: { field: 'team', type: 'nominal' },
    color: { field: 'team', type: 'nominal' },
  },
  chrome: { title: 'Wins' },
};
const { color: _color, ...positions } = stems.encoding;
const timed = {
  ...stems,
  data: wins,
  encoding: { ...positions, key: { field: 'team' }, time: { field: 'year', type: 'ordinal' } },
  playback: { autoplay: false, step: 500 },
};

const cleanup: Array<() => void> = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose();
  document.body.replaceChildren();
});

function mount(spec: unknown) {
  const container = createContainer(640, 420);
  const chart = createChart(container, spec as ChartInput, { autoResize: false });
  cleanup.push(() => chart.destroy());
  return { chart, container };
}

/** Markup with the mark's own name, and the ids that count up per mount, put on common terms. */
const neutral = (markup: string) =>
  markup
    .replaceAll('data-mark="lollipop"', 'data-mark="circle"')
    .replaceAll('Lollipop chart', 'Dot plot')
    .replace(/\boc-[\w-]*?\d+[\w-]*/g, 'id');

describe('a chart migrated from circle to lollipop', () => {
  it('has the same static SVG', () => {
    const { spec } = migrateCircleMarks(stems);
    const draw = (input: unknown) =>
      renderStaticSVG(input as ChartInput, { width: 640, height: 420, idPrefix: 'wins' });
    expect(neutral(draw(spec))).toBe(neutral(draw(stems)));
    expect(draw(stems).match(/data-mark="circle"/g)).toHaveLength(2);
  });

  it.each([
    ['the start', 0],
    ['mid-transition', 0.5],
    ['the end', 1],
  ])('shows and exports the same dots when scrubbed to %s', (_name, t) => {
    const views = [timed, migrateCircleMarks(timed).spec].map((spec) => {
      const { chart, container } = mount(spec);
      chart.playback?.seek(t);
      const dots = [...container.querySelectorAll('circle.oc-mark-point')].map((dot) =>
        ['data-key', 'cx', 'cy', 'r', 'fill', 'aria-label'].map((name) => dot.getAttribute(name)),
      );
      return { dots, exported: neutral(chart.export('svg')) };
    });
    expect(views[0].dots.map(([key]) => key).sort()).toEqual(['Blue', 'Gold']);
    expect(views[1]).toEqual(views[0]);
  });

  it('keeps its keyed dots when a mounted circle updates to the migrated spec', () => {
    const { chart, container } = mount(stems);
    const dots = () =>
      [...container.querySelectorAll('circle.oc-mark-point')].map((dot) => [
        dot.getAttribute('data-key'),
        dot.getAttribute('cx'),
        dot.getAttribute('data-mark'),
      ]);
    const before = dots();
    chart.update(migrateCircleMarks(stems).spec as ChartInput);
    expect(before.map(([key]) => key)).toEqual(['Blue|Blue', 'Gold|Gold']);
    expect(dots()).toEqual(before.map(([key, cx]) => [key, cx, 'lollipop']));
  });
});
