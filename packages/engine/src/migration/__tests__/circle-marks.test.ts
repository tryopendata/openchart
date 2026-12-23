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
    'With the added axis setting, this chart draws its x axis in containers under 200px tall, where the circle hides it. If the chart is always that short, remove the setting. If it is shown at both heights, keep the original circle, because without the setting an x axis line appears at 200px and taller.',
});
const mixed =
  'This mark is still a circle. The migration does not convert charts that switch between full and sparkline display. To convert it by hand, change the mark to "lollipop". In the override of each full-display breakpoint, set encoding.x.axis.domain to false if the chart has no axis settings, and legend to { show: true } if color repeats the y categories. If the chart has axis settings, add domain: false to those instead.';
const facetedSparkline =
  'This mark is still a circle. Setting the x axis line would change the spacing of faceted sparklines.';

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
    [
      'a color channel only a breakpoint names',
      { x: { ...x, axis: { domain: false } }, y },
      { overrides: { full: { encoding: { color } } } },
    ],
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

  it.each([
    ['the fixed width', { width: 400 }, ['medium'], false],
    ['every width', {}, ['compact', 'medium', 'full'], false],
    ['another width than the fixed one', { width: 399 }, ['medium', 'full'], true],
    ['only some widths', {}, ['compact', 'medium'], true],
  ])('checks for a short container when a breakpoint authors the axis at %s', (...row) => {
    const [, size, names, noticed] = row;
    const top = { encoding: { x: { axis: { orient: 'top' } } } };
    const overrides = Object.fromEntries(names.map((name) => [name, top]));
    const alone = { ...circle, ...size, overrides };
    const inLayer = { ...size, layer: [{ ...circle, overrides }] };
    expect(migrateCircleMarks(alone).notices).toEqual(noticed ? [short()] : undefined);
    expect(migrateCircleMarks(inLayer).notices).toEqual(noticed ? [short('/layer/0')] : undefined);
  });

  it('ignores the width of a nested layer, as the compiler does', () => {
    const top = { encoding: { x: { axis: { orient: 'top' } } } };
    const chart = { ...circle, overrides: { medium: top } };
    const input = { layer: [{ width: 400, layer: [chart] }] };
    expect(migrateCircleMarks(input).notices).toEqual([short('/layer/0/layer/0')]);
  });

  it('shows the legend when a breakpoint colors by category over a constant color', () => {
    const input = {
      ...circle,
      encoding: { x: { ...x, axis: hiddenLine }, y, color: { value: 'red' } },
      overrides: { full: { encoding: { color: { field: 'team' } } } },
    };
    expect(migrateCircleMarks(input)).toStrictEqual({
      spec: { ...input, mark: 'lollipop', legend: { show: true } },
      valid: true,
      repairs: [mark(), legend()],
      errors: [],
    });
  });

  it('returns a copy that shares nothing with the input or the repairs', () => {
    const result = migrateCircleMarks({ ...circle, encoding: { x, y, color } });
    const spec = result.spec as {
      data: Record<string, unknown>[];
      encoding: { x: { axis: Record<string, unknown> } };
      legend: Record<string, unknown>;
    };
    expect(spec.data).not.toBe(data);
    spec.data[0].wins = 0;
    spec.encoding.x.axis.title = 'Won';
    spec.legend.show = false;
    expect(data[0].wins).toBe(8);
    expect(result.repairs).toStrictEqual([mark(), axis('/encoding/x/axis'), legend()]);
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
      facetedSparkline,
    ],
    [
      'a facet that is a sparkline at one breakpoint',
      {
        overrides: { compact: { display: 'sparkline' } },
        encoding: { x, y, facet: { field: 'team', type: 'nominal' } },
      },
      facetedSparkline,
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
