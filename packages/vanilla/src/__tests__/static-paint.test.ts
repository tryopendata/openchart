/**
 * Authored paint expressions in standalone SVG: roles resolve against the
 * render's theme, CSS-native colors stay as written, and a reference only a
 * page could resolve stops the render with its path.
 */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { ExportRequestError } from '../export-request-error';
import { createChart } from '../mount';
import { renderStaticSVG, type StaticSpec } from '../static';

const rows = [
  { cat: 'A', val: 1 },
  { cat: 'B', val: 2 },
];

const bars = (extra: Record<string, unknown> = {}, color?: string) =>
  ({
    mark: { type: 'bar' },
    data: rows,
    encoding: {
      x: { field: 'cat', type: 'nominal' },
      y: { field: 'val', type: 'quantitative' },
      ...(color === undefined ? {} : { color: { value: color } }),
    },
    ...extra,
  }) as unknown as StaticSpec;

/** The fill of every value label, in document order. */
function labelFills(svg: string): string[] {
  return [...svg.matchAll(/<text class="oc-mark-label"[^>]*style="fill: ([^;]+);/g)].map(
    (match) => match[1],
  );
}

describe('renderStaticSVG paint expressions', () => {
  it('paints a role reference with the role for the requested mode', () => {
    const spec = bars({ labels: { color: 'var(--oc-positive)' } });
    expect(labelFills(renderStaticSVG(spec, { idPrefix: 'l' }))).toEqual(['#15803d', '#15803d']);
    expect(labelFills(renderStaticSVG(spec, { idPrefix: 'd', darkMode: 'force' }))).toEqual([
      '#4ade80',
      '#4ade80',
    ]);
  });

  it('resolves an option theme self reference over the host snapshot', () => {
    const spec = bars({ chrome: { title: 'Rates' }, labels: { color: 'var(--oc-text)' } });
    const svg = renderStaticSVG(spec, {
      idPrefix: 'h',
      hostTheme: { '--oc-text': '#102030' },
      theme: { colors: { text: 'color-mix(in srgb, var(--oc-text) 50%, red)' } },
    });
    expect(labelFills(svg)).toEqual([
      'color-mix(in srgb, #102030 50%, red)',
      'color-mix(in srgb, #102030 50%, red)',
    ]);
    expect(svg.match(/<text [^>]*class="oc-title"[^>]* fill="([^"]+)"/)?.[1]).toBe(
      'color-mix(in srgb, #102030 50%, red)',
    );
    expect(svg).not.toContain('var(--oc-text)');
  });

  it('uses a var() fallback and keeps CSS-native colors as written', () => {
    const svg = renderStaticSVG(
      bars({ labels: { color: 'var(--brand, #224466)' } }, 'oklch(62% 0.19 30)'),
      { idPrefix: 'n' },
    );
    expect(labelFills(svg)).toEqual(['#224466', '#224466']);
    expect(svg.match(/fill="oklch\(62% 0\.19 30\)"/g)).toHaveLength(2);
  });

  it('refuses a variable with no fallback and currentColor, naming each path', () => {
    const spec = bars(
      { annotations: [{ type: 'text', x: 'A', y: 1, text: 'Peak', fill: 'currentColor' }] },
      'var(--brand)',
    );
    let refusal: unknown;
    try {
      renderStaticSVG(spec, { idPrefix: 'u' });
    } catch (error) {
      refusal = error;
    }
    expect(refusal).toBeInstanceOf(ExportRequestError);
    const { name, code, unresolved, message } = refusal as ExportRequestError;
    expect({ name, code, unresolved, message }).toEqual({
      name: 'ExportRequestError',
      code: 'UNRESOLVED_PAINT',
      unresolved: [
        { path: '/annotations/0/fill', expression: 'currentColor' },
        { path: '/encoding/color/value', expression: 'var(--brand)' },
      ],
      message:
        'Static rendering cannot resolve /annotations/0/fill ("currentColor"), /encoding/color/value ("var(--brand)"): ' +
        'a standalone file has no page CSS. Use a concrete color, a fallback such as var(--brand, #1b7fa3), ' +
        'or a theme role such as var(--oc-text).',
    });
  });

  it('refuses an unresolved option theme leaf at its option path', () => {
    expect(() =>
      renderStaticSVG(bars(), { idPrefix: 'o', theme: { colors: { gridline: 'var(--rule)' } } }),
    ).toThrow(/cannot resolve \/options\/theme\/colors\/gridline \("var\(--rule\)"\)/);
  });

  it('refuses unresolved paint in a table before drawing it', () => {
    const table = {
      type: 'table',
      data: rows,
      columns: [{ key: 'val', bar: { color: 'var(--brand)' } }],
    } as unknown as StaticSpec;
    expect(() => renderStaticSVG(table, { idPrefix: 't' })).toThrow(
      /cannot resolve \/columns\/0\/bar\/color/,
    );
  });

  it('reports the authored spec errors before unresolved paint', () => {
    const spec = bars(
      {
        annotations: [{ type: 'text', x: 'A', y: 1, text: 'Peak', fill: 'url(https://x.test/a)' }],
      },
      'var(--brand)',
    );
    let message = '';
    try {
      renderStaticSVG(spec, { idPrefix: 'v' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/^Invalid spec/);
    expect(message).toContain('/annotations/0/fill');
    expect(message).not.toContain('cannot resolve');
  });

  it('leaves the authored spec and options untouched and renders deterministically', () => {
    const spec = bars({ labels: { color: 'var(--oc-text)' } });
    const options = { theme: { colors: { gridline: 'var(--oc-text)' } } };
    const before = structuredClone({ spec, options });
    const first = renderStaticSVG(spec, options);
    expect({ spec, options }).toEqual(before);
    expect(renderStaticSVG(spec, options)).toBe(first);
  });
});

describe('bar fill alpha', () => {
  const category = { field: 'cat', type: 'nominal' } as const;
  const value = { field: 'val', type: 'quantitative' } as const;
  const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');

  function paint(root: ParentNode) {
    return Array.from(root.querySelectorAll('.oc-mark-rect > :is(path, rect)'), (shape) => [
      shape.getAttribute('fill'),
      shape.getAttribute('fill-opacity'),
      shape.getAttribute('opacity'),
      shape.parentElement?.getAttribute('opacity'),
    ]);
  }

  it.each([
    ['horizontal', { x: value, y: category }],
    ['vertical', { x: category, y: value }],
  ] as const)('composes %s bar alpha once in live, exported and static SVG', (_, axes) => {
    const spec: ChartSpec = {
      mark: { type: 'bar', opacity: 0.5, fillOpacity: 0.4 },
      animation: false,
      data: rows,
      encoding: {
        ...axes,
        color: { ...category, highlight: 'A', scale: { range: ['rgba(12,34,56,0.5)', '#333333'] } },
      },
      theme: { colors: { muted: '#ababab' } },
    };
    const container = createContainer();
    const chart = createChart(container, spec);
    const expected = [
      ['rgba(12,34,56,0.5)', '0.2', null, null],
      ['#ababab', '0.2', null, null],
    ];
    try {
      expect(paint(container)).toEqual(expected);
      expect(paint(parse(chart.export('svg')))).toEqual(expected);
      expect(paint(parse(renderStaticSVG(spec, { idPrefix: 'bars' })))).toEqual(expected);
    } finally {
      chart.destroy();
      container.remove();
    }
  });

  it.each([
    [{ opacity: 0 }, '0'],
    [{ fillOpacity: 0.25 }, '0.25'],
  ] as const)('respects a single authored alpha %j on square bars', (alpha, expected) => {
    const svg = renderStaticSVG(
      bars({ mark: { type: 'bar', cornerRadius: 0, fill: '#123456', ...alpha } }),
    );
    expect(paint(parse(svg))).toEqual([
      ['#123456', expected, null, null],
      ['#123456', expected, null, null],
    ]);
  });
});
