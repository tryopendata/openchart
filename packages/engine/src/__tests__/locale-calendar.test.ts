import { expect, it } from 'vitest';
import { compileChart } from '../compile';
import { fields, options } from './locale-surfaces.test-support';

it('localizes the full calendar month and weekday label lists', () => {
  const layout = compileChart(
    {
      mark: 'calendar',
      locale: 'de-DE',
      data: [{ date: '2024-03-01', value: 1234.5 }],
      encoding: {
        x: { field: 'date', type: 'temporal' },
        color: { field: 'value', type: 'quantitative' },
      },
    },
    { width: 1200, height: 400 },
  );
  expect(layout.marks.flatMap((mark) => (mark.type === 'textMark' ? [mark.text] : []))).toEqual([
    'Jan.',
    'Feb.',
    'März',
    'Apr.',
    'Mai',
    'Juni',
    'Juli',
    'Aug.',
    'Sept.',
    'Okt.',
    'Nov.',
    'Dez.',
    'Mo.',
    'Mi.',
    'Fr.',
  ]);
});

it('localizes calendar cell accessibility and tooltip values', () => {
  const layout = compileChart(
    {
      mark: 'calendar',
      locale: 'de-DE',
      data: [{ date: '2024-03-01', value: 1234.5 }],
      encoding: {
        x: { field: 'date', type: 'temporal' },
        color: { field: 'value', type: 'quantitative', format: ',.1f' },
      },
    },
    options,
  );
  expect(
    layout.marks.filter((mark) => !mark.aria.decorative).map((mark) => mark.aria.label),
  ).toEqual(['1. März 2024, value: 1,2k']);
  expect(fields(layout)).toEqual([
    { title: 'März 2024', fields: [{ label: 'value', value: '1.234,5' }] },
  ]);
});

it.each([330, 360, 680])('keeps en-GB calendar geometry equal to en-US at %s px', (width) => {
  const spec = {
    mark: 'calendar',
    data: [{ date: '2024-03-01', value: 1 }],
    encoding: {
      x: { field: 'date', type: 'temporal' },
      color: { field: 'value', type: 'quantitative' },
    },
  };
  const geometry = (locale: string) =>
    compileChart({ ...spec, locale }, { width, height: 300 }).marks.map((mark) =>
      mark.type === 'rect'
        ? { type: mark.type, x: mark.x, y: mark.y, width: mark.width, height: mark.height }
        : mark.type === 'textMark'
          ? { type: mark.type, x: mark.x, y: mark.y }
          : { type: mark.type },
    );
  expect(geometry('en-GB')).toEqual(geometry('en-US'));
});

it('measures localized calendar headings with the injected measurer', () => {
  const spec = {
    mark: 'calendar',
    data: [{ date: '2024-03-01', value: 1 }],
    encoding: {
      x: { field: 'date', type: 'temporal' },
      color: { field: 'value', type: 'quantitative' },
    },
  };
  const layout = compileChart(
    { ...spec, locale: 'de-DE' },
    {
      width: 330,
      height: 300,
      measureText: (text) => ({ width: text === 'Mo.' ? 120 : 20, height: 12 }),
    },
  );
  expect(
    layout.marks
      .filter((mark) => mark.type === 'rect')
      .slice(0, 1)
      .map((mark) => ({ x: mark.x, width: mark.width })),
  ).toEqual([{ x: layout.area.x + 126, width: 7 }]);
});
