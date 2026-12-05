import type { RenderContext } from '../render-context';
import { createSVGElement, setAttrs } from '../renderers/svg-dom';
import { FOCUSABLE_SELECTOR } from './focusable';

const NOTE_MARKER = '.oc-annotation-footnote-marker';
const NOTE_TARGET_ID = 'data-note-target-id';
const NOTE_CONTROL_ATTRIBUTES = [
  'tabindex',
  'role',
  'aria-label',
  'data-annotation-index',
  'data-annotation-id',
  'data-facet-instance',
  'data-note-marker-index',
];

interface GraphicOptions {
  label: string;
  hidden?: boolean;
  backdrop?: SVGElement;
  /** Explicit paint order for layers that must stay beside the graphic. */
  keepOutside?: { before?: string; after?: string };
}

/** Only a live, exposed graphic reserves separate keyboard mark layers. */
export function isGraphicNavigable(ctx: RenderContext, hidden?: boolean): boolean {
  return ctx.navigable === true && !hidden;
}

/** Find the live control even after SVG reconciliation has replaced its nodes. */
export function findNoteTarget(paint: Element): SVGElement | undefined {
  const id = paint.getAttribute(NOTE_TARGET_ID);
  return id
    ? (paint.closest('svg')?.querySelector<SVGElement>(`[id="${id}"]`) ?? undefined)
    : undefined;
}

/** Match hit geometry after the editor or transition changes the painted marker. */
export function syncNoteTargetGeometry(paint: Element, target = findNoteTarget(paint)): void {
  const hit = target?.querySelector('.oc-note-hit');
  const marker = hit && paint.querySelector(NOTE_MARKER);
  if (!target || !hit || !marker) return;
  for (const name of ['cx', 'cy', 'r', 'stroke-width']) {
    const value = marker.getAttribute(name);
    if (value !== null) hit.setAttribute(name, value);
  }
  const transform = paint.getAttribute('transform');
  if (transform === null) target.removeAttribute('transform');
  else target.setAttribute('transform', transform);
}

function createNoteTarget(paint: Element, ctx: RenderContext): SVGElement {
  const target = createSVGElement('g', ctx.factory);
  const id = ctx.ids.next('oc-note-target');
  setAttrs(target, {
    id,
    class: 'oc-annotation oc-note-target',
  });
  const hit = createSVGElement('circle', ctx.factory);
  setAttrs(hit, { class: 'oc-note-hit', fill: 'transparent', 'pointer-events': 'all' });
  target.appendChild(hit);
  for (const name of NOTE_CONTROL_ATTRIBUTES) {
    const value = paint.getAttribute(name);
    if (value !== null) target.setAttribute(name, value);
  }
  for (const name of ['tabindex', 'role', 'aria-label']) paint.removeAttribute(name);
  paint.setAttribute(NOTE_TARGET_ID, id);
  paint.setAttribute('pointer-events', 'none');
  paint.setAttribute('aria-hidden', 'true');
  syncNoteTargetGeometry(paint, target);
  return target;
}

/**
 * A value label can paint over a numbered marker. Leave the artwork beneath
 * the labels and put a separate control beside it for wrapGraphic to lift.
 */
export function prepareNoteTargets(svg: SVGElement, ctx: RenderContext): void {
  for (const paint of svg.querySelectorAll('.oc-annotation[tabindex]')) {
    const panel = paint.closest('.oc-facet-panel') ?? svg;
    if (paint.querySelector(NOTE_MARKER) && panel.querySelector('.oc-mark-labels text')) {
      paint.insertAdjacentElement('afterend', createNoteTarget(paint, ctx));
    }
  }
}

/** Name the artwork as one image and keep its controls reachable. */
export function wrapGraphic(
  svg: SVGElement,
  ctx: RenderContext,
  { label, hidden, backdrop, keepOutside }: GraphicOptions,
): SVGElement {
  svg.setAttribute('role', 'group');
  const graphic = createSVGElement('g', ctx.factory);
  setAttrs(graphic, { class: 'oc-graphic', role: 'img', 'aria-label': label });
  if (hidden) graphic.setAttribute('aria-hidden', 'true');

  const { before, after } = (hidden ? undefined : keepOutside) ?? {};
  const behind: Element[] = [];
  for (const layer of Array.from(svg.children)) {
    if (layer === backdrop || layer.tagName === 'defs') continue;
    if (before && layer.matches(before)) behind.push(layer);
    else graphic.appendChild(layer);
  }
  if (backdrop) svg.appendChild(backdrop);
  svg.append(...behind, graphic);

  const controls = hidden ? 'a[href]' : FOCUSABLE_SELECTOR;
  function lift(layer: Element, parents: Element[]): void {
    const hasControls = layer.querySelector(controls) !== null;
    if (
      layer.matches(controls) ||
      (!hidden && hasControls && layer.matches('.oc-legend, g[role="list"]'))
    ) {
      let parent = svg;
      for (const ancestor of parents) {
        let wrapper: SVGElement | undefined;
        for (const name of ['class', 'transform', 'clip-path', 'font-family']) {
          const value = ancestor.getAttribute(name);
          if (value !== null) {
            wrapper ??= ctx.factory.svg('g');
            wrapper.setAttribute(name, value);
          }
        }
        if (wrapper) {
          parent.appendChild(wrapper);
          parent = wrapper;
        }
      }
      parent.appendChild(layer);
    } else if (hasControls) {
      for (const child of Array.from(layer.children)) lift(child, [...parents, layer]);
    }
  }

  for (const layer of Array.from(graphic.children)) {
    if (after && layer.matches(after)) svg.appendChild(layer);
    else lift(layer, []);
  }
  return graphic;
}
