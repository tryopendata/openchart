import type { ChartSpec } from '@opendata-ai/openchart-core';
import { cleanup, render, waitFor } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Chart from '../Chart.svelte';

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

  it('sends compile warnings to onWarn instead of the console', async () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const onWarn = vi.fn();

    const { container } = render(Chart, { props: { spec: warningSpec, onWarn } });
    await waitFor(() => expect(container.querySelector('svg')).not.toBeNull());

    expect(onWarn.mock.calls.some(([m]) => SCHEMA_WARNING.test(m))).toBe(true);
    expect(consoleWarnings(consoleWarn).some((m) => SCHEMA_WARNING.test(m))).toBe(false);
  });

  it('falls back to console.warn when onWarn is not given', async () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const { container } = render(Chart, { props: { spec: warningSpec } });
    await waitFor(() => expect(container.querySelector('svg')).not.toBeNull());

    expect(consoleWarnings(consoleWarn).some((m) => SCHEMA_WARNING.test(m))).toBe(true);
  });

  it('keeps the same chart when onWarn gets a new function identity', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container, rerender } = render(Chart, {
      props: { spec: warningSpec, onWarn: () => {} },
    });
    await waitFor(() => expect(container.querySelector('svg')).not.toBeNull());
    const svgBefore = container.querySelector('svg');

    await rerender({ onWarn: () => {} });

    expect(container.querySelector('svg')).toBe(svgBefore);
  });
});
