import { expect, it } from 'vitest';
import { compileBarList, compileTable } from '../compile';
import { options, table } from './locale-surfaces.test-support';

const unsupported = (locale: string) =>
  `locale "${locale}" is not supported; using en-US. Supported: en-US, en-GB, de-DE, fr-FR, es-ES, pt-BR, pt-PT, it-IT, nl-NL`;

it('localizes every table cell', () => {
  expect(
    compileTable(table, options).rows.map((row) => row.cells.map((cell) => cell.formattedValue)),
  ).toEqual([
    ['1.234,5', 'März'],
    ['2.469,0', 'April'],
  ]);
});

it('localizes the complete totals row', () => {
  expect(compileTable(table, options).totalRow?.cells.map((cell) => cell.formattedValue)).toEqual([
    '3.703,5',
    '',
  ]);
});

it.each(['1.234,5', 'März'])('searches localized cells for %s', (search) => {
  expect(
    compileTable(table, { ...options, search }).rows.map((row) =>
      row.cells.map((cell) => cell.formattedValue),
    ),
  ).toEqual([['1.234,5', 'März']]);
});

it('localizes all bar list values and tooltip rows', () => {
  const layout = compileBarList(
    {
      type: 'barlist',
      locale: 'de-DE',
      data: [{ name: 'A', amount: 1234.5 }],
      encoding: {
        label: { field: 'name', type: 'nominal' },
        value: { field: 'amount', type: 'quantitative', format: ',.1f' },
      },
    },
    options,
  );
  expect(layout.rows.map((row) => row.formattedValue)).toEqual(['1.234,5']);
  expect([...layout.tooltipDescriptors]).toEqual([
    ['0', { title: 'A', fields: [{ label: 'amount', value: '1.234,5' }] }],
  ]);
  expect(layout.a11y.dataTableFallback).toEqual([['A', '1.234,5']]);
});

it.each(['', 'xx-YY'])('warns once for an unsupported table locale %j', (locale) => {
  const warnings: string[] = [];
  const layout = compileTable(
    { ...table, locale },
    { ...options, onWarn: (warning) => warnings.push(warning) },
  );
  expect({
    rows: layout.rows.map((row) => row.cells.map((cell) => cell.formattedValue)),
    warnings,
  }).toEqual({
    rows: [
      ['1,234.5', 'March'],
      ['2,469.0', 'April'],
    ],
    warnings: [unsupported(locale)],
  });
});

it.each(['', 'xx-YY'])('warns once for an unsupported bar-list locale %j', (locale) => {
  const warnings: string[] = [];
  const layout = compileBarList(
    {
      type: 'barlist',
      locale,
      data: [{ name: 'A', value: 1234.5 }],
      encoding: {
        label: { field: 'name', type: 'nominal' },
        value: { field: 'value', type: 'quantitative', format: ',.1f' },
      },
    },
    { ...options, onWarn: (warning) => warnings.push(warning) },
  );
  expect({ values: layout.rows.map((row) => row.formattedValue), warnings }).toEqual({
    values: ['1,234.5'],
    warnings: [unsupported(locale)],
  });
});

it('formats numeric bar-list names as raw numbers and keeps literal names intact', () => {
  const layout = compileBarList(
    {
      type: 'barlist',
      locale: 'de-DE',
      data: [
        { name: 12.34, amount: 1234.5 },
        { name: 'A.1', amount: 1234.5 },
      ],
      encoding: {
        label: { field: 'name', type: 'nominal' },
        value: { field: 'amount', type: 'quantitative', format: ',.1f' },
      },
    },
    options,
  );
  expect([...layout.tooltipDescriptors]).toEqual([
    ['0', { title: '12,34', fields: [{ label: 'amount', value: '1.234,5' }] }],
    ['1', { title: 'A.1', fields: [{ label: 'amount', value: '1.234,5' }] }],
  ]);
  expect(layout.a11y.dataTableFallback).toEqual([
    ['12,34', '1.234,5'],
    ['A.1', '1.234,5'],
  ]);
});
