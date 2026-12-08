import type { ChartSpec } from '@opendata-ai/openchart-core';
import { flushPromises, mount } from '@vue/test-utils';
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
    vi.restoreAllMocks();
  });

  it('sends compile warnings to onWarn instead of the console', async () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const onWarn = vi.fn();

    const wrapper = mount(Chart, { props: { spec: warningSpec, onWarn } });
    await flushPromises();

    expect(onWarn.mock.calls.some(([m]) => SCHEMA_WARNING.test(m))).toBe(true);
    expect(consoleWarnings(consoleWarn).some((m) => SCHEMA_WARNING.test(m))).toBe(false);
    wrapper.unmount();
  });

  it('falls back to console.warn when onWarn is not given', async () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const wrapper = mount(Chart, { props: { spec: warningSpec } });
    await flushPromises();

    expect(consoleWarnings(consoleWarn).some((m) => SCHEMA_WARNING.test(m))).toBe(true);
    wrapper.unmount();
  });

  it('keeps the same chart when onWarn gets a new function identity', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const wrapper = mount(Chart, { props: { spec: warningSpec, onWarn: () => {} } });
    await flushPromises();
    const svgBefore = wrapper.element.querySelector('svg');
    expect(svgBefore).not.toBeNull();

    await wrapper.setProps({ onWarn: () => {} });
    await flushPromises();

    expect(wrapper.element.querySelector('svg')).toBe(svgBefore);
    wrapper.unmount();
  });
});
