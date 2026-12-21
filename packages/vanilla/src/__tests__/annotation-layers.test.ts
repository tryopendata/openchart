/** Ranges tint the plot beneath its grid unless the author or canvas decides stacking. */
import type { ChartSpec, RangeAnnotation } from '@opendata-ai/openchart-core';
import { afterEach, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { singleSeriesLineSpec } from '../__test-fixtures__/specs';
import { createChart } from '../mount';
import { renderChartSVG } from '../svg-renderer';
import { compile } from './transition.test-support';

const band: RangeAnnotation = { type: 'range', y1: 14, y2: 17, label: 'Estimate' };
const spec: ChartSpec = { ...singleSeriesLineSpec, annotations: [band] };

afterEach(() => document.body.replaceChildren());

function checkPanel(panel: Element, index: number) {
  const under = panel.querySelector('.oc-annotations-under')!;
  const rect = under.querySelector('rect.oc-annotation-range')!;
  expect(rect.getAttribute('data-annotation-index')).toBe(String(index));
  expect(under.querySelector('text')).toBeNull();
  const order = Array.from(
    panel.querySelectorAll(
      '.oc-annotations-under,.oc-gridline,[data-oc-marks-group],.oc-annotations',
    ),
  );
  expect(order[0]).toBe(under);
  expect(order.some((el) => el.matches('.oc-gridline'))).toBe(true);
  expect(order.at(-1)?.querySelector('.oc-annotation-label')?.textContent).toContain('Estimate');
}

it('places only implicit ranges under gridlines and keeps explicit zero and negative zIndex in order', () => {
  const layout = compile({
    ...spec,
    annotations: [{ ...band, zIndex: 0 }, band, { ...band, zIndex: -1 }],
  });
  const svg = renderChartSVG(layout, createContainer());
  checkPanel(svg, 1);
  const over = Array.from(svg.querySelectorAll('.oc-annotations rect.oc-annotation-range'), (el) =>
    el.parentElement!.getAttribute('data-annotation-index'),
  );
  expect(over).toEqual(['2', '0']);
});

it('keeps canvas ranges with the annotation label', () => {
  const svg = renderChartSVG(compile(spec), createContainer(), { canvasMarks: true });
  expect(svg.querySelector('.oc-annotations-under')).toBeNull();
  expect(
    svg
      .querySelector('.oc-annotations .oc-annotation rect.oc-annotation-range')
      ?.getAttribute('fill'),
  ).toBe('#09090b');
});

it('orders each detached panel independently, including hatched ranges', () => {
  const layout = compile({
    ...spec,
    mark: 'line',
    annotations: [{ ...band, fillPattern: 'hatch' }],
    data: ['A', 'B'].flatMap((group) => spec.data.map((row) => ({ ...row, group }))),
    encoding: { ...spec.encoding, facet: { field: 'group', type: 'nominal', columns: 2 } },
  });
  const svg = renderChartSVG(layout, createContainer());
  const panels = svg.querySelectorAll('[data-facet]');
  expect(panels).toHaveLength(2);
  for (const panel of panels) {
    checkPanel(panel, 0);
    expect(panel.querySelector('rect.oc-annotation-range')?.getAttribute('fill')).toBe(
      `url(#${panel.querySelector('pattern')!.id})`,
    );
  }
});

it('fades bands and rules in place while text callouts settle during an animated update', () => {
  const container = createContainer(600, 400);
  const animated: ChartSpec = {
    ...spec,
    annotations: [
      { ...band, fillPattern: 'hatch' },
      { type: 'refline', x: '2020-06-01', label: 'Launch' },
      { type: 'refline', y: 30, label: 'Target' },
      { type: 'text', x: '2022-01-01', y: 25, text: 'Latest' },
    ],
    animation: { enter: false, update: true },
  };
  const chart = createChart(container, { ...animated, annotations: [] }, { autoResize: false });
  try {
    const handle = chart.beginManualUpdate(animated)!;
    for (const at of [0.7, 1]) {
      handle.step(handle.totalMs * at);
      const tint = container.querySelector<SVGElement>('.oc-annotations-under rect')!;
      const bandGroup = container.querySelector<SVGElement>('g.oc-annotation-range')!;
      const rules = [...container.querySelectorAll<SVGElement>('g.oc-annotation-refline')];
      const callout = container.querySelector<SVGElement>('g.oc-annotation-text')!;
      expect(rules.map((el) => el.textContent)).toEqual(['Launch', 'Target']);
      expect(bandGroup.textContent).toBe('Estimate');
      expect(callout.textContent).toBe('Latest');
      for (const el of [tint, bandGroup, ...rules]) {
        expect(el.getAttribute('transform')).toBeNull();
        expect(el.style.opacity).toBe(callout.style.opacity);
      }
      if (at < 1) {
        expect(Number(callout.style.opacity)).toBeGreaterThan(0);
        expect(Number(callout.style.opacity)).toBeLessThan(1);
        expect(callout.getAttribute('transform')).toMatch(/^translate\(0,[\d.]+\)$/);
      } else {
        expect(callout.style.opacity).toBe('1');
        expect(callout.getAttribute('transform')).toBeNull();
      }
    }
  } finally {
    chart.destroy();
  }
});

it('keeps a stacked range editable after changing its bounds in a data update', () => {
  const container = createContainer(600, 400);
  const stacked = { ...band, id: 'estimate', zIndex: 0 };
  const animated: ChartSpec = {
    ...spec,
    annotations: [stacked],
    animation: { enter: false, update: true },
  };
  const chart = createChart(container, animated, {
    autoResize: false,
    interaction: 'edit',
    onEdit: () => {},
  });
  try {
    const handle = chart.beginManualUpdate({ ...animated, annotations: [{ ...stacked, y1: 12 }] })!;
    handle.step(handle.totalMs);
    const rect = container.querySelector<SVGElement>('.oc-annotations rect.oc-annotation-range')!;
    expect(rect.style.pointerEvents).toBe('auto');
    expect(rect.style.cursor).toBe('grab');
  } finally {
    chart.destroy();
  }
});
