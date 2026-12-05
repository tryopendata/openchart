import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { type ChartSpec, elementRef, type LayerSpec } from '@opendata-ai/openchart-core';
import ts from 'typescript';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer, createMouseEvent } from '../__test-fixtures__/dom';
import { type ChartInstance, createChart, type MountOptions } from '../mount';

const annotationPrefix = `${'1234567890'.repeat(5)}12345678🌍`;
const spec: ChartSpec = {
  mark: 'point',
  animation: false,
  data: ['UK', 'US'].flatMap((country) => [
    { country, year: '2023-01-01', value: 10 },
    { country, year: '2024-01-01', value: 20 },
  ]),
  encoding: {
    x: { field: 'year', type: 'temporal' },
    y: { field: 'value', type: 'quantitative' },
    color: { field: 'country', type: 'nominal' },
  },
  chrome: {
    title: 'Growth',
    subtitle: 'By country',
    source: 'World Bank',
    byline: 'Chart team',
    footer: 'Annual estimates',
  },
  legend: { show: true },
  annotations: [
    { type: 'text', x: '2023-01-01', y: 10, text: 'Start', offset: { dx: 10, dy: -20 } },
    { type: 'refline', y: 15, label: `${annotationPrefix}01`, labelPlacement: 'outside' },
    { type: 'refline', y: 17 },
  ],
};

const liveSelector = '[aria-live]';
const title = '[data-chrome-key="title"]';
const subtitle = '[data-chrome-key="subtitle"]';
const marks = '[data-mark-id][data-series="UK"]';
const charts: ChartInstance[] = [];
const observers: MutationObserver[] = [];

afterEach(() => {
  for (const observer of observers.splice(0)) observer.disconnect();
  for (const chart of charts.splice(0)) chart.destroy();
  document.body.innerHTML = '';
});

function mount(input: ChartSpec | LayerSpec = spec, options: MountOptions = {}) {
  const container = createContainer(680, 420);
  const chart = createChart(container, input, {
    interaction: 'edit',
    autoResize: false,
    onEdit() {},
    ...options,
  });
  charts.push(chart);
  function element(selector: string): Element {
    const target = container.querySelector(selector);
    if (!target) throw new Error(`Missing ${selector}`);
    return target;
  }
  function liveTexts() {
    return Array.from(container.querySelectorAll(liveSelector), (node) => node.textContent);
  }
  function expectStamped(selector?: string) {
    const expected = selector ? Array.from(container.querySelectorAll(selector)) : [];
    if (selector) expect(expected.length).toBeGreaterThan(0);
    expect(expected.map((node) => node.getAttribute('data-selected'))).toEqual(
      expected.map(() => 'true'),
    );
    const unexpected = selector ? `[data-selected]:not(${selector})` : '[data-selected]';
    expect(container.querySelector(unexpected)).toBeNull();
  }
  function click(selector: string) {
    element(selector).dispatchEvent(createMouseEvent('click'));
  }
  function key(value: string, shiftKey = false) {
    return element('svg').dispatchEvent(
      new KeyboardEvent('keydown', { key: value, shiftKey, bubbles: true, cancelable: true }),
    );
  }
  async function expectAnnouncement(message: string) {
    expect(
      Array.from(container.querySelectorAll(liveSelector), (node) => [
        node.tagName,
        node.getAttribute('class'),
        node.getAttribute('aria-live'),
        node.getAttribute('aria-atomic'),
        node.matches('.oc-root > div'),
      ]),
    ).toEqual([['DIV', 'oc-sr-only', 'polite', 'true', true]]);
    await vi.waitFor(() => expect(liveTexts()).toEqual([message]), { interval: 5 });
  }
  return { chart, container, element, liveTexts, expectStamped, click, key, expectAnnouncement };
}

function watch(target: Node, options: MutationObserverInit) {
  const observer = new MutationObserver(() => {});
  observer.observe(target, options);
  observers.push(observer);
  return observer;
}

function watchAnnouncements(region: Element) {
  return watch(region, { childList: true, subtree: true, characterDataOldValue: true });
}

describe('accessible edit selection', () => {
  it('keeps the editable SVG keyboard-focusable without injecting a style element', () => {
    const { element } = mount();
    const svg = element('svg');
    expect(svg.getAttribute('tabindex')).toBe('0');
    expect(Array.from(svg.querySelectorAll('style'), (node) => node.textContent)).toEqual([]);
  });

  it('uses the shared base outline for chrome and the hover overlay for axes', () => {
    const styles = document.createElement('style');
    const stylesDir = resolve(import.meta.dirname, '../../../core/src/styles');
    // Happy DOM omits layered rules when resolving computed styles.
    styles.textContent = ['tokens.css', 'base.css']
      .map((name) =>
        readFileSync(resolve(stylesDir, name), 'utf8').replace(
          /^@layer oc\.\w+ \{([\s\S]*)\}\s*$/m,
          '$1',
        ),
      )
      .join('\n');
    document.head.append(styles);
    try {
      const { element } = mount();
      const heading = element(title);
      const axis = element('[data-axis="x"]');
      heading.dispatchEvent(createMouseEvent('mousemove'));
      const headingStyle = getComputedStyle(heading);
      expect([headingStyle.outlineStyle, headingStyle.outlineWidth]).toEqual(['solid', '1.5px']);

      // With the base sheet alone, the axis should get no outline even on hover.
      element('[data-axis="x"] .oc-axis-tick').dispatchEvent(createMouseEvent('mousemove'));
      expect(getComputedStyle(axis).outlineStyle).toBe('');
      expect(element('.oc-axis-hover-overlay rect').getAttribute('pointer-events')).toBe('none');
    } finally {
      styles.remove();
    }
  });

  it('announces pointer selection and a direct switch without repeating or clearing in between', async () => {
    const { chart, click, element, expectAnnouncement, expectStamped, liveTexts } = mount();
    expect(liveTexts()).toEqual([]);
    click(title);
    expect(liveTexts()).toEqual(['']);
    await expectAnnouncement('Selected Title');
    expectStamped(title);
    const announcements = watchAnnouncements(element(liveSelector));

    click(subtitle);
    expect(liveTexts()).toEqual(['Selected Subtitle']);
    // Removed text (or old text if edited in place) records intermediate messages
    // even when the final announcement is already displayed.
    const previousMessages = announcements
      .takeRecords()
      .flatMap((record) => [
        record.oldValue,
        ...Array.from(record.removedNodes, (node) => node.textContent),
      ])
      .filter(Boolean);
    expect(previousMessages).toEqual(['Selected Title']);
    await expectAnnouncement('Selected Subtitle');
    expectStamped(subtitle);

    chart.select(elementRef.chrome('subtitle'));
    expect(announcements.takeRecords()).toEqual([]);
    expect(liveTexts()).toEqual(['Selected Subtitle']);
    expectStamped(subtitle);
  });

  it('announces each chrome label when Tab moves selection', async () => {
    const { key, expectAnnouncement, expectStamped } = mount();
    for (const [keyName, label] of [
      ['title', 'Title'],
      ['subtitle', 'Subtitle'],
      ['source', 'Source'],
      ['byline', 'Byline'],
      ['footer', 'Footer'],
    ]) {
      expect(key('Tab')).toBe(false);
      await expectAnnouncement(`Selected ${label}`);
      expectStamped(`[data-chrome-key="${keyName}"]`);
    }
  });

  it('announces annotation text, a truncated label, and the index of an unnamed annotation', async () => {
    const { chart, expectAnnouncement, expectStamped } = mount();
    for (const [index, label] of [
      'Annotation: Start',
      `Annotation: ${annotationPrefix}…`,
      'Annotation 3',
    ].entries()) {
      chart.select(elementRef.annotation(index));
      await expectAnnouncement(`Selected ${label}`);
      expectStamped(`[data-annotation-index="${index}"]`);
    }
  });

  it('announces the legend and the clicked legend entry by label', async () => {
    const { click, expectAnnouncement, expectStamped } = mount(spec, { interaction: 'select' });
    click('.oc-legend');
    await expectAnnouncement('Selected Legend');
    expectStamped('.oc-legend');
    click('[data-legend-label="UK"]');
    await expectAnnouncement('Selected Legend entry: UK');
    expectStamped('[data-legend-label="UK"]');
  });

  it('announces the horizontal, vertical, and right vertical axes', async () => {
    const { click, expectAnnouncement, expectStamped } = mount({
      layer: [spec, { ...spec, mark: 'line', annotations: [] }],
      resolve: { scale: { y: 'independent' } },
    });
    for (const [axis, label] of [
      ['x', 'X axis'],
      ['y', 'Y axis'],
      ['y2', 'Right Y axis'],
    ]) {
      click(`[data-axis="${axis}"] .oc-axis-tick`);
      await expectAnnouncement(`Selected ${label}`);
      expectStamped(`[data-axis="${axis}"]`);
    }
  });

  it('stamps every mark in the named series and removes every stamp when switching', async () => {
    const { chart, expectAnnouncement, expectStamped } = mount({
      ...spec,
      data: [
        ...spec.data,
        ...Array.from({ length: 201 }, (_, value) => ({
          country: 'UK',
          year: '2023-01-01',
          value,
        })),
      ],
    });
    chart.select(elementRef.series('UK'));
    await expectAnnouncement('Selected Series: UK');
    expectStamped(marks);
    chart.select(elementRef.chrome('title'));
    await expectAnnouncement('Selected Title');
    expectStamped(title);
  });

  it('announces an unnamed series and stamps all its marks', async () => {
    const { click, expectAnnouncement, expectStamped } = mount({
      ...spec,
      encoding: { x: spec.encoding.x, y: spec.encoding.y },
    });
    click('[data-mark-id]');
    await expectAnnouncement('Selected Series');
    expectStamped('[data-mark-id]');
  });

  it.each([
    'Escape',
    'Shift+Tab',
    'Tab',
    'empty click',
    'deselect()',
  ])('clears the selection and announces it via %s', async (action) => {
    const { chart, key, click, expectAnnouncement, expectStamped } = mount();
    if (action === 'Tab') {
      chart.select(elementRef.axis('y'));
      await expectAnnouncement('Selected Y axis');
      expectStamped('[data-axis="y"]');
    } else {
      chart.select(elementRef.chrome('title'));
      await expectAnnouncement('Selected Title');
      expectStamped(title);
    }

    switch (action) {
      case 'Escape':
        key('Escape');
        break;
      case 'Shift+Tab':
        expect(key('Tab', true)).toBe(true);
        break;
      case 'Tab':
        expect(key('Tab')).toBe(true);
        break;
      case 'empty click':
        click('svg');
        break;
      case 'deselect()':
        chart.deselect();
        break;
    }

    await expectAnnouncement('Selection cleared');
    expectStamped();
  });

  it.each([
    ['resize', (chart: ChartInstance) => chart.resize()],
    ['update', (chart: ChartInstance) => chart.update({ ...spec, mark: 'line' })],
    ['a theme change', (chart: ChartInstance) => chart.setTheme({ darkMode: 'force' })],
  ] as const)('restores the selected marks silently after %s', async (_operation, render) => {
    const { chart, container, element, expectAnnouncement, expectStamped, liveTexts } = mount();
    chart.select(elementRef.series('UK'));
    await expectAnnouncement('Selected Series: UK');
    expectStamped(marks);
    const announcements = watchAnnouncements(element(liveSelector));
    const children = watch(container, { childList: true });

    render(chart);

    expectStamped(marks);
    expect(element('svg').querySelector('style')).toBeNull();
    expect(liveTexts()).toEqual(['Selected Series: UK']);
    expect(announcements.takeRecords()).toEqual([]);
    expect(
      children
        .takeRecords()
        .flatMap((record) => [...record.addedNodes, ...record.removedNodes])
        .filter((node) => node instanceof Element && node.matches(liveSelector))
        .map((node) => node.textContent),
    ).toEqual([]);
  });

  it('stamps the initial and controlled selections on their rendered elements', () => {
    const { chart, expectStamped } = mount(spec, {
      selectedElement: elementRef.chrome('title'),
    });
    expectStamped(title);

    chart.update(spec, { selectedElement: elementRef.chrome('subtitle') });
    expectStamped(subtitle);

    chart.update(spec, { selectedElement: undefined });
    expectStamped();
  });

  it('stamps and announces the new selection when onDeselect replaces the scene', async () => {
    const { chart, click, expectAnnouncement, expectStamped } = mount(spec, {
      onDeselect() {
        chart.update({ ...spec, mark: 'line' });
      },
    });
    click(title);
    await expectAnnouncement('Selected Title');
    click(subtitle);
    await expectAnnouncement('Selected Subtitle');
    expectStamped(subtitle);
  });

  it('announces a clear when onDeselect removes the target of a selection switch', async () => {
    const { chart, container, click, expectAnnouncement, expectStamped, liveTexts } = mount(spec, {
      onDeselect() {
        chart.update({ ...spec, chrome: { title: 'Growth' } });
      },
    });
    click(title);
    await expectAnnouncement('Selected Title');

    click(subtitle);

    expect(container.querySelector(subtitle)).toBeNull();
    expect(chart.getSelectedElement()).toBeNull();
    expectStamped();
    expect(liveTexts()).toEqual(['Selection cleared']);
  });

  it('keeps the selection made by onDeselect when the original switch target disappears', async () => {
    const { chart, click, expectAnnouncement, expectStamped, liveTexts } = mount(spec, {
      onDeselect() {
        chart.update({ ...spec, chrome: { title: 'Growth', source: 'World Bank' } });
        chart.select(elementRef.chrome('source'));
      },
    });
    click(title);
    await expectAnnouncement('Selected Title');

    click(subtitle);

    expect(chart.getSelectedElement()).toEqual(elementRef.chrome('source', '/chrome/source'));
    expectStamped('[data-chrome-key="source"]');
    expect(liveTexts()).toEqual(['Selected Source']);
  });

  it('announces a clear when an update removes the selected element', async () => {
    const { chart, container, click, expectAnnouncement, expectStamped, liveTexts } = mount(
      { ...spec, chrome: { title: 'Growth' } },
      { selectedElement: elementRef.chrome('subtitle') },
    );
    expect(chart.getSelectedElement()).toBeNull();
    expectStamped();
    expect(liveTexts()).toEqual([]);
    click(title);
    await expectAnnouncement('Selected Title');

    chart.update({ ...spec, chrome: { subtitle: 'By country' } });

    expect(container.querySelector(title)).toBeNull();
    expect(chart.getSelectedElement()).toBeNull();
    expectStamped();
    expect(liveTexts()).toEqual(['Selection cleared']);
  });

  it('does not recreate a live region when onDeselect ends the session during a switch', async () => {
    const { chart, click, expectAnnouncement, expectStamped, liveTexts } = mount(spec, {
      onDeselect() {
        chart.setInteraction('read');
      },
    });
    click(title);
    await expectAnnouncement('Selected Title');
    click(subtitle);
    expect(liveTexts()).toEqual([]);
    expectStamped();
  });

  it('ignores missing selection refs before and after a valid selection', async () => {
    const { chart, element, expectAnnouncement, expectStamped, liveTexts } = mount();
    for (const ref of [
      elementRef.series('missing'),
      elementRef.column('country', 0),
      undefined,
      { type: 'unknown' },
      { type: 'axis', axis: 'unknown' },
      { type: 'chrome', key: '"]' },
      { type: 'annotation', index: 0, path: 0 },
    ]) {
      Reflect.apply(chart.select, chart, [ref]);
    }
    expect(liveTexts()).toEqual([]);
    expectStamped();
    chart.select(elementRef.chrome('title'));
    await expectAnnouncement('Selected Title');
    const announcements = watchAnnouncements(element(liveSelector));

    chart.select(elementRef.annotation(99));
    expectStamped(title);
    expect(liveTexts()).toEqual(['Selected Title']);
    expect(announcements.takeRecords()).toEqual([]);
  });

  it('requires an explicit lookup case for each ElementRef kind', () => {
    const path = resolve(import.meta.dirname, '../interactions/selection.ts');
    const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest);
    const lookup = source.statements
      .filter(ts.isFunctionDeclaration)
      .find((statement) => statement.name?.text === 'findElementByRef');
    const branches = lookup?.body?.statements.find(ts.isSwitchStatement)?.caseBlock.clauses;
    if (!branches) throw new Error('Missing findElementByRef switch');

    expect(branches.some(ts.isDefaultClause)).toBe(false);
    expect(
      branches
        .filter(ts.isCaseClause)
        .some(
          (clause) => ts.isStringLiteral(clause.expression) && clause.expression.text === 'column',
        ),
    ).toBe(true);
  });

  it('removes the live region when its edit session is replaced', async () => {
    const { chart, expectAnnouncement, expectStamped, liveTexts } = mount();
    chart.select(elementRef.chrome('title'));
    await expectAnnouncement('Selected Title');
    chart.setInteraction('read');
    expect(liveTexts()).toEqual([]);
    expectStamped();

    chart.setInteraction('edit');
    chart.select(elementRef.chrome('subtitle'));
    await expectAnnouncement('Selected Subtitle');
    expectStamped(subtitle);
  });

  it('removes the live region when its chart is destroyed', async () => {
    const { chart, expectAnnouncement, expectStamped, liveTexts } = mount();
    chart.select(elementRef.chrome('title'));
    await expectAnnouncement('Selected Title');
    chart.destroy();
    expect(liveTexts()).toEqual([]);
    expectStamped();
  });

  it('can be destroyed before any selection and can announce a new selection after remount', async () => {
    const { chart, container, liveTexts } = mount();
    expect(liveTexts()).toEqual([]);
    chart.destroy();
    expect(liveTexts()).toEqual([]);
    const replacement = createChart(container, spec, { interaction: 'select', autoResize: false });
    charts.push(replacement);
    replacement.select(elementRef.chrome('title'));
    expect(liveTexts()).toEqual(['']);
    await vi.waitFor(() => expect(liveTexts()).toEqual(['Selected Title']), { interval: 5 });
  });
});
