/**
 * Paint order of overlaid bars (`stack: 'overlay'`) while an update runs. The renderer paints each
 * band's longest bar first for the destination values. Bars that trade places mid-tween, and
 * ghosts of removed bars, need the same rule applied to the lengths drawn in each frame.
 */
import { transitionProgress } from './apply';
import type { RectTween, TransitionClock, Tween } from './types';

/** Keeps every overlaid band painted longest first, moving elements only when the order changes. */
export interface OverlayOrder {
  /** Order the bands for the lengths drawn at `elapsed`. */
  apply(elapsed: number): void;
  /** Return to the rendered order. */
  restore(): void;
}

/** Layers repeat categories, and one layer's bars never paint into another's. */
function layerOf(key = ''): string {
  return key.startsWith('layer:') ? key.slice(0, key.indexOf(':rect:')) : '';
}

function drawnLength(tween: RectTween, elapsed: number, clock: TransitionClock): number {
  const side = tween.mark.orient === 'horizontal' ? 'width' : 'height';
  const progress = transitionProgress(tween.kind, elapsed, clock);
  return tween.from[side] + (tween.to[side] - tween.from[side]) * progress;
}

/** Collect the overlaid bands among a transition's tweens, ghosts included. */
export function createOverlayOrder(
  tweens: readonly Tween[],
  clock: TransitionClock,
): OverlayOrder | undefined {
  const parents = new Map<
    ParentNode,
    { index: Map<Element, number>; bands: Map<string, RectTween[]> }
  >();
  for (const tween of tweens) {
    if (tween.tweenType !== 'rect' || tween.mark.overlayGroup === undefined) continue;
    const parent = tween.el.parentNode;
    if (!parent) continue;
    let entry = parents.get(parent);
    if (!entry) {
      const index = new Map(Array.from(parent.children, (child, i) => [child, i]));
      parents.set(parent, (entry = { index, bands: new Map() }));
    }
    const key = JSON.stringify([layerOf(tween.mark.key), tween.mark.overlayGroup]);
    const band = entry.bands.get(key);
    if (band) band.push(tween);
    else entry.bands.set(key, [tween]);
  }
  const bands = [...parents.values()].flatMap(({ index, bands }) =>
    [...bands.values()]
      .filter((band) => band.length > 1)
      .map((band) => {
        const position = (tween: RectTween) => index.get(tween.el) ?? 0;
        const rendered = band.sort((a, b) => position(a) - position(b));
        return { rendered, current: rendered };
      }),
  );
  if (bands.length === 0) return undefined;

  function arrange(band: (typeof bands)[number], next: RectTween[]): void {
    if (next.every((tween, i) => tween === band.current[i])) return;
    if (next[0] !== band.current[0]) band.current[0].el.before(next[0].el);
    for (let i = 1; i < next.length; i++) next[i - 1].el.after(next[i].el);
    band.current = next;
  }

  return {
    apply(elapsed) {
      for (const band of bands) {
        const length = new Map(band.rendered.map((tw) => [tw, drawnLength(tw, elapsed, clock)]));
        const next = [...band.rendered].sort((a, b) => (length.get(b) ?? 0) - (length.get(a) ?? 0));
        arrange(band, next);
      }
    },
    restore() {
      for (const band of bands) arrange(band, band.rendered);
    },
  };
}
