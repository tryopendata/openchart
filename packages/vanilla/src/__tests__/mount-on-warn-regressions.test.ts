/**
 * createChart `onWarn` on the compiles the main suite does not drive: a resize
 * re-compile (the path a font reload also takes) and a playback time spec.
 */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../mount';
import { CANVAS_PLAYBACK_WARNING } from '../playback/playback-compiler';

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

const playbackRows = [
  { k: 'A', x: 1, y: 1, t: '2020' },
  { k: 'A', x: 2, y: 2, t: '2021' },
  { k: 'B', x: 3, y: 1, t: '2020' },
  { k: 'B', x: 4, y: 3, t: '2021' },
];

const playbackEncoding = {
  x: { field: 'x', type: 'quantitative' },
  y: { field: 'y', type: 'quantitative' },
  key: { field: 'k', type: 'nominal' },
  time: { field: 't', type: 'temporal' },
};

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
      mark: 'point',
      data: playbackRows,
      encoding: playbackEncoding,
    } as unknown as ChartSpec;
    const chart = createChart(createContainer(), spec, {
      autoResize: false,
      onWarn: (message) => warnings.push(message),
    });
    expect(warnings.some((message) => SCHEMA_WARNING.test(message))).toBe(true);
    expect(consoleWarn.mock.calls.some(([m]) => SCHEMA_WARNING.test(String(m)))).toBe(false);
    chart.destroy();
  });

  it('sends the canvas-on-playback warning to onWarn and not to the console', () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const warnings: string[] = [];
    const spec = {
      mark: 'point',
      data: playbackRows,
      encoding: playbackEncoding,
      animation: false,
    } as unknown as ChartSpec;
    const chart = createChart(createContainer(), spec, {
      autoResize: false,
      renderer: 'canvas',
      onWarn: (message) => warnings.push(message),
    });
    expect(warnings).toContain(CANVAS_PLAYBACK_WARNING);
    expect(consoleWarn.mock.calls.some(([m]) => m === CANVAS_PLAYBACK_WARNING)).toBe(false);
    chart.destroy();
  });
});
