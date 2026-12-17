/**
 * Flow line update transitions: surviving arc/straight lines rebuild their
 * filled flow shapes from interpolated cubics and widths each frame, entering
 * lines fade in, exiting lines ghost (body and casing), interrupts retarget
 * from the drawn state, great circles and curve-kind changes snap, and active
 * camera zoom scales non-bundled shapes via `flowShapeFromPath(..., { scale })`.
 */

import {
  type AnimationSpec,
  type GeoMapLayout,
  type GeoMapLineMark,
  type GeoMapSpec,
  sampleMotion,
  updateTimeline,
} from '@opendata-ai/openchart-core';
import { compileGeoMap, type ScreenPoint } from '@opendata-ai/openchart-engine';
import { cubicPath, flowShapeFromPath } from '@opendata-ai/openchart-engine/internal';
import { interpolateRgb, interpolateString } from 'd3-interpolate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { type FrameClock, installFrameClock } from '../__test-fixtures__/graph-frame-clock';
import { applyMapCamera } from '../map-camera';
import { buildLineTweens, type CubicPoints, captureLineSnapshot } from '../map-line-transition';
import { createGeoMap, type GeoMapInstance } from '../map-mount';
import { renderMapSVG } from '../map-renderer';
import { captureMapSnapshot, runMapFillTransition } from '../map-transition';
import { runElementTweens } from '../motion/element-tween';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SIZE = { width: 600, height: 400 };
const MOTION: AnimationSpec = { enter: false, update: { duration: 400 } };

function square(id: string, x: number, y = 0): GeoJSON.Feature {
  return {
    type: 'Feature',
    id,
    properties: { name: id },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [x, y],
          [x, y + 10],
          [x + 10, y + 10],
          [x + 10, y],
          [x, y],
        ],
      ],
    },
  };
}

const PLANAR_FEATURES: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [square('A', 0, 0), square('B', 40, 0), square('C', 80, 0), square('D', 40, 30)],
};

const WORLD_FEATURES: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: 'W',
      properties: { name: 'West' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-125, 30],
            [-115, 30],
            [-115, 42],
            [-125, 42],
            [-125, 30],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'E',
      properties: { name: 'East' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-80, 30],
            [-70, 30],
            [-70, 42],
            [-80, 42],
            [-80, 30],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'S',
      properties: { name: 'South' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-100, 20],
            [-90, 20],
            [-90, 30],
            [-100, 30],
            [-100, 20],
          ],
        ],
      },
    },
  ],
};

interface FlowRow {
  id: string;
  from: string;
  to: string;
  volume: number;
  group?: string;
}

function planarFlowSpec(
  rows: FlowRow[],
  opts?: {
    curve?: 'arc' | 'straight';
    arrow?: boolean;
    animation?: AnimationSpec;
    color?: NonNullable<GeoMapSpec['lines']>['color'];
    bundle?: boolean;
  },
): GeoMapSpec {
  return {
    type: 'map',
    animation: opts?.animation ?? MOTION,
    geo: { features: PLANAR_FEATURES, projection: 'identity' },
    data: [
      { id: 'A', value: 1 },
      { id: 'B', value: 2 },
      { id: 'C', value: 3 },
      { id: 'D', value: 4 },
    ],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
    lines: {
      data: rows,
      key: { field: 'id', type: 'nominal' },
      feature: { field: 'from', type: 'nominal' },
      feature2: { field: 'to', type: 'nominal' },
      size: {
        field: 'volume',
        type: 'quantitative',
        scale: { domain: [0, 100], range: [2, 12] },
      },
      ...(opts?.color ? { color: opts.color } : {}),
      curve: opts?.curve ?? 'arc',
      arrow: opts?.arrow ?? true,
      ...(opts?.bundle ? { bundle: true } : {}),
    },
    legend: { show: false },
    watermark: false,
  };
}

function greatCircleSpec(
  rows: Array<{ id: string; from: string; to: string; volume: number }>,
  animation: AnimationSpec = MOTION,
): GeoMapSpec {
  return {
    type: 'map',
    animation,
    geo: { features: WORLD_FEATURES, projection: 'mercator' },
    data: [
      { id: 'W', value: 1 },
      { id: 'E', value: 2 },
      { id: 'S', value: 3 },
    ],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
    lines: {
      data: rows,
      key: { field: 'id', type: 'nominal' },
      feature: { field: 'from', type: 'nominal' },
      feature2: { field: 'to', type: 'nominal' },
      size: {
        field: 'volume',
        type: 'quantitative',
        scale: { domain: [0, 100], range: [2, 10] },
      },
      curve: 'great-circle',
      arrow: true,
    },
    legend: { show: false },
    watermark: false,
  };
}

function lerpCubic(a: CubicPoints, b: CubicPoints, p: number): CubicPoints {
  return [0, 1, 2, 3].map((i) => ({
    x: a[i].x + (b[i].x - a[i].x) * p,
    y: a[i].y + (b[i].y - a[i].y) * p,
  })) as CubicPoints;
}

function findLineGroup(root: ParentNode, key: string): Element | null {
  for (const el of root.querySelectorAll('.oc-map-line')) {
    if (el.classList.contains('oc-ghost')) continue;
    if (el.getAttribute('data-line-key') === key) return el;
  }
  return null;
}

function findLineCasing(root: ParentNode, key: string): Element | null {
  for (const el of root.querySelectorAll('.oc-map-line-casing')) {
    if (el.getAttribute('data-line-key') === key) return el;
  }
  return null;
}

function markByKey(layout: GeoMapLayout, key: string): GeoMapLineMark {
  const mark = layout.lineMarks.find((m) => m.key === key);
  if (!mark) throw new Error(`Expected line mark "${key}"`);
  return mark;
}

const GHOST_CASING = '.oc-map-line-casing.oc-ghost';

let clock: FrameClock;
const instances: GeoMapInstance[] = [];

function mount(s: GeoMapSpec): { container: HTMLElement; chart: GeoMapInstance } {
  const container = createContainer(SIZE.width, SIZE.height);
  const chart = createGeoMap(container, s, { autoResize: false });
  instances.push(chart);
  return { container, chart };
}

function stubReducedMotion(): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

beforeEach(() => {
  clock = installFrameClock();
});

afterEach(() => {
  for (const chart of instances.splice(0)) chart.destroy();
  clock.restore();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('map flow line update transitions', () => {
  it.each([
    60, 61,
  ])('updates %i moving surviving shapes and still fades the entering flow', (count) => {
    const rows = Array.from({ length: count }, (_, i) => ({
      id: `route-${i}`,
      from: 'A',
      to: 'C',
      volume: 20,
    }));
    const { chart, container } = mount(planarFlowSpec(rows));
    const before = chart.layout.lineMarks;
    chart.update(
      planarFlowSpec([
        ...rows.map((row) => ({ ...row, to: 'D', volume: 90 })),
        { id: 'entering', from: 'B', to: 'D', volume: 10 },
      ]),
    );
    const paint = () =>
      chart.layout.lineMarks
        .filter(({ key }) => key !== 'entering')
        .map(({ key }) => [
          findLineGroup(container, key)?.querySelector('.oc-map-line-path')?.getAttribute('d'),
          findLineCasing(container, key)?.getAttribute('d'),
        ]);
    const survivors = chart.layout.lineMarks.filter(({ key }) => key !== 'entering');
    const shapes = (marks: GeoMapLineMark[]) => marks.map(({ shape }) => [shape, shape]);
    const entering = findLineGroup(container, 'entering')!;
    expect(paint()).toEqual(shapes(count === 60 ? before : survivors));
    expect(entering.getAttribute('opacity')).toBe('0');
    clock.pump(0);
    clock.pump(500);
    expect(paint()).toEqual(shapes(survivors));
    expect(entering.getAttribute('opacity')).toBeNull();
  });

  it('tweens a steady flow fill past the dense outline cutoff', () => {
    const moving = Array.from({ length: 61 }, (_, i) => ({
      id: `route-${i}`,
      from: 'A',
      to: 'C',
      volume: 20,
      group: 'steady',
    }));
    const steady = { id: 'steady', from: 'B', to: 'C', volume: 20, group: 'before' };
    const color = {
      field: 'group',
      type: 'nominal' as const,
      scale: { domain: ['steady', 'before', 'after'], range: ['#008800', '#ff0000', '#0000ff'] },
    };
    const { chart, container } = mount(planarFlowSpec([...moving, steady], { color }));
    const before = markByKey(chart.layout, 'steady');
    chart.update(
      planarFlowSpec(
        [...moving.map((row) => ({ ...row, volume: 90 })), { ...steady, group: 'after' }],
        { color },
      ),
    );
    const paint = () =>
      chart.layout.lineMarks.map(({ key }) => {
        const path = findLineGroup(container, key)?.querySelector('.oc-map-line-path');
        return [path?.getAttribute('d'), path?.getAttribute('fill')];
      });
    const after = markByKey(chart.layout, 'steady');
    const expectPaint = (fill: string) =>
      expect(paint()).toEqual(
        chart.layout.lineMarks.map((mark) => [
          mark.shape,
          mark.key === 'steady' ? fill : mark.stroke,
        ]),
      );
    expect(after.shape).toBe(before.shape);
    expect([before.stroke, after.stroke]).toEqual(['#ff0000', '#0000ff']);
    expectPaint(interpolateRgb(before.stroke, after.stroke)(0));
    clock.pump(0);
    clock.pump(80);
    expectPaint(interpolateRgb(before.stroke, after.stroke)(0.5));
    clock.pump(400);
    expectPaint(after.stroke);
  });

  it.each([
    true,
    false,
  ])('interpolates the bundle zoom scale at k=2 when starting bundled=%s', (bundled) => {
    const layout = compileGeoMap(
      planarFlowSpec([{ id: 'route', from: 'A', to: 'C', volume: 40 }]),
      SIZE,
    );
    const [mark] = layout.lineMarks;
    const previous = { ...layout, lineMarks: [{ ...mark, bundled }] };
    const next = { ...layout, lineMarks: [{ ...mark, bundled: !bundled }] };
    const svg = renderMapSVG(next, { animate: false });
    applyMapCamera(svg, { cx: 100, cy: 100, k: 2 }, next);
    const group = findLineGroup(svg, 'route')!;
    const body = group.querySelector('.oc-map-line-path')!;
    const casing = findLineCasing(svg, 'route')!;
    const settled = [body.getAttribute('d'), casing.getAttribute('d')];
    const [tween] = buildLineTweens(previous, next, svg);
    if (tween?.kind !== 'custom') throw new Error('expected a flow geometry tween');
    const draw = () => [body.getAttribute('d'), casing.getAttribute('d')];
    tween.apply(0.5);
    const midpoint = flowShapeFromPath(mark.centerline, {
      width: mark.strokeWidth,
      startWidth: mark.startWidth,
      arrow: mark.arrow,
      scale: 1.5,
    }).shape;
    expect(draw()).toEqual([midpoint, midpoint]);
    tween.apply(1);
    expect(draw()).toEqual(settled);
    tween.final();
    expect(draw()).toEqual(settled);
  });

  it.each([
    60, 61,
  ])('keeps a bundle morph and its interrupted drawing stable with %i other unbundled flows', (count) => {
    const layout = compileGeoMap(
      planarFlowSpec([{ id: 'route', from: 'A', to: 'C', volume: 40 }]),
      SIZE,
    );
    const [mark] = layout.lineMarks;
    const others = Array.from({ length: count }, (_, i) => ({ ...mark, key: `other-${i}` }));
    const previous = { ...layout, lineMarks: [mark, ...others] };
    const next = { ...layout, lineMarks: [{ ...mark, bundled: true }, ...others] };
    const svg = renderMapSVG(next);
    const host = createContainer(SIZE.width, SIZE.height);
    const paint = (root: SVGElement) => [
      findLineGroup(root, 'route')?.querySelector('.oc-map-line-path')?.getAttribute('d'),
      findLineCasing(root, 'route')?.getAttribute('d'),
    ];
    host.appendChild(svg);
    try {
      applyMapCamera(svg, { cx: 100, cy: 100, k: 2 }, next);
      clock.pump(0);
      clock.pump(16);
      const [morph] = buildLineTweens(previous, next, svg);
      if (morph?.kind !== 'custom') throw new Error('expected bundle morph');
      morph.apply(0.5);
      const drawn = paint(svg);
      applyMapCamera(svg, { cx: 100, cy: 100, k: 4 }, next);
      expect(paint(svg)).toEqual(drawn);
      const snapshot = captureLineSnapshot(svg);

      const interrupted = renderMapSVG(previous);
      svg.replaceWith(interrupted);
      applyMapCamera(interrupted, { cx: 100, cy: 100, k: 4 }, previous);
      const [returnTween] = buildLineTweens(next, previous, interrupted, { snapshot });
      if (returnTween?.kind !== 'custom') throw new Error('expected interrupted bundle morph');
      returnTween.apply(0);
      expect(paint(interrupted)).toEqual(drawn);
      clock.pump(32);
      clock.pump(48);
      returnTween.final();
      const settled = flowShapeFromPath(mark.centerline, {
        width: mark.strokeWidth,
        startWidth: mark.startWidth,
        arrow: mark.arrow,
        scale: 4,
      }).shape;
      expect(paint(interrupted)).toEqual([settled, settled]);
    } finally {
      host.remove();
    }
  });

  it('returns a moving survivor to its earlier outline zoom after a dense wheel burst', () => {
    const rows = Array.from({ length: 61 }, (_, i) => ({
      id: `route-${i}`,
      from: 'A',
      to: 'C',
      volume: 20,
    }));
    const { chart, container } = mount(planarFlowSpec(rows));
    const zoom = (k: number) => chart.setCamera({ ...chart.getCamera(), k });
    zoom(2);
    clock.pump(0);
    clock.pump(16);
    chart.update(planarFlowSpec([{ ...rows[0], to: 'D' }, ...rows.slice(1)]));
    clock.pump(32);
    clock.pump(48);
    zoom(3);
    zoom(4);
    clock.pump(500);
    zoom(2);
    clock.pump(516);
    clock.pump(532);
    const mark = markByKey(chart.layout, 'route-0');
    const shape = flowShapeFromPath(mark.centerline, {
      width: mark.strokeWidth,
      startWidth: mark.startWidth,
      arrow: mark.arrow,
      scale: 2,
    }).shape;
    expect([
      findLineGroup(container, mark.key)?.querySelector('.oc-map-line-path')?.getAttribute('d'),
      findLineCasing(container, mark.key)?.getAttribute('d'),
    ]).toEqual([shape, shape]);
  });

  it('paints an exiting flow at the new root zoom before its fade', () => {
    const rows = Array.from({ length: 62 }, (_, i) => ({
      id: `route-${i}`,
      from: 'A',
      to: 'C',
      volume: 20,
    }));
    const { chart, container } = mount(planarFlowSpec(rows));
    const mark = markByKey(chart.layout, 'route-0');
    chart.setCamera({ ...chart.getCamera(), k: 4 });
    expect(
      findLineGroup(container, mark.key)?.querySelector('.oc-map-line-path')?.getAttribute('d'),
    ).toBe(mark.shape);
    chart.update(planarFlowSpec(rows.slice(1)));
    const paint = () => [
      container.querySelector('.oc-map-line-exit .oc-map-line-path')?.getAttribute('d'),
      container.querySelector(GHOST_CASING)?.getAttribute('d'),
      container.querySelector(GHOST_CASING)?.getAttribute('stroke-width'),
    ];
    const shape = flowShapeFromPath(mark.centerline, {
      width: mark.strokeWidth,
      startWidth: mark.startWidth,
      arrow: mark.arrow,
      scale: 4,
    }).shape;
    expect(paint()).toEqual([shape, shape, '0.5']);
    clock.pump(0);
    clock.pump(64);
    expect(paint()).toEqual([shape, shape, '0.5']);
  });

  it('settles a dense set of exiting flows after the camera stops changing zoom', () => {
    const rows = Array.from({ length: 61 }, (_, i) => ({
      id: `route-${i}`,
      from: 'A',
      to: 'C',
      volume: 20,
    }));
    const { chart, container } = mount(planarFlowSpec(rows));
    const marks = chart.layout.lineMarks;
    chart.update(planarFlowSpec([]));
    const paint = (selector: string) =>
      [...container.querySelectorAll(selector)].map((path) => path.getAttribute('d'));
    const ghosts = '.oc-map-line-exit .oc-map-line-path';
    expect(paint(ghosts)).toEqual(marks.map(({ shape }) => shape));
    chart.setCamera({ ...chart.getCamera(), k: 2 });
    chart.setCamera({ ...chart.getCamera(), k: 4 });
    clock.pump(0);
    expect(paint(ghosts)).toEqual(marks.map(({ shape }) => shape));
    expect(paint(GHOST_CASING)).toEqual(paint(ghosts));
    clock.pump(16);
    expect(paint(ghosts)).toEqual(
      marks.map(
        (mark) =>
          flowShapeFromPath(mark.centerline, {
            width: mark.strokeWidth,
            startWidth: mark.startWidth,
            arrow: mark.arrow,
            scale: 4,
          }).shape,
      ),
    );
    expect(paint(GHOST_CASING)).toEqual(paint(ghosts));
    const { update, exit } = chart.layout.animation!;
    clock.pump(updateTimeline(update!, exit ?? { duration: 0 }, true).totalMs + 1);
    expect(paint(ghosts)).toEqual([]);
    expect(paint(GHOST_CASING)).toEqual([]);
  });

  it('tweens a lines-only data update on a basemap without a region join or points', () => {
    const before: GeoMapSpec = {
      ...planarFlowSpec([{ id: 'flight', from: 'A', to: 'C', volume: 20 }]),
      data: [],
      encoding: {},
    };
    const after = {
      ...before,
      lines: { ...before.lines!, data: [{ id: 'flight', from: 'A', to: 'D', volume: 80 }] },
    };
    const { chart, container } = mount(before);
    const regionPaths = () =>
      [...container.querySelectorAll('.oc-map-feature')].map((path) => path.getAttribute('d'));
    const basemap = regionPaths();
    const from = markByKey(chart.layout, 'flight');

    chart.update(after);
    const to = markByKey(chart.layout, 'flight');
    const path = findLineGroup(container, 'flight')!.querySelector('.oc-map-line-path')!;
    expect(path.getAttribute('d')).toBe(from.shape);
    expect(regionPaths()).toEqual(basemap);
    expect(container.querySelector('.oc-map-point')).toBeNull();

    clock.pump(0);
    clock.pump(80);
    expect(path.getAttribute('d')).toBe(
      flowShapeFromPath(cubicPath(lerpCubic(from.cubic!, to.cubic!, 0.5)), {
        width: (from.strokeWidth + to.strokeWidth) / 2,
        startWidth: (from.startWidth + to.startWidth) / 2,
        arrow: to.arrow,
      }).shape,
    );
    clock.pump(500);
    expect(path.getAttribute('d')).toBe(to.shape);
  });

  it('fades in the first flows when an empty map receives its boundaries and line data', () => {
    const initialized = planarFlowSpec([{ id: 'first', from: 'A', to: 'D', volume: 80 }]);
    const empty: GeoMapSpec = {
      ...initialized,
      geo: { ...initialized.geo, features: { type: 'FeatureCollection', features: [] } },
      lines: { ...initialized.lines!, data: [] },
    };
    const { chart, container } = mount(empty);
    expect(container.querySelector('.oc-map-feature, .oc-map-point, .oc-map-line')).toBeNull();
    chart.update(initialized);
    const body = findLineGroup(container, 'first')!;
    const casing = findLineCasing(container, 'first')!;
    expect([body, casing].map((el) => el.getAttribute('opacity'))).toEqual(['0', '0']);
    clock.pump(0);
    clock.pump(500);
    expect([body, casing].map((el) => el.getAttribute('opacity'))).toEqual([null, null]);
  });

  it('starts an arrow-setting update at the drawn outline and settles on the new head', () => {
    const rows = [{ id: 'route', from: 'A', to: 'C', volume: 50 }];
    const { chart, container } = mount(planarFlowSpec(rows, { arrow: false }));
    const from = markByKey(chart.layout, 'route');
    chart.update(planarFlowSpec(rows, { arrow: true }));
    const to = markByKey(chart.layout, 'route');
    const group = findLineGroup(container, 'route')!;
    const body = group.querySelector('.oc-map-line-path')!;
    const casing = findLineCasing(container, 'route')!;
    expect([body.getAttribute('d'), casing.getAttribute('d')]).toEqual([from.shape, from.shape]);
    clock.pump(0);
    clock.pump(500);
    expect([body.getAttribute('d'), casing.getAttribute('d')]).toEqual([to.shape, to.shape]);
  });

  it('keeps a surviving root flow when an inset is added or removed', () => {
    const before = planarFlowSpec([{ id: 'route', from: 'A', to: 'C', volume: 20 }]);
    const changed = planarFlowSpec([{ id: 'route', from: 'A', to: 'D', volume: 80 }]);
    const withInset: GeoMapSpec = {
      ...changed,
      geo: {
        ...changed.geo,
        insets: [
          {
            id: 'copy',
            label: 'Inset copy',
            featureIds: ['B'],
            placement: 'bottom-left',
            width: 100,
            removeFromMain: false,
          },
        ],
      },
    };
    const { chart, container } = mount(before);
    for (const spec of [withInset, before]) {
      const from = markByKey(chart.layout, 'route');
      chart.update(spec);
      const to = markByKey(chart.layout, 'route');
      const group = findLineGroup(container, 'route')!;
      const body = group.querySelector('.oc-map-line-path')!;
      expect(group.getAttribute('opacity')).toBeNull();
      expect(container.querySelector('.oc-ghost')).toBeNull();
      expect(body.getAttribute('d')).toBe(from.shape);
      clock.pump(0);
      clock.pump(500);
      expect(body.getAttribute('d')).toBe(to.shape);
    }
  });

  it('rebuilds surviving body, casing and hit paths from the midpoint cubic and widths at p=0.5 and lands on mark.shape', () => {
    const spec1 = planarFlowSpec([
      { id: 'widen', from: 'A', to: 'B', volume: 20 },
      { id: 'move', from: 'A', to: 'C', volume: 60 },
    ]);
    const spec2 = planarFlowSpec([
      { id: 'widen', from: 'A', to: 'B', volume: 90 },
      { id: 'move', from: 'A', to: 'D', volume: 60 },
    ]);

    const { container, chart } = mount(spec1);
    const prevLayout = chart.layout;
    chart.update(spec2);
    const nextLayout = chart.layout;

    // Synchronous from-state before first rAF, with transitions held off.
    for (const key of ['widen', 'move']) {
      const prevMark = markByKey(prevLayout, key);
      const group = findLineGroup(container, key)! as SVGElement;
      const body = group.querySelector('.oc-map-line-path')! as SVGElement;
      const casing = findLineCasing(container, key)! as SVGElement;
      const hit = group.querySelector('.oc-map-line-hit')! as SVGElement;
      expect(body.getAttribute('d')).toBe(prevMark.shape);
      expect(casing.getAttribute('d')).toBe(prevMark.shape);
      expect(hit.getAttribute('d')).toBe(prevMark.centerline);
      expect(group.style.transition).toBe('none');
      expect(body.style.transition).toBe('none');
      expect(casing.style.transition).toBe('none');
      expect(hit.style.transition).toBe('none');
    }

    // Default `smooth` (`glide`) curve reaches position === 0.5 at t = 0.2 (80ms of 400ms).
    const updatePhase = nextLayout.animation!.update!;
    expect(sampleMotion(updatePhase, 80).position).toBe(0.5);

    clock.pump(0);
    clock.pump(80);

    for (const key of ['widen', 'move']) {
      const prevMark = markByKey(prevLayout, key);
      const nextMark = markByKey(nextLayout, key);
      const midCubic = lerpCubic(prevMark.cubic!, nextMark.cubic!, 0.5);
      const midCenterline = cubicPath(midCubic);
      const midWidth = (prevMark.strokeWidth + nextMark.strokeWidth) / 2;
      const midStartWidth = (prevMark.startWidth + nextMark.startWidth) / 2;
      const expected = flowShapeFromPath(midCenterline, {
        width: midWidth,
        startWidth: midStartWidth,
        arrow: nextMark.arrow,
        scale: 1,
      }).shape;

      const group = findLineGroup(container, key)!;
      const body = group.querySelector('.oc-map-line-path')!;
      const casing = findLineCasing(container, key)!;
      const hit = group.querySelector('.oc-map-line-hit')!;

      expect(body.getAttribute('d')).toBe(expected);
      expect(casing.getAttribute('d')).toBe(expected);
      expect(hit.getAttribute('d')).toBe(midCenterline);
      // Must rebuild from cubic, never string-interpolate `shape`.
      expect(body.getAttribute('d')).not.toBe(
        interpolateString(prevMark.shape, nextMark.shape)(0.5),
      );
    }

    // At the end: equals nextMark.shape and nextMark.centerline verbatim, transitions restored.
    clock.pump(500);
    for (const key of ['widen', 'move']) {
      const nextMark = markByKey(nextLayout, key);
      const group = findLineGroup(container, key)! as SVGElement;
      const body = group.querySelector('.oc-map-line-path')! as SVGElement;
      const casing = findLineCasing(container, key)! as SVGElement;
      const hit = group.querySelector('.oc-map-line-hit')! as SVGElement;

      expect(body.getAttribute('d')).toBe(nextMark.shape);
      expect(casing.getAttribute('d')).toBe(nextMark.shape);
      expect(hit.getAttribute('d')).toBe(nextMark.centerline);
      expect(group.style.transition).toBe('');
      expect(body.style.transition).toBe('');
      expect(casing.style.transition).toBe('');
      expect(hit.style.transition).toBe('');
    }
  });

  it('fades entering lines from 0 to 1, ghosts exiting body and casing, and clears ghosts on completion or cancel', () => {
    const spec1 = planarFlowSpec([
      { id: 'stay', from: 'A', to: 'B', volume: 40 },
      { id: 'leave', from: 'B', to: 'C', volume: 80 },
    ]);
    const spec2 = planarFlowSpec([
      { id: 'stay', from: 'A', to: 'B', volume: 80 },
      { id: 'arrive', from: 'A', to: 'D', volume: 50 },
    ]);

    const { container, chart } = mount(spec1);
    chart.update(spec2);

    // Entering line starts at opacity 0 synchronously.
    const entering = findLineGroup(container, 'arrive')!;
    expect(entering.getAttribute('opacity')).toBe('0');

    // Exiting line creates a ghost with body & casing, aria-hidden, no data-key/data-line-key.
    const ghosts = container.querySelectorAll('.oc-ghost');
    for (const ghost of ghosts) {
      expect(ghost.getAttribute('aria-hidden')).toBe('true');
      expect(ghost.getAttribute('pointer-events')).toBe('none');
      expect(ghost.hasAttribute('data-key')).toBe(false);
      expect(ghost.hasAttribute('data-line-key')).toBe(false);
      for (const child of ghost.querySelectorAll('*')) {
        expect(child.hasAttribute('data-key')).toBe(false);
        expect(child.hasAttribute('data-line-key')).toBe(false);
      }
    }
    expect(container.querySelector('.oc-ghost .oc-map-line-path')).not.toBeNull();
    expect(container.querySelector(GHOST_CASING)).not.toBeNull();

    const timeline = updateTimeline(
      chart.layout.animation!.update!,
      chart.layout.animation!.exit ?? { duration: 0 },
      true,
    );

    // Mid-exit: ghost fades below 1; entering line still at 0.
    clock.pump(0);
    clock.pump(Math.round((chart.layout.animation!.exit?.duration ?? 120) / 2));
    expect(Number(ghosts[0].getAttribute('opacity') ?? 1)).toBeLessThan(1);
    expect(entering.getAttribute('opacity')).toBe('0');

    // Mid-enter: entering opacity between 0 and 1.
    clock.pump(Math.round(timeline.enterDelayMs + timeline.enterMs / 2));
    const midOpacity = Number(entering.getAttribute('opacity'));
    expect(midOpacity).toBeGreaterThan(0);
    expect(midOpacity).toBeLessThan(1);

    // Completion: ghosts removed, entering opacity restored to 1 (attribute removed).
    clock.pump(timeline.totalMs + 100);
    expect(container.querySelectorAll('.oc-ghost')).toHaveLength(0);
    expect(Number(entering.getAttribute('opacity') ?? 1)).toBe(1);

    // Cancel path (resize / destroy / setTheme): removes ghosts immediately and snaps.
    chart.update(spec1);
    expect(container.querySelector('.oc-ghost .oc-map-line-path')).not.toBeNull();
    expect(container.querySelector(GHOST_CASING)).not.toBeNull();
    expect(findLineGroup(container, 'leave')!.getAttribute('opacity')).toBe('0');
    clock.pump(0);
    clock.pump(40);
    chart.resize();
    expect(container.querySelectorAll('.oc-ghost')).toHaveLength(0);
    expect(Number(findLineGroup(container, 'leave')!.getAttribute('opacity') ?? 1)).toBe(1);

    // Removing all lines still ghosts and cleans up.
    const emptyLinesSpec: GeoMapSpec = { ...spec1, lines: { ...spec1.lines!, data: [] } };
    chart.update(emptyLinesSpec);
    expect(container.querySelector('.oc-ghost .oc-map-line-path')).not.toBeNull();
    expect(container.querySelector(GHOST_CASING)).not.toBeNull();
    chart.setTheme({ darkMode: 'force' });
    expect(container.querySelectorAll('.oc-ghost')).toHaveLength(0);
  });

  it('settles a flow update and clears both ghosts when the mounted map is destroyed', () => {
    const stay = { id: 'stay', from: 'A', to: 'C', volume: 20 };
    const leave = { id: 'leave', from: 'B', to: 'D', volume: 80 };
    const { chart, container } = mount(planarFlowSpec([stay, leave]));
    chart.update(planarFlowSpec([{ ...stay, volume: 80 }]));
    const root = container.querySelector('svg.oc-map')!;
    const final = markByKey(chart.layout, 'stay');
    const body = findLineGroup(root, 'stay')!.querySelector('.oc-map-line-path')!;
    expect(root.querySelector(GHOST_CASING)).not.toBeNull();
    expect(body.getAttribute('d')).not.toBe(final.shape);

    chart.destroy();
    expect(container.querySelector('svg.oc-map')).toBeNull();
    expect(root.querySelector('.oc-ghost')).toBeNull();
    expect(body.getAttribute('d')).toBe(final.shape);
    clock.pump(0);
    clock.pump(500);
    expect(body.getAttribute('d')).toBe(final.shape);
  });

  it('retargets from the t=0.4 drawn geometry without jumping when interrupted by a third layout', () => {
    const spec1 = planarFlowSpec([{ id: 'flow', from: 'A', to: 'B', volume: 20 }]);
    const spec2 = planarFlowSpec([{ id: 'flow', from: 'A', to: 'C', volume: 90 }]);
    const spec3 = planarFlowSpec([{ id: 'flow', from: 'A', to: 'D', volume: 50 }]);

    const { container, chart } = mount(spec1);
    const layout1 = chart.layout;
    chart.update(spec2);
    const layout2 = chart.layout;

    // Advance first tween to t=0.4 (160ms of 400ms).
    const p04 = sampleMotion(layout2.animation!.update!, 160).position;
    clock.pump(0);
    clock.pump(160);

    const mark1 = markByKey(layout1, 'flow');
    const mark2 = markByKey(layout2, 'flow');
    const drawnCubic = lerpCubic(mark1.cubic!, mark2.cubic!, p04);
    const drawnWidth = mark1.strokeWidth + (mark2.strokeWidth - mark1.strokeWidth) * p04;
    const drawnStartWidth = mark1.startWidth + (mark2.startWidth - mark1.startWidth) * p04;
    const drawnCenterline = cubicPath(drawnCubic);
    const drawnShape = flowShapeFromPath(drawnCenterline, {
      width: drawnWidth,
      startWidth: drawnStartWidth,
      arrow: mark2.arrow,
      scale: 1,
    }).shape;

    const bodyBefore = findLineGroup(container, 'flow')!.querySelector('.oc-map-line-path')!;
    expect(bodyBefore.getAttribute('d')).toBe(drawnShape);

    // Interrupt at t=0.4 with spec3.
    chart.update(spec3);
    const layout3 = chart.layout;
    const mark3 = markByKey(layout3, 'flow');

    // Immediately after interrupt (before first frame): drawn geometry matches t=0.4 exactly, no jump.
    const bodyAfter = findLineGroup(container, 'flow')!.querySelector('.oc-map-line-path')!;
    const casingAfter = findLineCasing(container, 'flow')!;
    const hitAfter = findLineGroup(container, 'flow')!.querySelector('.oc-map-line-hit')!;
    expect(bodyAfter.getAttribute('d')).toBe(drawnShape);
    expect(casingAfter.getAttribute('d')).toBe(drawnShape);
    expect(hitAfter.getAttribute('d')).toBe(drawnCenterline);

    // Mid-way through second tween (p = 0.5 at 80ms): interpolates from t=0.4 state to layout3.
    clock.pump(0);
    clock.pump(80);
    const midCubic2 = lerpCubic(drawnCubic, mark3.cubic!, 0.5);
    const midCenterline2 = cubicPath(midCubic2);
    const midShape2 = flowShapeFromPath(midCenterline2, {
      width: (drawnWidth + mark3.strokeWidth) / 2,
      startWidth: (drawnStartWidth + mark3.startWidth) / 2,
      arrow: mark3.arrow,
      scale: 1,
    }).shape;
    expect(bodyAfter.getAttribute('d')).toBe(midShape2);
    expect(casingAfter.getAttribute('d')).toBe(midShape2);
    expect(hitAfter.getAttribute('d')).toBe(midCenterline2);

    // Settles on mark3.shape.
    clock.pump(500);
    expect(bodyAfter.getAttribute('d')).toBe(mark3.shape);
    expect(casingAfter.getAttribute('d')).toBe(mark3.shape);
    expect(hitAfter.getAttribute('d')).toBe(mark3.centerline);
  });

  it('preserves the t=0.4 drawn shape on an exit ghost when an interrupted line is removed', () => {
    const spec1 = planarFlowSpec([{ id: 'flow', from: 'A', to: 'B', volume: 20 }]);
    const spec2 = planarFlowSpec([{ id: 'flow', from: 'A', to: 'C', volume: 90 }]);
    const spec3 = planarFlowSpec([]);

    const { container, chart } = mount(spec1);
    chart.update(spec2);
    clock.pump(0);
    clock.pump(160);
    const drawnAt04 = findLineGroup(container, 'flow')!
      .querySelector('.oc-map-line-path')!
      .getAttribute('d')!;

    chart.update(spec3);
    const ghostBody = container.querySelector('.oc-ghost .oc-map-line-path')!;
    const ghostCasing = container.querySelector(GHOST_CASING)!;
    expect(ghostBody.getAttribute('d')).toBe(drawnAt04);
    expect(ghostCasing.getAttribute('d')).toBe(drawnAt04);
  });

  it('draws a reversed straight flow through its collapsed midpoint and retargets from the collapse', () => {
    const straight = (from: string, to: string) =>
      planarFlowSpec([{ id: 'route', from, to, volume: 50 }], { curve: 'straight' });
    const { chart, container } = mount(straight('A', 'C'));
    const from = markByKey(chart.layout, 'route');
    chart.update(straight('C', 'A'));
    const to = markByKey(chart.layout, 'route');
    const readPaths = () => {
      const group = findLineGroup(container, 'route')!;
      return [
        group.querySelector('.oc-map-line-path')!.getAttribute('d'),
        findLineCasing(container, 'route')!.getAttribute('d'),
        group.querySelector('.oc-map-line-hit')!.getAttribute('d'),
      ];
    };
    const collapsed = cubicPath(lerpCubic(from.cubic!, to.cubic!, 0.5));
    clock.pump(0);
    clock.pump(80);
    expect(readPaths()).toEqual(['', '', collapsed]);
    chart.update(straight('A', 'D'));
    expect(readPaths()).toEqual(['', '', collapsed]);
    clock.pump(0);
    clock.pump(500);
    const final = markByKey(chart.layout, 'route');
    expect(readPaths()).toEqual([final.shape, final.shape, final.centerline]);
  });

  it('continues an interrupted enter fade for a surviving body and casing', () => {
    const a = { id: 'a', from: 'A', to: 'B', volume: 30 };
    const b = { id: 'b', from: 'C', to: 'D', volume: 70 };
    const { chart, container } = mount(planarFlowSpec([a]));
    chart.update(planarFlowSpec([a, b]));
    clock.pump(0);
    clock.pump(280);
    const opacity = () =>
      [findLineGroup(container, 'b')!, findLineCasing(container, 'b')!].map((el) =>
        Number(el.getAttribute('opacity') ?? 1),
      );
    const [sample] = opacity();
    expect(sample).toBeGreaterThan(0);
    expect(sample).toBeLessThan(1);
    chart.update(planarFlowSpec([a, { ...b, volume: 90 }]));
    expect(opacity()).toEqual([sample, sample]);
    clock.pump(0);
    clock.pump(80);
    expect(opacity()).toEqual([(1 + sample) / 2, (1 + sample) / 2]);
    clock.pump(500);
    expect(opacity()).toEqual([1, 1]);
  });

  it('counts each body and shared casing as a single line against maxMarks', () => {
    const a = { id: 'a', from: 'A', to: 'B', volume: 30 };
    const b = { id: 'b', from: 'C', to: 'D', volume: 70 };
    const c = { id: 'c', from: 'B', to: 'D', volume: 50 };
    const animation: AnimationSpec = { enter: false, update: { duration: 400, maxMarks: 1 } };
    const spec = (rows: FlowRow[]) => planarFlowSpec(rows, { animation });
    const { chart, container } = mount(spec([a]));
    const bElements = () => [findLineGroup(container, 'b')!, findLineCasing(container, 'b')!];
    chart.update(spec([a, b]));
    const bShape = markByKey(chart.layout, 'b').shape;
    expect(bElements().map((el) => el.getAttribute('opacity'))).toEqual(['0', '0']);
    clock.pump(0);
    clock.pump(500);
    expect(bElements().map((el) => el.getAttribute('opacity'))).toEqual([null, null]);
    chart.update(spec([a]));
    const ghostBody = container.querySelector('.oc-ghost .oc-map-line-path');
    const ghostCasing = container.querySelector(GHOST_CASING);
    expect([ghostBody?.getAttribute('d'), ghostCasing?.getAttribute('d')]).toEqual([
      bShape,
      bShape,
    ]);
    chart.update(spec([a, b, c]));
    expect(container.querySelector('.oc-ghost')).toBeNull();
    expect(
      [...bElements(), findLineGroup(container, 'c'), findLineCasing(container, 'c')].map((el) =>
        el?.getAttribute('opacity'),
      ),
    ).toEqual([null, null, null, null]);
  });

  it.each([
    false,
    true,
  ])('keeps exiting body and casing pairs aligned under zoom (remove all: %s)', (all) => {
    const a = { id: 'a', from: 'A', to: 'B', volume: 30 };
    const rows = [
      a,
      { id: 'b', from: 'C', to: 'D', volume: 70 },
      { id: 'c', from: 'B', to: 'D', volume: 50 },
    ];
    const { chart, container } = mount(planarFlowSpec(rows));
    const removed = chart.layout.lineMarks.filter((mark) => all || mark.key !== 'a');
    chart.update(planarFlowSpec(all ? [] : [a]));
    const paths = (selector: string) =>
      [...container.querySelectorAll(selector)].map((path) => path.getAttribute('d'));
    const body = () => paths('.oc-ghost .oc-map-line-path');
    const casings = () => paths(GHOST_CASING);
    expect(body()).toEqual(removed.map((mark) => mark.shape));
    expect(casings()).toEqual(body());
    clock.pump(0);
    chart.setCamera({ ...chart.getCamera(), k: 2 });
    expect(casings()).toEqual(body());
    clock.pump(50);
    expect(body()).toEqual(
      removed.map(
        (mark) =>
          flowShapeFromPath(mark.centerline, {
            width: mark.strokeWidth,
            startWidth: mark.startWidth,
            arrow: mark.arrow,
            scale: 2,
          }).shape,
      ),
    );
    expect(casings()).toEqual(body());
  });

  it('snaps great-circle lines and curve-kind changes without tweening', () => {
    // 1. Great-circle surviving line snaps.
    const gc1 = greatCircleSpec([{ id: 'route', from: 'W', to: 'E', volume: 30 }]);
    const gc2 = greatCircleSpec([{ id: 'route', from: 'W', to: 'S', volume: 90 }]);
    const { container: gcContainer, chart: gcChart } = mount(gc1);
    gcChart.update(gc2);

    const gcGroup = findLineGroup(gcContainer, 'route')! as SVGElement;
    const gcBody = gcGroup.querySelector('.oc-map-line-path')! as SVGElement;
    const gcInitialD = gcBody.getAttribute('d');
    expect(gcGroup.style.transition).toBe('');
    expect(gcBody.style.transition).toBe('');
    clock.pump(0);
    clock.pump(80);
    expect(gcBody.getAttribute('d')).toBe(gcInitialD);

    // 2. Curve-kind change (arc -> straight) snaps.
    const arcSpec = planarFlowSpec([{ id: 'flip', from: 'A', to: 'C', volume: 30 }], {
      curve: 'arc',
    });
    const straightSpec = planarFlowSpec([{ id: 'flip', from: 'A', to: 'D', volume: 90 }], {
      curve: 'straight',
    });
    const { container: flipContainer, chart: flipChart } = mount(arcSpec);
    flipChart.update(straightSpec);

    const flipGroup = findLineGroup(flipContainer, 'flip')! as SVGElement;
    const flipBody = flipGroup.querySelector('.oc-map-line-path')! as SVGElement;
    const flipInitialD = flipBody.getAttribute('d');
    expect(flipGroup.style.transition).toBe('');
    expect(flipBody.style.transition).toBe('');
    clock.pump(0);
    clock.pump(80);
    expect(flipBody.getAttribute('d')).toBe(flipInitialD);
  });

  it('drives separate casings in g.oc-map-line-casings for surviving, entering and exiting lines', () => {
    const specialKey = 'A"1[x]|B';
    const layout1 = compileGeoMap(
      planarFlowSpec([
        { id: specialKey, from: 'A', to: 'B', volume: 20 },
        { id: 'exit"line', from: 'B', to: 'C', volume: 80 },
      ]),
      SIZE,
    );
    const layout2 = compileGeoMap(
      planarFlowSpec([
        { id: specialKey, from: 'A', to: 'D', volume: 90 },
        { id: 'enter[line]', from: 'C', to: 'D', volume: 50 },
      ]),
      SIZE,
    );

    const svg1 = renderMapSVG(layout1, { animate: false });
    const svg2 = renderMapSVG(layout2, { animate: false });
    document.body.appendChild(svg2);

    // Confirm shared casings layer structure before running transition.
    const casingsLayer2 = svg2.querySelector('.oc-map-lines > .oc-map-line-casings')!;
    expect(casingsLayer2).not.toBeNull();
    expect(findLineGroup(svg2, specialKey)!.querySelector('.oc-map-line-casing')).toBeNull();

    const snap = captureMapSnapshot(svg1);
    const handle = runMapFillTransition(
      svg2,
      snap,
      { update: { duration: 400 }, exit: { duration: 120 } },
      { prevLayout: layout1, nextLayout: layout2 },
    );

    // Exiting line ghosts BOTH its body (in .oc-map-lines) AND its casing (in .oc-map-line-casings).
    const casingGhosts = casingsLayer2.querySelectorAll('.oc-map-line-casing.oc-ghost');
    const bodyGhosts = svg2.querySelectorAll('.oc-map-line-exit.oc-ghost');
    const removed = markByKey(layout1, 'exit"line');
    expect([...casingGhosts].map((ghost) => ghost.getAttribute('d'))).toEqual([removed.shape]);
    expect(
      [...bodyGhosts].map((ghost) => ghost.querySelector('.oc-map-line-path')?.getAttribute('d')),
    ).toEqual([removed.shape]);
    for (const ghost of [casingGhosts[0], bodyGhosts[0]]) {
      expect(ghost.getAttribute('aria-hidden')).toBe('true');
      expect(ghost.getAttribute('pointer-events')).toBe('none');
      expect(ghost.hasAttribute('data-key')).toBe(false);
      expect(ghost.hasAttribute('data-line-key')).toBe(false);
    }

    // Entering line fades BOTH its group and its separate casing from opacity 0.
    const enterGroup = findLineGroup(svg2, 'enter[line]')!;
    const enterCasing = findLineCasing(svg2, 'enter[line]')!;
    expect(enterGroup.getAttribute('opacity')).toBe('0');
    expect(enterCasing.getAttribute('opacity')).toBe('0');

    // Surviving line's separate casing follows its body at p = 0.5 (after exit hold).
    const prevMark = markByKey(layout1, specialKey);
    const nextMark = markByKey(layout2, specialKey);
    const timeline = updateTimeline({ duration: 400 }, { duration: 120 }, true);
    clock.pump(0);
    clock.pump(60);
    const exitOpacity = String(1 - sampleMotion({ duration: 120 }, 60).position);
    expect([casingGhosts[0], bodyGhosts[0]].map((ghost) => ghost.getAttribute('opacity'))).toEqual([
      exitOpacity,
      exitOpacity,
    ]);
    clock.pump(timeline.updateDelayMs + 80);

    const midCubic = lerpCubic(prevMark.cubic!, nextMark.cubic!, 0.5);
    const expectedMid = flowShapeFromPath(cubicPath(midCubic), {
      width: (prevMark.strokeWidth + nextMark.strokeWidth) / 2,
      startWidth: (prevMark.startWidth + nextMark.startWidth) / 2,
      arrow: nextMark.arrow,
      scale: 1,
    }).shape;
    const surviveBody = findLineGroup(svg2, specialKey)!.querySelector('.oc-map-line-path')!;
    const surviveCasing = findLineCasing(svg2, specialKey)!;
    expect(surviveCasing.parentElement).toBe(casingsLayer2);
    expect(surviveBody.getAttribute('d')).toBe(expectedMid);
    expect(surviveCasing.getAttribute('d')).toBe(expectedMid);

    // At completion: both ghosts removed, entering opacity restored, surviving casing on nextMark.shape.
    clock.pump(timeline.totalMs + 50);
    expect(svg2.querySelectorAll('.oc-ghost')).toHaveLength(0);
    expect(Number(enterGroup.getAttribute('opacity') ?? 1)).toBe(1);
    expect(Number(enterCasing.getAttribute('opacity') ?? 1)).toBe(1);
    expect(surviveBody.getAttribute('d')).toBe(nextMark.shape);
    expect(surviveCasing.getAttribute('d')).toBe(nextMark.shape);
    expect(handle.running).toBe(false);

    // Cancel removes both casing and body ghosts immediately.
    const svg3 = renderMapSVG(layout2, { animate: false });
    const cancelHandle = runMapFillTransition(
      svg3,
      snap,
      { update: { duration: 400 }, exit: { duration: 120 } },
      { prevLayout: layout1, nextLayout: layout2 },
    );
    expect(svg3.querySelectorAll('.oc-map-line-casing.oc-ghost')).toHaveLength(1);
    expect(svg3.querySelectorAll('.oc-map-line-exit.oc-ghost')).toHaveLength(1);
    cancelHandle.cancel();
    expect(svg3.querySelectorAll('.oc-ghost')).toHaveLength(0);
  });

  it('uses camera scale k=2 for non-bundled lines and keeps bundled lines at scale 1', () => {
    const spec1 = planarFlowSpec([{ id: 'zoomed', from: 'A', to: 'C', volume: 20 }], {
      arrow: true,
    });
    const spec2 = planarFlowSpec([{ id: 'zoomed', from: 'A', to: 'D', volume: 90 }], {
      arrow: true,
    });

    const { container, chart } = mount(spec1);
    const prevLayout = chart.layout;
    chart.setCamera({
      cx: prevLayout.mapSize.width / 2,
      cy: prevLayout.mapSize.height / 2,
      k: 2,
    });
    chart.update(spec2);
    const nextLayout = chart.layout;

    clock.pump(0);
    clock.pump(80); // p = 0.5 on smooth curve

    const prevMark = markByKey(prevLayout, 'zoomed');
    const nextMark = markByKey(nextLayout, 'zoomed');
    const midCubic = lerpCubic(prevMark.cubic!, nextMark.cubic!, 0.5);
    const midCenterline = cubicPath(midCubic);
    const midWidth = (prevMark.strokeWidth + nextMark.strokeWidth) / 2;
    const midStartWidth = (prevMark.startWidth + nextMark.startWidth) / 2;

    const expectedAtK2 = flowShapeFromPath(midCenterline, {
      width: midWidth,
      startWidth: midStartWidth,
      arrow: nextMark.arrow,
      scale: 2,
    }).shape;
    const unscaledShape = flowShapeFromPath(midCenterline, {
      width: midWidth,
      startWidth: midStartWidth,
      arrow: nextMark.arrow,
      scale: 1,
    }).shape;
    const dividedWidthsShape = flowShapeFromPath(midCenterline, {
      width: midWidth / 2,
      startWidth: midStartWidth / 2,
      arrow: nextMark.arrow,
      scale: 1,
    }).shape;

    const body = findLineGroup(container, 'zoomed')!.querySelector('.oc-map-line-path')!;
    const casing = findLineCasing(container, 'zoomed')!;
    expect(body.getAttribute('d')).toBe(expectedAtK2);
    expect(casing.getAttribute('d')).toBe(expectedAtK2);
    expect(body.getAttribute('d')).not.toBe(unscaledShape);
    // Dividing widths by k instead of passing `scale: k` swells the arrowhead.
    expect(body.getAttribute('d')).not.toBe(dividedWidthsShape);

    // At the end, final shape is also at scale: 2.
    clock.pump(500);
    const expectedFinalAtK2 = flowShapeFromPath(nextMark.centerline, {
      width: nextMark.strokeWidth,
      startWidth: nextMark.startWidth,
      arrow: nextMark.arrow,
      scale: 2,
    }).shape;
    expect(body.getAttribute('d')).toBe(expectedFinalAtK2);
    expect(casing.getAttribute('d')).toBe(expectedFinalAtK2);

    // Bundled line at k = 2 does NOT counter-scale (stays at scale: 1).
    const bundled1: GeoMapLayout = {
      ...prevLayout,
      lineMarks: [{ ...prevMark, bundled: true }],
    };
    const bundled2: GeoMapLayout = {
      ...nextLayout,
      lineMarks: [{ ...nextMark, bundled: true }],
    };
    const bundledSvg = renderMapSVG(bundled2, { animate: false });
    applyMapCamera(
      bundledSvg,
      { cx: bundled2.mapSize.width / 2, cy: bundled2.mapSize.height / 2, k: 2 },
      bundled2,
    );
    const bundledTweens = buildLineTweens(bundled1, bundled2, bundledSvg);
    runElementTweens(bundledTweens, { update: { duration: 400 } });
    clock.pump(0);
    clock.pump(80);
    const bundledBody = findLineGroup(bundledSvg, 'zoomed')!.querySelector('.oc-map-line-path')!;
    expect(bundledBody.getAttribute('d')).toBe(unscaledShape);
    clock.pump(500);
    expect(bundledBody.getAttribute('d')).toBe(nextMark.shape);
  });

  it('uses the sampled geometry when the camera zooms immediately after an update or between frames', () => {
    const before = planarFlowSpec([{ id: 'route', from: 'A', to: 'C', volume: 20 }]);
    const after = planarFlowSpec([{ id: 'route', from: 'B', to: 'D', volume: 90 }]);
    const { chart, container } = mount(before);
    const from = markByKey(chart.layout, 'route');
    chart.update(after);
    const to = markByKey(chart.layout, 'route');
    const group = findLineGroup(container, 'route')!;
    const body = group.querySelector('.oc-map-line-path')!;
    const casing = findLineCasing(container, 'route')!;
    const drawn = () => [body.getAttribute('d'), casing.getAttribute('d')];

    chart.setCamera({ ...chart.getCamera(), k: 2 });
    const start = flowShapeFromPath(from.centerline, {
      width: from.strokeWidth,
      startWidth: from.startWidth,
      arrow: from.arrow,
      scale: 2,
    }).shape;
    expect(drawn()).toEqual([start, start]);

    clock.pump(0);
    expect(drawn()).toEqual([start, start]);
    clock.pump(80);
    chart.setCamera({ ...chart.getCamera(), k: 3 });
    const midpoint = flowShapeFromPath(cubicPath(lerpCubic(from.cubic!, to.cubic!, 0.5)), {
      width: (from.strokeWidth + to.strokeWidth) / 2,
      startWidth: (from.startWidth + to.startWidth) / 2,
      arrow: to.arrow,
      scale: 3,
    }).shape;
    expect(drawn()).toEqual([midpoint, midpoint]);

    clock.pump(500);
    chart.setCamera({ ...chart.getCamera(), k: 2 });
    const end = flowShapeFromPath(to.centerline, {
      width: to.strokeWidth,
      startWidth: to.startWidth,
      arrow: to.arrow,
      scale: 2,
    }).shape;
    expect(drawn()).toEqual([end, end]);
  });

  it('interpolates plain fill colors and swaps non-plain paints at the end without interpolating url()', () => {
    const base1 = compileGeoMap(
      planarFlowSpec([
        { id: 'plain', from: 'A', to: 'B', volume: 40 },
        { id: 'to-url', from: 'A', to: 'C', volume: 40 },
        { id: 'from-url', from: 'B', to: 'D', volume: 40 },
      ]),
      SIZE,
    );
    const base2 = compileGeoMap(
      planarFlowSpec([
        { id: 'plain', from: 'A', to: 'B', volume: 60 },
        { id: 'to-url', from: 'A', to: 'C', volume: 60 },
        { id: 'from-url', from: 'B', to: 'D', volume: 60 },
      ]),
      SIZE,
    );
    const layout1: GeoMapLayout = {
      ...base1,
      lineMarks: base1.lineMarks.map((m) =>
        m.key === 'plain'
          ? { ...m, stroke: '#ff0000' }
          : m.key === 'to-url'
            ? { ...m, stroke: '#00aa00' }
            : { ...m, stroke: 'url(#old-pat)' },
      ),
    };
    const layout2: GeoMapLayout = {
      ...base2,
      lineMarks: base2.lineMarks.map((m) =>
        m.key === 'plain'
          ? { ...m, stroke: '#0000ff' }
          : m.key === 'to-url'
            ? { ...m, stroke: 'url(#new-pat)' }
            : { ...m, stroke: '#336699' },
      ),
    };

    const svg1 = renderMapSVG(layout1, { animate: false });
    const svg2 = renderMapSVG(layout2, { animate: false });
    const gradient = document.createElementNS(SVG_NS, 'linearGradient');
    gradient.setAttribute('id', 'old-pat');
    const stop = document.createElementNS(SVG_NS, 'stop');
    stop.setAttribute('stop-color', 'red');
    gradient.appendChild(stop);
    svg1.querySelector('defs')!.appendChild(gradient);

    const tweens = buildLineTweens(layout1, layout2, svg2, {
      snapshot: captureLineSnapshot(svg1),
    });
    runElementTweens(tweens, { update: { duration: 400 } });

    const plainBody = findLineGroup(svg2, 'plain')!.querySelector('.oc-map-line-path')!;
    const toUrlBody = findLineGroup(svg2, 'to-url')!.querySelector('.oc-map-line-path')!;
    const fromUrlBody = findLineGroup(svg2, 'from-url')!.querySelector('.oc-map-line-path')!;

    // At t = 0 the previous paint still resolves in the new SVG.
    expect(plainBody.getAttribute('fill')).toBe(interpolateRgb('#ff0000', '#0000ff')(0));
    expect(toUrlBody.getAttribute('fill')).toBe('#00aa00');
    const heldPaint = fromUrlBody.getAttribute('fill')!;
    const heldGradient = [...svg2.querySelectorAll('linearGradient[id]')].find(
      (def) => `url(#${def.id})` === heldPaint,
    );
    expect(heldGradient?.querySelector('stop')?.getAttribute('stop-color')).toBe('red');

    clock.pump(0);
    clock.pump(80); // p = 0.5
    expect(plainBody.getAttribute('fill')).toBe(interpolateRgb('#ff0000', '#0000ff')(0.5));
    expect(toUrlBody.getAttribute('fill')).toBe('#00aa00');
    expect(fromUrlBody.getAttribute('fill')).toBe(heldPaint);

    clock.pump(500);
    expect(plainBody.getAttribute('fill')).toBe('#0000ff');
    expect(toUrlBody.getAttribute('fill')).toBe('url(#new-pat)');
    expect(fromUrlBody.getAttribute('fill')).toBe('#336699');
    expect(heldGradient?.parentNode).toBeNull();
  });

  it('interpolates browser-supported solid CSS colors outside the legacy RGB syntax', () => {
    const from = 'rgb(200 20 50)';
    const to = 'oklch(0.55 0.15 230)';
    const rows = [{ id: 'route', from: 'A', to: 'D', volume: 50 }];
    const { chart, container } = mount(planarFlowSpec(rows, { color: { value: from } }));
    chart.update(planarFlowSpec(rows, { color: { value: to } }));
    const body = findLineGroup(container, 'route')!.querySelector('.oc-map-line-path')!;
    expect(body.getAttribute('fill')).toBe(from);
    clock.pump(0);
    clock.pump(80);
    expect(body.getAttribute('fill')).toBe(`color-mix(in srgb, ${from} 50%, ${to})`);
    clock.pump(500);
    expect(body.getAttribute('fill')).toBe(to);
  });

  it('retargets an interrupted plain fill color tween from its t=0.4 color and never interpolates entering url() paints', () => {
    const base = compileGeoMap(
      planarFlowSpec([{ id: 'color-flow', from: 'A', to: 'B', volume: 50 }], {
        curve: 'straight',
      }),
      SIZE,
    );
    const baseMark = markByKey(base, 'color-flow');
    const layout1: GeoMapLayout = {
      ...base,
      lineMarks: [{ ...baseMark, stroke: '#ff0000' }],
    };
    const layout2: GeoMapLayout = {
      ...base,
      lineMarks: [{ ...baseMark, stroke: '#0000ff' }],
    };
    const layout3: GeoMapLayout = {
      ...base,
      lineMarks: [
        { ...baseMark, stroke: '#00ff00' },
        { ...baseMark, key: 'enter-url', stroke: 'url(#hatch-enter)' },
      ],
    };

    const svg1 = renderMapSVG(layout1, { animate: false });
    const svg2 = renderMapSVG(layout2, { animate: false });

    const handle1 = runElementTweens(
      buildLineTweens(layout1, layout2, svg2, { snapshot: captureLineSnapshot(svg1) }),
      { update: { duration: 400 } },
    );
    clock.pump(0);
    clock.pump(160); // t = 0.4
    const p04 = sampleMotion({ duration: 400 }, 160).position;
    const drawnColorAt04 = interpolateRgb('#ff0000', '#0000ff')(p04);
    expect(
      findLineGroup(svg2, 'color-flow')!.querySelector('.oc-map-line-path')!.getAttribute('fill'),
    ).toBe(drawnColorAt04);

    const snapAt04 = captureLineSnapshot(svg2);
    handle1.cancel();

    const svg3 = renderMapSVG(layout3, { animate: false });
    runElementTweens(buildLineTweens(layout2, layout3, svg3, { snapshot: snapAt04 }), {
      update: { duration: 400 },
    });

    const colorBody3 = findLineGroup(svg3, 'color-flow')!.querySelector('.oc-map-line-path')!;
    const enterGroup3 = findLineGroup(svg3, 'enter-url')!;
    const enterBody3 = enterGroup3.querySelector('.oc-map-line-path')!;
    // Retargeted color starts from t=0.4 RGB with zero jump; entering url() paint stays untouched.
    expect(colorBody3.getAttribute('fill')).toBe(interpolateRgb(drawnColorAt04, '#00ff00')(0));
    expect(enterGroup3.getAttribute('opacity')).toBe('0');
    expect(enterBody3.getAttribute('fill')).toBe('url(#hatch-enter)');

    clock.pump(0);
    clock.pump(80); // p = 0.5
    expect(colorBody3.getAttribute('fill')).toBe(interpolateRgb(drawnColorAt04, '#00ff00')(0.5));
    expect(enterBody3.getAttribute('fill')).toBe('url(#hatch-enter)');

    clock.pump(500);
    expect(colorBody3.getAttribute('fill')).toBe('#00ff00');
    expect(enterBody3.getAttribute('fill')).toBe('url(#hatch-enter)');
    expect(Number(enterGroup3.getAttribute('opacity') ?? 1)).toBe(1);
  });

  it('tweens straight lines and survives a rejected invalid update before a valid one', () => {
    const spec1 = planarFlowSpec([{ id: 's1', from: 'A', to: 'B', volume: 20 }], {
      curve: 'straight',
    });
    const spec2 = planarFlowSpec([{ id: 's1', from: 'A', to: 'D', volume: 80 }], {
      curve: 'straight',
    });

    const { container, chart } = mount(spec1);
    const prevLayout = chart.layout;
    const drawn = findLineGroup(container, 's1')!.outerHTML;

    // Invalid spec throws without corrupting the mounted map.
    expect(() =>
      chart.update({
        ...spec2,
        lines: { ...spec2.lines!, curve: 'not-a-curve' as 'arc' },
      }),
    ).toThrow('/lines/curve');
    expect(findLineGroup(container, 's1')!.outerHTML).toBe(drawn);

    // Subsequent valid update tweens straight line smoothly from prevLayout.
    chart.update(spec2);
    const nextLayout = chart.layout;
    clock.pump(0);
    clock.pump(80); // p = 0.5

    const prevMark = markByKey(prevLayout, 's1');
    const nextMark = markByKey(nextLayout, 's1');
    const midCubic = lerpCubic(prevMark.cubic!, nextMark.cubic!, 0.5);
    const expected = flowShapeFromPath(cubicPath(midCubic), {
      width: (prevMark.strokeWidth + nextMark.strokeWidth) / 2,
      startWidth: (prevMark.startWidth + nextMark.startWidth) / 2,
      arrow: nextMark.arrow,
      scale: 1,
    }).shape;

    const body = findLineGroup(container, 's1')!.querySelector('.oc-map-line-path')!;
    expect(body.getAttribute('d')).toBe(expected);
    clock.pump(500);
    expect(body.getAttribute('d')).toBe(nextMark.shape);
  });

  it('uses mark.arrow so a short line that grows past the arrowhead threshold gains its head during the tween', () => {
    const base = compileGeoMap(
      planarFlowSpec([{ id: 'grow', from: 'A', to: 'B', volume: 50 }], {
        curve: 'straight',
        arrow: true,
      }),
      SIZE,
    );
    const baseMark = markByKey(base, 'grow');
    const shortCubic: CubicPoints = [
      { x: 100, y: 100 },
      { x: 102, y: 100 },
      { x: 104, y: 100 },
      { x: 106, y: 100 },
    ];
    const longCubic: CubicPoints = [
      { x: 100, y: 100 },
      { x: 140, y: 100 },
      { x: 180, y: 100 },
      { x: 220, y: 100 },
    ];
    const shortCenter = cubicPath(shortCubic);
    const longCenter = cubicPath(longCubic);
    const shortGeo = flowShapeFromPath(shortCenter, {
      width: 4,
      startWidth: 1,
      arrow: true,
    });
    const longGeo = flowShapeFromPath(longCenter, {
      width: 4,
      startWidth: 1,
      arrow: true,
    });
    expect(shortGeo.head).toBeUndefined();
    expect(longGeo.head).toBeDefined();

    const prevLayout: GeoMapLayout = {
      ...base,
      lineMarks: [
        {
          ...baseMark,
          cubic: shortCubic,
          centerline: shortCenter,
          shape: shortGeo.shape,
          head: shortGeo.head,
          arrow: true,
          strokeWidth: 4,
          startWidth: 1,
        },
      ],
    };
    const nextLayout: GeoMapLayout = {
      ...base,
      lineMarks: [
        {
          ...baseMark,
          cubic: longCubic,
          centerline: longCenter,
          shape: longGeo.shape,
          head: undefined, // Even if head were omitted, mark.arrow: true drives the head.
          arrow: true,
          strokeWidth: 4,
          startWidth: 1,
        },
      ],
    };

    const svg = renderMapSVG(nextLayout, { animate: false });
    const tweens = buildLineTweens(prevLayout, nextLayout, svg);
    runElementTweens(tweens, { update: { duration: 400 } });
    clock.pump(0);
    clock.pump(80); // p = 0.5 -> length = 63px (well past 8px threshold)

    const midCubic = lerpCubic(shortCubic, longCubic, 0.5);
    const expectedWithArrow = flowShapeFromPath(cubicPath(midCubic), {
      width: 4,
      startWidth: 1,
      arrow: true,
    }).shape;
    const withoutArrow = flowShapeFromPath(cubicPath(midCubic), {
      width: 4,
      startWidth: 1,
      arrow: false,
    }).shape;

    const body = findLineGroup(svg, 'grow')!.querySelector('.oc-map-line-path')!;
    expect(body.getAttribute('d')).toBe(expectedWithArrow);
    expect(body.getAttribute('d')).not.toBe(withoutArrow);
  });

  it('snaps updates during a playing entrance, under reduced motion, and when update motion is off', () => {
    const animated: AnimationSpec = { update: { duration: 400 } };
    const spec1 = planarFlowSpec([{ id: 'a', from: 'A', to: 'B', volume: 20 }], {
      animation: animated,
    });
    const spec2 = planarFlowSpec([{ id: 'b', from: 'A', to: 'C', volume: 80 }], {
      animation: animated,
    });

    // Playing entrance: update snaps.
    const { container: enterContainer, chart: enterChart } = mount(spec1);
    expect(enterContainer.querySelector('svg.oc-animate')).not.toBeNull();
    enterChart.update(spec2);
    expect(enterContainer.querySelectorAll('.oc-ghost')).toHaveLength(0);
    expect(findLineGroup(enterContainer, 'b')!.hasAttribute('opacity')).toBe(false);

    // update: false: snaps.
    const off: AnimationSpec = { enter: false, update: false };
    const { container: offContainer, chart: offChart } = mount(
      planarFlowSpec([{ id: 'a', from: 'A', to: 'B', volume: 20 }], { animation: off }),
    );
    offChart.update(
      planarFlowSpec([{ id: 'b', from: 'A', to: 'C', volume: 80 }], { animation: off }),
    );
    expect(offContainer.querySelectorAll('.oc-ghost')).toHaveLength(0);
    expect(findLineGroup(offContainer, 'b')!.hasAttribute('opacity')).toBe(false);

    // Reduced motion: snaps.
    stubReducedMotion();
    const { container: rmContainer, chart: rmChart } = mount(
      planarFlowSpec([{ id: 'a', from: 'A', to: 'B', volume: 20 }]),
    );
    rmChart.update(planarFlowSpec([{ id: 'b', from: 'A', to: 'C', volume: 80 }]));
    expect(rmContainer.querySelectorAll('.oc-ghost')).toHaveLength(0);
    expect(findLineGroup(rmContainer, 'b')!.hasAttribute('opacity')).toBe(false);
  });

  describe('invalid inputs', () => {
    it('snaps a surviving line missing cubic or with empty shape on either side without throwing', () => {
      const base1 = compileGeoMap(
        planarFlowSpec([
          { id: 'no-prev-cubic', from: 'A', to: 'B', volume: 20 },
          { id: 'no-next-cubic', from: 'A', to: 'C', volume: 20 },
          { id: 'empty-prev-shape', from: 'B', to: 'C', volume: 20 },
          { id: 'empty-next-shape', from: 'B', to: 'D', volume: 20 },
          { id: 'nan-cubic', from: 'C', to: 'D', volume: 20 },
        ]),
        SIZE,
      );
      const base2 = compileGeoMap(
        planarFlowSpec([
          { id: 'no-prev-cubic', from: 'A', to: 'D', volume: 80 },
          { id: 'no-next-cubic', from: 'A', to: 'D', volume: 80 },
          { id: 'empty-prev-shape', from: 'B', to: 'D', volume: 80 },
          { id: 'empty-next-shape', from: 'B', to: 'C', volume: 80 },
          { id: 'nan-cubic', from: 'C', to: 'A', volume: 80 },
        ]),
        SIZE,
      );

      const layout1: GeoMapLayout = {
        ...base1,
        lineMarks: base1.lineMarks.map((m) => {
          if (m.key === 'no-prev-cubic') return { ...m, cubic: undefined };
          if (m.key === 'empty-prev-shape') return { ...m, shape: '' };
          if (m.key === 'nan-cubic') {
            const bad: [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint] = [
              { x: Number.NaN, y: 0 },
              m.cubic![1],
              m.cubic![2],
              m.cubic![3],
            ];
            return { ...m, cubic: bad };
          }
          return m;
        }),
      };
      const layout2: GeoMapLayout = {
        ...base2,
        lineMarks: base2.lineMarks.map((m) => {
          if (m.key === 'no-next-cubic') return { ...m, cubic: undefined };
          if (m.key === 'empty-next-shape') return { ...m, shape: '' };
          return m;
        }),
      };

      const svg = renderMapSVG(layout2, { animate: false });
      const rendered = svg.outerHTML;
      runElementTweens(buildLineTweens(layout1, layout2, svg), { update: { duration: 400 } });
      expect(svg.outerHTML).toBe(rendered);
      clock.pump(0);
      clock.pump(80);
      expect(svg.outerHTML).toBe(rendered);
    });

    it('tweens the first mark and snaps duplicates when a layout contains duplicate keys', () => {
      const base1 = compileGeoMap(
        planarFlowSpec([
          { id: 'dup', from: 'A', to: 'B', volume: 20 },
          { id: 'other', from: 'C', to: 'D', volume: 40 },
        ]),
        SIZE,
      );
      const base2 = compileGeoMap(
        planarFlowSpec([
          { id: 'dup', from: 'A', to: 'C', volume: 90 },
          { id: 'other', from: 'B', to: 'D', volume: 70 },
        ]),
        SIZE,
      );

      const firstPrev = markByKey(base1, 'dup');
      const secondPrev: GeoMapLineMark = { ...markByKey(base1, 'other'), key: 'dup' };
      const firstNext = markByKey(base2, 'dup');
      const secondNext: GeoMapLineMark = { ...markByKey(base2, 'other'), key: 'dup' };

      const layout1: GeoMapLayout = { ...base1, lineMarks: [firstPrev, secondPrev] };
      const layout2: GeoMapLayout = { ...base2, lineMarks: [firstNext, secondNext] };

      const svg = renderMapSVG(layout2, { animate: false });
      const groups = [...svg.querySelectorAll('.oc-map-line')];
      expect(groups).toHaveLength(2);
      const secondInitialD = groups[1].querySelector('.oc-map-line-path')!.getAttribute('d');

      const tweens = buildLineTweens(layout1, layout2, svg);
      runElementTweens(tweens, { update: { duration: 400 } });

      clock.pump(0);
      clock.pump(80); // p = 0.5

      const expectedFirstMid = flowShapeFromPath(
        cubicPath(lerpCubic(firstPrev.cubic!, firstNext.cubic!, 0.5)),
        {
          width: (firstPrev.strokeWidth + firstNext.strokeWidth) / 2,
          startWidth: (firstPrev.startWidth + firstNext.startWidth) / 2,
          arrow: firstNext.arrow,
          scale: 1,
        },
      ).shape;

      // First duplicate tweens; second duplicate snaps untouched.
      expect(groups[0].querySelector('.oc-map-line-path')!.getAttribute('d')).toBe(
        expectedFirstMid,
      );
      expect(groups[1].querySelector('.oc-map-line-path')!.getAttribute('d')).toBe(secondInitialD);
      expect((groups[1] as SVGElement).style.transition).toBe('');
    });

    it('synthesizes only visible exit shapes at the current zoom without a snapshot', () => {
      const layout1 = compileGeoMap(
        planarFlowSpec([
          { id: 'gone', from: 'A', to: 'C', volume: 60 },
          { id: 'hidden', from: 'B', to: 'D', volume: 40 },
        ]),
        SIZE,
      );
      layout1.lineMarks = layout1.lineMarks.map((mark) =>
        mark.key === 'hidden' ? { ...mark, shape: '' } : mark,
      );
      const layout2 = compileGeoMap(planarFlowSpec([]), SIZE);
      const svg = renderMapSVG(layout2, { animate: false });
      applyMapCamera(svg, { cx: 200, cy: 150, k: 2 }, layout2);

      const tweens = buildLineTweens(layout1, layout2, svg);
      const handle = runElementTweens(tweens, {
        update: { duration: 400 },
        exit: { duration: 120 },
      });

      const bodyGhost = svg.querySelector('.oc-map-line-path.oc-ghost')!;
      const casingGhost = svg.querySelector('.oc-map-line-casing.oc-ghost')!;
      const gone = markByKey(layout1, 'gone');
      const shown = flowShapeFromPath(gone.centerline, {
        width: gone.strokeWidth,
        startWidth: gone.startWidth,
        arrow: gone.arrow,
        scale: 2,
      }).shape;
      expect(
        [...svg.querySelectorAll('.oc-ghost')].map((ghost) => ghost.getAttribute('d')),
      ).toEqual([shown, shown]);
      expect(bodyGhost.getAttribute('aria-hidden')).toBe('true');
      expect(casingGhost.getAttribute('aria-hidden')).toBe('true');

      handle.cancel();
      expect(svg.querySelectorAll('.oc-ghost')).toHaveLength(0);
    });

    it('keeps a painted duplicate casing settled when the first duplicate has no outline', () => {
      const base = compileGeoMap(
        planarFlowSpec([
          { id: 'dup', from: 'A', to: 'B', volume: 20 },
          { id: 'other', from: 'C', to: 'D', volume: 40 },
        ]),
        SIZE,
      );
      const first = { ...markByKey(base, 'dup'), shape: '' };
      const second = { ...markByKey(base, 'other'), key: 'dup' };
      const withDuplicates = { ...base, lineMarks: [first, second] };
      const empty = { ...base, lineMarks: [] };
      const prev = renderMapSVG(empty, { animate: false });
      const next = renderMapSVG(withDuplicates, { animate: false });
      const settled = next.outerHTML;
      runElementTweens(
        buildLineTweens(empty, withDuplicates, next, {
          snapshot: captureLineSnapshot(prev),
        }),
        { update: { duration: 400 } },
      );
      expect(next.outerHTML).toBe(settled);
      const removed = renderMapSVG(empty, { animate: false });
      runElementTweens(
        buildLineTweens(withDuplicates, empty, removed, {
          snapshot: captureLineSnapshot(next),
        }),
        { update: { duration: 400 } },
      );
      expect(removed.querySelector('.oc-ghost')).toBeNull();
    });
  });
});
