/**
 * Flow line updates that must snap instead of tween: great-circle and
 * curve-kind changes, a playing entrance, reduced motion, update motion off,
 * and malformed or duplicate line marks.
 */

import type { AnimationSpec, GeoMapLayout, GeoMapLineMark } from '@opendata-ai/openchart-core';
import { compileGeoMap, type ScreenPoint } from '@opendata-ai/openchart-engine';
import { cubicPath, flowShapeFromPath } from '@opendata-ai/openchart-engine/internal';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applyMapCamera } from '../map-camera';
import { buildLineTweens, captureLineSnapshot } from '../map-line-transition';
import { renderMapSVG } from '../map-renderer';
import { runElementTweens } from '../motion/element-tween';
import {
  clock,
  findLineGroup,
  greatCircleSpec,
  installMapLineClock,
  lerpCubic,
  markByKey,
  mount,
  planarFlowSpec,
  releaseMapLines,
  SIZE,
} from './map-lines-transition.test-support';
import { stubReducedMotion } from './motion.test-support';

beforeEach(() => {
  installMapLineClock();
});

afterEach(() => {
  releaseMapLines();
});

describe('map flow line update transitions', () => {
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
