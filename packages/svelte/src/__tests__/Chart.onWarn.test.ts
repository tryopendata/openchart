import type { ChartSpec, DesignDiagnostic } from '@opendata-ai/openchart-core';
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

describe('Chart onDiagnostic', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  // Axis labels below the editorial target draw a design diagnostic that carries a fix.
  const smallTicks = (title: string, extra: Record<string, unknown> = {}) =>
    ({
      mark: 'bar',
      data: [
        { x: 'A', y: 1, ...extra },
        { x: 'B', y: 2, ...extra },
      ],
      encoding: {
        x: { field: 'x', type: 'nominal' },
        y: { field: 'y', type: 'quantitative' },
      },
      theme: { fonts: { sizes: { axisTick: 9 } } },
      chrome: { title },
      animation: false,
    }) as unknown as ChartSpec;

  it('runs no design checks without a structured listener', async () => {
    // A fix records the authored spec as JSON. An unrelated column should
    // never be serialized when no listener asked for design advice.
    const extra = {
      id: 1n,
      toJSON() {
        throw new Error('unrequested serialization');
      },
    };
    const { container } = render(Chart, {
      props: { spec: smallTicks('Bigint ids', extra), onWarn: () => {} },
    });
    await waitFor(() =>
      expect(container.querySelector('.oc-title')?.textContent).toBe('Bigint ids'),
    );
  });

  it('reaches a listener added after mount on the next compile, keeping the chart', async () => {
    const { container, rerender } = render(Chart, { props: { spec: smallTicks('First') } });
    await waitFor(() => expect(container.querySelector('svg')).not.toBeNull());
    const svg = container.querySelector('svg');

    const diagnostics: DesignDiagnostic[] = [];
    await rerender({
      spec: smallTicks('Second'),
      onDiagnostic: (d: DesignDiagnostic) => diagnostics.push(d),
    });
    expect(container.querySelector('.oc-title')?.textContent).toBe('Second');
    expect(diagnostics.filter((d) => d.code === 'type.small-axis').map((d) => d.path)).toEqual([
      '/theme/fonts/sizes/axisTick',
    ]);

    // Removing it stops the checks again without replacing the chart.
    await rerender({ spec: smallTicks('Third', { id: 2n }), onDiagnostic: undefined });
    expect(container.querySelector('.oc-title')?.textContent).toBe('Third');
    expect(container.querySelector('svg')).toBe(svg);
  });
});
