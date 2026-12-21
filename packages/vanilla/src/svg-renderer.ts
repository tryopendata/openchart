import { wireAnnotationNotes } from './interactions/annotation-notes';
import { createRenderContext, type EntranceMotion, type RenderContext } from './render-context';
/**
 * SVG renderer: converts a ChartLayout into SVG DOM elements.
 *
 * Creates an <svg> element with viewBox matching layout dimensions,
 * renders chrome (title/subtitle/source), axes, marks, annotations,
 * and legend. All styling via inline SVG attributes from layout data.
 *
 * This file is the orchestrator only. Each rendering concern lives in its
 * own module under `./renderers/`.
 */

import type {
  ChartLayout,
  EndpointLabelEntry,
  FacetPanelLayout,
  Mark,
  Rect,
  ResolvedFillPattern,
} from '@opendata-ai/openchart-core';
import { computeNoteBandHeight, estimateTextWidth, roleVars } from '@opendata-ai/openchart-core';
import { clampStaggerDelay } from '@opendata-ai/openchart-engine';
import { prepareNoteTargets, wrapGraphic } from './a11y/graphic-root';
import { stampAnimationVars } from './animation-vars';
import { buildGradientDefs } from './gradient-utils';
import { MIRROR_HALF_KEY_PREFIX } from './mirror-half-key';
import { buildPatternDefs } from './pattern-utils';
import { renderAnnotations } from './renderers/annotations';
import { renderAxes } from './renderers/axes';
import { renderBrand } from './renderers/brand';
import { renderChrome } from './renderers/chrome';
import { renderEndpointLabels } from './renderers/endpoint-labels';
import { linePointDelays, revealFrom, stackExtents } from './renderers/entrance-geometry';
import { renderLegend } from './renderers/legend';
import { renderChromeLogo } from './renderers/logo';
import { renderMarks } from './renderers/marks';
import { renderMetrics } from './renderers/metrics';
import { reserveRangeLayer } from './renderers/range-layer';
import { createSVGElement, SVG_NS, setAttrs } from './renderers/svg-dom';
import { resolvedSurface } from './theme-tokens';

// Re-export registerMarkRenderer so external consumers can still register
// custom mark renderers via the vanilla package entry point.
export { registerMarkRenderer } from './renderers/marks';

/**
 * Top edge of the mirrored-bar half labels the engine placed above the plot, so the mark
 * clip keeps them. Infinity when there are none.
 */
function mirrorHalfLabelsTop(marks: readonly Mark[]): number {
  let top = Number.POSITIVE_INFINITY;
  for (const mark of marks) {
    if (mark.type === 'textMark' && mark.key?.startsWith(MIRROR_HALF_KEY_PREFIX)) {
      top = Math.min(top, mark.y - mark.fontSize);
    }
  }
  return top;
}

/**
 * Whether an endpoint marker covers a point drawn at (cx, cy). The renderer
 * hides such a point; an update transition keeps it hidden as it leaves.
 */
export function hiddenByEndpointMarker(
  entries: readonly EndpointLabelEntry[],
  cx: number,
  cy: number,
): boolean {
  for (const { marker } of entries) {
    if (marker && Math.abs(cx - marker.dataX) < 0.5 && Math.abs(cy - marker.y) < 0.5) return true;
  }
  return false;
}

/**
 * Render a compiled ChartLayout into an SVG element and append it to a container.
 *
 * @param layout - Compiled ChartLayout from compileChart().
 * @param container - DOM element to mount the SVG into.
 * @returns The created SVG element.
 */
export function renderChartSVG(
  layout: ChartLayout,
  container: HTMLElement,
  opts?: {
    animate?: boolean;
    /** Optional data-space viewport inside the chart's ordinary vertical clip. */
    plotClip?: Rect;
    crosshair?: boolean;
    canvasMarks?: boolean;
    interactive?: boolean;
    context?: RenderContext;
  },
): SVGElement {
  const { animate, ...rest } = opts ?? {};
  return drawChartSVG(layout, container, {
    ...rest,
    motion: animate ? { stampAnimationVars, linePointDelays } : undefined,
  });
}

/**
 * Draw a chart, playing the entrance only when the caller supplies `motion`.
 * Static renders call this directly, so they never reach the entrance timing.
 */
export function drawChartSVG(
  layout: ChartLayout,
  container: HTMLElement,
  opts?: Omit<NonNullable<Parameters<typeof renderChartSVG>[2]>, 'animate'> & {
    motion?: EntranceMotion;
  },
): SVGElement {
  const ctx = opts?.context ?? createRenderContext();
  ctx.bodyFamily = layout.theme.fonts.family;
  const { width, height } = layout.dimensions;
  const interactive = ctx.interactive && opts?.interactive !== false;
  const interactiveControls = interactive && !layout.a11y.hidden;
  // Entrance stamps (`--oc-*` timing vars, mark indexes, stack reveals) only
  // on a render that plays the entrance: re-renders, exports and resizes of an
  // interactive chart carry none of them.
  const motion = interactive ? opts?.motion : undefined;
  const animation = motion ? layout.animation : undefined;

  const svg = createSVGElement('svg', ctx.factory) as SVGSVGElement;
  setAttrs(svg, {
    viewBox: `0 0 ${width} ${height}`,
    xmlns: SVG_NS,
    // The SVG spec default is overflow:"hidden", which clips anything a hair
    // outside the viewBox. We now position all text on the alphabetic/central
    // baseline (dominant-baseline:hanging was dropped because WebKit computed
    // it from different metrics), but WebKit/iOS still reports getBBox extents
    // with a few pixels of slack around tspans, so text touching an edge can
    // still get clipped. overflow:visible avoids that. Chart marks are already
    // constrained by a clipPath, so nothing bleeds out.
    overflow: 'visible',
    // Hint browsers to enable sub-pixel font hinting and kerning for chart text.
    'text-rendering': 'optimizeLegibility',
  });
  // Set explicit pixel height via inline style. iOS Safari misresolves CSS
  // height:100% when the ancestor chain uses minHeight instead of height,
  // causing the top of the chart (title) to clip on real mobile devices.
  svg.style.height = `${height}px`;
  svg.setAttribute('role', 'group');

  // Sparkline display mode: stamp a data attribute so consumers can target
  // sparkline-specific styles. Only set the attribute in sparkline mode so
  // regular charts keep an unchanged DOM signature.
  if (layout.display === 'sparkline') {
    svg.setAttribute('data-display', 'sparkline');
  }

  // oc-animate must be set before the SVG enters the DOM to prevent a flash
  // of the final state. mount.ts passes animate: true only on genuine first render.
  const classes = opts?.motion ? 'oc-chart oc-animate' : 'oc-chart';
  svg.setAttribute('class', classes);
  svg.setAttribute('data-theme', layout.theme.isDark ? 'dark' : 'light');

  // Set animation CSS custom properties when the enter phase is enabled
  const enterPhase = animation?.enter;
  let staggerMs: number | undefined;
  if (enterPhase && motion) {
    // Annotations wait for the last mark's stagger slot.
    const panelMarks = layout.facet ? layout.facet.panels.flatMap((p) => p.marks) : layout.marks;
    let lastMarkIndex = 0;
    panelMarks.forEach((m, i) => {
      lastMarkIndex = Math.max(lastMarkIndex, m.animationIndex ?? i);
    });
    // Spread the stagger budget over stagger slots, not marks: every segment
    // of a stack shares its stack's slot, so 4 stacks of 3 segments are 4 slots.
    staggerMs = clampStaggerDelay(enterPhase.staggerDelay, lastMarkIndex + 1);

    motion.stampAnimationVars(svg, {
      duration: enterPhase.duration,
      spring: enterPhase.spring,
      stagger: staggerMs,
      annotationDelay: animation!.annotationDelay,
      ease: enterPhase.ease,
      lastMarkIndex,
    });
  }

  // Background. Sparkline mode skips the background rect entirely so the
  // host page's surface color shows through — sparklines are drop-ins for
  // KPI cards, table cells, and inline contexts where the consumer owns
  // the background. Other display modes paint a fill so the chart is a
  // self-contained visual on any host surface.
  // Canvas mark mode paints the background full-bleed on the canvas layer
  // beneath this SVG, so the SVG must not paint an opaque rect over it.
  //
  // AUTHORITY RULE: this renderer keys ONLY on opts.canvasMarks, never on
  // layout.markRenderMode. Static/SSR rendering (static.ts under happy-dom,
  // where no canvas exists) omits the option and therefore always emits a
  // complete SVG -- background, gridlines, and point marks included.
  const canvasMarks = opts?.canvasMarks === true;
  let backdrop: SVGElement | undefined;
  if (layout.display !== 'sparkline' && !canvasMarks) {
    backdrop = createSVGElement('rect', ctx.factory);
    setAttrs(backdrop, {
      x: 0,
      y: 0,
      width,
      height,
      fill: layout.theme.colors.background,
    });
    svg.appendChild(backdrop);
  }

  // Clip path to prevent marks (especially area fills) from overflowing
  // into the chrome region (title/subtitle). Extends full width so
  // end-of-line labels aren't clipped, but constrains vertically.
  const clipId = ctx.ids.next('oc-clip');
  const defs = createSVGElement('defs', ctx.factory);
  const clipPath = createSVGElement('clipPath', ctx.factory);
  clipPath.setAttribute('id', clipId);
  const maxPointR = layout.marks.reduce(
    (max, m) =>
      m.type === 'point' && (m as { r?: number }).r ? Math.max(max, (m as { r?: number }).r!) : max,
    0,
  );
  const clipPad = Math.max(maxPointR, 2);
  const clipTop = Math.min(layout.area.y - clipPad, mirrorHalfLabelsTop(layout.marks));
  const clipBottom = layout.area.y + layout.area.height + clipPad;
  const clipRect = createSVGElement('rect', ctx.factory);
  // A sequence moves this viewport with the axes. A second, fixed clip
  // would cut off geometry when the two layouts have different heights.
  setAttrs(
    clipRect,
    opts?.plotClip
      ? { ...opts.plotClip, 'data-oc-plot-clip': 'true' }
      : {
          x: 0,
          y: clipTop,
          width,
          height: clipBottom - clipTop,
        },
  );
  clipPath.appendChild(clipRect);
  defs.appendChild(clipPath);

  // Build gradient defs for marks with gradient fills
  const gradientMap = buildGradientDefs(layout.marks as Array<{ fill?: unknown }>, defs, ctx);

  // Build pattern defs for marks with engine-assigned fill patterns
  const patternMap = buildPatternDefs(
    layout.marks as Array<{ pattern?: ResolvedFillPattern }>,
    defs,
    ctx,
  );

  svg.appendChild(defs);

  // Gradient, pattern and animation state belongs to this render only.
  Object.assign(ctx.marks, {
    animation,
    staggerMs,
    gradientMap,
    patternMap,
    surface: resolvedSurface(layout.theme),
  });
  if (layout.facet) {
    // Faceted rendering: per-panel axes, marks, annotations
    renderFacetedPanels(svg, layout, layout.facet.panels, defs, interactiveControls, ctx, motion);
  } else {
    // Standard (non-faceted) rendering
    // Axes render outside clip (labels extend beyond chart area).
    // In canvas mark mode the canvas paints gridlines under the marks;
    // ticks, tick labels, and axis titles stay SVG.
    const under = canvasMarks ? undefined : reserveRangeLayer(svg, layout, ctx);
    renderAxes(svg, layout, { skipGridlines: canvasMarks }, ctx);

    // Marks are clipped to chart area so area fills don't cover chrome.
    // The clip and the camera transform must live on SEPARATE, nested groups:
    // `clip-path` with the default userSpaceOnUse resolves in the coordinate
    // system of the element's own `transform`, so putting both on one group
    // would drag the clip rect along with a story-camera zoom/pan and stop it
    // masking at the chart-area boundary. The outer group holds the clip fixed
    // to the area; the inner `data-oc-marks-group` is the stable hook external
    // features (e.g. the scrollytelling story camera) transform, so the camera
    // moves inside the clip. SVG transform (not CSS) so it composes with each
    // mark's own transform rather than replacing it.
    const clipGroup = createSVGElement('g', ctx.factory);
    clipGroup.setAttribute('clip-path', `url(#${clipId})`);
    const clippedGroup = createSVGElement('g', ctx.factory);
    clippedGroup.setAttribute('data-oc-marks-group', 'true');
    clipGroup.appendChild(clippedGroup);
    const markLabelsOverlay = renderMarks(
      clippedGroup,
      layout,
      { skipPoints: canvasMarks, motion },
      ctx,
    );
    if (enterPhase) wrapStackReveals(clippedGroup, layout, ctx);

    // Single query+parse pass over point circles, reused below by both the
    // voronoi-overlay pointer-events pass and the endpoint-label suppression
    // pass, instead of each separately re-querying/re-parsing the subtree.
    let pointCircles: SVGCircleElement[] | null = null;
    let pointCircleCoords: { cx: number; cy: number }[] | null = null;
    const getPointCircles = () => {
      if (pointCircles === null) {
        pointCircles = Array.from(
          clippedGroup.querySelectorAll<SVGCircleElement>('circle.oc-mark-point'),
        );
      }
      return pointCircles;
    };
    const getPointCircleCoords = () => {
      if (pointCircleCoords === null) {
        pointCircleCoords = getPointCircles().map((el) => ({
          cx: Number(el.getAttribute('cx')),
          cy: Number(el.getAttribute('cy')),
        }));
      }
      return pointCircleCoords;
    };

    // Add transparent overlay rect for line/area charts to enable voronoi tooltip lookup.
    const hasLineOrAreaWithDataPoints = layout.marks.some(
      (m) => (m.type === 'line' || m.type === 'area') && m.dataPoints && m.dataPoints.length > 0,
    );
    if (interactive && hasLineOrAreaWithDataPoints) {
      for (const el of getPointCircles()) {
        el.setAttribute('pointer-events', 'none');
      }

      const overlay = createSVGElement('rect', ctx.factory);
      setAttrs(overlay, {
        x: layout.area.x,
        y: layout.area.y,
        width: layout.area.width,
        height: layout.area.height,
        fill: 'transparent',
      });
      overlay.setAttribute('class', 'oc-voronoi-overlay');
      overlay.setAttribute('data-voronoi-overlay', 'true');
      clippedGroup.appendChild(overlay);

      if (opts?.crosshair) {
        const crosshairLine = createSVGElement('line', ctx.factory);
        crosshairLine.setAttribute('data-crosshair', 'true');
        crosshairLine.setAttribute('class', 'oc-crosshair');
        setAttrs(crosshairLine, {
          x1: 0,
          y1: layout.area.y,
          x2: 0,
          y2: layout.area.y + layout.area.height,
          stroke: layout.theme.colors.axis,
          'stroke-opacity': '0.4',
          'stroke-dasharray': '3,3',
          'stroke-width': '1',
          'pointer-events': 'none',
        });
        crosshairLine.style.display = 'none';
        clippedGroup.appendChild(crosshairLine);
      }

      const dotsGroup = createSVGElement('g', ctx.factory);
      dotsGroup.setAttribute('data-snap-dots', 'true');
      dotsGroup.setAttribute('class', 'oc-snap-dots');
      dotsGroup.setAttribute('pointer-events', 'none');
      clippedGroup.appendChild(dotsGroup);
    }

    svg.appendChild(clipGroup);

    // Annotations go under the data-label overlay so a refline or range
    // passes behind a label's knockout halo instead of over it; auto
    // placement already keeps annotation text clear of data labels.
    renderAnnotations(svg, layout, interactiveControls, ctx, under);

    if (markLabelsOverlay) {
      svg.appendChild(markLabelsOverlay);
    }

    renderEndpointLabels(svg, layout, ctx);

    // Endpoint labels enter with their own series' line (the endpoint-label
    // role keys on --oc-mark-index), so a label never shows before its line.
    if (enterPhase) {
      const indexBySeries = new Map<string, number>();
      layout.marks.forEach((m, i) => {
        if ((m.type === 'line' || m.type === 'area') && m.seriesKey !== undefined) {
          if (!indexBySeries.has(m.seriesKey))
            indexBySeries.set(m.seriesKey, m.animationIndex ?? i);
        }
      });
      for (const el of svg.querySelectorAll<SVGElement>(
        '.oc-endpoint-label-entry, .oc-area-interior-label',
      )) {
        const idx = indexBySeries.get(el.getAttribute('data-endpoint-key') ?? '');
        if (idx !== undefined) el.style.setProperty('--oc-mark-index', String(idx));
      }
    }

    // Suppress decorative point marks under endpoint markers
    const epEntries = layout.endpointLabels?.entries ?? [];
    if (epEntries.length > 0) {
      const pointEls = getPointCircles();
      const coords = getPointCircleCoords();
      for (let i = 0; i < pointEls.length; i++) {
        const { cx, cy } = coords[i];
        if (hiddenByEndpointMarker(epEntries, cx, cy)) pointEls[i].setAttribute('opacity', '0');
      }
    }

    // After the suppression above, so a dot hidden under an endpoint marker
    // doesn't hold its label back.
    if (enterPhase) {
      // A series with popping points: its endpoint label and line label wait
      // for the last visible dot, so the cascade ends at the label.
      const lastPointBySeries = new Map<string, number>();
      for (const p of svg.querySelectorAll<SVGElement>('circle[data-line-point]')) {
        if (p.getAttribute('opacity') === '0') continue;
        const series = p.getAttribute('data-line-point') ?? '';
        const delay = Number.parseFloat(p.style.getPropertyValue('--oc-line-point-delay'));
        if (Number.isFinite(delay)) {
          lastPointBySeries.set(series, Math.max(lastPointBySeries.get(series) ?? 0, delay));
        }
      }
      if (lastPointBySeries.size > 0) {
        const stampAfterPoints = (selector: string, keyAttr: string, delayVar: string) => {
          for (const el of svg.querySelectorAll<SVGElement>(selector)) {
            const last = lastPointBySeries.get(el.getAttribute(keyAttr) ?? '');
            if (last !== undefined) el.style.setProperty(delayVar, `${last}ms`);
          }
        };
        stampAfterPoints(
          '.oc-endpoint-label-entry[data-endpoint-side="trailing"], .oc-area-interior-label',
          'data-endpoint-key',
          roleVars('endpoint-label').delay,
        );
        stampAfterPoints('.oc-mark-line > .oc-mark-label', 'data-series', roleVars('label').delay);
      }
    }
  }

  // Every legend, not just the primary: a bubble chart carries a color legend
  // AND a size legend. Falls back to the singular slot for layouts built by
  // paths that don't populate `legends` (graph, sankey).
  // Legend names are fitted with the measure the engine sized them with.
  const measure = layout.measureText;
  const legendLabelWidth = (text: string, size: number, weight?: number) => {
    // SVG collapses explicit line breaks in a series name to spaces.
    const line = text.replace(/[\t\r\n ]+/g, ' ');
    return measure ? measure(line, size, weight).width : estimateTextWidth(line, size, weight);
  };
  for (const legend of layout.legends ?? [layout.legend]) {
    renderLegend(svg, legend, interactiveControls, ctx, undefined, true, legendLabelWidth);
  }

  // Chrome renders on top so titles are never obscured by chart elements
  renderChrome(svg, layout, interactiveControls, ctx);
  if (!layout.watermark || layout.chrome.brand) {
    renderChromeLogo(
      svg,
      layout.chrome,
      (layout.chrome.bottomAnchorY ?? layout.area.y + layout.area.height) +
        (layout.chrome.noteBandHeight ?? computeNoteBandHeight(layout.chrome, layout.theme)),
      ctx,
    );
  }
  renderMetrics(svg, layout, ctx);

  // Brand renders as a footer item, right-aligned on the source/footer row.
  // Suppressed when the spec supplies a custom chrome.brand so the two
  // brand blocks don't stack.
  if (layout.watermark && !layout.chrome.brand) {
    renderBrand(svg, layout, ctx);
  }

  const { altText, hidden } = layout.a11y;
  if (interactiveControls) prepareNoteTargets(svg, ctx);
  wrapGraphic(svg, ctx, {
    label: typeof altText === 'string' && altText.trim() ? altText : 'Chart',
    hidden,
    backdrop,
  });

  if (canvasMarks) {
    // Pointer events fall through the SVG to the canvas beneath, which owns
    // quadtree hit-testing for point marks. Interactive chrome that still
    // lives in the SVG (legend toggles, annotation and chrome edit handles)
    // opts back in individually.
    svg.style.pointerEvents = 'none';
    for (const g of svg.querySelectorAll('.oc-legend, .oc-annotations, .oc-chrome, .oc-metrics')) {
      (g as SVGElement & ElementCSSInlineStyle).style.pointerEvents = 'auto';
    }
    // The canvas is absolutely positioned, so it would paint over a statically
    // positioned SVG regardless of DOM order. Positioning both makes DOM order
    // decide, keeping the canvas underneath.
    svg.style.position = 'relative';
  }

  if (interactive) wireAnnotationNotes(svg);
  container.appendChild(svg);
  return svg;
}

function renderFacetedPanels(
  svg: SVGElement,
  layout: ChartLayout,
  panels: FacetPanelLayout[],
  defs: SVGElement,
  interactive = true,
  ctx: RenderContext = createRenderContext(),
  motion?: EntranceMotion,
): void {
  let markIndexOffset = 0;
  for (const panel of panels) {
    const g = createSVGElement('g', ctx.factory);
    g.setAttribute('class', 'oc-facet-panel');
    g.setAttribute('data-facet', panel.key);

    // Panel background for visual grouping (starts below the header)
    const bg = createSVGElement('rect', ctx.factory);
    setAttrs(bg, {
      x: panel.area.x,
      y: panel.area.y,
      width: panel.area.width,
      height: panel.area.height,
      rx: 3,
      fill: layout.theme.isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
    });
    g.appendChild(bg);

    // Panel header label
    const headerText = createSVGElement('text', ctx.factory);
    setAttrs(headerText, {
      x: panel.header.x,
      y: panel.header.y,
      'text-anchor': panel.header.textAnchor ?? 'middle',
      'font-family': layout.theme.fonts.family,
      'font-size': panel.header.fontSize,
      'font-weight': panel.header.fontWeight,
      fill: layout.theme.colors.text,
    });
    headerText.textContent = panel.header.text;
    g.appendChild(headerText);

    // Build a per-panel synthetic layout for the existing renderers
    const panelLayout: ChartLayout = {
      ...layout,
      area: panel.area,
      axes: panel.axes,
      marks: panel.marks,
      annotations: panel.annotations,
    };

    // Panel axes (ticks already suppressed for inner panels by the engine)
    const under = reserveRangeLayer(g, panelLayout, ctx);
    renderAxes(g, panelLayout, undefined, ctx);

    // Panel clip path
    const panelClipId = ctx.ids.next('oc-facet-clip');
    const clipPath = createSVGElement('clipPath', ctx.factory);
    clipPath.setAttribute('id', panelClipId);
    const clipRect = createSVGElement('rect', ctx.factory);
    setAttrs(clipRect, {
      x: panel.area.x,
      y: panel.area.y,
      width: panel.area.width,
      height: panel.area.height,
    });
    clipPath.appendChild(clipRect);
    defs.appendChild(clipPath);

    // Panel marks (clipped)
    const clippedGroup = createSVGElement('g', ctx.factory);
    clippedGroup.setAttribute('clip-path', `url(#${panelClipId})`);
    // Figure-level tooltip descriptors and navigation index the pooled marks.
    const panelLabelsOverlay = renderMarks(
      clippedGroup,
      panelLayout,
      { markIndexOffset, motion },
      ctx,
    );
    if (ctx.marks.animation?.enter) wrapStackReveals(clippedGroup, panelLayout, ctx);
    markIndexOffset += panel.marks.length;
    g.appendChild(clippedGroup);

    // Panel annotations, under the label overlay (same order as the single path)
    renderAnnotations(g, panelLayout, interactive, ctx, under);

    if (panelLabelsOverlay) {
      g.appendChild(panelLabelsOverlay);
    }

    svg.appendChild(g);
  }
}

/**
 * A stack is one quantitative object: reveal its shared extent as one clip,
 * never chain independently eased segments that can appear to separate.
 * Wraps each stack's segments (found inside `g.oc-marks`) in one
 * `.oc-stack-reveal` group carrying the stack's stagger index. When the
 * baseline isn't the stack's bottom (left) edge, `--oc-stack-from` is the
 * starting inset that collapses the clip onto it, so a stack that crosses
 * zero grows both ways from zero together (a segment straddling zero grows
 * both ways, which separate per-side groups could not do).
 */
function wrapStackReveals(container: SVGElement, layout: ChartLayout, ctx: RenderContext): void {
  const marksGroup = container.querySelector<SVGElement>(':scope > .oc-marks');
  if (!marksGroup) return;
  const byKey = new Map<string, Element>();
  for (const child of marksGroup.children) {
    const key = child.getAttribute('data-key');
    if (key) byKey.set(key, child);
  }

  const stacks = stackExtents(layout.marks);
  const wrappers = new Map<string, SVGElement>();
  for (const mark of layout.marks) {
    if (mark.type !== 'rect' || !mark.key) continue;
    const stack = stacks.get(mark);
    const element = stack && byKey.get(mark.key);
    if (!stack || !element) continue;
    let wrapper = wrappers.get(stack.key);
    if (!wrapper) {
      wrapper = createSVGElement('g', ctx.factory);
      setAttrs(wrapper, {
        class: 'oc-stack-reveal',
        'data-key': `stack:${stack.key}`,
        'data-orient': stack.horizontal ? 'horizontal' : 'vertical',
        'data-animation-index': stack.index,
      });
      const style = (wrapper as SVGElement & ElementCSSInlineStyle).style;
      style.setProperty('--oc-mark-index', String(stack.index));
      const from = revealFrom(stack.horizontal, stack.start, stack.end, stack.baseline);
      if (from) style.setProperty('--oc-stack-from', from);
      marksGroup.insertBefore(wrapper, element);
      wrappers.set(stack.key, wrapper);
    }
    wrapper.appendChild(element);
  }
}
