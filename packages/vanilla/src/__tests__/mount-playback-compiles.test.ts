/**
 * How often a playback chart mount compiles its playback: once per spec, size and font
 * state, never for re-renders that change none of them.
 */
import type { ChartSpec, DataRow } from '@opendata-ai/openchart-core';
import { compileChartPlayback } from '@opendata-ai/openchart-engine';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer, createMouseEvent } from '../__test-fixtures__/dom';
import { createChart } from '../mount';

// A pass-through spy: the real compile runs, the test only counts the calls.
vi.mock('@opendata-ai/openchart-engine', async (importOriginal) => {
  const engine = await importOriginal<typeof import('@opendata-ai/openchart-engine')>();
  return { ...engine, compileChartPlayback: vi.fn(engine.compileChartPlayback) };
});
const compiles = vi.mocked(compileChartPlayback);

const data: DataRow[] = ['Avalon', 'Borea', 'Cydonia'].flatMap((country, index) =>
  [2000, 2001, 2002].map((year) => ({
    country,
    region: index === 2 ? 'South' : 'North',
    year,
    gdp: (100 + 50 * index) * (year - 1990),
    life: 50 + index * 5 + (year - 2000),
  })),
);

const spec: ChartSpec = {
  mark: 'point',
  title: 'Wealth and health',
  subtitle: 'Three countries over three years',
  animation: false,
  data,
  encoding: {
    x: { field: 'gdp', type: 'quantitative' },
    y: { field: 'life', type: 'quantitative' },
    color: { field: 'region', type: 'nominal' },
    key: { field: 'country', type: 'nominal' },
    time: { field: 'year', type: 'temporal' },
  },
};

/** An auto-height host: no height of its own, so it wraps the SVG; the test sets its width. */
function autoHeightHost(initialWidth: number) {
  const container = document.createElement('div');
  let width = initialWidth;
  Object.defineProperty(container, 'getBoundingClientRect', {
    value: () => {
      const svg = container.querySelector('svg');
      const height = svg ? Number.parseFloat(svg.style.height) || 0 : 0;
      return { width, height, top: 0, left: 0, right: width, bottom: height, x: 0, y: 0 };
    },
  });
  document.body.append(container);
  return {
    container,
    setWidth: (next: number) => {
      width = next;
    },
  };
}

const originalFonts = Object.getOwnPropertyDescriptor(document, 'fonts');
const cleanup: Array<() => void> = [];
afterEach(() => {
  for (const fn of cleanup.splice(0)) fn();
  if (originalFonts) Object.defineProperty(document, 'fonts', originalFonts);
  else Object.defineProperty(document, 'fonts', { configurable: true, value: undefined });
  document.body.replaceChildren();
  compiles.mockClear();
});

function mount(host = autoHeightHost(640)) {
  const chart = createChart(host.container, spec, { autoResize: false });
  cleanup.push(() => chart.destroy());
  return { ...host, chart };
}

describe('playback compiles', () => {
  it('compiles nothing for a legend toggle or a re-render at the same size', () => {
    const { container, chart } = mount();
    compiles.mockClear();
    const south = () => {
      const entry = container.querySelector('[data-legend-label="South"]');
      if (!entry) throw new Error('no South legend entry');
      return entry;
    };
    const cydonia = () => container.querySelector<SVGElement>('[data-key="Cydonia"]');
    const renders = () => Number(container.dataset.ocRenderGen);
    const before = renders();

    // Each toggle re-renders with the series hidden, then shown again.
    south().dispatchEvent(createMouseEvent('click', 10, 10));
    expect(south().getAttribute('aria-label')).toBe('South: hidden');
    expect(cydonia()?.style.display).toBe('none');
    south().dispatchEvent(createMouseEvent('click', 10, 10));
    expect(south().getAttribute('aria-label')).toBe('South: visible');
    expect(cydonia()?.style.display).toBe('');
    chart.resize();

    expect(renders()).toBeGreaterThanOrEqual(before + 3);
    expect(compiles).not.toHaveBeenCalled();
  });

  it('compiles once per height the auto-height fit tries after a width change', () => {
    const { chart, setWidth } = mount();
    compiles.mockClear();
    setWidth(420);
    chart.resize();
    expect(chart.layout.dimensions.width).toBe(420);
    const calls = compiles.mock.calls.map(([, options]) => options);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((options) => options.width === 420)).toBe(true);
    const heights = calls.map((options) => options.height);
    expect(new Set(heights).size).toBe(heights.length);
    // The drawn layout is one of the compiled fits.
    expect(heights).toContain(chart.layout.dimensions.height);
  });

  it('recompiles once webfonts finish loading', async () => {
    let fontsReady: () => void = () => {};
    const ready = new Promise<void>((resolve) => {
      fontsReady = resolve;
    });
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { check: () => false, ready },
    });
    // A fixed-size host, so only the font state can make the next render compile.
    const host = createContainer(640, 480);
    const { container } = mount({ container: host, setWidth: () => {} });
    expect(container.dataset.ocFontsState).toBe('pending');
    const mountSize = compiles.mock.calls.at(-1)?.[1];
    compiles.mockClear();
    fontsReady();
    await ready;
    await Promise.resolve();
    expect(container.dataset.ocFontsState).toBe('ready');
    // Exactly one: the cached playbacks were measured with fallback fonts, and the
    // fixed size leaves the auto-height fit nothing else to try.
    expect(compiles).toHaveBeenCalledTimes(1);
    expect(compiles.mock.calls[0][1]).toMatchObject({
      width: mountSize?.width,
      height: mountSize?.height,
    });
    expect(mountSize?.width).toBe(640);
  });
});
