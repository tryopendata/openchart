/** A chart migrated from `circle` to `lollipop` renders, plays, exports and updates alike. */
import type { ChartInput } from '@opendata-ai/openchart-core';
import { migrateCircleMarks } from '@opendata-ai/openchart-engine';
import { afterEach, describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../mount';
import { renderStaticSVG } from '../static';

const wins = [
  { team: 'Blue', code: 'b', league: 'East', wins: 8, year: 2020 },
  { team: 'Gold', code: 'g', league: 'West', wins: 5, year: 2020 },
  { team: 'Blue', code: 'b', league: 'East', wins: 2, year: 2021 },
  { team: 'Gold', code: 'g', league: 'West', wins: 9, year: 2021 },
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
const { color: byTeam, ...positions } = stems.encoding;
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

const parseSvg = (markup: unknown) =>
  new DOMParser().parseFromString(String(markup), 'image/svg+xml');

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

  it.each([
    ['its key', {}, ['Blue', 'Gold']],
    ['a group', { color: { field: 'league', type: 'nominal' } }, ['Blue', 'Gold']],
    ['its category', { color: byTeam }, ['Blue', 'Gold']],
    ['another key field', { key: { field: 'code' } }, ['b', 'g']],
  ])('moves the mounted and exported dots over time when identified by %s', (_name, added, keys) => {
    const spec = { ...timed, mark: 'lollipop', encoding: { ...timed.encoding, ...added } };
    const { chart, container } = mount(spec);
    const xs = (root: ParentNode) =>
      keys.map((key) =>
        Number(root.querySelector(`circle.oc-mark-point[data-key="${key}"]`)?.getAttribute('cx')),
      );
    const [start, middle, end] = [0, 0.5, 1].map((t) => {
      chart.playback?.seek(t);
      const file = renderStaticSVG(spec as ChartInput, { width: 640, height: 420, t });
      return {
        mounted: xs(container),
        exported: xs(parseSvg(chart.export('svg'))),
        file: xs(parseSvg(file)),
      };
    });
    for (const view of ['mounted', 'exported', 'file'] as const) {
      // Exports round coordinates. Blue falls from 8 to 2 wins and Gold rises from 5 to 9.
      expect(start[view][0]).toBeGreaterThan(start[view][1]);
      expect(end[view][0]).toBeLessThan(end[view][1]);
      const fall = start[view][0] - end[view][0];
      expect(end[view][1] - start[view][1]).toBeCloseTo((fall * 4) / 6, 2);
      keys.forEach((_key, index) => {
        expect(middle[view][index]).toBeCloseTo((start[view][index] + end[view][index]) / 2, 2);
      });
    }
  });

  it('keeps a group hidden from the legend while a timed lollipop plays', () => {
    const color = { field: 'league', type: 'nominal' };
    const { chart, container } = mount({
      ...timed,
      mark: 'lollipop',
      encoding: { ...timed.encoding, color },
    });
    container
      .querySelector('[data-legend-label="West"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    chart.playback?.seek(0.5);
    const shown = [...container.querySelectorAll<SVGElement>('circle.oc-mark-point')].map((dot) => [
      dot.getAttribute('data-key'),
      dot.style.display,
    ]);
    expect(shown).toEqual([
      ['Blue', ''],
      ['Gold', 'none'],
    ]);
    const exported = [...parseSvg(chart.export('svg')).querySelectorAll('circle.oc-mark-point')];
    expect(exported.map((dot) => dot.getAttribute('data-key'))).toEqual(['Blue']);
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
