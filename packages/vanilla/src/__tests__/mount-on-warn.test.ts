/**
 * createChart's `onWarn` option: compile warnings go to the caller's sink on
 * every compile the mount runs (mount, update, resize), for chart and layer
 * specs, and the console stays quiet. Without the option the console still warns.
 */
import type { ChartSpec, LayerSpec } from '@opendata-ai/openchart-core';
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

function layerWithSchema(): LayerSpec {
  return {
    $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
    data,
    layer: [
      {
        mark: 'bar',
        encoding: { x: { field: 'x', type: 'nominal' }, y: { field: 'y', type: 'quantitative' } },
      },
    ],
    animation: false,
  } as LayerSpec;
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('createChart onWarn', () => {
  it('sends a chart spec warning to onWarn and not to the console', () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const warnings: string[] = [];
    const chart = createChart(createContainer(), chartWithSchema(), {
      autoResize: false,
      onWarn: (message) => warnings.push(message),
    });
    expect(warnings.some((message) => SCHEMA_WARNING.test(message))).toBe(true);
    expect(consoleWarn).not.toHaveBeenCalled();
    chart.destroy();
  });

  it('sends a layer spec warning to onWarn', () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const warnings: string[] = [];
    const chart = createChart(createContainer(), layerWithSchema(), {
      autoResize: false,
      onWarn: (message) => warnings.push(message),
    });
    expect(warnings.some((message) => SCHEMA_WARNING.test(message))).toBe(true);
    expect(consoleWarn).not.toHaveBeenCalled();
    chart.destroy();
  });

  it('routes warnings from update() through the same onWarn', () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const warnings: string[] = [];
    const { $schema: _schema, ...plain } = chartWithSchema() as ChartSpec & { $schema?: string };
    const chart = createChart(createContainer(), plain as ChartSpec, {
      autoResize: false,
      onWarn: (message) => warnings.push(message),
    });
    expect(warnings).toEqual([]);
    chart.update(chartWithSchema());
    expect(warnings.some((message) => SCHEMA_WARNING.test(message))).toBe(true);
    expect(consoleWarn).not.toHaveBeenCalled();
    chart.destroy();
  });

  it('reports a deduplicated warning to every new sink, so a fresh sink per mount sees it again', () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const spec = {
      ...chartWithSchema(),
      $schema: undefined,
      labels: { highlightedOnly: true },
    } as unknown as ChartSpec;
    const HIGHLIGHT_WARNING = /highlightedOnly has no effect/;
    for (let mount = 0; mount < 2; mount += 1) {
      const warnings: string[] = [];
      const chart = createChart(createContainer(), spec, {
        autoResize: false,
        onWarn: (message) => warnings.push(message),
      });
      expect(
        warnings.some((message) => HIGHLIGHT_WARNING.test(message)),
        `mount ${mount}`,
      ).toBe(true);
      chart.destroy();
    }
    expect(consoleWarn).not.toHaveBeenCalled();
  });

  it('still warns on the console without onWarn', () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const chart = createChart(createContainer(), chartWithSchema(), { autoResize: false });
    expect(consoleWarn.mock.calls.some(([message]) => SCHEMA_WARNING.test(String(message)))).toBe(
      true,
    );
    chart.destroy();
  });
});
