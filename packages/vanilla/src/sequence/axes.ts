/** Keep axis furniture and keyed ticks on the same moving scales as the line paths. */
import { type AxisTick, type ChartLayout, estimateTextWidth } from '@opendata-ai/openchart-core';
import { serializeKeyValue } from '@opendata-ai/openchart-engine';
import { clamp01 } from '../motion/easing';
import { makeGhost } from '../motion/element-tween';
import { axisTickLabelAttrs } from '../renderers/axis-label-geometry';
import { setAttrs } from '../renderers/svg-dom';
import { mix, reproject } from './projection';
import type { MotionScene, Painter } from './types';

type Axis = 'x' | 'y';
type Paint = Painter['paint'];

function ticks(svg: SVGElement, layout: ChartLayout, dir: Axis) {
  const group = svg.querySelector<SVGElement>(`.oc-axis-${dir}`);
  const axis = layout.axes[dir];
  if (!group || !axis) return;
  const labels = new Map(
    Array.from(group.querySelectorAll<SVGElement>('.oc-axis-tick'), (el) => [
      el.getAttribute('data-tick-key'),
      el,
    ]),
  );
  const grids = new Map(
    Array.from(group.querySelectorAll<SVGElement>('.oc-gridline'), (el) => [
      el.getAttribute('data-tick-key'),
      el,
    ]),
  );
  const scale = dir === 'x' ? layout.xInvert! : layout.yInvert!;
  const entries = new Map(
    axis.ticks.map((tick) => {
      const key = serializeKeyValue(tick.value);
      return [key, { tick, label: labels.get(key), grid: grids.get(key) }];
    }),
  );
  return { group, axis, layout, scale, entries };
}

type Endpoint = NonNullable<ReturnType<typeof ticks>>;

function gridPaint(el: SVGElement, dir: Axis, a: ChartLayout, b: ChartLayout) {
  const horizontal = dir === 'y';
  const cross = horizontal ? 'x' : 'y';
  const size = horizontal ? 'width' : 'height';
  return (p: number, pos: number) => {
    const start = mix(a.area[cross], b.area[cross], p);
    const end = start + mix(a.area[size], b.area[size], p);
    if (horizontal) setAttrs(el, { x1: start, x2: end, y1: pos, y2: pos });
    else setAttrs(el, { y1: start, y2: end, x1: pos, x2: pos });
  };
}

function labelPaint(
  el: SVGElement,
  dir: Axis,
  a: Endpoint,
  b: Endpoint,
  start: AxisTick,
  end: AxisTick,
) {
  const from = axisTickLabelAttrs(a.axis, start, dir, a.layout);
  const to = axisTickLabelAttrs(b.axis, end, dir, b.layout);
  const angle = (axis: Endpoint) =>
    Math.abs(axis.axis.tickAngle ?? 0) > 10 ? axis.axis.tickAngle! : 0;
  const rotated = dir === 'x' && (from.transform || to.transform);
  if (!rotated && from.x === to.x && from.y === to.y) return () => {};
  return (p: number) => {
    const x = mix(from.x, to.x, p),
      y = mix(from.y, to.y, p);
    setAttrs(el, { x, y });
    if (rotated) {
      const degrees = mix(angle(a), angle(b), p);
      if (degrees) el.setAttribute('transform', `rotate(${degrees}, ${x}, ${y})`);
      else el.removeAttribute('transform');
    }
  };
}

/** Wait for the new spacing to fit the type. Always preserve the settled layout. */
function labelRoom(dir: Axis, own: Endpoint, other: Endpoint, tick: AxisTick) {
  const { fontSize, fontWeight } = own.axis.tickLabelStyle;
  const width = (value: AxisTick) =>
    dir === 'y' ? fontSize : estimateTextWidth(value.label, fontSize, fontWeight);
  const center = (value: AxisTick) => value.labelPosition ?? value.position;
  const projected = (value: AxisTick) => reproject(value.position, own.scale, other.scale);
  let limit = 0;
  for (const neighbor of own.axis.ticks) {
    if (neighbor === tick) continue;
    const start = Math.abs(projected(tick) - projected(neighbor));
    const end = Math.abs(center(tick) - center(neighbor));
    const needed = (width(tick) + width(neighbor)) / 2 + 2;
    if (start < needed && end > start)
      limit = Math.max(limit, Math.min(0.9, (needed - start) / (end - start)));
  }
  return limit;
}

function fade(dir: Axis, own: Endpoint, other: Endpoint, tick: AxisTick, text: boolean) {
  const room = text ? labelRoom(dir, own, other, tick) : 0;
  // The first date starts at the inline inset. Let it fade through the
  // remaining axis space rather than vanishing after one pixel of zoom.
  const low = (view: Endpoint) =>
    text && dir === 'x'
      ? view.layout.area.x
      : Math.min(view.scale.topPixel, view.scale.bottomPixel);
  const high = (view: Endpoint) => Math.max(view.scale.topPixel, view.scale.bottomPixel);
  const edge = Math.min(
    own.axis.tickLabelStyle.fontSize,
    tick.position - low(own),
    high(own) - tick.position,
  );
  return (p: number, pos: number) => {
    const margin = Math.min(
      pos - mix(low(other), low(own), p),
      mix(high(other), high(own), p) - pos,
    );
    if (margin < -1e-6) return 0;
    const visible = edge > 0 ? clamp01(margin / edge) : 1;
    return visible * Math.max(0, (p - room) / (1 - room));
  };
}

function showTick(el: SVGElement, opacity: number) {
  // Transparent offscreen text can still extend a scrollable SVG's bounds.
  el.setAttribute('opacity', String(opacity));
  if (opacity === 0) el.setAttribute('display', 'none');
  else el.removeAttribute('display');
}

function projectedTick(tick: AxisTick, from: Endpoint, to: Endpoint): AxisTick {
  return {
    ...tick,
    labelPosition: undefined,
    position: reproject(tick.position, from.scale, to.scale),
  };
}

function bindTick(
  dir: Axis,
  a: Endpoint,
  b: Endpoint,
  key: string,
  ghosts: SVGElement[],
  fading: SVGElement[],
) {
  const before = a.entries.get(key),
    after = b.entries.get(key);
  const start = before?.tick ?? projectedTick(after!.tick, b, a);
  const end = after?.tick ?? projectedTick(start, a, b);
  const paints: ((p: number, pos: number) => void)[] = [];
  for (const kind of ['label', 'grid'] as const) {
    const from = before?.[kind],
      to = after?.[kind];
    const renamed = from && to && kind === 'label' && from.textContent !== to.textContent;
    const same = from && to && !renamed;
    // Two different strings at one tick need separate legible intervals.
    const opacity = (p: number) => (renamed ? clamp01(2 * p - 1) : p);
    const move = (el: SVGElement) =>
      kind === 'grid'
        ? gridPaint(el, dir, a.layout, b.layout)
        : labelPaint(el, dir, a, b, start, end);
    if (to) {
      paints.push(move(to));
      if (!same) {
        const enter = fade(dir, b, a, end, kind === 'label');
        fading.push(to);
        paints.push((p, pos) => showTick(to, opacity(enter(p, pos))));
      }
    }
    if (from && !same) {
      const ghost = makeGhost(from, b.group) as SVGElement;
      ghost.removeAttribute('data-tick-key');
      ghosts.push(ghost);
      const departure = fade(dir, a, b, start, kind === 'label');
      paints.push(move(ghost), (p, pos) => showTick(ghost, opacity(departure(1 - p, pos))));
    }
  }
  return (p: number) => {
    const pos = mix(start.position, end.position, p);
    for (const paint of paints) paint(p, pos);
  };
}

function axisChrome(a: Endpoint, b: Endpoint, paints: Paint[]) {
  const line = b.group.querySelector<SVGElement>('.oc-axis-line');
  if (line)
    paints.push((p) =>
      setAttrs(line, {
        x1: mix(a.axis.start.x, b.axis.start.x, p),
        y1: mix(a.axis.start.y, b.axis.start.y, p),
        x2: mix(a.axis.end.x, b.axis.end.x, p),
        y2: mix(a.axis.end.y, b.axis.end.y, p),
      }),
    );
  const before = a.group.querySelector('.oc-axis-title');
  const title = b.group.querySelector<SVGElement>('.oc-axis-title');
  if (!before || !title) return;
  const x1 = Number(before.getAttribute('x')),
    y1 = Number(before.getAttribute('y'));
  const x2 = Number(title.getAttribute('x')),
    y2 = Number(title.getAttribute('y'));
  const transform = title.getAttribute('transform');
  paints.push((p) => {
    if (p === 1) {
      if (transform === null) title.removeAttribute('transform');
      else title.setAttribute('transform', transform);
    } else
      title.setAttribute(
        'transform',
        `translate(${(1 - p) * (x1 - x2)},${(1 - p) * (y1 - y2)}) ${transform ?? ''}`,
      );
  });
}

/** Pair by tick value, keeping the exact source typography and grid paint for departures. */
export function prepareAxes({ source, svg, from, to }: MotionScene): Painter {
  const paints: Paint[] = [];
  const ghosts: SVGElement[] = [];
  const fading: SVGElement[] = [];
  for (const dir of ['x', 'y'] as const) {
    const a = ticks(source, from.layout, dir);
    const b = ticks(svg, to.layout, dir);
    if (!a || !b) continue;
    if (a.axis === b.axis && a.layout.area === b.layout.area) continue;
    axisChrome(a, b, paints);
    for (const key of new Set([...a.entries.keys(), ...b.entries.keys()])) {
      paints.push(bindTick(dir, a, b, key, ghosts, fading));
    }
  }
  return {
    paint(p) {
      for (const paint of paints) paint(p);
    },
    dispose() {
      for (const ghost of ghosts) ghost.remove();
      for (const el of fading) {
        el.removeAttribute('opacity');
        el.removeAttribute('display');
      }
    },
  };
}
