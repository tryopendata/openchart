/**
 * Flow line updates under the map camera: moving survivors, dense outline
 * cutoffs, exiting flows painted at the current zoom, inset changes, and
 * non-bundled shapes scaled by camera zoom during and between frames.
 */

import {
  type GeoMapLayout,
  type GeoMapLineMark,
  type GeoMapSpec,
  updateTimeline,
} from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import { cubicPath, flowShapeFromPath } from '@opendata-ai/openchart-engine/internal';
import { interpolateRgb } from 'd3-interpolate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { applyMapCamera } from '../map-camera';
import { buildLineTweens, captureLineSnapshot } from '../map-line-transition';
import { renderMapSVG } from '../map-renderer';
import { runElementTweens } from '../motion/element-tween';
import {
  clock,
  findLineCasing,
  findLineGroup,
  GHOST_CASING,
  installMapLineClock,
  lerpCubic,
  markByKey,
  mount,
  planarFlowSpec,
  releaseMapLines,
  SIZE,
} from './map-lines-transition.test-support';

beforeEach(() => {
  installMapLineClock();
});

afterEach(() => {
  releaseMapLines();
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
});
