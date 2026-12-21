/** Deterministic reveal. A single moving clip preserves dashes, gaps and stroke widths. */
import type { PreparedSequence, SequenceTarget } from '@opendata-ai/openchart-engine';
import { plotRect } from './clip';
import type { Painter } from './types';

export function prepareIntro(
  svg: SVGElement,
  target: SequenceTarget,
  style: PreparedSequence['introStyle'],
): Painter {
  const rect = plotRect(svg);
  const { width } = target.plotClip;
  const labels = svg.querySelectorAll<SVGElement>(
    '.oc-endpoint-labels,.oc-mark-label,.oc-annotations,.oc-annotations-under,.oc-footnotes,.oc-series-summary',
  );
  const marks = svg.querySelector<SVGElement>('[data-oc-marks-group]')!;
  const draw = style === 'draw';
  const lineEnd = 0.94;
  return {
    paint(p) {
      if (draw) rect.setAttribute('width', String(width * Math.min(1, p / lineEnd)));
      else marks.style.opacity = String(p);
      // The ring must never float ahead of the drawing edge.
      for (const label of labels)
        label.style.opacity = String(draw ? Math.max(0, (p - lineEnd) / (1 - lineEnd)) : p);
    },
    dispose() {
      rect.setAttribute('width', String(width));
      marks.style.removeProperty('opacity');
      for (const label of labels) label.style.removeProperty('opacity');
    },
  };
}
