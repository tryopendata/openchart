/** The document, repairs and notices `migrateCircleMarks` returns. */
import { describe, expect, it } from 'vitest';
import { migrateCircleMarks } from '../../index';

const data = [
  { team: 'Blue', wins: 8 },
  { team: 'Gold', wins: 5 },
];
const x = { field: 'wins', type: 'quantitative' };
const y = { field: 'team', type: 'nominal' };
const color = { field: 'team', type: 'nominal' };
const circle = { mark: 'circle', data, encoding: { x, y } };
const hiddenLine = { domain: false };

const mark = (path = '/mark') => ({
  path,
  from: 'circle',
  to: 'lollipop',
  reason:
    'Name the stemmed mark. Generated alt text now says "Lollipop chart" instead of "Dot plot".',
});
const AXIS = 'A lollipop draws the x axis line by default and a circle does not.';
const axis = (path: string, to: unknown = hiddenLine, reason = AXIS) => ({
  path,
  from: undefined,
  to,
  reason,
});
const legend = (path = '') => ({
  path: `${path}/legend`,
  from: undefined,
  to: { show: true },
  reason: 'A lollipop hides a legend that repeats its categories by default and a circle shows it.',
});
const short = (path = '') => ({
  path: `${path}/encoding/x/axis`,
  message:
    'If this chart is shown in a container under 200px tall, remove the added axis setting. Short charts hide an x axis that has no settings, and this one now has one.',
});
const mixed =
  'This mark is still a circle. Its axis and legend settings cannot stay the same in both full and sparkline displays.';

describe('migrateCircleMarks', () => {
  it('names the mark, hides the axis line and shows a repeated legend on a writable copy', () => {
    const input = Object.freeze({ ...circle, encoding: Object.freeze({ x, y, color }) });
    const original = structuredClone(input);
    expect(migrateCircleMarks(input)).toStrictEqual({
      spec: {
        mark: 'lollipop',
        data,
        encoding: { x: { ...x, axis: hiddenLine }, y, color },
        legend: { show: true },
      },
      valid: true,
      repairs: [mark(), axis('/encoding/x/axis'), legend()],
      errors: [],
      notices: [short()],
    });
    expect(input).toStrictEqual(original);
  });

  it('keeps authored mark options and axis settings, and adds only the missing one', () => {
    const input = {
      ...circle,
      mark: { type: 'circle', opacity: 0.5 },
      encoding: { x: { ...x, axis: { title: 'Won' } }, y, color },
      legend: { position: 'bottom' },
    };
    expect(migrateCircleMarks(input)).toStrictEqual({
      spec: {
        ...input,
        mark: { type: 'lollipop', opacity: 0.5 },
        encoding: { x: { ...x, axis: { title: 'Won', domain: false } }, y, color },
      },
      valid: true,
      repairs: [mark('/mark/type'), axis('/encoding/x/axis/domain', false)],
      errors: [],
    });
  });

  it.each([
    ['an authored axis line', { x: { ...x, axis: { domain: true } }, y }, {}],
    ['a hidden axis', { x: { ...x, axis: false }, y }, {}],
    ['a sparkline', { x, y, color }, { display: 'sparkline' }],
    ['a fixed height that hides the axis', { x, y }, { height: 160 }],
  ])('changes only the mark for %s', (_name, encoding, rest) => {
    const input = { ...circle, ...rest, encoding };
    expect(migrateCircleMarks(input)).toStrictEqual({
      spec: { ...input, mark: 'lollipop' },
      valid: true,
      repairs: [mark()],
      errors: [],
    });
  });

  it('needs no short-container notice when the height is fixed or the chart is faceted', () => {
    const facet = { field: 'team', type: 'nominal' };
    expect(migrateCircleMarks({ ...circle, height: 300 }).notices).toBeUndefined();
    expect(migrateCircleMarks({ ...circle, encoding: { x, y, facet } }).notices).toBeUndefined();
  });

  it('writes a breakpoint axis setting where the base chart hides the axis', () => {
    const added = { encoding: { x: { axis: { title: 'Won' } } } };
    const input = {
      ...circle,
      encoding: { x: { ...x, axis: false }, y },
      overrides: { compact: added, medium: added, full: { encoding: { x: { axis: false } } } },
    };
    const pinned = { encoding: { x: { axis: { title: 'Won', domain: false } } } };
    const result = migrateCircleMarks(input);
    expect(result.spec).toStrictEqual({
      ...input,
      mark: 'lollipop',
      overrides: { ...input.overrides, compact: pinned, medium: pinned },
    });
    expect(result.repairs.map(({ path }) => path)).toEqual([
      '/mark',
      '/overrides/compact/encoding/x/axis/domain',
      '/overrides/medium/encoding/x/axis/domain',
    ]);
  });

  it('rewrites nested circles, copying an inherited x channel into the chart that draws the axis', () => {
    const shared = Object.freeze({ mark: 'circle' });
    const input = {
      data,
      encoding: { x, y, color },
      layer: [{ layer: [shared, shared] }, { mark: 'tick' }],
    };
    const pinned = { ...x, axis: hiddenLine };
    const inherited = `${AXIS} The other settings repeat the inherited channel.`;
    const show = { legend: { show: true } };
    expect(migrateCircleMarks(input)).toStrictEqual({
      spec: {
        ...input,
        layer: [
          {
            layer: [
              { mark: 'lollipop', encoding: { x: pinned }, ...show },
              { mark: 'lollipop', ...show },
            ],
          },
          { mark: 'tick' },
        ],
      },
      valid: true,
      repairs: [
        mark('/layer/0/layer/0/mark'),
        axis('/layer/0/layer/0/encoding', { x: pinned }, inherited),
        legend('/layer/0/layer/0'),
        mark('/layer/0/layer/1/mark'),
        legend('/layer/0/layer/1'),
      ],
      errors: [],
      notices: [short('/layer/0/layer/0')],
    });
  });

  it('adds no settings to a chart whose axis and legend come from the rest of the figure', () => {
    const repeated = { ...circle, encoding: { x, y, color } };
    const input = {
      legend: { position: 'bottom' },
      layer: [{ ...circle, mark: 'tick' }, { layer: [repeated] }],
    };
    expect(migrateCircleMarks(input)).toStrictEqual({
      spec: { ...input, layer: [input.layer[0], { layer: [{ ...repeated, mark: 'lollipop' }] }] },
      valid: true,
      repairs: [mark('/layer/1/layer/0/mark')],
      errors: [],
    });
  });

  it.each([
    ['a breakpoint sparkline', { overrides: { compact: { display: 'sparkline' } } }, mixed],
    [
      'a faceted sparkline',
      { display: 'sparkline', encoding: { x, y, facet: { field: 'team', type: 'nominal' } } },
      'This mark is still a circle. Setting the x axis line would change the spacing of faceted sparklines.',
    ],
  ])('keeps the circle and says why for %s', (_name, rest, message) => {
    const input = { ...circle, ...rest };
    expect(migrateCircleMarks(input)).toStrictEqual({
      spec: input,
      valid: true,
      repairs: [],
      errors: [],
      notices: [{ path: '/mark', message }],
    });
  });

  it('migrates one layer and reports the one it keeps', () => {
    const encoding = { x, y, color };
    const kept = { ...circle, encoding, overrides: { full: { display: 'sparkline' } } };
    const { spec, notices } = migrateCircleMarks({
      layer: [{ ...circle, mark: 'tick' }, kept, circle],
    });
    expect(spec).toStrictEqual({
      layer: [{ ...circle, mark: 'tick' }, kept, { ...circle, mark: 'lollipop' }],
    });
    expect(notices).toStrictEqual([{ path: '/layer/1/mark', message: mixed }]);
  });

  it('leaves an invalid document alone and points at each circle', () => {
    const scatter = { ...circle, encoding: { x, y: { ...x } } };
    const result = migrateCircleMarks(scatter);
    expect(result).toMatchObject({
      spec: scatter,
      valid: false,
      repairs: [],
      notices: [
        {
          path: '/mark',
          message:
            'This mark is still a circle because the document has errors. Fix them and run the migration again.',
        },
      ],
    });
    expect(result.errors.map(({ path }) => path)).toEqual(['/encoding/y/type']);
  });

  it('returns the error for a layer that contains itself', () => {
    const layer: unknown[] = [circle];
    const cyclic = { layer };
    layer.push(cyclic);
    expect(migrateCircleMarks(cyclic)).toMatchObject({ valid: false, repairs: [] });
  });

  it('changes nothing on a second run', () => {
    const once = migrateCircleMarks({ ...circle, encoding: { x, y, color } }).spec;
    expect(migrateCircleMarks(once)).toStrictEqual({
      spec: once,
      valid: true,
      repairs: [],
      errors: [],
    });
  });

  it.each([
    ['a lollipop', { ...circle, mark: 'lollipop' }],
    ['a point chart', { ...circle, mark: 'point' }],
    [
      'a table with circle data',
      { type: 'table', data: [{ mark: 'circle' }], columns: [{ key: 'mark' }] },
    ],
  ])('leaves %s alone', (_name, input) => {
    expect(migrateCircleMarks(input)).toStrictEqual({
      spec: input,
      valid: true,
      repairs: [],
      errors: [],
    });
  });

  it('only validates a sequence companion', () => {
    const companion = { mark: 'circle' };
    const result = migrateCircleMarks(companion, { kind: 'sequence' });
    expect(result).toMatchObject({ spec: companion, valid: false, repairs: [] });
    expect(result.errors.length).toBeGreaterThan(0);
  });
});
