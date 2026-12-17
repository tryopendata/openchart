/**
 * Flow line paint during updates: separate casing groups, plain fill colors
 * interpolated while url() paints swap at the end, interrupted color tweens, and
 * arrowheads that appear when a growing line passes the head threshold.
 */

import { type GeoMapLayout, sampleMotion, updateTimeline } from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import { cubicPath, flowShapeFromPath } from '@opendata-ai/openchart-engine/internal';
import { interpolateRgb } from 'd3-interpolate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildLineTweens, type CubicPoints, captureLineSnapshot } from '../map-line-transition';
import { renderMapSVG } from '../map-renderer';
import { captureMapSnapshot, runMapFillTransition } from '../map-transition';
import { runElementTweens } from '../motion/element-tween';
import {
  clock,
  findLineCasing,
  findLineGroup,
  installMapLineClock,
  lerpCubic,
  markByKey,
  mount,
  planarFlowSpec,
  releaseMapLines,
  SIZE,
  SVG_NS,
} from './map-lines-transition.test-support';

beforeEach(() => {
  installMapLineClock();
});

afterEach(() => {
  releaseMapLines();
});

describe('map flow line update transitions', () => {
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
});
