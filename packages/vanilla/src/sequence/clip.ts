/** Move the marks viewport with the two axes. Labels stay outside this clip. */
import { setAttrs } from '../renderers/svg-dom';
import { mix } from './projection';
import type { MotionScene, Painter } from './types';

export function plotRect(svg: SVGElement): SVGElement {
  const rect = svg.querySelector<SVGElement>('[data-oc-plot-clip]');
  if (!rect) throw new Error('Sequence scene requires a plot clip');
  return rect;
}

export function prepareClip({ svg, from, to }: MotionScene): Painter {
  const a = from.plotClip;
  const b = to.plotClip;
  const rect = plotRect(svg);
  return {
    paint(p) {
      setAttrs(rect, {
        x: mix(a.x, b.x, p),
        y: mix(a.y, b.y, p),
        width: mix(a.width, b.width, p),
        height: mix(a.height, b.height, p),
      });
    },
    dispose() {
      setAttrs(rect, { ...b });
    },
  };
}
