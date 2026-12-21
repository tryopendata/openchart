import { applyEditTransaction, type ChartSpec } from '@opendata-ai/openchart-core';
import { createAnnotationEditContext, previewAnnotationMove } from '@opendata-ai/openchart-engine';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { barSpec } from '../__test-fixtures__/specs';
import { exportSVG, exportSVGWithFonts } from '../export';
import { createChart } from '../mount';
import { updateAnnotationGeometry } from '../renderers/annotations';

const spec: ChartSpec = {
  ...barSpec,
  animation: false,
  responsive: { compactAnnotationLimit: 0 },
  annotations: [
    {
      type: 'text',
      id: 'first',
      x: 10,
      y: 'A',
      text: 'A **finding**',
      subtitle: 'Supporting **context**',
    },
    {
      type: 'text',
      id: 'second',
      x: 20,
      y: 'B',
      text: 'Another finding',
      subtitle: 'Complete detail',
    },
  ],
};
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  document.body.replaceChildren();
});
function mount(nextSpec = spec) {
  const container = createContainer(390, 400);
  const onEdit = vi.fn();
  const chart = createChart(container, nextSpec, { autoResize: false, onEdit });
  cleanups.push(() => chart.destroy());
  const svg = container.querySelector('svg')!;
  const note = (index: number) =>
    svg.querySelector<SVGElement>(`[data-note-spec-index="${index}"]`)!;
  const markers = (index: number) => [
    ...svg.querySelectorAll<SVGElement>(`[data-note-marker-index="${index}"][tabindex]`),
  ];
  return { container, chart, svg, onEdit, note, markers };
}
const press = (element: Element, key: string) =>
  element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

describe('source-linked annotation notes', () => {
  it.each([
    false,
    true,
  ])('keeps hidden notes out of keyboard navigation across compatible updates (initially hidden=%s)', (hidden) => {
    const m = mount({ ...spec, a11y: { hidden } });
    for (const nextHidden of [hidden, !hidden, hidden]) {
      m.chart.update({ ...spec, a11y: { hidden: nextHidden } });
      const svg = m.container.querySelector('svg')!;
      const note = svg.querySelector<SVGElement>('[data-note-spec-index]')!;
      const marker = svg.querySelector<SVGElement>('[data-note-marker-index][tabindex]');
      expect(marker?.getAttribute('tabindex')).toBe(nextHidden ? undefined : '0');
      expect(note.getAttribute('tabindex')).toBe(nextHidden ? null : '0');
      const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      note.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(!nextHidden);
    }
  });
  it('renders source-ordered, accessible complete notes with rich text', () => {
    const m = mount();
    expect(
      m.svg.querySelector('[role="list"][aria-label="Annotation notes, in source order"]'),
    ).not.toBeNull();
    expect(
      [...m.svg.querySelectorAll('[data-note-spec-index]')].map((el) =>
        el.getAttribute('data-note-spec-index'),
      ),
    ).toEqual(['0', '1']);
    expect(m.svg.getAttribute('role')).toBe('group');
    expect(m.svg.querySelector('.oc-graphic[role="img"]')?.getAttribute('aria-label')).toBe(
      'Bar chart showing Updated Chart (3 data points)',
    );
    expect(m.note(0).getAttribute('role')).toBe('listitem');
    expect(m.note(0).getAttribute('tabindex')).toBe('0');
    expect(m.note(0).getAttribute('aria-label')).toBe('1. A finding. Supporting context');
    expect(m.note(0).textContent).not.toContain('**');
    expect(
      [...m.note(0).querySelectorAll('[font-weight="700"]')].map((el) => el.textContent).join(' '),
    ).toContain('finding');
    expect(m.markers(0)).toHaveLength(1);
    expect(m.markers(0)[0].getAttribute('role')).toBe('button');
    expect(m.markers(0)[0].getAttribute('tabindex')).toBe('0');
    const number = m.svg.querySelector(
      '[data-annotation-index="0"] .oc-annotation-footnote-number',
    )!;
    expect(number.getAttribute('text-anchor')).toBe('middle');
    expect(number.getAttribute('dominant-baseline')).toBe('central');
  });

  it('focus and click emphasize only the source-linked note and marker; blur and Escape clear them', () => {
    const m = mount();
    m.note(0).focus();
    expect([...m.svg.querySelectorAll('.oc-note-active')]).toEqual(
      expect.arrayContaining([m.note(0), m.markers(0)[0]]),
    );
    expect(m.note(1).classList.contains('oc-note-active')).toBe(false);
    m.note(0).blur();
    expect(m.svg.querySelector('.oc-note-active')).toBeNull();
    m.note(1).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(m.note(1).classList.contains('oc-note-active')).toBe(true);
    expect(m.markers(1)[0].classList.contains('oc-note-active')).toBe(true);
    press(m.note(1), 'Escape');
    expect(m.svg.querySelector('.oc-note-active')).toBeNull();
    expect(m.onEdit).not.toHaveBeenCalled();
  });

  it.each(['Enter', ' '])('%s moves focus between a marker and its note without editing', (key) => {
    const m = mount();
    const marker = m.markers(0)[0];
    marker.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    marker.focus();
    press(marker, key);
    expect(document.activeElement).toBe(m.note(0));
    expect(m.container.querySelector('textarea, input, [contenteditable]')).toBeNull();
    press(m.note(0), key);
    expect(document.activeElement).toBe(marker);
    expect(m.onEdit).not.toHaveBeenCalled();
  });

  it('resolves current note peers after a compatible resize reconciles SVG nodes', () => {
    let width = 1280;
    const container = document.createElement('div');
    document.body.appendChild(container);
    container.getBoundingClientRect = () => ({ width, height: 400 }) as DOMRect;
    const chart = createChart(container, spec, { autoResize: false });
    cleanups.push(() => chart.destroy());
    const originalSVG = container.querySelector('svg');
    expect(container.querySelector('[data-note-spec-index]')).toBeNull();
    width = 390;
    chart.resize();
    expect(container.querySelector('svg')).toBe(originalSVG);
    const note = container.querySelector<SVGElement>('[data-note-spec-index="0"]')!;
    const marker = container.querySelector<SVGElement>('[data-note-marker-index="0"][tabindex]')!;
    note.focus();
    expect(marker.classList.contains('oc-note-active')).toBe(true);
    press(note, 'Enter');
    expect(document.activeElement).toBe(marker);
    press(marker, ' ');
    expect(document.activeElement).toBe(note);
    for (let i = 0; i < 3; i++) chart.update(spec);
    const latestNote = container.querySelector<SVGElement>('[data-note-spec-index="0"]')!;
    const latestMarker = container.querySelector<SVGElement>(
      '[data-note-marker-index="0"][tabindex]',
    )!;
    const focus = vi.spyOn(latestMarker, 'focus');
    press(latestNote, 'Enter');
    expect(focus).toHaveBeenCalledTimes(1);
    chart.destroy();
    expect(container.querySelector('svg')).toBeNull();
  });

  it('emphasizes every facet marker for one source and returns to the first instance', () => {
    const faceted: ChartSpec = {
      ...spec,
      data: spec.data.flatMap((row) => [
        { ...row, panel: 'one' },
        { ...row, panel: 'two' },
      ]),
      encoding: { ...spec.encoding, facet: { field: 'panel', type: 'nominal' } },
    };
    const m = mount(faceted);
    expect(m.markers(0)).toHaveLength(2);
    m.note(0).focus();
    expect(m.markers(0).every((marker) => marker.classList.contains('oc-note-active'))).toBe(true);
    press(m.note(0), 'Enter');
    expect(document.activeElement).toBe(m.markers(0)[0]);
    expect(m.onEdit).not.toHaveBeenCalled();
  });

  it.each([
    'svg',
    'embedded-svg',
  ] as const)('excludes transient emphasis and editor controls from %s without clearing the live view', async (format) => {
    const m = mount();
    m.note(0).focus();
    expect(m.svg.querySelector('.oc-note-active')).not.toBeNull();
    const source =
      format === 'svg' ? exportSVG(m.svg) : await exportSVGWithFonts(m.svg, { embedFonts: false });
    const exported = new DOMParser().parseFromString(source, 'image/svg+xml');
    expect(
      exported.querySelector(
        '.oc-note-active, .oc-selection-overlay, .oc-anchor-handle, .oc-connector-handle',
      ),
    ).toBeNull();
    expect(exported.querySelectorAll('[data-note-spec-index]')).toHaveLength(2);
    expect(exported.querySelector('[data-note-spec-index="0"]')?.getAttribute('aria-label')).toBe(
      '1. A finding. Supporting context',
    );
    expect(m.svg.querySelector('.oc-note-active')).not.toBeNull();
    expect(m.onEdit).not.toHaveBeenCalled();
  });
});

const overlapSpec: ChartSpec = {
  ...spec,
  labels: { density: 'all' },
  annotations: [{ type: 'text', id: 'first', x: 10, y: 'A', text: 'A finding' }],
};

function noteGeometry(svg: SVGElement, index: number) {
  const paint = svg.querySelector<SVGElement>(`.oc-graphic [data-annotation-index="${index}"]`)!;
  const target = svg.querySelector<SVGElement>(`[data-note-marker-index="${index}"][tabindex]`)!;
  return { paint, target, circle: paint?.querySelector('.oc-annotation-footnote-marker') };
}

function circleGeometry(circle?: Element | null) {
  return ['cx', 'cy', 'r'].map((attribute) => circle?.getAttribute(attribute));
}

it('opens a note by pressing Enter or clicking the transparent marker target', () => {
  const { svg, note } = mount(overlapSpec);
  const { paint, target, circle } = noteGeometry(svg, 0);
  expect(target.getAttribute('tabindex')).toBe('0');
  expect(target.getAttribute('aria-label')).toBe(
    'Annotation 1: A finding. Activate to read the note.',
  );
  expect(circleGeometry(target.querySelector('.oc-note-hit'))).toEqual(circleGeometry(circle));
  expect(target.closest('[opacity="0"]')).toBeNull();
  target.focus();
  press(target, 'Enter');
  expect(document.activeElement).toBe(note(0));
  expect(paint.classList.contains('oc-note-active')).toBe(true);

  note(0).blur();
  target.querySelector('.oc-note-hit')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(document.activeElement).toBe(note(0));
  expect(paint.classList.contains('oc-note-active')).toBe(true);
});

it('keeps a moving note target on its painted marker at intermediate and final update frames', () => {
  const animated: ChartSpec = { ...overlapSpec, animation: { enter: false, update: true } };
  const { chart, container } = mount(animated);
  const { circle } = noteGeometry(container.querySelector('svg')!, 0);
  const start = circleGeometry(circle);
  const handle = chart.beginManualUpdate({
    ...animated,
    annotations: [{ ...animated.annotations![0], x: 18, y: 'B' }],
  })!;
  handle.step(handle.totalMs / 2);
  const mid = noteGeometry(container.querySelector('svg')!, 0);
  const middle = circleGeometry(mid.circle);
  expect(middle).not.toEqual(start);
  expect(circleGeometry(mid.target.querySelector('.oc-note-hit'))).toEqual(middle);
  handle.step(handle.totalMs);
  const final = noteGeometry(container.querySelector('svg')!, 0);
  expect(circleGeometry(final.circle)).not.toEqual(middle);
  expect(circleGeometry(final.target.querySelector('.oc-note-hit'))).toEqual(
    circleGeometry(final.circle),
  );
});

it('moves the target with an editor preview and restores it when the preview is cancelled', () => {
  const editable: ChartSpec = {
    ...overlapSpec,
    annotations: [{ ...overlapSpec.annotations![0], connector: false, dot: false }],
  };
  const { chart, svg } = mount(editable);
  const { paint, target, circle } = noteGeometry(svg, 0);
  const initial = circleGeometry(circle);
  const context = createAnnotationEditContext(chart.layout, editable);
  const preview = previewAnnotationMove(
    context,
    { type: 'annotation', index: 0 },
    { dx: 10, dy: 8 },
  );
  updateAnnotationGeometry(paint, preview, chart.layout.theme.colors.neutral.surface);
  const moved = circleGeometry(paint.querySelector('circle'));
  expect(moved).not.toEqual(initial);
  expect(circleGeometry(target.querySelector('.oc-note-hit'))).toEqual(moved);

  updateAnnotationGeometry(
    paint,
    chart.layout.annotations[0],
    chart.layout.theme.colors.neutral.surface,
  );
  expect(circleGeometry(target.querySelector('.oc-note-hit'))).toEqual(initial);
  expect(circleGeometry(paint.querySelector('circle'))).toEqual(initial);
});

it('tracks the settle transform of a newly entering note marker and clears it at completion', () => {
  const animated: ChartSpec = { ...overlapSpec, animation: { enter: false, update: true } };
  const { chart, container } = mount({ ...animated, annotations: [] });
  const handle = chart.beginManualUpdate(animated)!;
  const { paint, target } = noteGeometry(container.querySelector('svg')!, 0);
  handle.step(handle.totalMs / 3);
  expect(paint.getAttribute('transform')).toMatch(/^translate\(0,/);
  expect(target.getAttribute('transform')).toBe(paint.getAttribute('transform'));
  handle.step(handle.totalMs);
  expect(paint.getAttribute('transform')).toBeNull();
  expect(target.getAttribute('transform')).toBeNull();
});

it('lets the editor drag a note anchor above the value label and redraws the moved note', () => {
  const container = createContainer(390, 400);
  const chart = createChart(container, overlapSpec, {
    autoResize: false,
    interaction: 'edit',
    onEdit: (tx) => {
      const result = applyEditTransaction(overlapSpec, tx);
      if (!result.ok) throw new Error('Expected an applicable anchor edit');
      chart.update(result.spec);
    },
  });
  cleanups.push(() => chart.destroy());
  const { target, circle } = noteGeometry(container.querySelector('svg')!, 0);
  const start = circleGeometry(circle);
  const anchor = target.querySelector('.oc-anchor-handle')!;
  expect(anchor).not.toBeNull();
  const x = Number(anchor.getAttribute('cx'));
  const y = Number(anchor.getAttribute('cy'));
  anchor.dispatchEvent(new MouseEvent('mousedown', { clientX: x, clientY: y, bubbles: true }));
  document.dispatchEvent(new MouseEvent('mouseup', { clientX: x + 24, clientY: y, bubbles: true }));
  const moved = noteGeometry(container.querySelector('svg')!, 0);
  expect(Number(moved.circle?.getAttribute('cx'))).toBeCloseTo(Number(start[0]) + 24);
  expect(circleGeometry(moved.target.querySelector('.oc-note-hit'))).toEqual(
    circleGeometry(moved.circle),
  );
});

it('keeps a bar callout ring and repeats its filled numeral beside the bold note', () => {
  const m = mount();
  const annotation = m.chart.layout.annotations[0];
  const point = annotation.dot!;
  const group = m.svg.querySelector('[data-annotation-id="first"]')!;
  const circle = (element: Element, selector: string) => {
    const node = element.querySelector(selector)!;
    return ['cx', 'cy', 'r', 'fill', 'stroke'].map((key) => node.getAttribute(key));
  };
  const ink = annotation.label!.style.fill;
  expect(circle(group, '.oc-annotation-dot')).toEqual([
    String(point.x),
    String(point.y),
    '4',
    '#ffffff',
    point.stroke,
  ]);
  expect(circle(group, '.oc-annotation-footnote-marker')).toEqual([
    String(point.x + 15),
    String(point.y - 9),
    '8',
    ink,
    ink,
  ]);
  for (const number of [
    group.querySelector('.oc-annotation-footnote-number')!,
    m.note(0).querySelector('.oc-footnote-number')!,
  ]) {
    expect([
      number.textContent,
      number.getAttribute('fill'),
      number.getAttribute('font-size'),
      number.getAttribute('font-weight'),
    ]).toEqual(['1', '#ffffff', '10.5', '700']);
  }
  expect(m.note(0).querySelector('.oc-footnote-disc')!.getAttribute('fill')).toBe(ink);
  expect(m.note(0).querySelector('.oc-footnote-body')!.textContent).toBe(
    'A findingSupporting context',
  );
  expect(m.note(0).querySelector('.oc-footnote-body [font-weight="700"]')!.textContent).toBe(
    'finding',
  );
});

it('keeps single-line discs apart and matches authored ink at small text sizes', () => {
  const { chart, note } = mount({
    ...spec,
    theme: { fonts: { sizes: { small: 10 } } },
    annotations: [
      { type: 'text', x: 10, y: 'A', text: 'First', fill: '#943256' },
      { type: 'text', x: 20, y: 'B', text: 'Second', fill: '#237610' },
    ],
  });
  const discs = [0, 1].map((i) => note(i).querySelector('.oc-footnote-disc')!);
  expect(discs.map((el) => el.getAttribute('fill'))).toEqual(['#943256', '#237610']);
  expect(
    Number(discs[1].getAttribute('cy')) - Number(discs[0].getAttribute('cy')),
  ).toBeGreaterThanOrEqual(18);
  expect(chart.layout.chrome.noteBandHeight).toBe(40);
});

it('fits numbered discs inside an explicitly fixed, small-type note band', () => {
  const { chart, note } = mount({
    ...spec,
    chromeLayout: 'subtract',
    theme: { fonts: { sizes: { small: 10 } } },
    annotations: [
      { type: 'text', x: 10, y: 'A', text: 'First' },
      { type: 'text', x: 20, y: 'B', text: 'Second' },
    ],
  });
  const [a, b] = [0, 1].map((i) => note(i).querySelector('.oc-footnote-disc')!);
  expect(
    Number(b.getAttribute('cy')) -
      Number(a.getAttribute('cy')) -
      Number(a.getAttribute('r')) -
      Number(b.getAttribute('r')),
  ).toBeCloseTo(2);
  expect(chart.layout.chrome.noteBandHeight).toBe(30);
  expect(chart.layout.dimensions.height).toBe(400);
});

it('keeps the numeral and disc drawable at the smallest supported fixed font size', () => {
  const { note } = mount({
    ...spec,
    chromeLayout: 'subtract',
    theme: { fonts: { sizes: { small: 1 } } },
  });
  const disc = note(0).querySelector('.oc-footnote-disc')!;
  const number = note(0).querySelector('.oc-footnote-number')!;
  expect(Number(disc.getAttribute('r'))).toBeGreaterThan(0);
  expect(Number(number.getAttribute('font-size'))).toBeGreaterThan(0);
});
