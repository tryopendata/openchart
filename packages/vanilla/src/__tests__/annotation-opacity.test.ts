import type { ChartSpec } from '@opendata-ai/openchart-core';
import {
  createAnnotationEditContext,
  previewAnnotationMove,
  previewConnectorOffset,
} from '@opendata-ai/openchart-engine';
import { afterEach, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { barSpec } from '../__test-fixtures__/specs';
import { createChart } from '../mount';
import { updateAnnotationGeometry } from '../renderers/annotations';
import { renderStaticSVG } from '../static';

const spec: ChartSpec = {
  mark: 'line',
  data: [
    { x: '2020-01-01', y: 10 },
    { x: '2020-02-01', y: 30 },
    { x: '2020-03-01', y: 20 },
  ],
  encoding: { x: { field: 'x', type: 'temporal' }, y: { field: 'y', type: 'quantitative' } },
  animation: false,
  annotations: [
    { type: 'refline', y: 15, label: 'Rule', opacity: 0.5 },
    {
      type: 'text',
      x: '2020-02-01',
      y: 30,
      text: 'Peak',
      subtitle: 'Detail',
      opacity: 0.5,
      connector: { type: 'curve', arrow: true },
      dot: true,
      background: '#fff',
      offset: { dx: 60, dy: -50 },
    },
    { type: 'range', y1: 12, y2: 18, label: 'Band', opacity: 0.5 },
  ],
};
afterEach(() => document.body.replaceChildren());
function check(root: ParentNode) {
  for (const [index, classes] of [
    [0, ['oc-annotation-line', 'oc-annotation-label']],
    [
      1,
      [
        'oc-annotation-connector',
        'oc-annotation-arrowhead',
        'oc-annotation-dot',
        'oc-annotation-bg',
        'oc-annotation-label',
        'oc-annotation-subtitle',
      ],
    ],
  ] as const) {
    const group = root.querySelector(
      `.oc-graphic .oc-annotation[data-annotation-index="${index}"]`,
    )!;
    expect(group.getAttribute('opacity')).toBeNull();
    expect(group.children.length).toBe(1);
    const wrapper = group.firstElementChild!;
    expect(wrapper.tagName.toLowerCase()).toBe('g');
    expect(wrapper.getAttribute('opacity')).toBe('0.5');
    for (const name of classes) expect(wrapper.querySelector(`.${name}`), name).not.toBeNull();
  }
  const range = root.querySelector('rect.oc-annotation-range')!;
  expect(range.getAttribute('fill-opacity')).toBe('0.5');
  expect(range.parentElement?.classList.contains('oc-annotations-under')).toBe(true);
}
it('composites reference line and text once in static SVG', () => {
  const root = new DOMParser().parseFromString(
    renderStaticSVG(spec, { width: 600, height: 400 }),
    'image/svg+xml',
  );
  check(root);
});
it('keeps composited paint through an edit preview on a mounted chart', () => {
  const container = createContainer(600, 400);
  const chart = createChart(container, spec, { autoResize: false });
  check(container);
  const group = container.querySelector<SVGElement>('.oc-annotation[data-annotation-index="1"]')!;
  const preview = previewAnnotationMove(
    createAnnotationEditContext(chart.layout, spec),
    { type: 'annotation', index: 1 },
    { dx: 10, dy: 8 },
  );
  updateAnnotationGeometry(group, preview, chart.layout.theme.colors.neutral.surface);
  check(container);
  chart.destroy();
});
it('keeps the lifted note target aligned with its translucent painted marker', () => {
  const noteSpec: ChartSpec = {
    ...barSpec,
    animation: false,
    responsive: { compactAnnotationLimit: 0 },
    labels: { density: 'all' },
    annotations: [
      {
        type: 'text',
        id: 'first',
        x: 10,
        y: 'A',
        text: 'A finding',
        opacity: 0.5,
        connector: false,
        dot: false,
      },
    ],
  };
  const container = createContainer(390, 400);
  const chart = createChart(container, noteSpec, { autoResize: false });
  const paint = container.querySelector<SVGElement>('.oc-graphic [data-annotation-index="0"]')!;
  const target = container.querySelector('[data-note-marker-index="0"][tabindex]')!;
  const geometry = (el: Element) => ['cx', 'cy', 'r'].map((key) => el.getAttribute(key));
  expect(paint.firstElementChild?.getAttribute('opacity')).toBe('0.5');
  expect(target.getAttribute('opacity')).toBeNull();
  expect(target.getAttribute('role')).toBe('button');
  const before = geometry(paint.querySelector('circle')!);
  const preview = previewAnnotationMove(
    createAnnotationEditContext(chart.layout, noteSpec),
    { type: 'annotation', index: 0 },
    { dx: 10, dy: 8 },
  );
  updateAnnotationGeometry(paint, preview, chart.layout.theme.colors.neutral.surface);
  expect(paint.firstElementChild?.getAttribute('opacity')).toBe('0.5');
  const moved = geometry(paint.querySelector('circle')!);
  expect(moved).not.toEqual(before);
  expect(geometry(target.querySelector('.oc-note-hit')!)).toEqual(moved);
  chart.destroy();
});
it.each([
  [0, '0'],
  [1, '1'],
  [NaN, null],
  ['bad', null],
  [undefined, null],
])('handles opacity %s', (opacity, expected) => {
  const container = createContainer(600, 400);
  const chart = createChart(container, spec, { autoResize: false });
  const group = container.querySelector<SVGElement>('.oc-annotation[data-annotation-index="1"]')!;
  const annotation = Object.assign(
    {},
    chart.layout.annotations.find((item) => item.type === 'text')!,
    { opacity },
  );
  updateAnnotationGeometry(group, annotation, chart.layout.theme.colors.neutral.surface);
  expect(group.querySelector(':scope > g[opacity]')?.getAttribute('opacity') ?? null).toBe(
    expected,
  );
  chart.destroy();
});

it('retains composited annotations during a manual update transition', () => {
  const animated: ChartSpec = { ...spec, animation: { enter: false, update: true } };
  const container = createContainer(600, 400);
  const chart = createChart(container, animated, { autoResize: false });
  const next: ChartSpec = {
    ...animated,
    annotations: [
      { type: 'refline', y: 20, label: 'Rule', opacity: 0.5 },
      {
        type: 'text',
        x: '2020-02-01',
        y: 20,
        text: 'Peak',
        subtitle: 'Detail',
        opacity: 0.5,
        connector: { type: 'curve', arrow: true },
        dot: true,
        background: '#fff',
        offset: { dx: 60, dy: -50 },
      },
      { type: 'range', y1: 12, y2: 18, label: 'Band', opacity: 0.5 },
    ],
  };
  const handle = chart.beginManualUpdate(next)!;
  handle.step(handle.totalMs / 2);
  check(container);
  handle.step(handle.totalMs);
  check(container);
  chart.destroy();
});

it('renders annotations with omitted opacity without a paint wrapper on a mounted chart', () => {
  const noOpacity: ChartSpec = {
    ...spec,
    annotations: [
      { type: 'refline', y: 15, label: 'Rule' },
      { type: 'text', x: '2020-02-01', y: 30, text: 'Peak' },
    ],
  };
  const container = createContainer(600, 400);
  const chart = createChart(container, noOpacity, { autoResize: false });
  for (const type of ['refline', 'text']) {
    const group = container.querySelector(`.oc-annotation-${type}`)!;
    expect(group.querySelector('.oc-annotation-opacity')).toBeNull();
    expect(group.querySelector('.oc-annotation-label')).not.toBeNull();
  }
  chart.destroy();
});

it.each([
  0.5,
  undefined,
])('retains annotation nodes and updates their geometry during previews with opacity %s', (opacity) => {
  const next: ChartSpec = {
    ...spec,
    annotations: [
      {
        type: 'text',
        x: '2020-02-01',
        y: 30,
        text: 'Peak',
        opacity,
        connector: { type: 'curve', arrow: true },
        dot: true,
        background: '#fff',
        offset: { dx: 60, dy: -50 },
      },
    ],
  };
  const container = createContainer(600, 400);
  const chart = createChart(container, next, { autoResize: false });
  const group = container.querySelector<SVGElement>('.oc-annotation-text')!;
  const selectors = [
    '.oc-annotation-label',
    '.oc-annotation-bg',
    '.oc-annotation-dot',
    'path.oc-annotation-connector',
  ];
  const nodes = selectors.map((selector) => group.querySelector(selector)!);
  expect(nodes.every(Boolean)).toBe(true);
  const attrs = [['x', 'y'], ['x', 'y'], ['cx', 'cy'], ['d']];
  const geometry = () => nodes.map((node, i) => attrs[i].map((name) => node.getAttribute(name)));
  const before = geometry();
  const context = createAnnotationEditContext(chart.layout, next);
  const ref = { type: 'annotation' as const, index: 0 };
  updateAnnotationGeometry(
    group,
    previewAnnotationMove(context, ref, { dx: 20, dy: 15 }),
    chart.layout.theme.colors.neutral.surface,
  );
  for (const [i, selector] of selectors.entries())
    expect(group.querySelector(selector)).toBe(nodes[i]);
  const moved = geometry();
  expect(moved[0]).not.toEqual(before[0]);
  expect(moved[1]).not.toEqual(before[1]);
  expect(moved[3]).not.toEqual(before[3]);
  updateAnnotationGeometry(
    group,
    previewConnectorOffset(context, ref, 'to', { dx: 12, dy: 8 }),
    chart.layout.theme.colors.neutral.surface,
  );
  for (const [i, selector] of selectors.entries())
    expect(group.querySelector(selector)).toBe(nodes[i]);
  expect(geometry()[2]).not.toEqual(before[2]);
  chart.destroy();
});
