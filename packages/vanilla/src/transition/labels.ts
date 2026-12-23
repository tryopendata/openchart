import type { ChartLayout, Mark } from '@opendata-ai/openchart-core';
import { makeGhost } from '../motion/element-tween';
import { createSVGElement } from '../renderers/svg-dom';
import { transitionProgress } from './apply';
import type { MarkScope } from './mark-scopes';
import type { GeometrySnapshot, TransitionClock, Tween } from './types';

/** A waiting label's fade once its mark has landed; the entrance's label fade. */
export const LABEL_FADE_MS = 260;

type ExitPhase = Parameters<typeof transitionProgress>[0];
const endpointGhosts = new WeakMap<Element, { key: string; phase?: ExitPhase }>();

/** Capture the painted departures while the old SVG still holds their positions. */
export function captureEndpointExits(svg: SVGElement, next: ChartLayout): SVGElement | undefined {
  let layer: SVGElement | undefined;
  const capture = (element: SVGElement, key: string, phase?: ExitPhase) => {
    if (Number(element.style.opacity || 1) <= 0) return;
    if (!layer) {
      layer = createSVGElement('g');
      layer.setAttribute('class', 'oc-endpoint-labels oc-ghost');
      layer.setAttribute('aria-hidden', 'true');
      layer.setAttribute('pointer-events', 'none');
    }
    const ghost = makeGhost(element, layer);
    ghost.removeAttribute('data-endpoint-key');
    endpointGhosts.set(ghost, { key, phase });
  };
  const labels = next.endpointLabels;
  for (const element of svg.querySelectorAll<SVGElement>('[data-endpoint-key]')) {
    const side = element.getAttribute('data-endpoint-side');
    const entries =
      side === 'leading'
        ? labels?.leading
        : side === 'trailing'
          ? labels?.entries
          : labels?.interior;
    const key = element.getAttribute('data-endpoint-key');
    if (key !== null && !entries?.some((entry) => entry.seriesKey === key)) capture(element, key);
  }
  for (const element of svg.querySelectorAll<SVGElement>('.oc-endpoint-labels.oc-ghost > *')) {
    const departure = endpointGhosts.get(element);
    if (departure) capture(element, departure.key, departure.phase);
  }
  return layer;
}

/** Departures use the same fade window as the outgoing line or area. */
export function buildEndpointExitMotion(
  layer: SVGElement,
  tweens: Tween[],
  clock: TransitionClock,
) {
  const phases = new Map<string, ExitPhase>();
  for (const tween of tweens) {
    const key =
      tween.tweenType === 'line' && tween.kind === 'exit'
        ? tween.seriesKey
        : tween.tweenType === 'areaGhost' && tween.mark.type === 'area'
          ? tween.mark.seriesKey
          : undefined;
    if (key === undefined) continue;
    const phase = 'crossfade' in tween && tween.crossfade ? 'enter' : 'exit';
    if (phase === 'exit' || !phases.has(key)) phases.set(key, phase);
  }
  const departures = Array.from(layer.children, (element) => {
    const ghost = element as SVGElement;
    const source = endpointGhosts.get(ghost)!;
    const phase = source.phase ?? phases.get(source.key) ?? 'update';
    source.phase = phase;
    return { ghost, phase, opacity: Number(ghost.style.opacity || 1) };
  });
  return (elapsed: number) => {
    for (const { ghost, phase, opacity } of departures)
      ghost.style.opacity = String(opacity * (1 - transitionProgress(phase, elapsed, clock)));
  };
}

/**
 * Attached text and endpoint markers follow the same sampled progress as marks.
 * The label of a mark that enters stays hidden until the marks have landed, then
 * fades in place over `tailMs`, so it never floats above a bar that is still
 * growing.
 */
export function buildLabelMotion(
  svg: SVGSVGElement,
  previous: ChartLayout,
  next: ChartLayout,
  scopes: readonly MarkScope[],
  snapshot?: GeometrySnapshot,
) {
  const attributes: Array<{
    element: Element;
    name: string;
    from: number;
    to: number;
    key: string;
  }> = [];
  const add = (element: Element, name: string, delta: number, key: string) => {
    const raw = element.getAttribute(name);
    if (raw === null) return;
    const to = Number(raw);
    if (!Number.isFinite(to)) return;
    const captured = snapshot?.get(key);
    attributes.push({
      element,
      name,
      from: captured?.type === 'attribute' ? captured.value : to + delta,
      to,
      key,
    });
  };
  const enteringGroups: SVGElement[] = [];
  for (const group of svg.querySelectorAll('[data-endpoint-key]')) {
    const key = group.getAttribute('data-endpoint-key');
    const leading = group.getAttribute('data-endpoint-side') === 'leading';
    const before = (
      leading ? previous.endpointLabels?.leading : previous.endpointLabels?.entries
    )?.find((entry) => entry.seriesKey === key);
    const after = (leading ? next.endpointLabels?.leading : next.endpointLabels?.entries)?.find(
      (entry) => entry.seriesKey === key,
    );
    if (!before && after) {
      enteringGroups.push(group as SVGElement);
      continue;
    }
    if (!before || !after) continue;
    const beforeBounds = leading
      ? previous.endpointLabels?.leadingBounds
      : previous.endpointLabels?.bounds;
    const afterBounds = leading ? next.endpointLabels?.leadingBounds : next.endpointLabels?.bounds;
    const dx = (beforeBounds?.x ?? 0) - (afterBounds?.x ?? 0);
    const dy = before.labelY - after.labelY;
    Array.from(group.querySelectorAll('text, tspan, line, circle')).forEach((element, index) => {
      const marker = element.classList.contains('oc-endpoint-marker');
      const leader = element.classList.contains('oc-endpoint-leader');
      const prefix = `endpoint:${key}:${leading}:${index}`;
      for (const name of ['x', 'x1', 'x2', 'cx']) {
        const offset = marker
          ? (before.marker?.x ?? 0) - (after.marker?.x ?? 0)
          : leader && name === 'x2'
            ? previous.area.x +
              (leading ? 0 : previous.area.width) -
              next.area.x -
              (leading ? 0 : next.area.width)
            : dx;
        add(element, name, offset, `${prefix}:${name}`);
      }
      for (const name of ['y', 'y1', 'y2', 'cy']) {
        const offset = marker || (leader && name === 'y2') ? before.dataY - after.dataY : dy;
        add(element, name, offset, `${prefix}:${name}`);
      }
    });
  }
  // Labels held back until the transition's marks have landed.
  const waiting: Array<{ element: SVGElement; key: string }> = [];
  for (const scope of scopes) {
    const keyed = (marks: Mark[]) =>
      new Map(marks.filter((mark) => mark.key).map((mark) => [mark.key, mark]));
    const beforeMarks = keyed(scope.prev.marks);
    const afterMarks = keyed(scope.next.marks);
    for (const label of scope.root.querySelectorAll<SVGElement>('[data-label-key]')) {
      const key = label.getAttribute('data-label-key')!;
      const before = beforeMarks.get(key);
      const after = afterMarks.get(key);
      const id = scope.facetKey === undefined ? key : JSON.stringify([scope.facetKey, key]);
      const opacityKey = `label:${id}:opacity`;
      if (!before && after) {
        waiting.push({ element: label, key: opacityKey });
        continue;
      }
      // Interrupted while still waiting: the mark is a survivor now, retargeting
      // from where it was, so its label keeps waiting.
      if (snapshot?.has(opacityKey)) waiting.push({ element: label, key: opacityKey });
      if (
        !before ||
        !after ||
        !('label' in before) ||
        !('label' in after) ||
        !before.label ||
        !after.label
      )
        continue;
      // Arc labels are local to a translated mark group. Its center already
      // follows the arc tween, so only the local label offset belongs here.
      const dx =
        before.type === 'arc' && after.type === 'arc' ? before.center.x - after.center.x : 0;
      const dy =
        before.type === 'arc' && after.type === 'arc' ? before.center.y - after.center.y : 0;
      add(label, 'x', before.label.x - after.label.x - dx, `label:${id}:x`);
      add(label, 'y', before.label.y - after.label.y - dy, `label:${id}:y`);
    }
  }
  let progress = 0;
  let waitingOpacity = 0;
  return {
    /** How long past the marks' landing the waiting labels need to fade in. */
    tailMs: waiting.length > 0 ? LABEL_FADE_MS : 0,
    /**
     * `value` is the survivors' eased progress; `fade` is how far the waiting
     * labels are through their fade (0 until the marks have landed).
     */
    apply(value: number, fade: number = value >= 1 ? 1 : 0) {
      progress = value;
      waitingOpacity = Math.min(1, Math.max(0, fade));
      for (const item of waiting) {
        if (waitingOpacity >= 1) item.element.style.removeProperty('opacity');
        else item.element.style.opacity = String(waitingOpacity);
      }
      for (const item of attributes)
        item.element.setAttribute(item.name, String(item.from + (item.to - item.from) * value));
      for (const group of enteringGroups) {
        if (value >= 1) {
          group.style.removeProperty('opacity');
          group.removeAttribute('transform');
        } else {
          group.style.opacity = String(value);
          const dx = (1 - value) * 4;
          group.setAttribute('transform', `translate(${dx.toFixed(2)},0)`);
        }
      }
    },
    snapshot(target: GeometrySnapshot) {
      if (waitingOpacity < 1)
        for (const item of waiting)
          target.set(item.key, { type: 'attribute', value: waitingOpacity });
      for (const item of attributes)
        target.set(item.key, {
          type: 'attribute',
          value: item.from + (item.to - item.from) * progress,
        });
    },
  };
}
