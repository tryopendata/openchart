/**
 * Spec color strings reach CSS in the renderers (tooltip and legend swatches,
 * table cells, SVG paint attributes), so validateSpec rejects any color that
 * could add declarations or fetch a resource, at the exact JSON pointer.
 */
import { describe, expect, it } from 'vitest';
import { validateSpec } from '../../validate';

const rows = [
  { cat: 'A', val: 1 },
  { cat: 'B', val: 2 },
];

const barChart = () => ({
  mark: { type: 'bar' },
  data: rows,
  encoding: {
    x: { field: 'cat', type: 'nominal' },
    y: { field: 'val', type: 'quantitative' },
  },
});

/** One color-bearing field: a builder for a spec that is valid with `color` at `path`. */
type ColorField = { name: string; path: string; build: (color: string) => unknown };

const fields: ColorField[] = [
  {
    name: 'encoding.color.value',
    path: '/encoding/color/value',
    build: (color) => {
      const spec = barChart();
      return { ...spec, encoding: { ...spec.encoding, color: { value: color } } };
    },
  },
  {
    name: 'mark.fill',
    path: '/mark/fill',
    build: (color) => ({ ...barChart(), mark: { type: 'bar', fill: color } }),
  },
  {
    name: 'mark.stroke',
    path: '/mark/stroke',
    build: (color) => ({ ...barChart(), mark: { type: 'bar', stroke: color } }),
  },
  {
    name: 'color scale range',
    path: '/encoding/color/scale/range/1',
    build: (color) => {
      const spec = barChart();
      return {
        ...spec,
        encoding: {
          ...spec.encoding,
          color: { field: 'cat', type: 'nominal', scale: { range: ['#111111', color] } },
        },
      };
    },
  },
  {
    name: 'theme categorical palette',
    path: '/theme/colors/categorical/0',
    build: (color) => ({ ...barChart(), theme: { colors: { categorical: [color] } } }),
  },
  {
    name: 'theme flat palette shorthand',
    path: '/theme/colors/1',
    build: (color) => ({ ...barChart(), theme: { colors: ['#111111', color] } }),
  },
  {
    name: 'theme background',
    path: '/theme/colors/background',
    build: (color) => ({ ...barChart(), theme: { colors: { background: color } } }),
  },
  {
    name: 'theme background light/dark pair',
    path: '/theme/colors/background/dark',
    build: (color) => ({
      ...barChart(),
      theme: { colors: { background: { light: '#ffffff', dark: color } } },
    }),
  },
  {
    name: 'annotation fill',
    path: '/annotations/0/fill',
    build: (color) => ({
      ...barChart(),
      annotations: [{ type: 'text', x: 'A', y: 1, text: 'Note', fill: color }],
    }),
  },
  {
    name: 'chrome title color',
    path: '/chrome/title/style/color',
    build: (color) => ({
      ...barChart(),
      chrome: { title: { text: 'Title', style: { color } } },
    }),
  },
  {
    name: 'table categoryColors value',
    path: '/columns/0/categoryColors/A',
    build: (color) => ({
      type: 'table',
      data: rows,
      columns: [{ key: 'cat', categoryColors: { A: color } }, { key: 'val' }],
    }),
  },
  {
    name: 'graph node override fill',
    path: '/nodeOverrides/a/fill',
    build: (color) => ({
      type: 'graph',
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ source: 'a', target: 'b' }],
      nodeOverrides: { a: { fill: color } },
    }),
  },
  {
    name: 'layer child mark fill',
    path: '/layer/0/mark/fill',
    build: (color) => ({
      data: rows,
      layer: [
        {
          mark: { type: 'bar', fill: color },
          encoding: {
            x: { field: 'cat', type: 'nominal' },
            y: { field: 'val', type: 'quantitative' },
          },
        },
      ],
    }),
  },
];

const injected = 'red;position:fixed;inset:0';

const denylisted = [
  'url(x)',
  'URL (x)',
  'expression(x)',
  'image-set(x)',
  'red}',
  '\\75rl(x)',
  '<b>',
  '/* */red',
  '@import x',
];

const accepted = [
  'red',
  '#abc',
  '#aabbccdd',
  'rgb(1 2 3)',
  'rgba(1,2,3,.5)',
  'hsl(0 0% 50%)',
  'oklch(0.5 0.1 240)',
  'color-mix(in srgb, red, blue)',
  'transparent',
  'currentColor',
  'var(--x)',
];

function colorErrors(spec: unknown) {
  return validateSpec(spec).errors.filter((error) => error.code === 'INVALID_VALUE');
}

describe('color values in validateSpec', () => {
  it.each(fields)('$name is valid with a plain color', ({ build }) => {
    expect(validateSpec(build('#1b7fa3')).errors).toEqual([]);
  });

  it.each(fields)('$name rejects an injected declaration at its pointer', ({ build, path }) => {
    expect(colorErrors(build(injected))).toEqual([
      expect.objectContaining({ code: 'INVALID_VALUE', path }),
    ]);
  });

  it.each(denylisted)('rejects %s in mark.fill', (color) => {
    const fill = fields.find((field) => field.name === 'mark.fill')!;
    expect(colorErrors(fill.build(color))).toEqual([
      expect.objectContaining({ code: 'INVALID_VALUE', path: '/mark/fill' }),
    ]);
  });

  it.each(
    fields.flatMap((field) => accepted.map((color) => ({ ...field, color }))),
  )('$name accepts $color', ({ build, color }) => {
    expect(validateSpec(build(color)).errors).toEqual([]);
  });

  it('gives an actionable message and suggestion', () => {
    const fill = fields.find((field) => field.name === 'mark.fill')!;
    const [error] = colorErrors(fill.build('url(https://example.com/x)'));
    expect(error?.message).toMatch(/mark\.fill|fill/);
    expect(error?.suggestion).toMatch(/#1b7fa3/);
  });

  it.each([
    ['family', 'Inter}body{display:none'],
    ['mono', 'Mono;position:fixed'],
    ['family', 'url(https://example.com/f.woff)'],
  ])('rejects an injected theme.fonts.%s at its pointer', (key, value) => {
    expect(colorErrors({ ...barChart(), theme: { fonts: { [key]: value } } })).toEqual([
      expect.objectContaining({ code: 'INVALID_VALUE', path: `/theme/fonts/${key}` }),
    ]);
  });

  it('accepts a normal font stack', () => {
    const spec = {
      ...barChart(),
      theme: {
        fonts: { family: '"Inter", system-ui, sans-serif', mono: 'ui-monospace, monospace' },
      },
    };
    expect(validateSpec(spec).errors).toEqual([]);
  });

  it('never checks strings inside data rows', () => {
    const spec = {
      ...barChart(),
      data: [
        { cat: 'url(x)', val: 1 },
        { cat: 'red;position:fixed', val: 2 },
      ],
    };
    expect(validateSpec(spec).errors).toEqual([]);
  });

  it('reports one error per bad color, each at its own pointer', () => {
    const spec = {
      ...barChart(),
      mark: { type: 'bar', fill: 'url(a)', stroke: 'url(b)' },
    };
    expect(
      colorErrors(spec)
        .map((error) => error.path)
        .sort(),
    ).toEqual(['/mark/fill', '/mark/stroke']);
  });
});
