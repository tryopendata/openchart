import type { ChartSpec, ReaderSelection } from '@opendata-ai/openchart-core';
import { buildReaderSliceIndex, compileChart } from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import { observationPanelModel, slicePanelModel } from '../reader-view-model';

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
            { label: 'value', value: '1.234,5' },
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
    name: 'März',
    valueLabel: '1.234,5',
    unit: undefined,
    state: 'visible',
    fields: [
      { label: 'date', value: 'März' },
      { label: 'value', value: '1.234,5' },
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
      absolute: '1.234,5',
      unit: 'USD',
      relative: '100%',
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
      absolute: '1.234,5',
      unit: 'USD',
      relative: '100%',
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
      absolute: `${sign < 0 ? '\u2212' : ''}0,0000000000000000000000001`,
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
      absolute: '\u22121.234,5',
      unit: 'USD',
      relative: '\u221250%',
      explanation: undefined,
    },
  ]);
});
