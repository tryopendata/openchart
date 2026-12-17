/**
 * Live paint through readPaint where the page cannot answer: happy-dom
 * computes no color-mix(), so every probe declines and the standalone rules
 * apply (registered roles, then var() fallbacks, else an unresolved path).
 * What a real page resolves (publisher variables, currentColor, modern
 * colors, hostile descendant rules, the probe bounds and refresh on an
 * external-only change) is covered in e2e/invariants/paint.spec.ts.
 */
import { validateSpec } from '@opendata-ai/openchart-engine';
import { afterEach, describe, expect, it } from 'vitest';
import { createChart } from '../../mount';
import type { HostSample } from '../contract';
import { readPaint } from '../paint';

const hosts: HTMLElement[] = [];
afterEach(() => {
  for (const host of hosts.splice(0)) host.remove();
});

function attachedHost(): HTMLElement {
  const host = document.createElement('div');
  host.style.width = '480px';
  document.body.append(host);
  hosts.push(host);
  return host;
}

const sample = (hostTheme: HostSample['hostTheme'] = {}, darkMode = false): HostSample => ({
  hostTheme,
  darkMode,
  issues: [],
});

const rows = [
  { cat: 'A', val: 1 },
  { cat: 'B', val: 2 },
];

function bars(paint: { color?: string; label?: string; annotation?: string }) {
  return {
    mark: { type: 'bar' },
    data: rows,
    encoding: {
      x: { field: 'cat', type: 'nominal' },
      y: { field: 'val', type: 'quantitative' },
      ...(paint.color ? { color: { value: paint.color } } : {}),
    },
    ...(paint.label ? { labels: { color: paint.label } } : {}),
    ...(paint.annotation
      ? { annotations: [{ type: 'text', x: 'A', y: 1, text: 'Peak', fill: paint.annotation }] }
      : {}),
  };
}

describe('paint the page cannot resolve', () => {
  it('reads roles from the sample, then var() fallbacks, and reports what needs a page', () => {
    const spec = bars({
      color: 'var(--brand, #224466)',
      label: 'var(--oc-text)',
      annotation: 'currentColor',
    });
    const authored = structuredClone(spec);
    const paint = readPaint(attachedHost(), spec, undefined, sample({ '--oc-text': '#102030' }));
    expect(paint.spec).toEqual({
      ...authored,
      encoding: { ...authored.encoding, color: { value: '#224466' } },
      labels: { color: '#102030' },
    });
    expect(paint.unresolved).toEqual([{ path: '/annotations/0/fill', expression: 'currentColor' }]);
    expect(spec).toEqual(authored);
  });

  it('resolves only the active half of a dark pair in the option theme', () => {
    const theme = {
      colors: { text: { light: 'var(--ink, #111111)', dark: 'var(--ink, #eeeeee)' } },
    };
    const spec = bars({ label: 'var(--oc-text)' });
    expect(readPaint(attachedHost(), spec, theme, sample({}, true)).theme).toEqual({
      colors: { text: { light: 'var(--ink, #111111)', dark: '#eeeeee' } },
    });
    expect(readPaint(attachedHost(), spec, theme, sample()).spec.labels.color).toBe('#111111');
  });
});

describe('paintKey', () => {
  it('stays equal for a re-sample and changes with what the scope left unresolved', () => {
    const host = attachedHost();
    const spec = bars({ color: 'var(--brand)' });
    const first = readPaint(host, spec, undefined, sample());
    expect(readPaint(host, spec, undefined, sample()).paintKey).toBe(first.paintKey);
    const resolved = readPaint(host, bars({ color: 'var(--brand, red)' }), undefined, sample());
    expect(resolved.paintKey).not.toBe(first.paintKey);
  });

  it('never reads data rows, which may hold values JSON cannot serialize', () => {
    const row: Record<string, unknown> = { cat: 'A', val: 1n, tint: 'var(--brand)' };
    row.self = row;
    const spec = { ...bars({ color: 'var(--brand)' }), data: [row] };
    const paint = readPaint(attachedHost(), spec, undefined, sample());
    expect(paint.spec.data).toBe(spec.data);
    expect(paint.unresolved).toEqual([
      { path: '/encoding/color/value', expression: 'var(--brand)' },
    ]);
  });
});

describe('rejected paint', () => {
  it('keeps unsafe text as authored so validation reports it at its path', () => {
    const spec = bars({
      color: 'var(--brand); background: url(x)',
      annotation: 'var(--brand, red) </style><script>',
    });
    const paint = readPaint(attachedHost(), spec, undefined, sample());
    expect(paint.spec).toBe(spec);
    expect(paint.unresolved).toEqual([]);
    expect(validateSpec(paint.spec).errors.map((error) => error.path)).toEqual(
      expect.arrayContaining(['/encoding/color/value', '/annotations/0/fill']),
    );
  });

  const cyclic: [string, () => Record<string, unknown>, string][] = [
    [
      'a palette',
      () => {
        const palette: unknown[] = ['var(--oc-text)'];
        palette.push(palette);
        return {
          ...bars({ color: 'var(--oc-text)' }),
          theme: { colors: { categorical: palette } },
        };
      },
      'Expected string or object at /theme/colors/categorical/1, got an array',
    ],
    [
      'a color scale range',
      () => {
        const range: unknown[] = ['var(--oc-text)'];
        range.push(range);
        const spec = bars({ label: 'var(--oc-text)' });
        return {
          ...spec,
          encoding: {
            ...spec.encoding,
            color: { field: 'cat', type: 'nominal', scale: { range } },
          },
        };
      },
      '/encoding/color/scale/range/1: Expected a color string in the color scale range.',
    ],
  ];

  it.each(cyclic)('lets a chart with %s holding itself fail validation', (_, make, message) => {
    expect(() => createChart(attachedHost(), make() as never, { autoResize: false })).toThrow(
      expect.objectContaining({ code: 'INVALID_SPEC', message: expect.stringContaining(message) }),
    );
  });
});
