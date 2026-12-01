import type { ChartSpec, ReaderSelection } from '@opendata-ai/openchart-core';
import { buildReaderSliceIndex, compileChart, compileTable } from '@opendata-ai/openchart-engine';
import { afterEach, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../mount';
import { createReader } from '../reader';
import { observationPanelModel, slicePanelModel } from '../reader-view-model';
import { createRenderContext } from '../render-context';
import { createTable } from '../table-mount';
import { renderTableSVG } from '../table-svg-renderer';

const spec: ChartSpec = {
  mark: 'bar',
  locale: 'de-DE',
  data: [{ name: 'A', value: 1234.5 }],
  encoding: {
    x: { field: 'name', type: 'nominal' },
    y: { field: 'value', type: 'quantitative', format: ',.1f' },
  },
};
const state: ReaderSelection = {
  preview: null,
  pinned: [{ observation: 'a', datum: spec.data[0], persistent: true, state: 'visible' }],
  announcement: '',
};
it('formats the complete reader selection with the chart locale', () => {
  expect(observationPanelModel(state, spec, {})).toEqual({
    preview: undefined,
    pinned: [
      {
        slot: 'A',
        record: {
          id: 'a',
          name: 'A',
          valueLabel: '1.234,5',
          unit: undefined,
          state: 'visible',
          fields: [
            { label: 'name', value: 'A' },
            { label: 'value', value: '1234,5' },
          ],
        },
      },
    ],
    comparisons: [],
    announcement: '',
  });
});
it('honors a theme locale in the reader value', () => {
  expect(
    observationPanelModel(
      state,
      { ...spec, locale: undefined, theme: { locale: 'de-DE' } },
      {},
    ).pinned.map((item) => item.record.valueLabel),
  ).toEqual(['1.234,5']);
});
it('keeps explicit en-US identical to the reader default', () => {
  expect(observationPanelModel(state, { ...spec, locale: 'en-US' }, {})).toEqual(
    observationPanelModel(state, { ...spec, locale: undefined }, {}),
  );
});

it('localizes reader temporal categories and preserves invalid placeholders', () => {
  const temporal: ChartSpec = {
    ...spec,
    data: [{ date: '2024-03-01', value: 1234.5 }],
    encoding: { ...spec.encoding, x: { field: 'date', type: 'temporal', format: '%B' } },
  };
  const state: ReaderSelection = {
    preview: { observation: 'a', datum: temporal.data[0], persistent: true, state: 'visible' },
    pinned: [],
    announcement: '',
  };
  expect(observationPanelModel(state, temporal, {}).preview).toEqual({
    id: 'a',
    name: '2024-03-01',
    valueLabel: '1.234,5',
    unit: undefined,
    state: 'visible',
    fields: [
      { label: 'date', value: '2024-03-01' },
      { label: 'value', value: '1234,5' },
    ],
  });
});
it('uses the compiled theme locale over a spec theme in live readers', () => {
  expect(
    observationPanelModel(
      state,
      { ...spec, locale: undefined, theme: { locale: 'fr-FR' } },
      {},
      'de-DE',
    ).pinned.map((item) => item.record.valueLabel),
  ).toEqual(['1.234,5']);
});
it('localizes reader comparisons', () => {
  const other = { ...state.pinned[0], observation: 'b', datum: { name: 'B', value: 2469 } };
  expect(
    observationPanelModel(
      { ...state, pinned: [...state.pinned, other] },
      { ...spec, fields: { value: { measure: 'amount', unit: 'USD', representation: 'number' } } },
      { comparison: 'relative' },
    ).comparisons,
  ).toEqual([
    {
      id: 'value',
      label: 'B minus A',
      absolute: '1234,5',
      unit: 'USD',
      relative: '100\u00a0%',
      explanation: undefined,
    },
  ]);
});
it.each([null, NaN, 'not-a-date'])('preserves reader placeholders for %j', (value) => {
  const invalid = { ...state, pinned: [{ ...state.pinned[0], datum: { name: 'A', value } }] };
  expect(
    observationPanelModel(invalid, spec, {}).pinned.map((item) => item.record.valueLabel),
  ).toEqual([value === null ? 'No observation' : String(value)]);
});

it('localizes slice reader comparisons with the compiled locale', () => {
  const source: ChartSpec = {
    mark: 'line',
    locale: 'de-DE',
    data: [
      { x: 'March', value: 1234.5 },
      { x: 'April', value: 2469 },
    ],
    encoding: {
      x: { field: 'x', type: 'ordinal' },
      y: { field: 'value', type: 'quantitative', format: ',.1f' },
    },
    fields: { value: { measure: 'amount', unit: 'USD', representation: 'number' } },
  };
  const layout = compileChart(source, { width: 680, height: 400 });
  const slices = buildReaderSliceIndex(source, layout, { revision: 'r1' }).panels.flatMap(
    (panel) => panel.slices,
  );
  expect(
    slicePanelModel(
      { preview: null, pinned: slices, announcement: '' },
      { comparison: 'relative' },
      layout.theme.locale,
    ).comparisons,
  ).toEqual([
    {
      id: '__default__',
      label: 'value: B minus A',
      absolute: '1234,5',
      unit: 'USD',
      relative: '100\u00a0%',
      explanation: undefined,
    },
  ]);
});

it.each([1, -1])('preserves tiny reader comparison precision for sign %s', (sign) => {
  const before = { ...state.pinned[0], datum: { name: 'A', value: 0 } };
  const after = { ...state.pinned[0], observation: 'b', datum: { name: 'B', value: sign * 1e-25 } };
  const source: ChartSpec = {
    ...spec,
    fields: { value: { measure: 'amount', unit: 'USD', representation: 'number' } },
  };
  expect(
    observationPanelModel({ ...state, pinned: [before, after] }, source, { comparison: 'absolute' })
      .comparisons,
  ).toEqual([
    {
      id: 'value',
      label: 'B minus A',
      absolute: `${sign < 0 ? '\u2212' : ''}1e-25`,
      unit: 'USD',
    },
  ]);
});

it('uses the locale minus sign for reader relative decreases', () => {
  const before = { ...state.pinned[0], datum: { name: 'A', value: 2469 } };
  const after = { ...state.pinned[0], observation: 'b', datum: { name: 'B', value: 1234.5 } };
  const source: ChartSpec = {
    ...spec,
    fields: { value: { measure: 'amount', unit: 'USD', representation: 'number' } },
  };
  expect(
    observationPanelModel({ ...state, pinned: [before, after] }, source, { comparison: 'relative' })
      .comparisons,
  ).toEqual([
    {
      id: 'value',
      label: 'B minus A',
      absolute: '\u22121234,5',
      unit: 'USD',
      relative: '\u221250\u00a0%',
      explanation: undefined,
    },
  ]);
});

it.each([1234.5678, 1e21, 1e-25])('preserves raw reader fields and categories for %s', (value) => {
  const source: ChartSpec = {
    ...spec,
    data: [{ name: value, value, extra: value, date: '2024-03-01' }],
    encoding: {
      x: { field: 'name', type: 'ordinal' },
      y: { field: 'value', type: 'quantitative', format: ',.1f' },
      tooltip: { field: 'extra', type: 'quantitative', format: ',.1f' },
    },
  };
  const selected = { ...state, pinned: [{ ...state.pinned[0], datum: source.data[0] }] };
  const us = observationPanelModel(selected, { ...source, locale: 'en-US' }, {}).pinned[0].record;
  const de = observationPanelModel(selected, source, {}).pinned[0].record;
  expect({ name: de.name, fields: de.fields }).toEqual({
    name: String(value).replace('.', ','),
    fields: [
      { label: 'name', value: String(value).replace('.', ',') },
      { label: 'value', value: String(value).replace('.', ',') },
      { label: 'extra', value: String(value).replace('.', ',') },
      { label: 'date', value: '2024-03-01' },
    ],
  });
  expect({ name: us.name, fields: us.fields }).toEqual({
    name: String(value),
    fields: [
      { label: 'name', value: String(value) },
      { label: 'value', value: String(value) },
      { label: 'extra', value: String(value) },
      { label: 'date', value: '2024-03-01' },
    ],
  });
});
it('keeps exponent comparison values compact and uses core percent symbols', () => {
  const source: ChartSpec = {
    ...spec,
    fields: { value: { measure: 'amount', unit: 'USD', representation: 'number' } },
  };
  const selected = {
    ...state,
    pinned: [
      { ...state.pinned[0], datum: { name: 'A', value: 1e21 } },
      { ...state.pinned[0], observation: 'b', datum: { name: 'B', value: 2e21 } },
    ],
  };
  expect(observationPanelModel(selected, source, { comparison: 'relative' }).comparisons).toEqual([
    {
      id: 'value',
      label: 'B minus A',
      absolute: '1e+21',
      unit: 'USD',
      relative: '100\u00a0%',
      explanation: undefined,
    },
  ]);
});

const dispose: Array<() => void> = [];
afterEach(() => {
  for (const fn of dispose.splice(0).reverse()) fn();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});
it('updates a live observation panel from the compiled theme locale', () => {
  const source: ChartSpec = {
    ...spec,
    locale: undefined,
    animation: false,
    data: [{ id: 'a', name: 'A', value: 1234.5 }],
    encoding: { ...spec.encoding, key: { field: 'id', type: 'nominal' } },
  };
  const container = createContainer(680, 400);
  const panel = document.createElement('aside');
  document.body.append(panel);
  const chart = createChart(container, source, { autoResize: false, theme: { locale: 'de-DE' } });
  dispose.push(() => chart.destroy());
  const reader = createReader(container, chart, source, () => {}, { panel: { container: panel } });
  dispose.push(() => reader.destroy());
  reader.pin(source.data[0]);
  expect(panel.textContent).toBe(
    'A: A1.234,5idanameAvalue1234,5Remove AClear selectionObservation pinned.',
  );
  chart.setTheme({ theme: { locale: 'fr-FR' } });
  expect(panel.textContent).toBe(
    'A: A1\u202f234,5idanameAvalue1234,5Remove AClear selectionObservation pinned.',
  );
});
it('updates a live slice panel and comparison from the compiled theme locale', () => {
  const source: ChartSpec = {
    mark: 'line',
    animation: false,
    data: [
      { id: 'a', x: 'March', value: 1234.5 },
      { id: 'b', x: 'April', value: 2469 },
    ],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      x: { field: 'x', type: 'ordinal' },
      y: { field: 'value', type: 'quantitative', format: ',.1f' },
    },
    fields: { value: { measure: 'amount', unit: 'USD', representation: 'number' } },
  };
  const container = createContainer(680, 400);
  const panel = document.createElement('aside');
  document.body.append(panel);
  const chart = createChart(container, source, { autoResize: false, theme: { locale: 'de-DE' } });
  dispose.push(() => chart.destroy());
  const reader = createReader(container, chart, source, () => {}, {
    mode: 'slices',
    panel: { container: panel },
    comparison: 'absolute',
  });
  dispose.push(() => reader.destroy());
  const slices = buildReaderSliceIndex(source, chart.layout, { revision: 'r1' }).panels.flatMap(
    (panel) => panel.slices,
  );
  reader.pin(slices[0]);
  reader.pin(slices[1]);
  expect(panel.textContent).toBe(
    'A: March1 seriesvalue (USD)1.234,5Remove AB: April1 seriesvalue (USD)2.469,0Remove Bvalue: B minus A 1234,5 USDClear selectionApril pinned as B.',
  );
  chart.setTheme({ theme: { locale: 'fr-FR' } });
  expect(panel.textContent).toBe(
    'A: March1 seriesvalue (USD)1\u202f234,5Remove AB: April1 seriesvalue (USD)2\u202f469,0Remove Bvalue: B minus A 1234,5 USDClear selectionApril pinned as B.',
  );
  chart.setTheme({ theme: { locale: 'en-US' } });
  expect(panel.textContent).toBe(
    'A: March1 seriesvalue (USD)1,234.5Remove AB: April1 seriesvalue (USD)2,469.0Remove Bvalue: B minus A 1234.5 USDClear selectionApril pinned as B.',
  );
});
const sparkSpec = {
  type: 'table',
  data: [{ values: [12.34, 1234.56] }],
  columns: [{ key: 'values', cellType: 'sparkline', sparkline: { type: 'line' } }],
};
it.each([
  { locale: 'de-DE', expected: ['12,3', '1.235'] },
  { locale: 'en-US', expected: ['12.3', '1,235'] },
])('draws preformatted sparkline endpoint labels in $locale', ({ locale, expected }) => {
  const layout = compileTable({ ...sparkSpec, locale }, { width: 680, height: 400 });
  const container = createContainer(680, 400);
  const instance = createTable(container, { ...sparkSpec, locale }, { autoResize: false });
  dispose.push(() => instance.destroy());
  expect(
    [...container.querySelectorAll('.oc-table-sparkline-labels span')].map((el) => el.textContent),
  ).toEqual(expected);
  const svg = renderTableSVG(layout, { context: createRenderContext() });
  expect([...svg.querySelectorAll('.oc-table-sparkline text')].map((el) => el.textContent)).toEqual(
    expected,
  );
  expect(
    layout.rows.flatMap((row) =>
      row.cells.flatMap((cell) =>
        cell.cellType === 'sparkline'
          ? [cell.sparklineData?.formattedStartValue, cell.sparklineData?.formattedEndValue]
          : [],
      ),
    ),
  ).toEqual(expected);
});
it('pins English data table caption counts to en-US in a German browser', () => {
  const native = Number.prototype.toLocaleString;
  vi.spyOn(Number.prototype, 'toLocaleString').mockImplementation(function (
    this: number,
    locales,
    options,
  ) {
    return native.call(this, locales ?? 'de-DE', options);
  });
  const source: ChartSpec = {
    mark: 'line',
    animation: false,
    data: Array.from({ length: 1001 }, (_, x) => ({ x, value: x })),
    encoding: { x: { field: 'x', type: 'ordinal' }, y: { field: 'value', type: 'quantitative' } },
  };
  const container = createContainer(680, 400);
  const chart = createChart(container, source, { autoResize: false });
  dispose.push(() => chart.destroy());
  expect(container.querySelector('caption')?.textContent).toBe(
    'Showing first 1,000 of 1,001 rows; full data via CSV export',
  );
});

it('keeps legacy reader percentage precision at a decimal rounding boundary', () => {
  const source: ChartSpec = {
    ...spec,
    fields: { value: { measure: 'amount', unit: 'USD', representation: 'number' } },
  };
  const selected = {
    ...state,
    pinned: [
      { ...state.pinned[0], datum: { name: 'A', value: 10000 } },
      { ...state.pinned[0], observation: 'b', datum: { name: 'B', value: 10100.5 } },
    ],
  };
  expect(
    observationPanelModel(selected, { ...source, locale: 'en-US' }, { comparison: 'relative' })
      .comparisons,
  ).toEqual([
    {
      id: 'value',
      label: 'B minus A',
      absolute: 100.5,
      unit: 'USD',
      relative: '1.01%',
      explanation: undefined,
    },
  ]);
  expect(observationPanelModel(selected, source, { comparison: 'relative' }).comparisons).toEqual([
    {
      id: 'value',
      label: 'B minus A',
      absolute: '100,5',
      unit: 'USD',
      relative: '1,01\u00a0%',
      explanation: undefined,
    },
  ]);
});

it.each([
  {
    value: 21608205033284.777,
    us: '2,160,820,503,328,377.8%',
    de: '2.160.820.503.328.377,8\u00a0%',
  },
  {
    value: 25343113194845200,
    us: '2,534,311,319,484,520,000%',
    de: '2.534.311.319.484.520.000\u00a0%',
  },
  { value: 2821360965177.1885, us: '282,136,096,517,618.9%', de: '282.136.096.517.618,9\u00a0%' },
  {
    value: 1e21,
    us: '100,000,000,000,000,000,000,000%',
    de: '100.000.000.000.000.000.000.000\u00a0%',
  },
])('preserves legacy reader percentage digits for $value', ({ value, us, de }) => {
  const selected = {
    ...state,
    pinned: [
      { ...state.pinned[0], datum: { name: 'A', value: 1 } },
      { ...state.pinned[0], observation: 'b', datum: { name: 'B', value } },
    ],
  };
  for (const [locale, relative] of [
    ['en-US', us],
    ['de-DE', de],
  ]) {
    expect(
      observationPanelModel(
        selected,
        {
          ...spec,
          locale,
          fields: { value: { measure: 'amount', unit: 'USD', representation: 'number' } },
        },
        { comparison: 'relative' },
      ).comparisons,
    ).toEqual([
      {
        id: 'value',
        label: 'B minus A',
        absolute: locale === 'en-US' ? value - 1 : String(value - 1).replace('.', ','),
        unit: 'USD',
        relative,
        explanation: undefined,
      },
    ]);
  }
});
