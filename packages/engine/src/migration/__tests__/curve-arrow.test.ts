import type { ChartSpec, LayerSpec, TextAnnotation } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../../compile';
import { migrateSpecV8 } from '../v8';

// v8 drew every curve connector with an arrowhead; v9 draws one only when `arrow: true`.
const REASON = 'Preserve the v8 curve arrow.';
const size = { width: 800, height: 600 };
const data = [
  { x: 0, y: 0 },
  { x: 10, y: 10 },
];
const encoding = {
  x: { field: 'x', type: 'quantitative' },
  y: { field: 'y', type: 'quantitative' },
} as const;
const rule = { type: 'refline', y: 2, label: 'Target' } as const;
// Connectors are typed loosely so the v8 shorthand and v9 objects share one builder.
const callout = (connector: unknown): TextAnnotation => ({
  type: 'text',
  x: 5,
  y: 5,
  text: 'Peak',
  // Authored wrapping isolates the arrow and point marker defaults.
  maxWidth: 240,
  offset: { dx: -60, dy: -80 },
  connector: connector as TextAnnotation['connector'],
});
// The rule comes first so a repair reported against the wrong annotation index fails.
const chart = (connector: unknown) =>
  ({ mark: 'point', data, encoding, annotations: [rule, callout(connector)] }) as ChartSpec;

/** The repairs migration reports for connectors, in order. */
function connectorRepairs(input: unknown, styling?: 'v9') {
  return migrateSpecV8(input, { styling }).repairs.filter(({ path }) =>
    path.includes('/connector'),
  );
}

/** The arrow flag of the compiled text callout, as the renderer receives it. */
function drawnArrow(spec: ChartSpec) {
  const text = compileChart(spec, size).annotations.find((a) => a.type === 'text');
  return text?.label?.connector?.arrow;
}

describe('migrateSpecV8 curve connector arrows', () => {
  it('materializes the omitted arrow on an object-form curve and keeps its bend', () => {
    const source = chart({ type: 'curve', bend: 0.4 });
    const before = structuredClone(source);
    expect(drawnArrow(source)).toBe(false);

    const { spec, repairs } = migrateSpecV8(source);
    expect(spec.annotations?.[1]).toEqual(callout({ type: 'curve', bend: 0.4, arrow: true }));
    expect(repairs.filter(({ path }) => path.includes('/connector'))).toEqual([
      { path: '/annotations/1/connector/arrow', from: undefined, to: true, reason: REASON },
    ]);
    expect(drawnArrow(spec)).toBe(true);
    expect(source).toEqual(before);
    expect(connectorRepairs(spec)).toEqual([]);
  });

  it('keeps an authored arrow: false on an object-form curve', () => {
    const source = chart({ type: 'curve', arrow: false });
    const { spec } = migrateSpecV8(source);
    expect(spec.annotations?.[1]).toEqual({
      ...callout({ type: 'curve', arrow: false }),
      dot: true,
    });
    expect(connectorRepairs(source)).toEqual([]);
    expect(drawnArrow(spec)).toBe(false);
  });

  it('expands the string curve shorthand to an arrowed object at the connector path', () => {
    const source = chart('curve');
    const { spec } = migrateSpecV8(source);
    expect(spec.annotations?.[1]).toEqual(callout({ type: 'curve', arrow: true }));
    expect(connectorRepairs(source)).toEqual([
      {
        path: '/annotations/1/connector',
        from: 'curve',
        to: { type: 'curve', arrow: true },
        reason: REASON,
      },
    ]);
    expect(drawnArrow(spec)).toBe(true);
    expect(source.annotations?.[1]).toEqual(callout('curve'));
  });

  it('reports a layer leaf callout at its nested pointer and draws its arrow', () => {
    // A layer draws the annotations of its first leaf.
    const source: LayerSpec = {
      layer: [chart({ type: 'curve' }), { mark: 'point', data, encoding } as ChartSpec],
    };
    const before = structuredClone(source);
    const { spec } = migrateSpecV8(source);
    expect(connectorRepairs(source)).toEqual([
      { path: '/layer/0/annotations/1/connector/arrow', from: undefined, to: true, reason: REASON },
    ]);
    const text = compileLayer(spec, size).annotations.find((a) => a.type === 'text');
    expect(text?.label?.connector?.arrow).toBe(true);
    expect(source).toEqual(before);
  });

  it.each([
    ['a straight object connector', { type: 'straight' }, undefined],
    ['a curve under v9 styling', { type: 'curve' }, 'v9' as const],
    ['the curve shorthand under v9 styling', 'curve', 'v9' as const],
  ])('leaves %s without an arrow', (_name, connector, styling) => {
    const source = chart(connector);
    const { spec } = migrateSpecV8(source, { styling });
    expect(spec.annotations?.[1]).toEqual({
      ...callout(connector),
      ...(styling ? {} : { dot: true }),
    });
    expect(connectorRepairs(source, styling)).toEqual([]);
    expect(drawnArrow(spec)).toBe(false);
  });
});
