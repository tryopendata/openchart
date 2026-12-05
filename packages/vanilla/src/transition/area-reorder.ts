import type { AreaMark, ChartLayout, DataRow, Mark } from '@opendata-ai/openchart-core';
import { buildGradientDefs } from '../gradient-utils';
import { buildPatternDefs } from '../pattern-utils';
import { createRenderContext } from '../render-context';
import { renderSingleMark } from '../renderers/marks';
import type { AreaGhostPaint, AreaGhostTween } from './types';

/** Compare the relative order of surviving series, independently of paint order. */
export function hasStackReorder(
  prevByKey: Map<string, AreaMark>,
  nextByKey: Map<string, AreaMark>,
): boolean {
  const stacks = new Map<string, { from: number; to: number }[]>();
  for (const [key, next] of nextByKey) {
    const from = prevByKey.get(key)?.stackIndex;
    const to = next.stackIndex;
    if (from === undefined || to === undefined) continue;
    // Layer compiles namespace mark keys. Plain area keys are the series names.
    const layer = key === next.seriesKey ? '' : (/^layer:\d+:area:/.exec(key)?.[0] ?? '');
    const positions = stacks.get(layer) ?? [];
    positions.push({ from, to });
    stacks.set(layer, positions);
  }

  for (const positions of stacks.values()) {
    positions.sort((a, b) => a.from - b.from);
    if (positions.some(({ to }, i) => i > 0 && positions[i - 1].to > to)) return true;
  }
  return false;
}

/** The area renderer also emits a copy of each top stroke and optional dots. */
function areaOverlays(marks: ChartLayout['marks'], stack: Iterable<AreaMark>) {
  const tops = new Map<AreaMark['topPoints'], AreaMark>();
  const positions = new Map<DataRow, Map<string, AreaMark>>();
  for (const area of stack) {
    tops.set(area.topPoints, area);
    for (const { datum, x, y } of area.dataPoints ?? []) {
      const coords = positions.get(datum) ?? new Map<string, AreaMark>();
      coords.set(`${x},${y}`, area);
      positions.set(datum, coords);
    }
  }

  return marks.flatMap((mark, index) => {
    const owner =
      mark.type === 'line'
        ? tops.get(mark.points)
        : mark.type === 'point' && mark.aria.decorative
          ? positions.get(mark.data)?.get(`${mark.cx},${mark.cy}`)
          : undefined;
    return owner ? [{ mark, index, owner }] : [];
  });
}

export function areaOverlayPeers(
  marks: ChartLayout['marks'],
  stack: AreaMark[],
  container: SVGElement,
  markIndexOffset: number,
): Map<AreaMark, SVGElement[]> {
  const peers = new Map<AreaMark, SVGElement[]>();
  if (stack.length === 0) return peers;

  const byId = new Map(
    Array.from(container.querySelectorAll<SVGElement>('[data-mark-id]:not(.oc-ghost)'), (el) => [
      el.getAttribute('data-mark-id'),
      el,
    ]),
  );
  for (const { mark, index, owner } of areaOverlays(marks, stack)) {
    const el = byId.get(`${mark.type}-${index + markIndexOffset}`);
    if (!el || el.getAttribute('opacity') === '0') continue;
    const elements = peers.get(owner) ?? [];
    elements.push(el);
    peers.set(owner, elements);
  }
  return peers;
}

export interface OutgoingArea {
  previous: AreaMark;
  mark: AreaMark;
  opacity: number;
  crossfade: boolean;
  stackFade: boolean;
}

export function buildAreaGhostTweens(args: {
  prevMarks: Mark[];
  outgoing: OutgoingArea[];
  carried: AreaGhostPaint[];
  container: SVGElement;
  defs: SVGElement | null;
  ghostGradientMap: Map<string, string>;
  facetKey?: string;
}): AreaGhostTween[] {
  const { prevMarks, outgoing, carried, container, defs, ghostGradientMap, facetKey } = args;
  const stackOpacity = new Map(
    outgoing.flatMap(({ previous, opacity, stackFade }) =>
      stackFade ? [[previous, opacity] as const] : [],
    ),
  );
  const overlays = areaOverlays(prevMarks, stackOpacity.keys()).map(({ mark, owner }) => ({
    mark,
    opacity: stackOpacity.get(owner) ?? 0,
    crossfade: true,
  }));

  // The just-visible stack was drawn below earlier ghosts. Preserve that paint
  // order when all of them become ghosts of the next destination.
  const paints = [
    ...outgoing,
    ...overlays,
    ...carried.map((paint) => ({ ...paint, crossfade: true })),
  ].filter(({ opacity }) => opacity > 0);
  if (paints.length === 0) return [];

  const context = createRenderContext();
  context.marks.gradientMap = ghostGradientMap;
  if (defs) {
    // The regular exit pass only loads removed marks. Crossfades can ghost
    // surviving areas as well, including gradients from earlier transitions.
    const crossfadeMarks = paints.filter(({ crossfade }) => crossfade).map(({ mark }) => mark);
    context.marks.gradientMap = new Map([
      ...ghostGradientMap,
      ...buildGradientDefs(
        crossfadeMarks.filter((mark) => 'fill' in mark),
        defs,
      ),
    ]);
    context.marks.patternMap = buildPatternDefs(
      crossfadeMarks.flatMap((mark) =>
        'pattern' in mark && mark.pattern ? [{ pattern: mark.pattern }] : [],
      ),
      defs,
    );
  }

  return paints.flatMap(({ mark, opacity, crossfade }) => {
    const el = renderSingleMark(mark, 0, context);
    if (!el) return [];
    el.classList.add('oc-ghost');
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('pointer-events', 'none');
    el.removeAttribute('data-key');
    el.removeAttribute('data-mark-id');
    if (mark.type === 'area' && mark.seriesKey) el.setAttribute('data-series', mark.seriesKey);
    container.appendChild(el);
    return [
      {
        tweenType: 'areaGhost',
        kind: 'exit',
        el,
        mark,
        facetKey,
        crossfade,
        fromOpacity: opacity,
        toOpacity: 0,
      },
    ];
  });
}
