/**
 * Paint normalization through the internal entry renderers use: which
 * expressions resolve, what they resolve against, and what the copy keeps.
 */
import { describe, expect, it } from 'vitest';
import { validateSpec } from '../../index';
import { normalizePaint } from '../../internal';

const rows = [
  { cat: 'A', val: 1, tint: 'var(--oc-text)' },
  { cat: 'B', val: 2, tint: 'currentColor' },
];

const bars = (extra: Record<string, unknown> = {}) => ({
  mark: { type: 'bar' },
  data: rows,
  encoding: {
    x: { field: 'cat', type: 'nominal' },
    y: { field: 'val', type: 'quantitative' },
  },
  ...extra,
});

const colorValue = (value: string) =>
  bars({
    encoding: {
      x: { field: 'cat', type: 'nominal' },
      y: { field: 'val', type: 'quantitative' },
      color: { value },
    },
  });

describe('registered roles', () => {
  it('resolves a mark role from the built-in defaults for each mode', () => {
    const spec = { ...bars(), labels: { color: 'var(--oc-text)' } };
    expect(normalizePaint(spec).spec.labels.color).toBe('#09090b');
    expect(normalizePaint(spec, { darkMode: true }).spec.labels.color).toBe('#f7f8f8');
  });

  it('reads the host snapshot when no theme is authored', () => {
    const spec = { ...bars(), labels: { color: 'var(--oc-text)' } };
    const result = normalizePaint(spec, { hostTheme: { '--oc-text': '#102030' } });
    expect(result).toEqual({
      spec: { ...spec, labels: { color: '#102030' } },
      theme: undefined,
      unresolved: [],
    });
  });

  it('reads the final theme for marks, with the option theme above the spec theme', () => {
    const spec = {
      ...colorValue('color-mix(in srgb, var(--oc-text) 40%, var(--oc-series-2))'),
      theme: { colors: { text: '#111111', categorical: ['#aa0000', '#00aa00'] } },
    };
    const result = normalizePaint(spec, { theme: { colors: { text: '#222222' } } });
    expect(result.spec.encoding.color.value).toBe('color-mix(in srgb, #222222 40%, #00aa00)');
  });
});

describe('role precedence across sources and modes', () => {
  const hostTheme = { '--oc-text': '#102030' };
  const specTheme = { colors: { text: { light: '#1a1a1a', dark: '#e0e0e0' } } };
  const optionTheme = { colors: { text: '#333333' } };

  // Each source sits above the one before it: built-ins, host snapshot, spec theme, option theme.
  it.each([
    ['built-ins', {}, {}, '#09090b', '#f7f8f8'],
    ['the host over built-ins', {}, { hostTheme }, '#102030', '#102030'],
    ['the spec pair half over the host', { theme: specTheme }, { hostTheme }, '#1a1a1a', '#e0e0e0'],
    [
      'the option theme over the spec theme',
      { theme: specTheme },
      { hostTheme, theme: optionTheme },
      '#333333',
      '#333333',
    ],
    [
      'an option leaf mixing the spec half below it',
      { theme: specTheme },
      { hostTheme, theme: { colors: { text: 'color-mix(in srgb, var(--oc-text) 50%, white)' } } },
      'color-mix(in srgb, #1a1a1a 50%, white)',
      'color-mix(in srgb, #e0e0e0 50%, white)',
    ],
  ] as const)('resolves a mark role from %s in each mode', (_, extra, options, light, dark) => {
    const spec = { ...bars(), labels: { color: 'var(--oc-text)' }, ...extra };
    const before = structuredClone({ spec, options });
    const resolved = [false, true].map(
      (darkMode) => normalizePaint(spec, { ...options, darkMode }).spec.labels.color,
    );
    expect(resolved).toEqual([light, dark]);
    // Neither the spec nor any option source is written to.
    expect({ spec, options }).toEqual(before);
  });
});

describe('theme self references', () => {
  it('reads the next lower source for a spec theme leaf naming its own role', () => {
    const spec = {
      ...bars(),
      theme: { colors: { text: 'color-mix(in srgb, var(--oc-text) 50%, red)' } },
      labels: { color: 'var(--oc-text)' },
    };
    const result = normalizePaint(spec, { hostTheme: { '--oc-text': '#102030' } });
    expect(result.spec.theme.colors.text).toBe('color-mix(in srgb, #102030 50%, red)');
    expect(result.spec.labels.color).toBe('color-mix(in srgb, #102030 50%, red)');
    expect(result.unresolved).toEqual([]);
  });

  it('reads the spec theme for an option theme leaf naming its own role', () => {
    const spec = { ...bars(), theme: { colors: { text: '#111111' } } };
    const theme = {
      colors: { text: 'color-mix(in srgb, var(--oc-text), white)', gridline: 'var(--oc-text)' },
    };
    const result = normalizePaint(spec, { theme });
    expect(result.theme).toEqual({
      colors: {
        text: 'color-mix(in srgb, #111111, white)',
        gridline: 'color-mix(in srgb, #111111, white)',
      },
    });
    expect(result.spec).toBe(spec);
  });

  it('follows a palette shorthand slot and the active half of a pair', () => {
    const spec = {
      ...bars(),
      theme: {
        colors: {
          categorical: [{ light: 'var(--oc-series-1)', dark: 'var(--oc-series-1)' }, '#00aa00'],
        },
      },
    };
    const result = normalizePaint(spec, { hostTheme: { '--oc-series-1': '#3355ff' } });
    expect(result.spec.theme.colors.categorical[0]).toEqual({
      light: '#3355ff',
      dark: 'var(--oc-series-1)',
    });
  });

  it('reads a role the authored theme derives, such as fills that follow an authored palette', () => {
    const spec = {
      ...bars(),
      theme: { colors: { categorical: ['#aa0000', '#00aa00'], text: 'var(--oc-series-1-fill)' } },
    };
    expect(normalizePaint(spec).spec.theme.colors.text).toBe('#aa0000');
  });

  it('reports every leaf of a cycle at its authored path and keeps the text', () => {
    const spec = {
      ...bars(),
      theme: { colors: { text: 'var(--oc-gridline)', gridline: 'var(--oc-text)' } },
    };
    const result = normalizePaint(spec);
    expect(result.spec).toBe(spec);
    expect(result.unresolved).toEqual([
      { path: '/theme/colors/text', expression: 'var(--oc-gridline)' },
      { path: '/theme/colors/gridline', expression: 'var(--oc-text)' },
    ]);
  });
});

describe('references the scope cannot resolve', () => {
  it('uses a simple fallback, including a role inside it', () => {
    const spec = colorValue('var(--brand, var(--oc-positive))');
    expect(normalizePaint(spec).spec.encoding.color.value).toBe('#15803d');
  });

  it('reports external variables without a fallback and currentColor', () => {
    const spec = {
      ...colorValue('var(--brand)'),
      annotations: [{ type: 'text', x: 'A', y: 1, text: 'Peak', fill: 'currentColor' }],
    };
    const result = normalizePaint(spec);
    expect(result.spec).toBe(spec);
    expect(result.unresolved).toEqual([
      { path: '/annotations/0/fill', expression: 'currentColor' },
      { path: '/encoding/color/value', expression: 'var(--brand)' },
    ]);
  });

  it('hands a page resolver the expression with roles substituted, then uses its paint', () => {
    const calls: [string, Record<string, string>][] = [];
    const spec = colorValue('color-mix(in srgb, var(--brand) 40%, var(--oc-text))');
    const result = normalizePaint(spec, {
      resolveExpression: (expression, roles) => {
        calls.push([expression, { ...roles }]);
        return '#abcdef';
      },
    });
    expect(result.spec.encoding.color.value).toBe('#abcdef');
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe('color-mix(in srgb, var(--brand) 40%, #09090b)');
    expect(calls[0][1]['--oc-text']).toBe('#09090b');
  });

  it('falls back when the page resolver declines or returns something unusable', () => {
    for (const answer of [undefined, 'var(--brand)', 'red; background: url(x)', '']) {
      const spec = colorValue('var(--brand, #224466)');
      const result = normalizePaint(spec, { resolveExpression: () => answer });
      expect(result.spec.encoding.color.value).toBe('#224466');
    }
  });

  it('never asks the page resolver about a role it can resolve itself', () => {
    const spec = colorValue('var(--oc-text)');
    const result = normalizePaint(spec, {
      resolveExpression: () => {
        throw new Error('resolver called');
      },
    });
    expect(result.spec.encoding.color.value).toBe('#09090b');
  });
});

describe('the normalized copy', () => {
  it('resolves gradient stops, conditions and explicit ranges in place', () => {
    const stops = [
      { offset: 0, color: 'var(--oc-positive)', opacity: 0.2 },
      { offset: 1, color: '#000000', opacity: 1 },
    ];
    const spec = bars({
      mark: { type: 'area', fill: { gradient: 'linear', x1: 0, y1: 1, x2: 0, y2: 0, stops } },
      encoding: {
        x: { field: 'cat', type: 'nominal' },
        y: { field: 'val', type: 'quantitative' },
        color: {
          field: 'cat',
          type: 'nominal',
          condition: [{ test: 'datum.val > 1', value: 'var(--oc-negative)' }],
          scale: { range: ['var(--oc-text)', 'oklch(70% 0.1 200)'] },
        },
      },
    });
    const result = normalizePaint(spec).spec;
    expect(result.mark.fill).toEqual({
      gradient: 'linear',
      x1: 0,
      y1: 1,
      x2: 0,
      y2: 0,
      stops: [
        { offset: 0, color: '#15803d', opacity: 0.2 },
        { offset: 1, color: '#000000', opacity: 1 },
      ],
    });
    expect(result.encoding.color.condition).toEqual([{ test: 'datum.val > 1', value: '#dc2626' }]);
    expect(result.encoding.color.scale.range).toEqual(['#09090b', 'oklch(70% 0.1 200)']);
  });

  it('never modifies the input and shares every branch it did not edit, data included', () => {
    const spec = { ...colorValue('var(--oc-text)'), chrome: { title: { text: 'T' } } };
    const before = structuredClone(spec);
    const result = normalizePaint(spec).spec;
    expect(spec).toEqual(before);
    expect(result).not.toBe(spec);
    expect(result.data).toBe(spec.data);
    expect(result.data[0].tint).toBe('var(--oc-text)');
    expect(result.chrome).toBe(spec.chrome);
    expect(result.encoding.x).toBe(spec.encoding.x);
  });

  it('returns its inputs when nothing references a variable', () => {
    const spec = colorValue('color-mix(in srgb, red 50%, oklch(60% 0.1 250))');
    const theme = { colors: { text: 'rebeccapurple' } };
    const result = normalizePaint(spec, { theme });
    expect(result.spec).toBe(spec);
    expect(result.theme).toBe(theme);
  });

  it('resolves layer children against the scope their first leaf themes', () => {
    const spec = {
      layer: [
        { ...bars(), theme: { colors: { text: '#445566' } } },
        { ...colorValue('var(--oc-text)'), mark: { type: 'rule' } },
      ],
    };
    const result = normalizePaint(spec).spec;
    expect(result.layer[1].encoding.color.value).toBe('#445566');
    expect(result.layer[0]).toBe(spec.layer[0]);
  });

  it('keeps an option theme leaf the theme check rejects, for the compiler to report', () => {
    const theme = { colors: { text: 'var(--oc-positive)', gridline: 42 } } as never;
    const result = normalizePaint(bars(), { theme });
    expect(result.theme).toEqual({ colors: { text: '#15803d', gridline: 42 } });
  });

  it('leaves a spec theme leaf its theme check rejects for validation to report', () => {
    const tooLong = `var(--oc-positive, ${'red '.repeat(130)})`;
    const spec = { ...bars(), theme: { colors: { text: tooLong } } };
    expect(normalizePaint(spec)).toEqual({ spec, theme: undefined, unresolved: [] });
  });

  it('leaves unsafe text for validation and does not report it', () => {
    const spec = colorValue('var(--oc-text); background: url(x)');
    expect(normalizePaint(spec)).toEqual({ spec, theme: undefined, unresolved: [] });
  });
});

describe('specs that contain themselves', () => {
  const issues = (spec: unknown) =>
    validateSpec(spec).errors.map(({ path, message }) => ({ path, message }));

  const cases: [string, () => Record<string, unknown>, { path: string; message: string }][] = [
    [
      'a layer listing its parent',
      () => {
        const spec: Record<string, unknown> = { layer: [colorValue('var(--oc-text)')] };
        (spec.layer as unknown[]).push(spec);
        return spec;
      },
      { path: '/layer/1', message: 'Circular reference at /layer/1' },
    ],
    [
      'a mark style holding itself',
      () => {
        const mark: Record<string, unknown> = { type: 'bar' };
        mark.self = mark;
        return { ...colorValue('var(--oc-text)'), mark };
      },
      { path: '/mark/self', message: 'Unknown field "self" at /mark' },
    ],
    [
      'a spec palette holding itself',
      () => {
        const palette: unknown[] = ['var(--oc-text)'];
        palette.push(palette);
        return { ...colorValue('var(--oc-series-1)'), theme: { colors: { categorical: palette } } };
      },
      {
        path: '/theme/colors/categorical/1',
        message: 'Expected string or object at /theme/colors/categorical/1, got an array',
      },
    ],
    [
      'a color scale range holding itself',
      () => {
        const range: unknown[] = ['var(--oc-text)'];
        range.push(range);
        const spec = colorValue('red');
        const color = { field: 'cat', type: 'nominal', scale: { range } };
        return { ...spec, encoding: { ...spec.encoding, color } };
      },
      {
        path: '/encoding/color/scale/range/1',
        message: 'Expected a color string in the color scale range.',
      },
    ],
  ];

  it.each(cases)('leaves %s as authored for validation to reject at its path', (_, make, issue) => {
    const spec = make();
    const result = normalizePaint(spec, { theme: { colors: { gridline: 'var(--oc-text)' } } });
    expect(result.spec).toBe(spec);
    expect(result.unresolved).toEqual([]);
    expect(issues(spec)).toContainEqual(issue);
  });

  it('stops before reading the scope theme through a first layer that is its own parent', () => {
    // Only the option theme holds an expression, so the scope's theme path is what would recurse.
    const spec: Record<string, unknown> = { layer: [] };
    (spec.layer as unknown[]).push(spec);
    const theme = { colors: { gridline: 'var(--oc-text)' } };
    expect(normalizePaint(spec, { theme })).toEqual({ spec, theme, unresolved: [] });
    expect(issues(spec)).toEqual([{ path: '/layer/0', message: 'Circular reference at /layer/0' }]);
  });

  it('still resolves a style shared by two layers, which is repeated but not circular', () => {
    const style = { type: 'rule', stroke: 'var(--oc-text)' };
    const spec = {
      layer: [
        { ...bars(), mark: style },
        { ...bars(), mark: style },
      ],
    };
    const result = normalizePaint(spec, { hostTheme: { '--oc-text': '#102030' } }).spec;
    expect(result.layer.map((child) => child.mark.stroke)).toEqual(['#102030', '#102030']);
    expect(style.stroke).toBe('var(--oc-text)');
  });
});
