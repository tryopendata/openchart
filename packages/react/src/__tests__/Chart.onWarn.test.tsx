import type { ChartSpec } from '@opendata-ai/openchart-core';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Chart } from '../Chart';

const SCHEMA_WARNING = /"\$schema" is accepted for Vega-Lite compatibility but ignored/;

const warningSpec = {
  $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
  mark: 'bar',
  data: [{ x: 'A', y: 1 }],
  encoding: {
    x: { field: 'x', type: 'nominal' },
    y: { field: 'y', type: 'quantitative' },
  },
  animation: false,
} as unknown as ChartSpec;

function consoleWarnings(spy: ReturnType<typeof vi.spyOn>): string[] {
  return spy.mock.calls.map((call: unknown[]) => String(call[0]));
}

describe('Chart onWarn', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('sends compile warnings to onWarn instead of the console', () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const onWarn = vi.fn();

    render(<Chart spec={warningSpec} onWarn={onWarn} />);

    expect(onWarn.mock.calls.some(([m]) => SCHEMA_WARNING.test(m))).toBe(true);
    expect(consoleWarnings(consoleWarn).some((m) => SCHEMA_WARNING.test(m))).toBe(false);
  });

  it('falls back to console.warn when onWarn is not given', () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    render(<Chart spec={warningSpec} />);

    expect(consoleWarnings(consoleWarn).some((m) => SCHEMA_WARNING.test(m))).toBe(true);
  });

  it('keeps the same chart when onWarn gets a new function identity', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container, rerender } = render(<Chart spec={warningSpec} onWarn={() => {}} />);
    const svgBefore = container.querySelector('svg');
    expect(svgBefore).not.toBeNull();

    rerender(<Chart spec={warningSpec} onWarn={() => {}} />);

    expect(container.querySelector('svg')).toBe(svgBefore);
  });
});
