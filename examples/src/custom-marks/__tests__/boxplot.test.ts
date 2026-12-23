/** Box plot output through the compiler: statistics, errors, labels, legend and layout. */
import type { Mark } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { marathonFinishTimes } from '../../data/marathon-finish-times';
import { expandCustomMark } from '../expand';
import { expandValid, layoutOf, marks, waits, withEncoding } from './custom-marks.test-support';

const summaryRows = [
  { clinic: 'North', boxLow: 10, boxQ1: 20, boxMedian: 30, boxQ3: 40, boxHigh: 50, boxCount: 5 },
  { clinic: 'South', boxLow: 20, boxQ1: 22, boxMedian: 24, boxQ3: 26, boxHigh: 26, boxCount: 5 },
];
const only = <T extends Mark['type']>(all: Mark[], type: T) =>
  all.filter((mark): mark is Extract<Mark, { type: T }> => mark.type === type);

describe('box plot statistics', () => {
  it('summarizes measured rows, reads numeric text and keeps outliers apart', () => {
    const spec = expandValid(waits) as unknown as { data: object[]; layer: { data?: object[] }[] };
    expect(spec.data).toEqual(summaryRows.map((row) => expect.objectContaining(row)));
    expect(spec.layer.map((layer) => layer.data)).toEqual([
      undefined,
      undefined,
      undefined,
      [{ clinic: 'South', minutes: 90, area: 'Coast' }],
    ]);
  });

  it('agrees with the quartiles OpenChart aggregates', () => {
    const hours = { field: 'hours', type: 'quantitative' };
    const encoding = { x: hours, y: { field: 'group', type: 'ordinal' } };
    const data = [...marathonFinishTimes.data, { group: '60+', hours: 9.3 }];
    const ours = expandValid({ mark: waits.mark, data, encoding }).data as Record<string, number>[];
    for (const [op, field] of [
      ['q1', 'boxQ1'],
      ['median', 'boxMedian'],
      ['q3', 'boxQ3'],
    ] as const) {
      const { marks: dots } = compileChart(
        {
          mark: 'point',
          data,
          transform: [{ aggregate: [{ op, field: 'hours', as: 'stat' }], groupby: ['group'] }],
          encoding: {
            x: { field: 'stat', type: 'quantitative' },
            y: { field: 'group', type: 'ordinal' },
          },
        },
        { width: 640, height: 360 },
      );
      const theirs = only(dots, 'point').map((dot) => dot.data.stat as number);
      expect(theirs).toHaveLength(5);
      theirs.forEach((value, i) => {
        expect(ours[i][field]).toBeCloseTo(value, 10);
      });
    }
  });
});

describe('box plot geometry', () => {
  it.each([
    [330, 12],
    [330, 14],
    [680, 12],
    [680, 14],
  ])('keeps every part on one scale at %i px with %i px ticks', (width, axisTick) => {
    const theme = { fonts: { sizes: { axisTick } } };
    const { marks: drawn, area } = layoutOf({ ...waits, theme }, { width, height: 360 });
    const boxes = only(drawn, 'rect');
    const whiskers = only(drawn, 'rule');
    const [northMedian, southMedian, outlier] = only(drawn, 'point');
    // North runs 10 to 50 with quartiles at 20 and 40, which fixes the scale for the rest.
    const step = (whiskers[0].x2 - whiskers[0].x1) / 40;
    const at = (minutes: number) => whiskers[0].x1 + (minutes - 10) * step;
    expect(step).toBeGreaterThan(0);
    const near = (values: number[]) => values.map((value) => expect.closeTo(value, 6));
    expect(boxes.map((box) => [box.x, box.x + box.width])).toEqual([
      near([at(20), at(40)]),
      near([at(22), at(26)]),
    ]);
    expect([whiskers[1].x1, whiskers[1].x2]).toEqual(near([at(20), at(26)]));
    expect([northMedian.cx, southMedian.cx, outlier.cx]).toEqual(near([at(30), at(24), at(90)]));
    const centers = boxes.map((box) => box.y + box.height / 2);
    expect([northMedian.cy, southMedian.cy, outlier.cy]).toEqual(
      near([centers[0], centers[1], centers[1]]),
    );
    expect(outlier.cx).toBeLessThanOrEqual(area.x + area.width + 1e-6);
  });
});

describe('box plot labels', () => {
  it('describes each box in one sentence and shares its tooltip with the median', () => {
    const { marks: drawn, tooltipDescriptors } = layoutOf(waits);
    const north = 'North: median 30, middle half 20 to 40, whiskers 10 to 50, 5 values';
    const south = 'South: median 24, middle half 22 to 26, whiskers 20 to 26, 5 values';
    // Keyboard order follows this list: boxes, then medians, then outliers.
    const stops = [...tooltipDescriptors.keys()].map(
      (id) => drawn[Number(id.slice(id.lastIndexOf('-') + 1))].aria.label,
    );
    expect(stops).toEqual([
      north,
      south,
      north,
      south,
      'Data point: Minutes waited=90, Clinic=South',
    ]);
    const northTip = {
      title: 'North',
      fields: [
        ['Upper whisker', '50'],
        ['Upper quartile', '40'],
        ['Median', '30'],
        ['Lower quartile', '20'],
        ['Lower whisker', '10'],
        ['Values', '5'],
      ],
    };
    const tips = [...tooltipDescriptors.values()].map(({ title, fields }) => ({
      title,
      fields: fields.map(({ label, value }) => [label, value]),
    }));
    expect([tips[0], tips[2]]).toEqual([northTip, northTip]);
    expect(tips[4]).toEqual({ title: 'South', fields: [['Minutes waited', '90']] });
  });

  it.each([
    [{}, 'Box plot of Minutes waited by Clinic, 2 boxes.'],
    [{ a11y: { description: 'North waits longer.' } }, 'North waits longer.'],
  ])('names the figure as one chart with %j', (authored, altText) => {
    expect(layoutOf({ ...waits, ...authored }).a11y.altText).toBe(altText);
  });

  it('leaves the upper whisker and upper quartile out of the generated table', () => {
    expect(layoutOf(waits).a11y.dataTableFallback).toEqual([
      ['Lower whisker', 'Clinic', 'Lower quartile', 'Median', 'Minutes waited'],
      [10, 'North', '', '', ''],
      [20, 'South', '', '', ''],
      ['', 'North', 20, '', ''],
      ['', 'South', 22, '', ''],
      ['', 'North', '', 30, ''],
      ['', 'South', '', 24, ''],
      ['', 'South', '', '', 90],
    ]);
  });
});

describe('box plot color', () => {
  const byArea = withEncoding({ color: { field: 'area', type: 'nominal' } });

  it('draws one legend entry per group and colors every part of the box', () => {
    const layout = layoutOf(byArea);
    const entries = 'entries' in layout.legend ? layout.legend.entries : [];
    expect(entries.map((entry) => entry.label)).toEqual(['City', 'Coast']);
    const [city, coast] = entries.map((entry) => entry.color);
    expect(only(layout.marks, 'rect').map((box) => box.fill)).toEqual([city, coast]);
    expect(only(layout.marks, 'rule').map((line) => line.stroke)).toEqual([city, coast]);
    expect(only(layout.marks, 'point').map((dot) => dot.fill)).toEqual([city, coast, coast]);
  });

  it('hides the whole box with its legend entry', () => {
    const { marks: drawn } = layoutOf({ ...byArea, hiddenSeries: ['Coast'] });
    expect(drawn.map((mark) => [mark.type, (mark.data as { clinic: string }).clinic])).toEqual([
      ['rule', 'North'],
      ['tick', 'North'],
      ['tick', 'North'],
      ['rect', 'North'],
      ['point', 'North'],
    ]);
  });
});

describe('box plot errors point at the authored document', () => {
  const x = { field: 'minutes', type: 'quantitative' };
  const cases: [string, unknown, [string, string][]][] = [
    [
      'a missing column',
      withEncoding({ x: { ...x, field: 'wait' } }),
      [['/encoding/x/field', '"wait" does not exist in data']],
    ],
    [
      'a bad scale',
      withEncoding({ x: { ...x, scale: { type: 'cubic' } } }),
      [['/encoding/x/scale/type', 'Invalid value "cubic"']],
    ],
    [
      'a categorical measure',
      withEncoding({ x: { field: 'clinic', type: 'nominal' } }),
      [['/encoding/x/type', 'A box plot needs a quantitative field on x.']],
    ],
    [
      'missing channels',
      { ...waits, encoding: undefined },
      [
        ['/encoding/x', 'A box plot needs a quantitative field on x.'],
        ['/encoding/y', 'A box plot needs a nominal or ordinal field on y.'],
      ],
    ],
    [
      'an unsupported channel',
      withEncoding({ size: { field: 'minutes', type: 'quantitative' } }),
      [['/encoding/size', 'A box plot has no "size" channel.']],
    ],
    [
      'an aggregate',
      withEncoding({ x: { ...x, aggregate: 'mean' } }),
      [['/encoding/x/aggregate', 'x cannot set "aggregate"']],
    ],
    [
      'a sort by field',
      withEncoding({ y: { field: 'clinic', type: 'nominal', sort: { field: 'minutes' } } }),
      [['/encoding/y/sort', 'cannot sort by a field']],
    ],
    [
      'a transform',
      { ...waits, transform: [{ filter: { field: 'area', equal: 'City' } }] },
      [['/transform', 'before OpenChart runs transforms']],
    ],
    [
      'a mark option',
      { ...waits, mark: { ...waits.mark, notch: true } },
      [['/mark/notch', 'A box plot has no "notch" option.']],
    ],
    [
      'a root description, which layers put in a11y',
      { ...waits, description: 'North waits longer.' },
      [['/description', 'Unknown field "description"']],
    ],
    [
      'breakpoint overrides, which layers do not take',
      { ...waits, overrides: { compact: { legend: { show: false } } } },
      [['/overrides', 'Unknown field "overrides"']],
    ],
    [
      'two colors in one box',
      withEncoding({
        y: { field: 'area', type: 'nominal' },
        color: { field: 'minutes', type: 'nominal' },
      }),
      [['/encoding/color/field', '"City" has more than one value of "minutes"']],
    ],
    ['no rows', { ...waits, data: [] }, [['/data', '"data" must be a non-empty array']]],
    [
      'no measurements',
      { ...waits, data: [{ clinic: 'North', minutes: null }] },
      [['/encoding/x/field', 'No row has both a number in "minutes"']],
    ],
    [
      'a misspelled title',
      { ...waits, chrome: { titel: 'Waits' } },
      [['/chrome/titel', 'Unknown field "titel"']],
    ],
  ];

  it.each(cases)('%s', (_name, document, expected) => {
    const result = expandCustomMark(document, marks);
    expect({ valid: result.valid, spec: result.spec }).toEqual({ valid: false, spec: null });
    expect(result.errors.map(({ path, message }) => [path, message])).toEqual(
      expected.map(([path, message]) => [path, expect.stringContaining(message)]),
    );
    for (const { suggestion } of result.errors) expect(suggestion).not.toBe('');
  });
});
