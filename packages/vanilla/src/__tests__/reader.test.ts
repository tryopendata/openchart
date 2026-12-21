import type {
  ChartInput,
  ChartSpec,
  LayerInput,
  LayerSpec,
  ReaderSelection,
} from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../mount';
import { createReader } from '../reader';

const spec: ChartSpec = {
  mark: 'bar',
  animation: false,
  data: [
    { id: 'a', name: 'Alpha', value: 0 },
    { id: 'b', name: 'Beta', value: 80 },
  ],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    x: { field: 'name', type: 'nominal', sort: null },
    y: { field: 'value', type: 'quantitative', scale: { domain: [0, 100] } },
  },
};
const cleanup: Array<() => void> = [];
afterEach(() => {
  for (const destroy of cleanup.splice(0).reverse()) destroy();
  document.body.innerHTML = '';
});

function mount(initial: ChartInput | LayerInput = spec) {
  const container = createContainer();
  const chart = createChart(container, initial);
  cleanup.push(() => chart.destroy());
  const changes: ReaderSelection[] = [];
  const reader = createReader(container, chart, initial, (selection) => changes.push(selection));
  cleanup.push(() => reader.destroy());
  const update = (next: ChartInput | LayerInput, visibleKeys?: ReadonlySet<string>) => {
    chart.update(next);
    reader.update(next, visibleKeys);
  };
  return { container, chart, reader, changes, update };
}

describe('reader identity and visibility on compiled charts', () => {
  it.each([
    'ArrowLeft',
    'ArrowUp',
  ])('starts backward navigation at the last observation (%s)', (key) => {
    const { container, reader } = mount();
    container.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    expect(reader.selection.preview?.datum).toBe(spec.data.at(-1));
  });

  it('retains a zero-value pin and marks it filtered when a transform hides its row', () => {
    const { reader, update } = mount();
    reader.pin(spec.data[0]);
    expect(reader.selection.pinned[0]).toMatchObject({ observation: 'string:a', state: 'visible' });

    update({ ...spec, transform: [{ filter: { field: 'id', equal: 'b' } }] });
    expect(reader.selection.pinned[0]).toMatchObject({
      observation: 'string:a',
      datum: spec.data[0],
      state: 'filtered',
    });

    update(spec);
    expect(reader.selection.pinned[0]).toMatchObject({ observation: 'string:a', state: 'visible' });
  });

  it('resolves transformed copies through unique typed source keys', () => {
    const mixed: ChartSpec = {
      ...spec,
      data: [
        { id: 1, name: 'Numeric', value: 10 },
        { id: '1', name: 'Text', value: 20 },
      ],
    };
    const { reader, update } = mount(mixed);
    reader.pin(mixed.data[0]);
    reader.pin(mixed.data[1]);
    update({
      ...mixed,
      transform: [
        { calculate: { op: '*', field: 'value', value: 2 }, as: 'doubled' },
        { filter: { field: 'name', equal: 'Text' } },
      ],
    });
    expect(
      reader.selection.pinned.map(({ observation, state }) => ({ observation, state })),
    ).toEqual([
      { observation: 'number:1', state: 'filtered' },
      { observation: 'string:1', state: 'visible' },
    ]);
  });

  it('preserves duplicate-key row identity within a revision and clears it on replacement', () => {
    const duplicate: ChartSpec = {
      ...spec,
      data: spec.data.map((row) => ({ ...row, id: 'same' })),
    };
    const { reader, update } = mount(duplicate);
    reader.pin(duplicate.data[1]);
    update({ ...duplicate, transform: [{ filter: { field: 'name', equal: 'Alpha' } }] });
    expect(reader.selection.pinned[0]).toMatchObject({
      datum: duplicate.data[1],
      persistent: false,
      state: 'filtered',
    });
    update(duplicate);
    expect(reader.selection.pinned[0]).toMatchObject({
      datum: duplicate.data[1],
      state: 'visible',
    });
    update({ ...duplicate, data: duplicate.data.map((row) => ({ ...row })) });
    expect(reader.selection.pinned).toEqual([]);
    expect(reader.selection.announcement).toContain('unique key');
  });

  it('does not bind an ambiguous copied row to the first duplicate observation', () => {
    const duplicate: ChartSpec = {
      ...spec,
      data: [spec.data[1], { ...spec.data[1] }],
    };
    const { reader } = mount(duplicate);
    reader.pin({ ...spec.data[1] });
    expect(reader.selection.pinned).toEqual([]);
  });

  it('keeps distinct identical rows available to keyboard inspection within their revision', () => {
    const duplicate: ChartSpec = { ...spec, data: [{ ...spec.data[1] }, { ...spec.data[1] }] };
    const { container, reader, chart } = mount(duplicate);
    for (let i = 0; i < 2; i++) {
      if (i === 1) chart.resize();
      container.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      container.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    }
    expect(reader.selection.pinned.map(({ observation }) => observation)).toEqual([
      'revision-row:0',
      'revision-row:1',
    ]);
  });

  it('refreshes series identity without losing a pinned row when the color field changes', () => {
    const grouped: ChartSpec = {
      ...spec,
      data: spec.data.map((row) => ({ ...row, group: 'Before', alternate: 'After' })),
      encoding: { ...spec.encoding, color: { field: 'group', type: 'nominal' } },
    };
    const { reader, update } = mount(grouped);
    reader.pin(grouped.data[1]);
    expect(reader.selection.pinned[0].series).toBe('string:Before');
    update({
      ...grouped,
      encoding: { ...grouped.encoding, color: { field: 'alternate', type: 'nominal' } },
    });
    expect(reader.selection.pinned[0]).toMatchObject({
      observation: 'string:b',
      series: 'string:After',
      state: 'visible',
    });
  });

  it('respects an explicit host visibility set and otherwise restores compiled visibility', () => {
    const { reader, update } = mount();
    reader.pin(spec.data[1]);
    update(spec, new Set(['string:a']));
    expect(reader.selection.pinned[0].state).toBe('filtered');
    update(spec);
    expect(reader.selection.pinned[0].state).toBe('visible');
  });

  it('uses destination visibility while a removed mark is still transitioning out', () => {
    const animated: ChartSpec = {
      ...spec,
      animation: { preset: 'fluid', enter: false },
      encoding: {
        ...spec.encoding,
        y: { field: 'value', type: 'quantitative', scale: { domain: [0, 100], clip: true } },
      },
    };
    const { chart, reader } = mount(animated);
    reader.pin(animated.data[1]);
    const filtered: ChartSpec = {
      ...animated,
      encoding: {
        ...animated.encoding,
        y: { field: 'value', type: 'quantitative', scale: { domain: [0, 50], clip: true } },
      },
    };
    const transition = chart.beginManualUpdate(filtered);
    expect(transition).not.toBeNull();
    transition!.step(50);
    reader.update(filtered);
    expect(reader.selection.pinned[0]).toMatchObject({
      observation: 'string:b',
      state: 'filtered',
    });
    transition!.cancel();
  });

  it('handles layers explicitly without choosing an arbitrary child dataset', () => {
    const layered: LayerSpec = { layer: [spec, { ...spec, mark: 'point' }] };
    const { container, reader, changes, update } = mount(layered);
    expect(changes.at(-1)?.announcement).toMatch(/layered charts/i);
    reader.pin(spec.data[1]);
    container.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    container.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(reader.selection.pinned).toEqual([]);
    expect(reader.selection.preview).toBeNull();

    update(spec);
    reader.pin(spec.data[1]);
    expect(reader.selection.pinned[0].observation).toBe('string:b');
    update(layered);
    expect(reader.selection.pinned).toEqual([]);
    expect(reader.selection.announcement).toMatch(/layered charts/i);
  });
});
it('keeps the four-argument reader last-two-observations policy and silent controlled setters', () => {
  const third = { id: 'c', name: 'Gamma', value: 40 };
  const { reader, changes } = mount({ ...spec, data: [...spec.data, third] });
  reader.pin(spec.data[0]);
  reader.pin(spec.data[1]);
  reader.pin(third);
  expect(reader.selection.pinned.map((pin) => pin.datum.id)).toEqual(['b', 'c']);
  const count = changes.length;
  reader.setSelection({ ...reader.selection, pinned: [reader.selection.pinned[0]] });
  expect(changes).toHaveLength(count);
  reader.clear();
  expect(reader.selection.pinned).toHaveLength(0);
});

it('permits only the reader holding the actual chart navigation lease to handle keys', () => {
  const { container, chart, reader, changes } = mount();
  const secondChanges: ReaderSelection[] = [];
  const second = createReader(container, chart, spec, (state) => secondChanges.push(state));
  cleanup.push(() => second.destroy());
  container.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
  );
  expect(reader.selection.preview).not.toBeNull();
  expect(changes).toHaveLength(1);
  expect(secondChanges).toHaveLength(0);
  expect(second.selection.preview).toBeNull();
  reader.destroy();
  second.update(spec);
  const resumedCount = secondChanges.length;
  container.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
  );
  expect(secondChanges).toHaveLength(resumedCount + 1);
  expect(container.getAttribute('tabindex')).toBe('0');
});

it('keeps stable source identity while inspecting calculated destination values', () => {
  const transformed: ChartSpec = {
    ...spec,
    data: [{ id: 'a', name: 'Alpha', value: 10 }],
    transform: [{ calculate: { op: '*', field: 'value', value: 2 }, as: 'doubled' }],
    encoding: { ...spec.encoding, y: { field: 'doubled', type: 'quantitative' } },
  };
  const { container, reader } = mount(transformed);
  container.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
  );
  expect(reader.selection.preview?.datum.doubled).toBe(20);
  expect(reader.selection.preview?.persistent).toBe(true);
});

it('clears unkeyed pins on options-only source revision and keyed pins on binding replacement', () => {
  const unkeyed = { ...spec, encoding: { ...spec.encoding, key: undefined } };
  const { reader } = mount(unkeyed);
  reader.pin(unkeyed.data[0]);
  expect(reader.selection.pinned).toHaveLength(1);
  reader.setOptions({ revision: 'source-2' });
  expect(reader.selection.pinned).toHaveLength(0);
  const keyed = mount();
  keyed.reader.pin(spec.data[0]);
  keyed.reader.setOptions({ revision: 'source-2' });
  expect(keyed.reader.selection.pinned).toHaveLength(1);
  keyed.reader.setOptions({ revision: 'source-2', binding: { dataset: 'replacement' } });
  expect(keyed.reader.selection.pinned).toHaveLength(0);
});

describe('aggregate identities on transformed series (#152)', () => {
  it('keeps pins on the same category in different folded series', () => {
    const folded: ChartSpec = {
      mark: 'line',
      animation: false,
      data: [
        { year: '2024', Sales: 10, Margin: 3 },
        { year: '2025', Sales: 20, Margin: 5 },
      ],
      transform: [{ fold: ['Sales', 'Margin'], as: ['Series', 'Value'] }],
      encoding: {
        x: { field: 'year', type: 'ordinal' },
        y: { field: 'Value', type: 'quantitative' },
        color: { field: 'Series', type: 'nominal' },
      },
    };
    const { container, reader } = mount(folded);
    const press = (key: string) =>
      container.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    press('ArrowRight');
    press('Enter');
    press('ArrowRight');
    press('ArrowRight');
    press('Enter');
    const pinned = reader.selection.pinned;
    expect(pinned).toHaveLength(2);
    expect(new Set(pinned.map(({ datum }) => datum.Series))).toEqual(new Set(['Sales', 'Margin']));
    expect(new Set(pinned.map(({ datum }) => datum.year))).toEqual(new Set(['2024']));
  });

  it('keeps pins on the same category in different series when point overlays carry bare encoding keys', () => {
    const keyed: ChartSpec = {
      mark: { type: 'line', point: true },
      animation: false,
      data: [
        { year: 2024, Sales: 10, Margin: 3 },
        { year: 2025, Sales: 20, Margin: 5 },
      ],
      transform: [
        { fold: ['Sales', 'Margin'], as: ['Series', 'Value'] },
        { calculate: { op: '+', field: 'year', value: 0 }, as: 'category' },
      ],
      encoding: {
        key: { field: 'category', type: 'quantitative' },
        x: { field: 'year', type: 'ordinal' },
        y: { field: 'Value', type: 'quantitative' },
        color: { field: 'Series', type: 'nominal' },
      },
    };
    const { container, reader } = mount(keyed);
    const press = (key: string) =>
      container.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    const seen = new Set<string>();
    for (let i = 0; i < 8 && reader.selection.pinned.length < 2; i++) {
      press('ArrowRight');
      const preview = reader.selection.preview;
      if (preview && preview.datum.year === 2024 && !seen.has(String(preview.datum.Series))) {
        seen.add(String(preview.datum.Series));
        press('Enter');
      }
    }
    const pinned = reader.selection.pinned;
    expect(pinned).toHaveLength(2);
    expect(new Set(pinned.map(({ datum }) => datum.Series))).toEqual(new Set(['Sales', 'Margin']));
  });

  it('keeps pins on the same category in different series for isolated area observations', () => {
    const area: ChartSpec = {
      mark: 'area',
      animation: false,
      data: [{ year: '2024', Sales: 10, Margin: 3 }],
      transform: [{ fold: ['Sales', 'Margin'], as: ['Series', 'Value'] }],
      encoding: {
        x: { field: 'year', type: 'ordinal' },
        y: { field: 'Value', type: 'quantitative' },
        color: { field: 'Series', type: 'nominal' },
      },
    };
    const { chart, reader } = mount(area);
    const isolated = chart.layout.marks.filter((mark) => mark.type === 'point');
    expect(isolated.map((mark) => mark.seriesKey).sort()).toEqual(['Margin', 'Sales']);
    for (const mark of isolated) reader.pin(mark.data);
    const pinned = reader.selection.pinned;
    expect(pinned).toHaveLength(2);
    expect(new Set(pinned.map(({ datum }) => datum.Series))).toEqual(new Set(['Sales', 'Margin']));
  });
});

it('binds a wrapped single-leaf facet and keeps identity on a reader update', () => {
  const { mark, data, encoding } = spec;
  const input = {
    data: { values: data },
    encoding: { ...encoding, facet: { field: 'name', type: 'nominal' } },
    layer: [{ layer: [{ mark }] }],
  } satisfies LayerInput;
  const { reader, container, update } = mount(input);
  container.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(reader.selection.preview?.datum).toEqual(data[0]);
  update({ ...spec, data: { values: data } });
  reader.pin(data[1]);
  expect(reader.selection.pinned.map((pin) => pin.datum)).toEqual([data[1]]);
});
it('uses the actual inline measure for the pin label after a width override', () => {
  const panel = document.createElement('div');
  const input = {
    mark: 'bar',
    data: [
      { k: 'East', v: 4, w: 6 },
      { k: 'East', v: 5, w: 7 },
    ],
    encoding: {
      y: { field: 'k', type: 'nominal' },
      x: { field: 'v', type: 'quantitative', aggregate: 'sum', axis: { format: '$,.0f' } },
    },
    overrides: { compact: { encoding: { x: { field: 'w' } } } },
  };
  const container = createContainer(320, 380);
  const chart = createChart(container, input as ChartSpec);
  cleanup.push(() => chart.destroy());
  const reader = createReader(container, chart, input as ChartSpec, () => {}, {
    panel: { container: panel },
  });
  cleanup.push(() => reader.destroy());
  const mark = chart.layout.marks.find((mark) => mark.type === 'rect');
  if (!mark?.data) throw new Error('expected a bar');
  reader.pin(mark.data);
  expect(panel.textContent).toContain('East');
  expect(panel.textContent).toContain('$13');
  expect(panel.textContent).not.toMatch(/__sum/);
});

it('retains a duplicate-key pin on the accepted row after a rejected edit and resize', () => {
  const initial: ChartSpec = { ...spec, data: spec.data.map((row) => ({ ...row, id: 'same' })) };
  const { reader, chart } = mount(initial);
  reader.pin(initial.data[1]);
  initial.data[1].value = 10;
  expect(() =>
    chart.update({
      ...initial,
      encoding: { ...initial.encoding, y: { field: 'missing', type: 'quantitative' } },
    }),
  ).toThrow('/encoding/y/field');
  chart.resize();
  expect(reader.selection.pinned).toMatchObject([
    { datum: { id: 'same', name: 'Beta', value: 80 }, persistent: false, state: 'visible' },
  ]);
});
