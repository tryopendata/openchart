/**
 * Build SVG pattern definitions for series fills and hatched range annotations.
 */

import type { ResolvedAnnotation, ResolvedFillPattern } from '@opendata-ai/openchart-core';
import { createRenderContext, type RenderContext } from './render-context';
import { setAttrs } from './renderers/svg-dom';

/** Pattern tile size in px (userSpaceOnUse, so zoom-stable within the SVG). */
const TILE = 6;

/**
 * Opacity of the pattern geometry over the series base color. Full-contrast
 * lines read as stripes and fight the data; a settled overlay keeps the
 * series color dominant while the texture stays clearly legible.
 */
const LINE_OPACITY = 0.55;

/** Stable dedup key: one SVG element per unique (type, base, line) combo. */
function patternKey(p: ResolvedFillPattern): string {
  return `${p.type}|${p.base}|${p.line}`;
}

function patternTile(id: string, ctx: RenderContext): SVGElement {
  const el = ctx.factory.svg('pattern');
  el.setAttribute('id', id);
  el.setAttribute('patternUnits', 'userSpaceOnUse');
  el.setAttribute('width', String(TILE));
  el.setAttribute('height', String(TILE));
  return el;
}

/** Add a transparent hatch for one range and return its SVG paint reference. */
export function createRangeHatch(
  parent: SVGElement,
  band: ResolvedAnnotation,
  ctx: RenderContext,
): string {
  // Facet panels are drawn before they join the SVG, so they own local defs.
  const defs =
    Array.from(parent.children).find((child) => child.tagName.toLowerCase() === 'defs') ??
    parent.appendChild(ctx.factory.svg('defs'));
  const id = ctx.ids.next('oc-range-hatch');
  const pattern = patternTile(id, ctx);
  pattern.setAttribute('patternTransform', 'rotate(45)');
  const line = ctx.factory.svg('line');
  setAttrs(line, {
    x1: TILE / 2,
    y1: 0,
    x2: TILE / 2,
    y2: TILE,
    stroke: band.fill ?? 'currentColor',
    'stroke-width': 1.2,
    'stroke-opacity': Math.min(1, 2 * (band.opacity ?? 1)),
  });
  pattern.appendChild(line);
  defs.appendChild(pattern);
  return `url(#${id})`;
}

/** Create one <pattern> tile: base-color rect + line-colored geometry. */
function createPatternElement(
  p: ResolvedFillPattern,
  id: string,
  ctx: RenderContext = createRenderContext(),
): SVGElement {
  const el = patternTile(id, ctx);
  const bg = ctx.factory.svg('rect');
  bg.setAttribute('width', String(TILE));
  bg.setAttribute('height', String(TILE));
  bg.setAttribute('fill', p.base);
  el.appendChild(bg);

  if (p.type === 'dot') {
    const dot = ctx.factory.svg('circle');
    dot.setAttribute('cx', String(TILE / 2));
    dot.setAttribute('cy', String(TILE / 2));
    dot.setAttribute('r', '1.2');
    dot.setAttribute('fill', p.line);
    dot.setAttribute('fill-opacity', String(LINE_OPACITY));
    el.appendChild(dot);
    return el;
  }

  // Stroked shapes. Diagonal paths include half-tile companions so the
  // hatch stays continuous across tile seams.
  const d =
    p.type === 'diagonal'
      ? `M0,${TILE} l${TILE},-${TILE} M-1.5,1.5 l3,-3 M${TILE - 1.5},${TILE + 1.5} l3,-3`
      : p.type === 'crosshatch'
        ? `M0,0 l${TILE},${TILE} M${TILE},0 l-${TILE},${TILE}`
        : `M${TILE / 2},0 V${TILE}`;

  const path = ctx.factory.svg('path');
  path.setAttribute('d', d);
  path.setAttribute('stroke', p.line);
  path.setAttribute('stroke-width', '1');
  path.setAttribute('stroke-opacity', String(LINE_OPACITY));
  el.appendChild(path);
  return el;
}

/**
 * Scan marks for resolved fill patterns, create <pattern> elements in the
 * provided <defs> node, and return a map from pattern key to element ID.
 *
 * Identical patterns share one SVG element within a chart. IDs come from
 * `nextSvgId` (shared counter with gradients and clip-paths) so they are
 * deterministic at generation time and globally unique across charts.
 */
export function buildPatternDefs(
  marks: Array<{ pattern?: ResolvedFillPattern }>,
  defs: SVGElement,
  ctx: RenderContext = createRenderContext(),
): Map<string, string> {
  const map = new Map<string, string>();

  for (const mark of marks) {
    const pattern = mark.pattern;
    if (!pattern) continue;
    const key = patternKey(pattern);
    if (!map.has(key)) {
      const id = ctx.ids.next('oc-pattern');
      defs.appendChild(createPatternElement(pattern, id, ctx));
      map.set(key, id);
    }
  }

  return map;
}

/**
 * Resolve a mark's pattern to an SVG fill string ("url(#id)"), falling back
 * to the pattern's base color if the def is missing (defensive; buildPatternDefs
 * runs over the same mark list first).
 */
export function resolvePatternFill(
  pattern: ResolvedFillPattern,
  patternMap: Map<string, string>,
): string {
  const id = patternMap.get(patternKey(pattern));
  return id ? `url(#${id})` : pattern.base;
}
