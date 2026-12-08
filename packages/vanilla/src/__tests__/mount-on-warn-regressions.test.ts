/**
 * createChart `onWarn` on the compiles the main suite does not drive: a resize
 * re-compile (the path a font reload also takes) and a playback time spec.
 */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../mount';

const SCHEMA_WARNING = /"\$schema" is accepted for Vega-Lite compatibility but ignored/;

const data = [
  { x: 'A', y: 1 },
  { x: 'B', y: 2 },
];

function chartWithSchema(): ChartSpec {
  return {
    $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
    mark: 'bar',
    data,
    encoding: { x: { field: 'x', type: 'nominal' }, y: { field: 'y', type: 'quantitative' } },
    animation: false,
  } as ChartSpec;
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('createChart onWarn on recompiles', () => {
  it('sends warnings from a resize recompile to onWarn and not to the console', () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const warnings: string[] = [];
    const chart = createChart(createContainer(), chartWithSchema(), {
      autoResize: false,
      onWarn: (message) => warnings.push(message),
    });
    warnings.length = 0;
    chart.resize();
    expect(warnings.some((message) => SCHEMA_WARNING.test(message))).toBe(true);
    expect(consoleWarn).not.toHaveBeenCalled();
    chart.destroy();
  });

  it('sends warnings from a playback time spec compile to onWarn', () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const warnings: string[] = [];
    const spec = {
      ...chartWithSchema(),
      data: [
        { x: 'A', y: 1, t: 1 },
        { x: 'A', y: 2, t: 2 },
        { x: 'B', y: 1, t: 1 },
        { x: 'B', y: 3, t: 2 },
      ],
      time: { field: 't' },
    } as unknown as ChartSpec;
    const chart = createChart(createContainer(), spec, {
      autoResize: false,
      onWarn: (message) => warnings.push(message),
    });
    expect(warnings.some((message) => SCHEMA_WARNING.test(message))).toBe(true);
    expect(consoleWarn.mock.calls.some(([m]) => SCHEMA_WARNING.test(String(m)))).toBe(false);
    chart.destroy();
  });
});
