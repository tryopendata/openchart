import {
  type ChartSpec,
  type ElementRef,
  elementRef,
  type LayerSpec,
} from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer, createMouseEvent } from '../__test-fixtures__/dom';
import { type ChartInstance, createChart, type MountOptions } from '../mount';

const rows = ['a', 'b'].flatMap((c) => [
  { c, s: 'N', v: 2 },
  { c, s: 'S', v: 3 },
]);
const north = rows.filter((row) => row.s === 'N');
const category = { field: 'c', type: 'nominal' } as const;
const value = { field: 'v', type: 'quantitative' } as const;
const series = { field: 's', type: 'nominal' } as const;

const grouped: ChartSpec = {
  mark: 'bar',
  animation: false,
  data: rows,
  encoding: { x: category, y: { ...value, stack: 'group' }, color: series },
};
const faceted: ChartSpec = {
  mark: 'bar',
  animation: false,
  data: rows,
  encoding: { x: series, y: value, facet: { field: 'c', type: 'nominal' } },
};

const charts: ChartInstance[] = [];
afterEach(() => {
  for (const chart of charts.splice(0)) chart.destroy();
  document.body.innerHTML = '';
});

function mount(spec: ChartSpec | LayerSpec, options: MountOptions = {}) {
  const container = createContainer();
  const onSelect = vi.fn<(ref: ElementRef) => void>();
  const onDeselect = vi.fn<(ref: ElementRef) => void>();
  const onMarkClick = vi.fn();
  const chart = createChart(container, spec, {
    interaction: 'select',
    markSelection: 'mark',
    autoResize: false,
    onSelect,
    onDeselect,
    onMarkClick,
    ...options,
  });
  charts.push(chart);
  /** Click the nth element with this mark key, counting across facet panels. */
  const click = (key: string, nth = 0) => {
    const found = [...container.querySelectorAll('[data-mark-id]')].filter(
      (el) => el.getAttribute('data-key') === key,
    )[nth];
    if (!found) throw new Error(`No mark ${nth} with key ${key}`);
    found.dispatchEvent(createMouseEvent('click'));
  };
  /** Keys of the marks shown as selected, with the panel in front when there is one. */
  const selected = () =>
    [...container.querySelectorAll('[data-mark-id][data-selected]')].map((el) => {
      const panel = el.closest('[data-facet]')?.getAttribute('data-facet');
      return `${panel ? `${panel}/` : ''}${el.getAttribute('data-key')}`;
    });
  const outlines = () => container.querySelectorAll('.oc-selection-overlay rect').length;
  const press = (key: string) =>
    container
      .querySelector('svg.oc-chart')!
      .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  return { chart, container, click, selected, outlines, press, onSelect, onDeselect, onMarkClick };
}

describe('selecting one mark', () => {
  it('selects only the clicked bar of a grouped chart', () => {
    const { chart, click, selected, outlines, onSelect, onMarkClick } = mount(grouped);
    click('N|a');
    const ref = { type: 'mark', key: 'N|a', series: 'N', path: '/encoding/color' };
    expect(onSelect.mock.calls).toEqual([[ref]]);
    expect(chart.getSelectedElement()).toEqual(ref);
    expect(selected()).toEqual(['N|a']);
    expect(outlines()).toBe(1);
    expect(onMarkClick).toHaveBeenCalledTimes(1);
  });

  it.each([
    undefined,
    'series',
    'other',
  ])('selects the whole series when markSelection is %s', (markSelection) => {
    const { chart, click, selected } = mount(grouped, {
      markSelection: markSelection as MountOptions['markSelection'],
    });
    click('N|a');
    expect(chart.getSelectedElement()).toEqual({
      type: 'series',
      series: 'N',
      path: '/encoding/color',
    });
    expect(selected()).toEqual(['N|a', 'N|b']);
  });

  it.each<[string, ChartSpec | LayerSpec, string, Partial<ElementRef>]>([
    [
      'a stacked segment',
      { ...grouped, encoding: { ...grouped.encoding, y: value } },
      'S|b',
      { series: 'S', path: '/encoding/color' },
    ],
    [
      'a bar without color',
      { ...grouped, data: north, encoding: { x: category, y: value } },
      '|a',
      { path: '/mark' },
    ],
    [
      'a point',
      { ...grouped, mark: 'point', encoding: { ...grouped.encoding, y: value } },
      'N|a',
      { series: 'N', path: '/encoding/color' },
    ],
    [
      'a bar whose color type is inferred',
      { ...grouped, encoding: { ...grouped.encoding, color: { field: 's' } } } as ChartSpec,
      'N|a',
      { series: 'N', path: '/encoding/color' },
    ],
    [
      'a pie slice',
      { ...grouped, mark: 'arc', data: north, encoding: { theta: value, color: category } },
      'a',
      { series: 'a', path: '/encoding/color' },
    ],
    [
      // Color measures the cell here, so there is no series to name.
      'a heatmap cell',
      { ...grouped, mark: 'rect', encoding: { x: category, y: series, color: value } },
      'a|S',
      { path: '/encoding/color' },
    ],
    [
      'a bar in one layer',
      {
        animation: false,
        data: north,
        encoding: { x: category, y: value },
        layer: [{ mark: 'bar' }, { mark: 'point' }],
      },
      'layer:0:rect:key:|b',
      { path: '/mark' },
    ],
  ])('selects %s alone', (_, spec, key, rest) => {
    const { chart, click, selected } = mount(spec);
    click(key);
    expect(chart.getSelectedElement()).toEqual({ type: 'mark', key, ...rest });
    expect(selected()).toEqual([key]);
  });

  it.each(['line', 'area'] as const)('selects the series of a clicked %s', (mark) => {
    const { chart, container } = mount({
      ...grouped,
      mark,
      encoding: { x: { field: 'c', type: 'ordinal' }, y: value, color: series },
    });
    container
      .querySelector(`[data-mark-id^="${mark}-"][data-series="S"]`)!
      .dispatchEvent(createMouseEvent('click'));
    expect(chart.getSelectedElement()).toEqual({
      type: 'series',
      series: 'S',
      path: '/encoding/color',
    });
  });

  it('selects the dot of a clicked lollipop stem', () => {
    const { chart, container } = mount({
      mark: 'lollipop',
      animation: false,
      data: north,
      encoding: { x: value, y: category },
    });
    const stem = container.querySelector('[data-mark-id^="rect-"]')!;
    expect(stem.hasAttribute('data-key')).toBe(false);
    stem.dispatchEvent(createMouseEvent('click'));
    expect(chart.getSelectedElement()).toEqual({ type: 'mark', key: 'a', path: '/mark' });
  });

  it('tells apart facet panels that repeat a key', () => {
    const { chart, click, selected, onSelect, onDeselect } = mount(faceted);
    const ref = (facetInstance: string) => ({
      type: 'mark',
      key: '|S',
      facetInstance,
      path: '/mark',
    });
    click('|S', 1);
    expect(selected()).toEqual(['b/|S']);
    click('|S', 0);
    expect(selected()).toEqual(['a/|S']);
    expect(onSelect.mock.calls).toEqual([[ref('b')], [ref('a')]]);
    expect(onDeselect.mock.calls).toEqual([[ref('b')]]);

    chart.select(elementRef.mark('|N', 'b'));
    expect(selected()).toEqual(['b/|N']);
    chart.select(elementRef.mark('|N'));
    expect(selected()).toEqual(['a/|N']);
  });

  it.each([
    ['mark', { type: 'mark', key: 'N|a', series: 'N', path: '/encoding/color' }],
    ['series', { type: 'series', series: 'N', path: '/encoding/color' }],
  ] as const)('treats a value label as its bar when clicks select a %s', (markSelection, ref) => {
    const { chart, container, onMarkClick } = mount(
      { ...grouped, labels: { density: 'all' } },
      { markSelection },
    );
    const label = container.querySelector('.oc-mark-labels [data-label-key="N|a"]')!;
    label.dispatchEvent(createMouseEvent('click'));
    expect(chart.getSelectedElement()).toEqual(ref);
    expect(onMarkClick).toHaveBeenCalledTimes(1);
  });

  it('selects only the blank series when its mark is clicked', () => {
    const data = [...rows, { c: 'a', s: null, v: 1 }];
    const { click, chart, selected } = mount({ ...grouped, data }, { markSelection: 'series' });
    click('|a');
    expect(chart.getSelectedElement()).toMatchObject({ type: 'series', series: '' });
    expect(selected()).toEqual(['|a']);
  });

  it('keeps selecting one mark after an update', () => {
    const { chart, click, selected } = mount(grouped);
    chart.update({ ...grouped, data: [...rows].reverse() });
    click('S|a');
    expect(selected()).toEqual(['S|a']);
  });

  it('swaps to a second mark in the same series', () => {
    const { click, selected, onDeselect } = mount(grouped);
    click('N|a');
    click('N|b');
    expect(selected()).toEqual(['N|b']);
    expect(onDeselect.mock.calls).toEqual([
      [{ type: 'mark', key: 'N|a', series: 'N', path: '/encoding/color' }],
    ]);
  });
});

describe('selecting a mark from the host', () => {
  it.each([
    'series',
    'mark',
  ] as const)('selects by key when clicks select a %s', (markSelection) => {
    const { chart, selected } = mount(grouped, { markSelection });
    chart.select(elementRef.mark('S|a'));
    expect(chart.getSelectedElement()).toEqual({
      type: 'mark',
      key: 'S|a',
      path: '/encoding/color',
    });
    expect(selected()).toEqual(['S|a']);
  });

  it('starts from a controlled mark', () => {
    const { selected } = mount(grouped, { selectedElement: elementRef.mark('S|b') });
    expect(selected()).toEqual(['S|b']);
  });

  it.each([
    elementRef.mark('missing'),
    elementRef.mark(''),
    elementRef.mark('N|a', 'no such panel'),
    { type: 'mark', key: 3 } as unknown as ElementRef,
    { type: 'mark' } as unknown as ElementRef,
  ])('ignores a ref that matches no mark: %o', (ref) => {
    const { chart, onSelect } = mount(grouped);
    chart.select(ref);
    expect(chart.getSelectedElement()).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('finds a mark whose key holds quotes and brackets', () => {
    const name = `a"] b\\'`;
    const { selected, chart } = mount({
      ...grouped,
      data: [{ c: name, s: 'N', v: 2 }],
      encoding: { x: category, y: value },
    });
    chart.select(elementRef.mark(`|${name}`));
    expect(selected()).toEqual([`|${name}`]);
  });
});

describe('a selected mark over time', () => {
  it('stays selected while an update keeps its key', () => {
    const { chart, click, selected, onDeselect } = mount(grouped);
    click('N|b');
    chart.update({ ...grouped, data: rows.map((row) => ({ ...row, v: row.v * 2 })).reverse() });
    expect(selected()).toEqual(['N|b']);
    expect(chart.getSelectedElement()).toMatchObject({ type: 'mark', key: 'N|b' });
    expect(onDeselect).not.toHaveBeenCalled();
  });

  it('is dropped by an update that removes it', () => {
    const { chart, click, selected, outlines } = mount(grouped);
    click('N|b');
    chart.update({ ...grouped, data: rows.filter((row) => row.c === 'a') });
    expect(selected()).toEqual([]);
    expect(outlines()).toBe(0);
    expect(chart.getSelectedElement()).toBeNull();
  });

  it('is not deleted, edited or moved by the keyboard', () => {
    const onEdit = vi.fn();
    const { container, click, press, selected } = mount(grouped, { interaction: 'edit', onEdit });
    click('N|a');
    for (const key of ['Delete', 'Backspace', 'Enter', 'ArrowRight', 'ArrowUp']) press(key);
    // A key the chart does nothing with stays with the page.
    expect(press('Delete')).toBe(true);
    expect(onEdit).not.toHaveBeenCalled();
    expect(container.querySelector('input, textarea, [contenteditable]')).toBeNull();
    expect(selected()).toEqual(['N|a']);
    press('Escape');
    expect(selected()).toEqual([]);
  });

  it('is announced by the description the mark carries', async () => {
    const { container, click } = mount(grouped);
    const label = [...container.querySelectorAll('[data-mark-id]')]
      .find((el) => el.getAttribute('data-key') === 'N|a')!
      .getAttribute('aria-label')!;
    expect(label).toMatch(/a.*2/);
    click('N|a');
    await vi.waitFor(() =>
      expect(container.querySelector('[aria-live="polite"][aria-atomic]')?.textContent).toBe(
        `Selected ${label}`,
      ),
    );
  });
});
