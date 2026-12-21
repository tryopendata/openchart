import { findNoteTarget, syncNoteTargetGeometry } from '../a11y/graphic-root';
import { createRangeHatch } from '../pattern-utils';
import { createRenderContext, type RenderContext } from '../render-context';
/**
 * Annotation rendering: range rects, reference lines, labels with connectors.
 */

import type {
  ChartLayout,
  Point,
  ResolvedAnnotation,
  ResolvedLabel,
} from '@opendata-ai/openchart-core';
import {
  ARROWHEAD_LENGTH,
  BOLD_SPAN_FONT_WEIGHT,
  computeArrowheadPoints,
  DEFAULT_ANNOTATION_FONT_SIZE,
  DEFAULT_LINE_HEIGHT,
  parseAnnotationSpans,
} from '@opendata-ai/openchart-engine';
import { automaticControlPoint, refreshConnector } from '@opendata-ai/openchart-engine/internal';
import { resolvedSurface } from '../theme-tokens';
import { applyKnockoutHalo, applyTextStyle, createSVGElement, setAttrs } from './svg-dom';

/** Stroke width shared by every connector voice except the drop-line hairline. */
const CONNECTOR_STROKE_WIDTH = 1.25;

function arrowPoints(tip: Point, dx: number, dy: number): string {
  const head = computeArrowheadPoints(tip.x, tip.y, dx, dy);
  return [
    `${head.baseLeft.x},${head.baseLeft.y}`,
    `${head.tip.x},${head.tip.y}`,
    `${head.baseRight.x},${head.baseRight.y}`,
  ].join(' ');
}

/**
 * Render an open-V arrowhead at the given tip with tangent direction. A stroked
 * polyline, not a filled triangle — the hand-annotated look.
 */
function renderArrowhead(
  parent: SVGElement,
  tipX: number,
  tipY: number,
  tangentX: number,
  tangentY: number,
  stroke: string,
  ctx: RenderContext = createRenderContext(),
): void {
  const arrow = createSVGElement('polyline', ctx.factory);
  // `oc-annotation-arrowhead` is what edit mode selects on to find the tip. Both
  // the straight and the curved connector draw their head through here, and both
  // keep the shared `oc-annotation-connector` class for styling -- without the
  // dedicated class the drag code has to select `polyline.oc-annotation-connector`
  // and rely on no other polyline existing in the group.
  arrow.setAttribute('class', 'oc-annotation-connector oc-annotation-arrowhead');
  setAttrs(arrow, {
    points: arrowPoints({ x: tipX, y: tipY }, tangentX, tangentY),
    fill: 'none',
    stroke,
    'stroke-width': CONNECTOR_STROKE_WIDTH,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
  parent.appendChild(arrow);
}

/**
 * Render a curved connector from a label to a data point: a single quadratic
 * with one decisive bend, no S-swoop. The control point leans along the axis the
 * connector left the text block on, so a vertical exit sweeps out and down while
 * a horizontal exit runs flat then dives.
 */
function renderCurvedConnector(
  parent: SVGElement,
  from: Point,
  to: Point,
  stroke: string,
  showArrow: boolean,
  exit: 'horizontal' | 'vertical' | undefined,
  control?: Point,
  ctx: RenderContext = createRenderContext(),
): void {
  const { x: cpx, y: cpy } = control ?? automaticControlPoint(from, to, exit);

  // Tangent at the tip runs from the control point to the tip.
  const tx = to.x - cpx;
  const ty = to.y - cpy;
  const tLen = Math.sqrt(tx * tx + ty * ty) || 1;

  // When arrowed, stop the stroke at the arrowhead base so it doesn't poke
  // through the open V.
  const endX = showArrow ? to.x - (tx / tLen) * ARROWHEAD_LENGTH : to.x;
  const endY = showArrow ? to.y - (ty / tLen) * ARROWHEAD_LENGTH : to.y;

  const path = createSVGElement('path', ctx.factory);
  path.setAttribute('class', 'oc-annotation-connector');
  setAttrs(path, {
    d: `M ${from.x} ${from.y} Q ${cpx} ${cpy} ${endX} ${endY}`,
    fill: 'none',
    stroke,
    'stroke-width': CONNECTOR_STROKE_WIDTH,
    'stroke-linecap': 'round',
  });
  parent.appendChild(path);

  if (showArrow) {
    renderArrowhead(parent, to.x, to.y, tx, ty, stroke, ctx);
  }
}

/**
 * Fill a `<text>` with annotation copy: one `<tspan>` per `**bold**` span, lines
 * split on `\n`. The first span of each line carries the `x` reset and the `dy`
 * line advance, so multi-line and inline-bold compose. The engine measures these
 * same spans at these same weights, so bounds match what lands on screen.
 */
function fillRichText(
  text: SVGElement,
  content: string,
  x: number,
  lineHeight: number,
  ctx: RenderContext = createRenderContext(),
): void {
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const spans = parseAnnotationSpans(lines[i]);
    for (let s = 0; s < spans.length; s++) {
      const tspan = createSVGElement('tspan', ctx.factory);
      if (s === 0) {
        setAttrs(tspan, { x, dy: i === 0 ? 0 : lineHeight });
      }
      if (spans[s].bold) {
        tspan.setAttribute('font-weight', String(BOLD_SPAN_FONT_WEIGHT));
      }
      tspan.textContent = spans[s].text;
      text.appendChild(tspan);
    }
  }
}

function renderAnnotation(
  parent: SVGElement,
  annotation: ResolvedAnnotation,
  index: number,
  bgColor?: string,
  hidden = false,
  interactive = true,
  ctx: RenderContext = createRenderContext(),
  hatch?: string,
): void {
  const g = createSVGElement('g', ctx.factory);
  g.setAttribute('class', `oc-annotation oc-annotation-${annotation.type}`);
  // Edit mode reads this back as `spec.annotations[index]`, so it has to be the
  // SPEC index, not the render position. `layout.annotations` is both filtered
  // (an annotation outside the domain resolves to nothing and is dropped) and
  // re-sorted by `zIndex`, so the two diverge: with a zIndex set, position 0 can
  // be spec annotation 1, and dragging one label moves the other. Fall back to the
  // position for a hand-built layout that carries no `specIndex`.
  g.setAttribute('data-annotation-index', String(annotation.specIndex ?? index));
  const facet = parent.closest('[data-facet]')?.getAttribute('data-facet');
  if (facet !== null && facet !== undefined) g.setAttribute('data-facet-instance', facet);
  if (annotation.id) {
    g.setAttribute('data-annotation-id', annotation.id);
  }

  // Keep authored opacity separate from the outer entrance animation, and
  // composite the annotation's overlapping paint as a single unit.
  let paint = g;
  if (
    annotation.type !== 'range' &&
    typeof annotation.opacity === 'number' &&
    Number.isFinite(annotation.opacity)
  ) {
    paint = createSVGElement('g', ctx.factory);
    paint.setAttribute('class', 'oc-annotation-opacity');
    paint.setAttribute('opacity', String(annotation.opacity));
    g.appendChild(paint);
  }

  // Range rect
  if (annotation.rect) {
    const rect = createSVGElement('rect', ctx.factory);
    rect.setAttribute('class', 'oc-annotation-range');
    // Range fills cover large chart-area regions; if they intercept pointer
    // events the voronoi tooltip overlay below stops receiving mousemove
    // inside the range, creating hover dead zones. The label still receives
    // events for annotation click handlers.
    rect.setAttribute('pointer-events', 'none');
    setAttrs(rect, {
      x: annotation.rect.x,
      y: annotation.rect.y,
      width: annotation.rect.width,
      height: annotation.rect.height,
    });
    const fill = hatch ?? annotation.fill;
    if (fill) rect.setAttribute('fill', fill);
    if (!hatch && annotation.opacity !== undefined) {
      rect.setAttribute('fill-opacity', String(annotation.opacity));
    }
    paint.appendChild(rect);
  }

  // Reference line
  if (annotation.line) {
    const line = createSVGElement('line', ctx.factory);
    line.setAttribute('class', 'oc-annotation-line');
    setAttrs(line, {
      x1: annotation.line.start.x,
      y1: annotation.line.start.y,
      x2: annotation.line.end.x,
      y2: annotation.line.end.y,
      'stroke-width': annotation.strokeWidth ?? 1,
    });
    if (annotation.stroke) line.setAttribute('stroke', annotation.stroke);
    if (annotation.strokeLinecap) line.setAttribute('stroke-linecap', annotation.strokeLinecap);
    if (annotation.strokeDasharray) {
      line.setAttribute('stroke-dasharray', annotation.strokeDasharray);
    }
    paint.appendChild(line);
  }

  // Footnote marker: annotation was demoted by auto-thinning. Render a numbered
  // dot at the data point instead of the full label text.
  if (annotation.footnoteIndex != null && annotation.label) {
    if (annotation.specIndex !== undefined)
      g.setAttribute('data-note-marker-index', String(annotation.specIndex));
    if (interactive) {
      if (!hidden) g.setAttribute('tabindex', '0');
      g.setAttribute('role', 'button');
    }
    g.setAttribute(
      'aria-label',
      `Annotation ${annotation.footnoteIndex}: ${annotation.label.text.replaceAll('**', '')}${interactive ? '. Activate to read the note.' : ''}`,
    );
    // Prefer the data point. A suppressed connector (too short to be worth
    // drawing) still leaves a resolved dot there, so fall through to it before
    // giving up on the label position.
    const cx =
      annotation.label.connector?.endpoint?.x ??
      annotation.label.connector?.to.x ??
      annotation.dot?.x ??
      annotation.label.x;
    const cy =
      annotation.label.connector?.endpoint?.y ??
      annotation.label.connector?.to.y ??
      annotation.dot?.y ??
      annotation.label.y;
    const r = 8;
    const circle = createSVGElement('circle', ctx.factory);
    circle.setAttribute('class', 'oc-annotation-footnote-marker');
    setAttrs(circle, {
      cx,
      cy,
      r,
      fill: bgColor ?? '#ffffff',
      stroke: annotation.label.style.fill ?? '#666',
      'stroke-width': 1.5,
    });
    paint.appendChild(circle);

    const num = createSVGElement('text', ctx.factory);
    num.setAttribute('class', 'oc-annotation-footnote-number');
    setAttrs(num, {
      x: cx,
      y: cy,
      'dominant-baseline': 'central',
      'text-anchor': 'middle',
    });
    applyTextStyle(num, {
      ...annotation.label.style,
      fontSize: 9,
      fontWeight: 600,
      textAnchor: 'middle',
      dominantBaseline: 'central',
    });
    num.textContent = String(annotation.footnoteIndex);
    paint.appendChild(num);
    parent.appendChild(g);
    return;
  }

  // Label with optional connector line
  if (annotation.label?.visible) {
    // Render connector first (behind the label text)
    if (annotation.label.connector) {
      const c = annotation.label.connector;
      if (c.style === 'curve') {
        renderCurvedConnector(paint, c.from, c.to, c.stroke, c.arrow, c.exit, c.control, ctx);
      } else if (c.style === 'drop-line') {
        // Quiet voice: hairline, slightly recessed, snapped to the pixel grid.
        const connector = createSVGElement('line', ctx.factory);
        connector.setAttribute('class', 'oc-annotation-connector oc-annotation-drop-line');
        setAttrs(connector, {
          x1: c.from.x,
          y1: c.from.y,
          x2: c.to.x,
          y2: c.to.y,
          stroke: c.stroke,
          'stroke-width': 1,
          'stroke-opacity': 0.7,
          'shape-rendering': 'crispEdges',
        });
        paint.appendChild(connector);
      } else if (c.arrow) {
        const dx = c.to.x - c.from.x;
        const dy = c.to.y - c.from.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const ux = dx / dist;
        const uy = dy / dist;
        const lineEndX = c.to.x - ux * ARROWHEAD_LENGTH;
        const lineEndY = c.to.y - uy * ARROWHEAD_LENGTH;

        const connector = createSVGElement('line', ctx.factory);
        connector.setAttribute('class', 'oc-annotation-connector');
        setAttrs(connector, {
          x1: c.from.x,
          y1: c.from.y,
          x2: lineEndX,
          y2: lineEndY,
          stroke: c.stroke,
          'stroke-width': CONNECTOR_STROKE_WIDTH,
          'stroke-linecap': 'round',
        });
        paint.appendChild(connector);

        renderArrowhead(paint, c.to.x, c.to.y, dx, dy, c.stroke, ctx);
      } else {
        const connector = createSVGElement('line', ctx.factory);
        connector.setAttribute('class', 'oc-annotation-connector');
        setAttrs(connector, {
          x1: c.from.x,
          y1: c.from.y,
          x2: c.to.x,
          y2: c.to.y,
          stroke: c.stroke,
          'stroke-width': CONNECTOR_STROKE_WIDTH,
          'stroke-linecap': 'round',
        });
        paint.appendChild(connector);
      }
    }

    // Endpoint marker: rendered AFTER the connector but BEFORE the label text so
    // it sits on top of the leader and under any text halo. The engine resolves
    // dot.x/y at the data point (never the pulled-back connector tip) and picks
    // the stroke so marker and leader read as one system.
    if (annotation.dot) {
      const dot = createSVGElement('circle', ctx.factory);
      dot.setAttribute('class', 'oc-annotation-dot');
      setAttrs(dot, {
        cx: annotation.dot.x,
        cy: annotation.dot.y,
        r: annotation.dot.radius,
        fill: annotation.dot.fill,
        stroke: annotation.dot.stroke,
        'stroke-width': annotation.dot.strokeWidth,
      });
      paint.appendChild(dot);
    }

    const text = createSVGElement('text', ctx.factory);
    text.setAttribute('class', 'oc-annotation-label');
    setAttrs(text, { x: annotation.label.x, y: annotation.label.y });
    applyTextStyle(text, annotation.label.style);

    const fontSize = annotation.label.style.fontSize ?? DEFAULT_ANNOTATION_FONT_SIZE;
    const lineHeight = fontSize * (annotation.label.style.lineHeight ?? DEFAULT_LINE_HEIGHT);

    fillRichText(
      text,
      annotation.label.lines?.join('\n') ?? annotation.label.text,
      annotation.label.x,
      lineHeight,
      ctx,
    );

    // Render background rect behind text if specified, otherwise use
    // paint-order stroke halo to knock out lines behind text
    if (annotation.label.background && annotation.label.bounds) {
      // Size the plate from the engine's measured bounds, full stop. There used to
      // be a fallback branch here that re-derived the box from `fontSize * 0.55`
      // per character and center-aligned it for multi-line text. It was
      // unreachable (every resolver stamps `label.bounds`), but it was a third
      // copy of text geometry living in the renderer, and a *stale* one: it
      // center-aligned, which the redesign explicitly does not do. Dead code that
      // contradicts live code is the drift trap, not protection from it.
      const pad = 3;
      const b = annotation.label.bounds;
      const bgX = b.x - pad;
      const bgY = b.y - pad;
      const bgW = b.width + pad * 2;
      const bgH = b.height + pad * 2;

      const bgRect = createSVGElement('rect', ctx.factory);
      bgRect.setAttribute('class', 'oc-annotation-bg');
      setAttrs(bgRect, {
        x: bgX,
        y: bgY,
        width: bgW,
        height: bgH,
        fill: annotation.label.background,
        rx: 2,
      });
      paint.appendChild(bgRect);
    } else if (bgColor && annotation.label.halo !== false) {
      applyKnockoutHalo(text, bgColor, fontSize);
    }

    paint.appendChild(text);

    // Optional muted subtitle, positioned by the engine below the primary label.
    if (annotation.subtitle) {
      const sub = createSVGElement('text', ctx.factory);
      sub.setAttribute('class', 'oc-annotation-subtitle');
      setAttrs(sub, { x: annotation.subtitle.x, y: annotation.subtitle.y });
      applyTextStyle(sub, annotation.subtitle.style);
      const subFontSize = annotation.subtitle.style.fontSize ?? DEFAULT_ANNOTATION_FONT_SIZE;
      const subLineHeight =
        subFontSize * (annotation.subtitle.style.lineHeight ?? DEFAULT_LINE_HEIGHT);
      fillRichText(
        sub,
        annotation.subtitle.lines?.join('\n') ?? annotation.subtitle.text,
        annotation.subtitle.x,
        subLineHeight,
        ctx,
      );
      paint.appendChild(sub);
    }
  }

  parent.appendChild(g);
}

export function renderAnnotations(
  parent: SVGElement,
  layout: ChartLayout,
  interactive = true,
  ctx: RenderContext = createRenderContext(),
): void {
  if (layout.annotations.length === 0) return;

  const g = createSVGElement('g', ctx.factory);
  g.setAttribute('class', 'oc-annotations');
  parent.appendChild(g);

  // Annotations are already sorted by zIndex from the engine, so render in order.
  // The knockout halo has to be cut in an OPAQUE color: theme.colors.background
  // defaults to 'transparent', which made every halo a no-op on default themes.
  const bgColor = resolvedSurface(layout.theme);
  for (let i = 0; i < layout.annotations.length; i++) {
    const annotation = layout.annotations[i];
    const hatch =
      annotation.fillPattern === 'hatch' ? createRangeHatch(parent, annotation, ctx) : undefined;
    renderAnnotation(g, annotation, i, bgColor, layout.a11y.hidden, interactive, ctx, hatch);
  }
}

/** Apply engine geometry while retaining the group, listeners, and editing handles. */
export function updateAnnotationGeometry(
  group: SVGElement,
  annotation: ResolvedAnnotation,
  bgColor?: string,
  ctx: RenderContext = createRenderContext(),
): void {
  const scratch = createSVGElement('g', ctx.factory);
  renderAnnotation(
    scratch,
    annotation,
    annotation.specIndex ?? 0,
    bgColor,
    undefined,
    undefined,
    ctx,
    // The mounted range already owns its paint. A scratch group has no SVG defs.
    annotation.fillPattern === 'hatch'
      ? (group.querySelector('rect.oc-annotation-range')?.getAttribute('fill') ?? undefined)
      : undefined,
  );
  const fresh = scratch.firstElementChild!;
  const reconcile = (parent: Element, freshParent: Element): void => {
    const previous = [...parent.children].filter((child) =>
      [...child.classList].some((name) => name.startsWith('oc-annotation-')),
    );
    const used = new Set<Element>();
    for (const child of [...freshParent.children]) {
      const target = previous.find(
        (old) =>
          !used.has(old) &&
          old.tagName === child.tagName &&
          old.getAttribute('class') === child.getAttribute('class'),
      );
      if (target) {
        used.add(target);
        for (const attr of [...target.attributes])
          if (!child.hasAttribute(attr.name)) target.removeAttribute(attr.name);
        for (const attr of [...child.attributes]) target.setAttribute(attr.name, attr.value);
        if (target.classList.contains('oc-annotation-opacity')) reconcile(target, child);
        else target.replaceChildren(...child.childNodes);
        parent.appendChild(target);
      } else parent.appendChild(child);
    }
    for (const old of previous) if (!used.has(old)) old.remove();
  };
  reconcile(group, fresh);
  for (const handle of [...group.querySelectorAll('.oc-connector-handle, .oc-anchor-handle')])
    group.appendChild(handle);
  syncNoteTargetGeometry(group);
}

type Connector = NonNullable<ResolvedLabel['connector']>;

function along(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** Keep the data end of the line or quadratic, including its tangent at the arrow. */
function traceConnector(el: SVGElement, arrow: SVGElement | null, c: Connector, reveal: number) {
  const { from, to, control } = c;
  const dx = to.x - (control ?? from).x;
  const dy = to.y - (control ?? from).y;
  const inset = arrow ? ARROWHEAD_LENGTH / (Math.hypot(dx, dy) || 1) : 0;
  const end = { x: to.x - dx * inset, y: to.y - dy * inset };
  arrow?.setAttribute('points', arrowPoints(to, dx, dy));
  if (control) {
    // Split the quadratic instead of replacing any authored dash pattern.
    const bend = along(end, control, reveal);
    const start = along(bend, along(control, from, reveal), reveal);
    el.setAttribute('d', `M ${start.x} ${start.y} Q ${bend.x} ${bend.y} ${end.x} ${end.y}`);
  } else {
    const start = along(end, from, reveal);
    setAttrs(el, { x1: start.x, y1: start.y, x2: end.x, y2: end.y });
  }
}

/** Cache the positional attributes without rebuilding rich text or touching its style. */
function bindLabel(group: SVGElement) {
  const parts = Array.from(
    group.querySelectorAll<SVGElement>(
      '.oc-annotation-label, .oc-annotation-subtitle, .oc-annotation-bg, tspan[x]',
    ),
    (el) => ({
      el,
      x: Number(el.getAttribute('x')),
      y: el.hasAttribute('y') ? Number(el.getAttribute('y')) : undefined,
    }),
  );
  return (dx: number, dy: number) => {
    for (const { el, x, y } of parts) {
      el.setAttribute('x', String(x + dx));
      if (y !== undefined) el.setAttribute('y', String(y + dy));
    }
  };
}

/** Bind a fixed note shape once. Offsets are relative to its canonical SVG, in pixels. */
export function bindAnnotationGeometry(group: SVGElement, note: ResolvedAnnotation) {
  const moveLabel = bindLabel(group);
  const marker = group.querySelector<SVGElement>(
    '.oc-annotation-dot, .oc-annotation-footnote-marker',
  );
  const number = group.querySelector<SVGElement>('.oc-annotation-footnote-number');
  const hit = findNoteTarget(group)?.querySelector<SVGElement>('.oc-note-hit');
  const cx = Number(marker?.getAttribute('cx'));
  const cy = Number(marker?.getAttribute('cy'));
  const line = group.querySelector<SVGElement>(
    'line.oc-annotation-connector,path.oc-annotation-connector',
  );
  const arrow = group.querySelector<SVGElement>('.oc-annotation-arrowhead');
  const c = note.label?.connector;
  const { bounds, dot } = note;
  const clearance = dot ? dot.radius + dot.strokeWidth / 2 : 0;
  return (anchor: Point, label: Point, settle: number, reveal: number) => {
    moveLabel(label.x, label.y);
    if (marker) {
      const x = cx + anchor.x;
      const y = cy + anchor.y;
      setAttrs(marker, { cx: x, cy: y });
      if (hit) setAttrs(hit, { cx: x, cy: y });
      if (number) setAttrs(number, { x, y });
    }
    if (!line || !c?.endpoint || !bounds) return;
    const endpoint = { x: c.endpoint.x + anchor.x, y: c.endpoint.y + anchor.y };
    const box = { ...bounds, x: bounds.x + label.x, y: bounds.y + label.y + settle };
    const rebuilt = refreshConnector({ ...c, endpoint }, box, clearance, true, true);
    if (rebuilt) traceConnector(line, arrow, rebuilt, reveal);
  };
}
