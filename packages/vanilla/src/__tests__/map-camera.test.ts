/**
 * Geo map camera: the camera group, zoomTo and resetView, geo.focus on first
 * render and across updates and resizes, chrome painted above a zoomed map,
 * and point layers that counter-scale with the camera.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createGeoMap } from '../map-mount';
import { basicMapSpec, MINI_TOPO } from './map.test-support';
import { mockReducedMotion } from './motion.test-support';

describe('createGeoMap', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = createContainer();
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('camera group [data-oc-map-camera] wraps features and borders', () => {
    const instance = createGeoMap(container, basicMapSpec, { autoResize: false });

    const cameraGroup = container.querySelector('[data-oc-map-camera]');
    expect(cameraGroup).not.toBeNull();

    // Features and borders should be inside the camera group
    const features = cameraGroup!.querySelector('.oc-map-features');
    const borders = cameraGroup!.querySelector('.oc-map-borders');
    expect(features).not.toBeNull();
    expect(borders).not.toBeNull();

    // Chrome and legend should NOT be inside the camera group
    const chrome = cameraGroup!.querySelector('.oc-chrome');
    expect(chrome).toBeNull();

    instance.destroy();
  });

  it('zoomTo applies a transform with scale > 1 and sets vector-effect', () => {
    const instance = createGeoMap(container, basicMapSpec, { autoResize: false });

    // Use New York ('36') which is small enough relative to the full map to produce a zoom > 1
    instance.zoomTo('36', { duration: 0 });

    const cameraGroup = container.querySelector('[data-oc-map-camera]');
    expect(cameraGroup).not.toBeNull();

    const transform = cameraGroup!.getAttribute('transform');
    expect(transform).not.toBeNull();
    // Transform should contain a scale factor > 1
    const scaleMatch = transform!.match(/scale\(([\d.]+)\)/);
    expect(scaleMatch).not.toBeNull();
    expect(Number(scaleMatch![1])).toBeGreaterThan(1);

    // vector-effect should be set on feature paths
    const featurePaths = container.querySelectorAll('.oc-map-feature');
    for (const p of featurePaths) {
      expect(p.getAttribute('vector-effect')).toBe('non-scaling-stroke');
    }

    instance.destroy();
  });

  it('resetView removes the transform and vector-effect', () => {
    const instance = createGeoMap(container, basicMapSpec, { autoResize: false });

    // First zoom in to New York (small enough to produce zoom > 1)
    instance.zoomTo('36', { duration: 0 });
    const cameraGroup = container.querySelector('[data-oc-map-camera]');
    expect(cameraGroup!.getAttribute('transform')).not.toBeNull();

    // Then reset
    instance.resetView({ duration: 0 });
    expect(cameraGroup!.getAttribute('transform')).toBeNull();

    // vector-effect should be removed
    const featurePaths = container.querySelectorAll('.oc-map-feature');
    for (const p of featurePaths) {
      expect(p.getAttribute('vector-effect')).toBeNull();
    }

    instance.destroy();
  });

  it('zoomTo with unknown feature id warns via console.warn', () => {
    const instance = createGeoMap(container, basicMapSpec, { autoResize: false });

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    instance.zoomTo('NONEXISTENT', { duration: 0 });
    expect(warnSpy).toHaveBeenCalledOnce();
    expect(warnSpy.mock.calls[0][0]).toContain('NONEXISTENT');

    warnSpy.mockRestore();
    instance.destroy();
  });

  it('spec with geo.focus snaps camera on first render', () => {
    const focusSpec = {
      ...basicMapSpec,
      geo: { ...basicMapSpec.geo, focus: '36' },
    };
    const instance = createGeoMap(container, focusSpec, { autoResize: false });

    const cameraGroup = container.querySelector('[data-oc-map-camera]');
    expect(cameraGroup).not.toBeNull();

    // Camera should be applied (transform present because '36' is small enough to zoom)
    const transform = cameraGroup!.getAttribute('transform');
    expect(transform).not.toBeNull();
    const scaleMatch = transform!.match(/scale\(([\d.]+)\)/);
    expect(scaleMatch).not.toBeNull();
    expect(Number(scaleMatch![1])).toBeGreaterThan(1);

    instance.destroy();
  });

  it('chrome paints after the map group so the title sits above a zoomed map', () => {
    const chromeSpec = {
      ...basicMapSpec,
      chrome: { title: 'Test Title' },
    };
    const instance = createGeoMap(container, chromeSpec, { autoResize: false });

    const svg = container.querySelector('svg')!;
    const camera = svg.querySelector('[data-oc-map-camera]');
    const title = svg.querySelector('.oc-graphic .oc-chrome .oc-title');
    expect(camera).not.toBeNull();
    expect(title).not.toBeNull();
    expect(camera!.compareDocumentPosition(title!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    instance.destroy();
  });

  it('features outside geo.focus rest at the dim opacity', () => {
    const focusSpec = {
      ...basicMapSpec,
      geo: { ...basicMapSpec.geo, focus: '36' },
    };
    const instance = createGeoMap(container, focusSpec, { autoResize: false });

    const focused = container.querySelector('.oc-map-feature[data-feature-id="36"]') as SVGElement;
    const dimmed = container.querySelector('.oc-map-feature[data-feature-id="06"]') as SVGElement;
    expect(focused).not.toBeNull();
    expect(dimmed).not.toBeNull();
    // Focused feature is full opacity; a feature outside the focus set is dimmed.
    expect(dimmed.style.opacity).toBe('0.25');
    expect(focused.style.opacity === '' || focused.style.opacity === '1').toBe(true);

    instance.destroy();
  });

  // ---------------------------------------------------------------------------
  // Point layer rendering
  // ---------------------------------------------------------------------------

  describe('point layer', () => {
    const pointSpec = {
      type: 'map' as const,
      geo: { features: MINI_TOPO, projection: 'mercator' as const },
      data: [],
      encoding: {
        key: { field: 'id', type: 'nominal' as const },
      },
      points: {
        data: [
          { lat: 34, lon: -118, name: 'LA', value: 100 },
          { lat: 40.7, lon: -74, name: 'NYC', value: 500 },
        ],
        longitude: { field: 'lon', type: 'quantitative' as const },
        latitude: { field: 'lat', type: 'quantitative' as const },
        size: { field: 'value', type: 'quantitative' as const },
        key: { field: 'name', type: 'nominal' as const },
      },
    };

    it('renders point circles inside camera group', () => {
      const instance = createGeoMap(container, pointSpec, { autoResize: false });

      const cameraGroup = container.querySelector('[data-oc-map-camera]');
      expect(cameraGroup).not.toBeNull();

      const points = cameraGroup!.querySelectorAll('.oc-map-point');
      expect(points.length).toBe(2);

      instance.destroy();
    });

    it('derives the size-legend backdrop from the theme surface', () => {
      const backdrops = () =>
        Array.from(container.querySelectorAll('rect'))
          .map((r) => r.getAttribute('fill') ?? '')
          .filter((f) => f.startsWith('rgba('));

      const plain = createGeoMap(container, pointSpec, { autoResize: false });
      // Default light theme: white at scrim alpha, not a hardcoded literal that
      // ignores whatever surface the theme actually uses.
      expect(backdrops()).toContain('rgba(255,255,255,0.5)');
      plain.destroy();

      const themed = createGeoMap(container, pointSpec, {
        autoResize: false,
        theme: { colors: { background: '#102030' } },
      });
      expect(backdrops()).toContain('rgba(16,32,48,0.5)');
      themed.destroy();
    });

    it('stores data-base-r on point circles', () => {
      const instance = createGeoMap(container, pointSpec, { autoResize: false });

      const points = container.querySelectorAll('.oc-map-point');
      expect(points.length).toBe(2);

      for (const p of points) {
        const baseR = p.getAttribute('data-base-r');
        expect(baseR).not.toBeNull();
        const r = p.getAttribute('r');
        expect(r).not.toBeNull();
        expect(baseR).toBe(r);
      }

      instance.destroy();
    });

    it('counter-scales radius when camera is zoomed', () => {
      const instance = createGeoMap(container, pointSpec, { autoResize: false });

      // Grab initial radii
      const pointsBefore = container.querySelectorAll('.oc-map-point');
      const initialRadii = Array.from(pointsBefore).map((p) =>
        Number(p.getAttribute('data-base-r')),
      );
      expect(initialRadii.length).toBe(2);
      for (const r of initialRadii) {
        expect(r).toBeGreaterThan(0);
      }

      // Zoom to New York which will scale > 1
      instance.zoomTo('36', { duration: 0 });

      // After zoom, r should be smaller than base-r (counter-scaled)
      const pointsAfter = container.querySelectorAll('.oc-map-point');
      for (let i = 0; i < pointsAfter.length; i++) {
        const currentR = Number(pointsAfter[i].getAttribute('r'));
        const baseR = Number(pointsAfter[i].getAttribute('data-base-r'));
        expect(currentR).toBeLessThan(baseR);
      }

      instance.destroy();
    });

    it('geo.focus with points: true applies camera zoom on first render', () => {
      const focusPointsSpec = {
        ...pointSpec,
        geo: { ...pointSpec.geo, focus: { points: true, padding: 8 } },
        animation: false,
      };
      const instance = createGeoMap(container, focusPointsSpec, { autoResize: false });

      const cameraGroup = container.querySelector('[data-oc-map-camera]');
      expect(cameraGroup).not.toBeNull();

      const transform = cameraGroup!.getAttribute('transform');
      expect(transform).not.toBeNull();
      const scaleMatch = transform!.match(/scale\(([\d.]+)\)/);
      expect(scaleMatch).not.toBeNull();
      expect(Number(scaleMatch![1])).toBeGreaterThan(1);

      instance.destroy();
    });

    it('geo.focus with points: true applies camera zoom even with entrance animation', () => {
      const focusPointsSpec = {
        ...pointSpec,
        geo: { ...pointSpec.geo, focus: { points: true, padding: 8 } },
        animation: true,
      };
      const instance = createGeoMap(container, focusPointsSpec, { autoResize: false });

      const cameraGroup = container.querySelector('[data-oc-map-camera]');
      expect(cameraGroup).not.toBeNull();

      const transform = cameraGroup!.getAttribute('transform');
      expect(transform).not.toBeNull();
      const scaleMatch = transform!.match(/scale\(([\d.]+)\)/);
      expect(scaleMatch).not.toBeNull();
      expect(Number(scaleMatch![1])).toBeGreaterThan(1);

      instance.destroy();
    });

    it('resize() preserves points focus camera', () => {
      const focusPointsSpec = {
        ...pointSpec,
        geo: { ...pointSpec.geo, focus: { points: true, padding: 8 } },
        animation: false,
      };
      const instance = createGeoMap(container, focusPointsSpec, { autoResize: false });

      // First render should have camera applied
      const cameraGroup1 = container.querySelector('[data-oc-map-camera]');
      expect(cameraGroup1!.getAttribute('transform')).not.toBeNull();

      // Simulate a resize
      instance.resize();

      // Camera should still be applied after resize
      const cameraGroup2 = container.querySelector('[data-oc-map-camera]');
      expect(cameraGroup2).not.toBeNull();
      const transform = cameraGroup2!.getAttribute('transform');
      expect(transform).not.toBeNull();
      const scaleMatch = transform!.match(/scale\(([\d.]+)\)/);
      expect(scaleMatch).not.toBeNull();
      expect(Number(scaleMatch![1])).toBeGreaterThan(1);

      instance.destroy();
    });

    it('geo.focus with points filter applies camera zoom on first render', () => {
      const focusPointsSpec = {
        ...pointSpec,
        geo: {
          ...pointSpec.geo,
          focus: { points: { field: 'name', value: 'NYC' }, padding: 12 },
        },
        animation: false,
      };
      const instance = createGeoMap(container, focusPointsSpec, { autoResize: false });

      const cameraGroup = container.querySelector('[data-oc-map-camera]');
      expect(cameraGroup).not.toBeNull();

      const transform = cameraGroup!.getAttribute('transform');
      expect(transform).not.toBeNull();
      const scaleMatch = transform!.match(/scale\(([\d.]+)\)/);
      expect(scaleMatch).not.toBeNull();
      expect(Number(scaleMatch![1])).toBeGreaterThan(1);

      instance.destroy();
    });

    it('update() with changed points focus drives camera (tween)', () => {
      const spec1 = {
        ...pointSpec,
        geo: { ...pointSpec.geo, focus: { points: true, padding: 8 } },
        animation: false,
      };
      const instance = createGeoMap(container, spec1, { autoResize: false });

      const transform1 = container.querySelector('[data-oc-map-camera]')!.getAttribute('transform');
      expect(transform1).not.toBeNull();

      // Mock reduced-motion AFTER createGeoMap so it only affects update()'s
      // driveCamera() call, making the tween snap instantly.
      const spy = mockReducedMotion();

      const spec2 = {
        ...pointSpec,
        geo: {
          ...pointSpec.geo,
          focus: { points: { field: 'name', value: 'NYC' }, padding: 12 },
        },
        animation: false,
      };
      instance.update(spec2);

      // Re-query after update (render creates a new SVG)
      const transform2 = container.querySelector('[data-oc-map-camera]')!.getAttribute('transform');
      expect(transform2).not.toBeNull();
      expect(transform2).not.toBe(transform1);

      spy.mockRestore();
      instance.destroy();
    });

    it('update() null -> features -> points -> null preserves camera at each step', () => {
      // Reproduces the scrollytelling sequence: full view -> zoom to counties ->
      // zoom to points cluster -> back to full view
      const spy = mockReducedMotion();

      // Step 0: no focus
      const specStep0 = {
        ...pointSpec,
        geo: { ...pointSpec.geo, focus: null },
        animation: false,
      };
      const instance = createGeoMap(container, specStep0, { autoResize: false });
      const cg0 = container.querySelector('[data-oc-map-camera]')!;
      expect(cg0.getAttribute('transform')).toBeNull();

      // Step 1: feature focus
      const specStep1 = {
        ...pointSpec,
        geo: { ...pointSpec.geo, focus: { features: ['48'], padding: 0 } },
        animation: false,
      };
      instance.update(specStep1);
      const cg1 = container.querySelector('[data-oc-map-camera]')!;
      const t1 = cg1.getAttribute('transform');
      expect(t1).not.toBeNull();
      const scale1 = Number(t1!.match(/scale\(([\d.]+)\)/)![1]);
      expect(scale1).toBeGreaterThan(1);

      // Step 2: points focus (the transition that breaks in production)
      const specStep2 = {
        ...pointSpec,
        geo: {
          ...pointSpec.geo,
          focus: { points: { field: 'name', value: 'NYC' }, padding: 0 },
        },
        animation: false,
      };
      instance.update(specStep2);
      const cg2 = container.querySelector('[data-oc-map-camera]')!;
      const t2 = cg2.getAttribute('transform');
      expect(t2).not.toBeNull();
      const scale2 = Number(t2!.match(/scale\(([\d.]+)\)/)![1]);
      expect(scale2).toBeGreaterThan(1);

      // Step 3: back to null
      const specStep3 = {
        ...pointSpec,
        geo: { ...pointSpec.geo, focus: null },
        animation: false,
      };
      instance.update(specStep3);
      const cg3 = container.querySelector('[data-oc-map-camera]')!;
      expect(cg3.getAttribute('transform')).toBeNull();

      spy.mockRestore();
      instance.destroy();
    });

    it('update() from points focus to null resets camera', () => {
      const spec1 = {
        ...pointSpec,
        geo: { ...pointSpec.geo, focus: { points: true, padding: 8 } },
        animation: false,
      };
      const instance = createGeoMap(container, spec1, { autoResize: false });

      expect(
        container.querySelector('[data-oc-map-camera]')!.getAttribute('transform'),
      ).not.toBeNull();

      const spy = mockReducedMotion();

      const spec2 = {
        ...pointSpec,
        geo: { ...pointSpec.geo, focus: null },
        animation: false,
      };
      instance.update(spec2);

      // Re-query after update
      const transform = container.querySelector('[data-oc-map-camera]')!.getAttribute('transform');
      expect(transform).toBeNull();

      spy.mockRestore();
      instance.destroy();
    });
  });
});
