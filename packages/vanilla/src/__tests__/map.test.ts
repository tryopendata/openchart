/**
 * Geo map mount: viewport clipping, responsive height, hover outlines and
 * legend bins, no-data hatching, update and destroy, the SVG root, export and
 * the entrance sweep budget.
 */

import { MAP_SWEEP_BUDGET_MS } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAutoHeightContainer, createContainer } from '../__test-fixtures__/dom';
import { createGeoMap } from '../map-mount';
import { basicMapSpec } from './map.test-support';

describe('createGeoMap', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = createContainer();
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('clips a focused side composition to its measured map viewport with unique IDs', () => {
    const firstHost = createContainer(1024, 400);
    const secondHost = createContainer(1024, 400);
    const spec = {
      ...basicMapSpec,
      geo: { ...basicMapSpec.geo, focus: '48' },
      legend: { position: 'right' as const },
    };
    const first = createGeoMap(firstHost, spec, { autoResize: false });
    const second = createGeoMap(secondHost, spec, { autoResize: false });
    const clip = firstHost.querySelector('clipPath')!;
    expect(clip).not.toBeNull();
    expect(firstHost.querySelector('.oc-map-group')!.getAttribute('clip-path')).toBe(
      `url(#${clip.id})`,
    );
    expect(clip.id).not.toBe(secondHost.querySelector('clipPath')!.id);
    expect(Number(clip.querySelector('rect')!.getAttribute('width'))).toBe(first.layout.area.width);
    first.destroy();
    second.destroy();
  });

  it('mounts an SVG with path elements', () => {
    const instance = createGeoMap(container, basicMapSpec, { autoResize: false });

    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg!.classList.contains('oc-map')).toBe(true);

    const features = container.querySelectorAll('.oc-map-feature');
    expect(features.length).toBe(3);

    instance.destroy();
  });

  describe('responsive height', () => {
    const wrappedChrome = {
      title: 'Contributor names by mailing state',
      subtitle: 'July through September compared with April through June. Equal reporting windows.',
      source: 'Source: State campaign finance itemized contributions',
    };

    it.each(
      [330, 360, 680].flatMap((width) => [11, 14].map((axisTick) => ({ width, axisTick }))),
    )('keeps geography legible at $width px with $axisTick px ticks', ({ width, axisTick }) => {
      const host = createAutoHeightContainer(width);
      const instance = createGeoMap(
        host,
        { ...basicMapSpec, chrome: wrappedChrome },
        { autoResize: false, theme: { fonts: { sizes: { axisTick } } } },
      );
      expect(instance.layout.area.height).toBeGreaterThan(width * 0.3);
      expect(instance.layout.height).toBeGreaterThan(width * 0.625);
      const initialHeight = instance.layout.height;
      instance.resize();
      instance.resize();
      expect(instance.layout.height).toBe(initialHeight);
      instance.update({
        ...basicMapSpec,
        chrome: { ...wrappedChrome, subtitle: 'Short subtitle' },
      });
      expect(instance.layout.area.height).toBeGreaterThan(width * 0.3);
      expect(instance.layout.height).toBeLessThanOrEqual(initialHeight);
      instance.destroy();
    });

    it('respects an explicitly sized host with wrapped chrome', () => {
      const host = createContainer(360, 420);
      const instance = createGeoMap(
        host,
        { ...basicMapSpec, chrome: wrappedChrome },
        { autoResize: false },
      );
      expect(instance.layout.height).toBeLessThanOrEqual(420);
      instance.resize();
      expect(instance.layout.height).toBeLessThanOrEqual(420);
      instance.destroy();
    });
  });

  describe('hover', () => {
    it('outlines and raises the hovered feature, then puts it back', () => {
      // Not about motion: raising is suppressed while the entrance plays.
      const instance = createGeoMap(
        container,
        { ...basicMapSpec, animation: false },
        { autoResize: false },
      );
      const group = container.querySelector('.oc-map-features')!;
      const first = group.firstElementChild as SVGElement;
      const originalOrder = [...group.children];

      first.dispatchEvent(new MouseEvent('mouseenter'));
      expect(first.classList.contains('oc-map-feature--hover')).toBe(true);
      // Raised to the end of the group: SVG has no z-index, so the outline can
      // only paint over its neighbours from there.
      expect(group.lastElementChild).toBe(first);
      // No sibling dim on feature hover.
      for (const el of group.children) {
        expect(el.classList.contains('oc-map-feature--dim')).toBe(false);
      }

      const outlined = () =>
        [...group.querySelectorAll('.oc-map-feature--hover')].map((el) =>
          el.getAttribute('data-key'),
        );
      expect(originalOrder.map((el) => el.getAttribute('data-key'))).toEqual(['06', '48', '36']);
      expect(outlined()).toEqual(['06']);

      // Moving straight onto a neighbour hands the outline over.
      const second = originalOrder[1] as SVGElement;
      second.dispatchEvent(new MouseEvent('mouseenter'));
      expect(outlined()).toEqual(['48']);
      expect(group.lastElementChild).toBe(second);
      expect(group.firstElementChild).toBe(first);

      second.dispatchEvent(new MouseEvent('mouseleave'));
      expect(outlined()).toEqual([]);
      expect([...group.children]).toEqual(originalOrder);

      instance.destroy();
    });

    it('does not reorder features while the entrance is still running', () => {
      const instance = createGeoMap(container, basicMapSpec, { autoResize: false });
      const svg = container.querySelector('svg')!;
      const group = container.querySelector('.oc-map-features')!;
      const first = group.firstElementChild as SVGElement;
      const originalOrder = [...group.children];

      // Re-appending an element restarts its CSS entrance keyframe, so a hover
      // during the entrance would make that one feature stutter.
      svg.classList.add('oc-animate');
      first.dispatchEvent(new MouseEvent('mouseenter'));

      expect([...group.children]).toEqual(originalOrder);
      // The outline still lands; only the raise is skipped.
      expect(first.classList.contains('oc-map-feature--hover')).toBe(true);

      first.dispatchEvent(new MouseEvent('mouseleave'));
      expect([...group.children]).toEqual(originalOrder);

      instance.destroy();
    });

    it('marks the features group with the hovered legend bin', () => {
      const instance = createGeoMap(container, basicMapSpec, { autoResize: false });
      const group = container.querySelector('.oc-map-features')!;
      const bins = container.querySelectorAll('.oc-legend-bin[data-bin-index]');
      expect(bins.length).toBeGreaterThan(0);

      // Every feature that joined a value carries the class index it fell in,
      // which is what the CSS dim rule matches against.
      const withData = [...group.children].filter((el) => el.hasAttribute('data-bin-index'));
      expect(withData.length).toBe(2);

      const bin = bins[bins.length - 1];
      bin.dispatchEvent(new MouseEvent('mouseenter'));
      expect(group.getAttribute('data-hover')).toBe(bin.getAttribute('data-bin-index'));

      bin.dispatchEvent(new MouseEvent('mouseleave'));
      expect(group.hasAttribute('data-hover')).toBe(false);

      instance.destroy();
    });
  });

  it('renders a titled legend with a no-data swatch', () => {
    const instance = createGeoMap(container, basicMapSpec, { autoResize: false });

    const legend = container.querySelector('.oc-legend--continuous')!;
    expect(legend.querySelector('.oc-legend-title')?.textContent).toBe('value');
    // The third state has no row in the data, so the key says so.
    expect(legend.querySelector('.oc-legend-nodata')).not.toBeNull();
    expect([...legend.querySelectorAll('text')].map((t) => t.textContent)).toContain('No data');

    instance.destroy();
  });

  it('shares one hatch def between every no-data feature and the legend swatch', () => {
    const instance = createGeoMap(container, basicMapSpec, { autoResize: false });

    const svg = container.querySelector('svg')!;
    const patterns = [...svg.querySelectorAll('defs > pattern')];
    expect(patterns.length).toBe(1);
    const expected = `url(#${patterns[0].getAttribute('id')})`;

    const holes = [...svg.querySelectorAll('.oc-map-feature[data-nodata="true"]')];
    // Only the third state is unjoined; the two with values stay solid.
    expect(holes.length).toBe(1);
    for (const hole of holes) {
      expect(hole.getAttribute('fill')).toBe(expected);
    }
    for (const solid of svg.querySelectorAll('.oc-map-feature:not([data-nodata])')) {
      expect(solid.getAttribute('fill')).not.toContain('url(');
    }

    expect(svg.querySelector('.oc-legend-nodata')!.getAttribute('fill')).toBe(expected);

    instance.destroy();
  });

  it('keys the hatch on a categorical legend too', () => {
    const instance = createGeoMap(
      container,
      {
        ...basicMapSpec,
        data: [
          { fips: '06', party: 'D' },
          { fips: '48', party: 'R' },
        ],
        encoding: {
          key: { field: 'fips', type: 'nominal' as const },
          color: { field: 'party', type: 'nominal' as const },
        },
      },
      { autoResize: false },
    );

    const svg = container.querySelector('svg')!;
    const patterns = [...svg.querySelectorAll('defs > pattern')];
    expect(patterns.length).toBe(1);

    const swatch = svg.querySelector('.oc-legend-nodata')!;
    expect(swatch.getAttribute('fill')).toBe(`url(#${patterns[0].getAttribute('id')})`);
    expect([...svg.querySelectorAll('.oc-legend text')].map((t) => t.textContent)).toContain(
      'No data',
    );
    // Not an entry: no toggle role, no index.
    expect(swatch.closest('.oc-legend-entry')).toBeNull();

    instance.destroy();
  });

  it('update() re-renders with new data', () => {
    const instance = createGeoMap(container, basicMapSpec, { autoResize: false });

    instance.update({
      ...basicMapSpec,
      data: [
        { fips: '06', value: 100 },
        { fips: '48', value: 200 },
        { fips: '36', value: 300 },
      ],
    });

    const features = container.querySelectorAll('.oc-map-feature');
    expect(features.length).toBe(3);

    instance.destroy();
  });

  it('destroy() removes SVG from DOM', () => {
    const instance = createGeoMap(container, basicMapSpec, { autoResize: false });

    expect(container.querySelector('svg')).not.toBeNull();
    instance.destroy();
    expect(container.querySelector('svg')).toBeNull();
  });

  it('SVG does not have oc-chart-root class', () => {
    const instance = createGeoMap(container, basicMapSpec, { autoResize: false });

    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg!.classList.contains('oc-chart-root')).toBe(false);
    expect(svg!.classList.contains('oc-map')).toBe(true);

    instance.destroy();
  });

  it('viewBox matches layout dimensions', () => {
    const instance = createGeoMap(container, basicMapSpec, { autoResize: false });

    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    const viewBox = svg!.getAttribute('viewBox');
    expect(viewBox).toBe(`0 0 ${instance.layout.width} ${instance.layout.height}`);

    instance.destroy();
  });

  it('no gradient legend group present for quantitative map', () => {
    const instance = createGeoMap(container, basicMapSpec, { autoResize: false });

    // Old hand-rolled gradient legend used .oc-map-legend; it should be gone
    const oldLegend = container.querySelector('.oc-map-legend');
    expect(oldLegend).toBeNull();

    // Continuous legend uses the shared .oc-legend class
    const legend = container.querySelector('.oc-legend');
    expect(legend).not.toBeNull();

    instance.destroy();
  });

  it('exposes layout property', () => {
    const instance = createGeoMap(container, basicMapSpec, { autoResize: false });

    expect(instance.layout).toBeDefined();
    expect(instance.layout.features.length).toBeGreaterThan(0);

    instance.destroy();
  });

  it('export("svg") returns a string containing SVG content', () => {
    const instance = createGeoMap(container, basicMapSpec, { autoResize: false });

    const svgString = instance.export('svg');
    expect(typeof svgString).toBe('string');
    expect(svgString).toContain('<svg');
    expect(svgString).toContain('oc-map');

    instance.destroy();
  });

  it('stamps data-key on feature paths equal to feature id', () => {
    const instance = createGeoMap(container, basicMapSpec, { autoResize: false });

    const features = container.querySelectorAll('.oc-map-feature');
    for (const feature of features) {
      const featureId = feature.getAttribute('data-feature-id');
      const dataKey = feature.getAttribute('data-key');
      expect(dataKey).not.toBeNull();
      expect(dataKey).toBe(featureId);
    }

    instance.destroy();
  });

  it('feature start times spread across at most the map sweep budget', () => {
    const instance = createGeoMap(container, basicMapSpec, { autoResize: false });

    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();

    // Animation is on by default, so the sweep stagger is stamped.
    const stagger = parseFloat(svg!.style.getPropertyValue('--oc-animation-stagger'));
    const features = container.querySelectorAll('.oc-map-feature').length;
    expect(features).toBeGreaterThan(1);
    expect(stagger * (features - 1)).toBeLessThanOrEqual(MAP_SWEEP_BUDGET_MS + 1e-6);

    instance.destroy();
  });
});
