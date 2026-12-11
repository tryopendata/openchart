import type { GeoMapLineMark } from '@opendata-ai/openchart-core';
import type { RenderContext } from './render-context';
import { createSVGElement, setAttrs } from './renderers/svg-dom';

const MIN_HIT_STROKE_WIDTH = 8;
/** A centered outline leaves 1 px of canvas outside the filled shape. */
export const LINE_CASING_WIDTH = 2;

/** Look up a casing within its lines layer. Keys are authored data. */
export function lineCasingFor(root: Element, key: string): SVGPathElement | null {
  for (const casing of root.querySelectorAll<SVGPathElement>('.oc-map-line-casing')) {
    if (casing.getAttribute('data-line-key') === key) return casing;
  }
  return null;
}

/** Great-circle fragments are absolute M/L polylines, with a new M at each seam. */
function splitCenterline(
  centerline: string,
): Array<{ d: string; start: number; fraction: number }> {
  const parts = centerline.trim().split(/(?=M)/);
  if (parts.length <= 1) return [{ d: centerline, start: 0, fraction: 1 }];

  const spans = parts
    .map((part) => {
      const coordinates = part.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi)?.map(Number) ?? [];
      let length = 0;
      for (let i = 2; i + 1 < coordinates.length; i += 2) {
        length += Math.hypot(
          coordinates[i] - coordinates[i - 2],
          coordinates[i + 1] - coordinates[i - 1],
        );
      }
      return { d: part.trim(), length };
    })
    .filter(({ length }) => Number.isFinite(length) && length > 0);
  const total = spans.reduce((sum, { length }) => sum + length, 0);
  let drawn = 0;
  return spans.map(({ d, length }) => {
    const start = drawn / total;
    drawn += length;
    return { d, start, fraction: length / total };
  });
}

function maskLine(
  group: SVGElement,
  mark: GeoMapLineMark,
  body: SVGElement,
  casing: SVGElement,
  index: number,
  ctx: RenderContext,
): void {
  group.style.setProperty('--oc-mark-index', String(index));
  const defs = createSVGElement('defs', ctx.factory);
  const mask = createSVGElement('mask', ctx.factory);
  const id = ctx.ids.next('oc-map-line-mask');
  setAttrs(mask, { id, maskUnits: 'userSpaceOnUse' });

  const headWidth = mark.head
    ? Math.hypot(mark.head[0].x - mark.head[2].x, mark.head[0].y - mark.head[2].y)
    : mark.strokeWidth;
  const strokeWidth = Math.max(headWidth, mark.strokeWidth, mark.startWidth) + 4;
  const parts = splitCenterline(mark.centerline);
  for (const { d, start, fraction } of parts) {
    const reveal = createSVGElement('path', ctx.factory);
    setAttrs(reveal, {
      class: 'oc-map-line-reveal',
      d,
      fill: 'none',
      stroke: 'white',
      pathLength: 1,
      'stroke-width': strokeWidth,
      'stroke-linecap': 'round',
    });
    if (parts.length > 1) {
      reveal.style.setProperty('--oc-map-line-part-start', String(start));
      reveal.style.setProperty('--oc-map-line-part-fraction', String(fraction));
    }
    mask.appendChild(reveal);
  }
  defs.appendChild(mask);
  group.appendChild(defs);
  for (const path of [body, casing]) path.setAttribute('mask', `url(#${id})`);
}

/** Drop the temporary masks after the live entrance settles. */
export function clearLineEntrance(svg: SVGElement): void {
  if (!svg.style.getPropertyValue('--oc-line-stagger')) return;
  svg.style.removeProperty('--oc-line-stagger');
  for (const path of svg.querySelectorAll('.oc-map-line-path[mask], .oc-map-line-casing[mask]')) {
    path.removeAttribute('mask');
  }
  for (const reveal of svg.querySelectorAll('.oc-map-line-reveal')) {
    reveal.closest<SVGElement>('.oc-map-line')?.style.removeProperty('--oc-mark-index');
    reveal.closest('defs')?.remove();
  }
}

/** Paint the casings underneath all the filled outlines in a lines layer. */
export function renderLineMarks(
  parent: SVGElement,
  marks: GeoMapLineMark[],
  ctx: RenderContext,
  animate = false,
  indexOffset = 0,
): void {
  if (marks.length === 0) return;

  const group = createSVGElement('g', ctx.factory);
  group.setAttribute('class', 'oc-map-lines');
  const casings = createSVGElement('g', ctx.factory);
  setAttrs(casings, { class: 'oc-map-line-casings', 'pointer-events': 'none' });
  group.appendChild(casings);

  for (const [i, mark] of marks.entries()) {
    const line = createSVGElement('g', ctx.factory);
    setAttrs(line, {
      class: 'oc-map-line',
      'data-line-key': mark.key,
      'data-width': mark.strokeWidth,
      'data-start-width': mark.startWidth,
      role: 'img',
      ...(mark.arrow ? { 'data-arrow': 'true' } : {}),
      ...(mark.bundled ? { 'data-bundled': 'true' } : {}),
      ...(mark.aria?.label ? { 'aria-label': mark.aria.label } : {}),
    });

    const hitWidth = Number.isFinite(mark.strokeWidth)
      ? Math.max(MIN_HIT_STROKE_WIDTH, mark.strokeWidth)
      : MIN_HIT_STROKE_WIDTH;
    const centerline = typeof mark.centerline === 'string' ? mark.centerline : '';
    const hit = createSVGElement('path', ctx.factory);
    setAttrs(hit, {
      class: 'oc-map-line-hit',
      d: centerline,
      fill: 'none',
      stroke: 'transparent',
      'stroke-width': hitWidth,
      'data-base-stroke-width': hitWidth,
      'pointer-events': 'stroke',
    });
    line.appendChild(hit);
    group.appendChild(line);

    if (
      !mark.shape ||
      !centerline.trim() ||
      !Number.isFinite(mark.strokeWidth) ||
      mark.strokeWidth <= 0 ||
      !Number.isFinite(mark.startWidth) ||
      mark.startWidth < 0
    )
      continue;

    const casing = createSVGElement('path', ctx.factory);
    setAttrs(casing, {
      class: 'oc-map-line-casing',
      'data-line-key': mark.key,
      d: mark.shape,
      fill: 'none',
      stroke: mark.casing,
      'stroke-width': LINE_CASING_WIDTH,
      'stroke-linejoin': 'round',
      'data-base-stroke-width': LINE_CASING_WIDTH,
    });
    casings.appendChild(casing);

    const body = createSVGElement('path', ctx.factory);
    setAttrs(body, {
      class: 'oc-map-line-path',
      d: mark.shape,
      fill: mark.stroke,
      'fill-opacity': mark.strokeOpacity,
      'pointer-events': 'none',
    });
    line.appendChild(body);
    if (animate) maskLine(line, mark, body, casing, indexOffset + (mark.animationIndex ?? i), ctx);
  }

  parent.appendChild(group);
}
