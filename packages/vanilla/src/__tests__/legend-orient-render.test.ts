// @vitest-environment happy-dom
/** A legend placed by `orient` draws the same markup as `position`, live and static. */
import { afterEach, describe, expect, it } from 'vitest';
import { createChart } from '../mount';
import { renderStaticSVG } from '../static';

const spec = (legend: Record<string, unknown>) => ({
  mark: 'point' as const,
  animation: false as const,
  data: [
    { year: '2020', region: 'North', value: 4 },
    { year: '2020', region: 'South', value: 9 },
    { year: '2021', region: 'North', value: 7 },
    { year: '2021', region: 'South', value: 12 },
  ],
  encoding: {
    x: { field: 'year', type: 'ordinal' as const },
    y: { field: 'value', type: 'quantitative' as const },
    color: { field: 'region', type: 'nominal' as const },
  },
  legend,
});

let container: HTMLElement | undefined;
afterEach(() => container?.remove());

/** The live SVG at one width, with per-mount id counters replaced by their order of use. */
function live(legend: Record<string, unknown>, width: number): string {
  container?.remove();
  container = document.createElement('div');
  Object.defineProperty(container, 'clientWidth', { value: width });
  Object.defineProperty(container, 'clientHeight', { value: 420 });
  container.getBoundingClientRect = () => new DOMRect(0, 0, width, 420);
  document.body.append(container);
  const chart = createChart(container, spec(legend));
  const markup = container.querySelector('svg')?.outerHTML ?? '';
  chart.destroy();
  return stableIds(markup);
}

function stableIds(markup: string): string {
  const ids = [...new Set([...markup.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]))];
  return ids.reduce((text, id, index) => text.replaceAll(id, `id-${index}`), markup);
}

describe('a rendered legend placed by orient', () => {
  it.each([330, 680])('matches position at %i pixels wide', (width) => {
    const drawn = new Set<string>();
    for (const placement of ['top', 'right', 'bottom'] as const) {
      const canonical = live({ position: placement }, width);
      expect(canonical).toContain('North');
      expect(live({ orient: placement }, width)).toBe(canonical);

      const size = { width, height: 420 };
      const still = stableIds(renderStaticSVG(spec({ position: placement }), size));
      expect(still).toContain('North');
      expect(stableIds(renderStaticSVG(spec({ orient: placement }), size))).toBe(still);
      drawn.add(canonical).add(still);
    }
    expect(drawn.size).toBeGreaterThanOrEqual(3);
  });
});
