import { expect, it } from 'vitest';
import { prepareRace, raceFrameAt } from '../compile';
import { raceA11y } from '../race/a11y';

it('formats every race period and value with its locale', () => {
  const model = prepareRace(
    {
      type: 'race',
      mark: 'bar',
      locale: 'de-DE',
      data: [
        { date: '2024-03-01', name: 'A', value: 1234.5 },
        { date: '2024-04-01', name: 'A', value: 2345.6 },
      ],
      encoding: {
        time: { field: 'date', type: 'temporal', format: '%B' },
        key: { field: 'name' },
        value: { field: 'value', format: ',.1f' },
      },
    },
    {},
  );
  expect(model.periodLabels).toEqual(['März', 'April']);
  expect(Array.from(model.matrix.values[0], model.formatValue)).toEqual(['1.234,5', '2.345,6']);
});

it('formats all race frames and preserves English alt text', () => {
  const spec = {
    type: 'race',
    mark: 'bar',
    data: [
      { date: '2024-03-01', name: 'A', value: 1234.5 },
      { date: '2024-04-01', name: 'A', value: 2345.6 },
    ],
    encoding: {
      time: { field: 'date', type: 'temporal', format: '%B' },
      key: { field: 'name' },
      value: { field: 'value', format: ',.1f' },
    },
    race: { top: 1 },
  };
  const model = prepareRace({ ...spec, locale: 'de-DE' }, {});
  expect(raceA11y(model).altText).toBe('March to April. A leads in March. A leads in April.');
  expect(raceA11y(model).dataTableFallback).toEqual([
    ['Period', 'Rank 1'],
    ['März', 'A (1.234,5)'],
    ['April', 'A (2.345,6)'],
  ]);
  expect(
    [0, 1].map((t) => {
      const frame = raceFrameAt(model, t);
      return [frame.period.label, ...frame.items.map((item) => item.valueLabel)];
    }),
  ).toEqual([
    ['März', '1.234,5'],
    ['April', '2.345,6'],
  ]);
});

it.each([
  null,
  NaN,
  undefined,
])('keeps absent race entries blank in the localized accessibility table: %s', (missing) => {
  const model = prepareRace(
    {
      type: 'race',
      mark: 'bar',
      locale: 'de-DE',
      data: [
        { date: '2024-03-01', name: 'A', value: 1234.5 },
        { date: '2024-03-01', name: 'B', value: 1000 },
        { date: '2024-04-01', name: 'A', value: missing },
        { date: '2024-04-01', name: 'B', value: 2345.6 },
      ],
      encoding: {
        time: { field: 'date', type: 'temporal', format: '%B' },
        key: { field: 'name' },
        value: { field: 'value', format: ',.1f' },
      },
      race: { top: 2, gaps: 'drop' },
    },
    {},
  );
  expect(raceA11y(model).dataTableFallback).toEqual([
    ['Period', 'Rank 1', 'Rank 2'],
    ['März', 'A (1.234,5)', 'B (1.000,0)'],
    ['April', 'B (2.345,6)', ''],
  ]);
});

it('uses automatic period labels when temporal format is empty', () => {
  const model = prepareRace(
    {
      type: 'race',
      mark: 'bar',
      locale: 'de-DE',
      data: [
        { date: '2024-03-01', name: 'A', value: 1 },
        { date: '2024-04-01', name: 'A', value: 2 },
      ],
      encoding: {
        time: { field: 'date', type: 'temporal', format: '' },
        key: { field: 'name' },
        value: { field: 'value' },
      },
      race: { top: 1 },
    },
    {},
  );
  expect(model.periodLabels).toEqual(['März 2024', 'Apr. 2024']);
});

it('formats every race table share using the model locale', async () => {
  const { layoutRace, raceGeometryAt } = await import('../compile');
  const model = prepareRace(
    {
      type: 'race',
      mark: 'table',
      locale: 'de-DE',
      data: [
        { date: '2024-03-01', name: 'A', value: 1234.5 },
        { date: '2024-03-01', name: 'B', value: 765.5 },
        { date: '2024-04-01', name: 'A', value: 2000 },
        { date: '2024-04-01', name: 'B', value: 1000 },
      ],
      encoding: {
        time: { field: 'date', type: 'temporal' },
        key: { field: 'name' },
        value: { field: 'value' },
      },
      race: { top: 2 },
    },
    {},
  );
  const geometry = raceGeometryAt(model, layoutRace(model, { width: 680, height: 400 }), 0);
  if (geometry.mark !== 'table') throw new Error('Expected race table');
  expect(
    geometry.rows.map((row) =>
      row.cells.filter((cell) => cell.column === 'share').map((cell) => cell.text),
    ),
  ).toEqual([['61,7 %'], ['38,3 %']]);
});

it('warns when race layout and prepared model locales differ', async () => {
  const { layoutRace } = await import('../compile');
  const model = prepareRace(
    {
      type: 'race',
      mark: 'bar',
      data: [
        { time: 2020, name: 'A', value: 1 },
        { time: 2021, name: 'A', value: 2 },
      ],
      encoding: {
        time: { field: 'time', type: 'ordinal' },
        key: { field: 'name' },
        value: { field: 'value' },
      },
      race: { top: 1 },
    },
    {},
  );
  const warnings: string[] = [];
  const layout = layoutRace(model, {
    width: 680,
    height: 400,
    theme: { locale: 'de-DE' },
    onWarn: (warning) => warnings.push(warning),
  });
  expect(warnings).toEqual([
    'Race layout locale de-DE differs from prepared model locale en-US; prepare the model with the same theme.',
  ]);
  expect(layout.warnings.map((warning) => warning.message)).toEqual(warnings);
});

it('measures race share column using its localized punctuation', async () => {
  const { layoutRace } = await import('../compile');
  const spec = {
    type: 'race',
    mark: { type: 'table', columns: ['share'] },
    data: [
      { time: 2020, name: 'A', value: 1 },
      { time: 2021, name: 'A', value: 2 },
    ],
    encoding: {
      time: { field: 'time', type: 'ordinal' },
      key: { field: 'name' },
      value: { field: 'value' },
    },
    race: { top: 1 },
  };
  const measureText = (text: string, size: number) => ({
    width: [...text].reduce((sum, char) => sum + (char === ',' ? 30 : 1), 0),
    height: size,
  });
  const layouts = ['en-US', 'de-DE'].map((locale) =>
    layoutRace(prepareRace({ ...spec, locale }, {}), { width: 680, height: 400, measureText }),
  );
  const widths = layouts.map((layout) => {
    if (layout.mark !== 'table') throw new Error('Expected table');
    return layout.static.columns.map((column) => [column.column, column.width]);
  });
  expect(widths).toEqual([[['share', 17]], [['share', 47]]]);
});
