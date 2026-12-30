import { describe, expect, it } from 'vitest';
import { compileChart } from '../../../compile';

const options = { width: 680, height: 320, onWarn: () => {} };
describe('automatic bar label precision', () => {
  it.each(['bar', 'column'])('uses the fewest shared decimals for %s values', (orientation) => {
    const category = { field: 'region', type: 'nominal' };
    const labels = (
      values: (string | number)[],
      format?: string,
      channelFormat?: string,
      locale?: string,
    ) => {
      const value = { field: 'rate', type: 'quantitative', format: channelFormat };
      const layout = compileChart(
        {
          mark: 'bar',
          data: values.map((rate, i) => ({ region: String(i), rate })),
          encoding: orientation === 'bar' ? { x: value, y: category } : { x: category, y: value },
          labels: { density: 'all', format },
          locale,
        },
        options,
      );
      return layout.marks.filter((m) => m.type === 'rect').map((m) => m.label?.text);
    };

    expect(labels([12.5, 15])).toEqual(['12.5', '15.0']);
    expect(labels([12, 15])).toEqual(['12', '15']);
    expect(labels([3, '1.25', 1.5])).toEqual(['3.00', '1.25', '1.50']);
    expect(labels([0.1 + 0.2, 1], undefined, undefined, 'de-DE')).toEqual(['0,3', '1,0']);
    expect(labels([12.5, 15], undefined, '.2f')).toEqual(['12.50', '15.00']);
    expect(labels([12.5, 15], '.3f', '.2f')).toEqual(['12.500', '15.000']);
    expect(labels([0.001, 15])).toEqual(['0.001', '15']);
    expect(labels([1500, 15])).toEqual(['1.5k', '15']);
    expect(labels([2020, 2021])).toEqual(['2020', '2021']);
  });

  it('keeps precision separate even when two series share the same value', () => {
    const layout = compileChart(
      {
        mark: 'bar',
        data: [
          { region: 'West', group: 'A', rate: 12.5 },
          { region: 'West', group: 'B', rate: 12 },
          { region: 'East', group: 'A', rate: 15 },
          { region: 'East', group: 'B', rate: 15 },
        ],
        encoding: {
          x: { field: 'rate', type: 'quantitative', stack: 'group' },
          y: { field: 'region', type: 'nominal' },
          color: { field: 'group', type: 'nominal' },
        },
        labels: { density: 'all' },
      },
      options,
    );
    const marks = layout.marks.filter((m) => m.type === 'rect');
    const texts = (key: string) =>
      marks.filter((m) => m.seriesKey === key).map((m) => m.label?.text);
    expect(texts('A')).toEqual(['12.5', '15.0']);
    expect(texts('B')).toEqual(['12', '15']);
  });
});

describe('authored label content', () => {
  it('composes normalized segment labels before fit without multiplying percentages twice', () => {
    const spec = {
      data: [
        { dependency: 'runtime', major: 'v1', share: 85 },
        { dependency: 'runtime', major: 'v2', share: 15 },
      ],
      mark: 'bar',
      encoding: {
        x: { field: 'share', type: 'quantitative', stack: 'normalize' },
        y: { field: 'dependency', type: 'nominal' },
        color: { field: 'major', type: 'nominal' },
      },
      labels: { placement: 'inside', content: 'label value', format: 'percent' },
    };
    const layout = compileChart(spec, options);
    const labels = layout.marks.filter((mark) => mark.type === 'rect').map((mark) => mark.label);
    expect(labels.map((label) => label?.text)).toEqual(['v1 85%', 'v2 15%']);
    expect(labels[0]?.visible).toBe(true);
    expect(labels[0]?.halo).toBe(false);
    const narrow = compileChart(
      {
        ...spec,
        data: [
          { dependency: 'runtime', major: 'v1', share: 99 },
          { dependency: 'runtime', major: 'v2', share: 1 },
        ],
      },
      { ...options, width: 330 },
    );
    expect(narrow.marks.filter((mark) => mark.type === 'rect')[1].label?.visible).toBe(false);
  });
  it.each([
    'bar',
    'column',
  ] as const)('labels normalized %s segments with shares whether or not content is authored', (orientation) => {
    const value = { field: 'count', type: 'quantitative', stack: 'normalize' };
    const category = { field: 'dependency', type: 'nominal' };
    const textFor = (labels: Record<string, unknown>) =>
      compileChart(
        {
          data: [
            { dependency: 'runtime', major: 'v1', count: 17 },
            { dependency: 'runtime', major: 'v2', count: 3 },
            { dependency: 'build', major: 'v1', count: 5 },
            { dependency: 'build', major: 'v2', count: 5 },
          ],
          mark: 'bar',
          encoding:
            orientation === 'bar'
              ? { x: value, y: category, color: { field: 'major', type: 'nominal' } }
              : { y: value, x: category, color: { field: 'major', type: 'nominal' } },
          labels: { density: 'all', ...labels },
        },
        options,
      )
        .marks.filter((mark) => mark.type === 'rect')
        .map((mark) => mark.label?.text);
    const expected = ['85%', '15%', '50%', '50%'];
    expect(textFor({})).toEqual(expected);
    expect(textFor({ content: 'value' })).toEqual(expected);
    expect(textFor({ placement: 'inside' })).toEqual(expected);
    expect(textFor({ placement: 'inside', content: 'value' })).toEqual(expected);
    expect(textFor({ format: '.1%' })[0]).toBe('85.0%');
  });
  for (const style of ['bar', 'dumbbell', 'arrow'])
    it(`${style} range composes endpoint channel titles and suffix`, () => {
      const layout = compileChart(
        {
          data: [{ row: 'one', median: 14, p75: 26 }],
          mark: { type: 'range', style },
          encoding: {
            x: { field: 'median', type: 'quantitative', title: 'median' },
            x2: { field: 'p75', title: 'p75' },
            y: { field: 'row', type: 'nominal' },
          },
          labels: { density: 'all', content: 'label value', suffix: 'm' },
        },
        options,
      );
      expect(
        layout.marks.filter((mark) => mark.type === 'textMark').map((mark) => mark.text),
      ).toEqual(['median 14m', 'p75 26m']);
      expect(
        layout.marks
          .filter((mark) => mark.type === 'textMark')
          .every((mark) => mark.aria.decorative),
      ).toBe(true);
    });
  it('keeps rc.2 dumbbell labels without content free of the label suffix', () => {
    const layout = compileChart(
      {
        data: [{ row: 'one', start: 42, end: 58 }],
        mark: 'range',
        encoding: {
          x: { field: 'start', type: 'quantitative', format: '.0f' },
          x2: { field: 'end' },
          y: { field: 'row', type: 'nominal' },
        },
        labels: { density: 'all', format: '.0f', suffix: '%' },
      },
      options,
    );
    const texts = layout.marks.flatMap((mark) =>
      mark.type === 'point' && mark.label ? [mark.label.text] : [],
    );
    expect(texts).toEqual(['42', '58']);
  });
  for (const width of [330, 360, 680])
    it(`reserves measured range-end labels inside a ${width}px figure`, () => {
      const measureText = (text: string) => ({ width: text.length * 8, height: 13 });
      const layout = compileChart(
        {
          data: [{ row: 'one', median: 14, p75: 26 }],
          mark: { type: 'range', style: 'bar' },
          encoding: {
            x: { field: 'median', type: 'quantitative', title: 'median' },
            x2: { field: 'p75', title: 'p75' },
            y: { field: 'row', type: 'nominal' },
          },
          labels: { density: 'all', content: 'label value', suffix: 'm' },
        },
        { ...options, width, measureText },
      );
      const labels = layout.marks.filter((mark) => mark.type === 'textMark');
      expect(labels).toHaveLength(2);
      for (const label of labels) {
        expect(label.x).toBeGreaterThanOrEqual(0);
        expect(label.x + measureText(label.text).width).toBeLessThanOrEqual(width);
      }
    });
  for (const axisTick of [12, 14])
    for (const width of [330, 360, 680])
      it(`identifies last stacked-column segments and demotes in a narrow lane at ${width}/${axisTick}`, () => {
        const data = ['2026-10-18', '2026-10-25'].flatMap((day) => [
          { day, preset: 'default', projects: 40 },
          { day, preset: 'sandbox', projects: 25 },
        ]);
        const spec = {
          data,
          mark: 'bar',
          encoding: {
            x: { field: 'day', type: 'temporal', interval: 'week' },
            y: { field: 'projects', type: 'quantitative', stack: 'zero' },
            color: { field: 'preset', type: 'nominal' },
          },
          endpointLabels: true,
          frame: { left: 48, right: 96 },
        };
        const layout = compileChart(spec, {
          ...options,
          width,
          theme: { fonts: { sizes: { axisTick } } },
        });
        expect(layout.endpointLabels?.entries.map((entry) => entry.seriesKey).sort()).toEqual([
          'default',
          'sandbox',
        ]);
        expect(
          layout.endpointLabels?.entries.every((entry) => entry.source?.x === '2026-10-25'),
        ).toBe(true);
        expect(
          layout.endpointLabels!.bounds.x + layout.endpointLabels!.bounds.width,
        ).toBeLessThanOrEqual(width);
        const narrow = compileChart(
          { ...spec, frame: { left: 48, right: 5 } },
          { ...options, width },
        );
        expect(narrow.endpointLabels?.entries ?? []).toHaveLength(0);
      });
});
