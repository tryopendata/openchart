/**
 * Flow line update transitions: surviving arc and straight lines rebuild their
 * filled flow shapes from interpolated cubics and widths each frame, entering
 * lines fade in, exiting lines ghost (body and casing), interrupts retarget from
 * the drawn state, the mark cap counts bodies once, and destroy settles the
 * update.
 */

import {
  type AnimationSpec,
  type GeoMapSpec,
  sampleMotion,
  updateTimeline,
} from '@opendata-ai/openchart-core';
import { cubicPath, flowShapeFromPath } from '@opendata-ai/openchart-engine/internal';
import { interpolateString } from 'd3-interpolate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  clock,
  type FlowRow,
  findLineCasing,
  findLineGroup,
  GHOST_CASING,
  installMapLineClock,
  lerpCubic,
  markByKey,
  mount,
  planarFlowSpec,
  releaseMapLines,
} from './map-lines-transition.test-support';

beforeEach(() => {
  installMapLineClock();
});

afterEach(() => {
  releaseMapLines();
});

describe('map flow line update transitions', () => {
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
});
