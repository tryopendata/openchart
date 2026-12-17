/**
 * Map SVG renderer: converts a GeoMapLayout into SVG DOM elements.
 *
 * Creates an <svg> with geo feature paths, border overlays, gradient or
 * categorical legend, and chrome. All styling via inline SVG attributes from
 * layout data. Animation is pure CSS, driven by data attributes.
 */

import {
  clampStaggerDelay,
  contrastRatio,
  type GeoMapFeatureMark,
  type GeoMapFocusLayout,
  type GeoMapLayout,
  type GeoMapPointMark,
  mapSweepTiming,
  type ResolvedAnimation,
  shuffledSweepDelays,
} from '@opendata-ai/openchart-core';
import { hasExplicitColor } from '@opendata-ai/openchart-core/internal';
import { type PlaybackOverlayLayout, pointShapePath } from '@opendata-ai/openchart-engine';
import { isGraphicNavigable, wrapGraphic } from './a11y/graphic-root';
import { stampAnimationVars } from './animation-vars';
import { cameraForTarget, FOCUS_DIM_OPACITY } from './map-camera';
import { renderStaticGeoColorKeys } from './map-color-key';
import {
  describeGeoLabelInventory,
  renderGeoLabelOverlay,
  resolveMapLabelOverlay,
} from './map-labels';
import { renderLineMarks } from './map-lines';
import { renderGeoMapViews } from './map-view-renderer';
import { buildPatternDefs, resolvePatternFill } from './pattern-utils';
import { NO_DATA_FILL_ATTRIBUTE } from './playback/map-frames';
import { renderMapOverlays } from './playback/map-overlays';
import { createRenderContext, type EntranceMotion, type RenderContext } from './render-context';
import { renderAttributionBrand } from './renderers/brand';
import { renderChromeElement } from './renderers/chrome';
import { renderLegend, renderMapPointLegend } from './renderers/legend';
import { renderLineSizeLegend } from './renderers/line-size-legend';
import { createSVGElement } from './renderers/svg-dom';
import { resolvedSurface, stampThemeProperties } from './theme-tokens';

// Above this count, skip per-feature CSS fill animations (not GPU-compositable)
// and fade the entire features group with a single opacity animation instead.
const BULK_ANIMATION_THRESHOLD = 200;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Opacity of the legend backdrops that float over map geography. */
const LEGEND_BACKDROP_ALPHA = 0.5;
/**
 * Opacity of a size key's backdrop when no corner was clear and the key sits
 * over regions or symbols (#202): dense enough that the marks don't bleed into
 * the key's circles, light enough that the map still reads as continuing under it.
 */
const COVERING_BACKDROP_ALPHA = 0.8;

/**
 * The theme's own surface, at legend-backdrop alpha.
 *
 * The overlay legends sit on top of geography, so they need a scrim rather than
 * a solid fill. Hardcoding zinc-950/white here pinned both backdrops to the
 * default theme; a warm or branded surface got a grey card over it.
 */
function legendBackdrop(theme: GeoMapLayout['theme'], alpha = LEGEND_BACKDROP_ALPHA): string {
  const surface = resolvedSurface(theme).trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(surface);
  if (hex) {
    const h = hex[1];
    const full = h.length === 3 ? h.replace(/./g, (c) => c + c) : h;
    const r = Number.parseInt(full.slice(0, 2), 16);
    const g = Number.parseInt(full.slice(2, 4), 16);
    const b = Number.parseInt(full.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(surface);
  if (rgb) {
    return `rgba(${rgb[1]},${rgb[2]},${rgb[3]},${alpha})`;
  }
  // Named colors and anything else: no way to add alpha, so paint it opaque.
  return surface;
}

function setAttrs(el: SVGElement, attrs: Record<string, string | number>): void {
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, String(value));
  }
}

function appendSizeLegendBackdrop(
  svg: SVGElement,
  layout: GeoMapLayout,
  bounds: GeoMapLayout['area'],
  overMarks: boolean | undefined,
  ctx: RenderContext,
): void {
  if (
    bounds.x < layout.area.x + layout.area.width &&
    bounds.y < layout.area.y + layout.area.height
  ) {
    const pad = 10;
    const bg = createSVGElement('rect', ctx.factory);
    setAttrs(bg, {
      x: bounds.x - pad,
      y: bounds.y - pad,
      width: bounds.width + pad * 2,
      height: bounds.height + pad * 2,
      rx: 6,
      fill: legendBackdrop(
        layout.theme,
        overMarks ? COVERING_BACKDROP_ALPHA : LEGEND_BACKDROP_ALPHA,
      ),
    });
    svg.appendChild(bg);
  }
}

// ---------------------------------------------------------------------------
// Chrome rendering (delegates to the shared helper for text wrapping)
// ---------------------------------------------------------------------------

function renderChrome(
  parent: SVGElement,
  layout: GeoMapLayout,
  ctx: RenderContext = createRenderContext(),
): void {
  const g = createSVGElement('g', ctx.factory);
  g.setAttribute('class', 'oc-chrome');

  const { chrome, measureText } = layout;
  const bottomOffset = chrome.bottomAnchorY ?? layout.area.y + layout.area.height;

  if (chrome.title) {
    renderChromeElement(g, chrome.title, 'oc-title', 'title', measureText, undefined, ctx);
  }
  if (chrome.subtitle) {
    renderChromeElement(g, chrome.subtitle, 'oc-subtitle', 'subtitle', measureText, undefined, ctx);
  }
  if (chrome.source) {
    renderChromeElement(
      g,
      { ...chrome.source, y: bottomOffset + chrome.source.y },
      'oc-source',
      'source',
      measureText,
      undefined,
      ctx,
    );
  }
  if (chrome.byline) {
    renderChromeElement(
      g,
      { ...chrome.byline, y: bottomOffset + chrome.byline.y },
      'oc-byline',
      'byline',
      measureText,
      undefined,
      ctx,
    );
  }
  if (chrome.footer) {
    renderChromeElement(
      g,
      { ...chrome.footer, y: bottomOffset + chrome.footer.y },
      'oc-footer',
      'footer',
      measureText,
      undefined,
      ctx,
    );
  }

  parent.appendChild(g);
}

// ---------------------------------------------------------------------------
// Watermark rendering
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Border rendering
// ---------------------------------------------------------------------------

// A shared mesh needs one weight per view. Use the typical short side in
// projected pixels so neither a lone island nor a wide, short frame decides it.
function boundaryScale(features: GeoMapFeatureMark[]): number {
  const spans = features
    .map(({ bounds }) => Math.min(bounds.width, bounds.height))
    .sort((a, b) => a - b);
  const span = spans[Math.floor(spans.length / 2)];
  // Keep a hairline on the smallest maps and the full 2.1px cased outline
  // once it covers only about a tenth of a typical region.
  return Math.max(0.2, Math.min(1, span / 20));
}

function drawBoundary(
  group: SVGElement,
  role: 'interior' | 'outline',
  geometry: string,
  stroke: string,
  width: number,
  casing: { color: string; extraWidth: number } | undefined,
  ctx: RenderContext,
): void {
  const path = createSVGElement('path', ctx.factory);
  const className = `oc-map-border-${role}`;
  setAttrs(path, {
    d: geometry,
    fill: 'none',
    'stroke-linejoin': 'round',
    'pointer-events': 'none',
  });
  if (!casing) {
    setAttrs(path, { class: className, stroke, 'stroke-width': width });
    group.appendChild(path);
    return;
  }
  // Share a single mesh between the two inks, including the camera's vector effect.
  const band = createSVGElement('g', ctx.factory);
  band.setAttribute('class', className);
  const id = ctx.ids.next(className);
  path.setAttribute('id', id);
  const defs = createSVGElement('defs', ctx.factory);
  defs.appendChild(path);
  band.appendChild(defs);
  for (const [color, size] of [
    [casing.color, width + casing.extraWidth],
    [stroke, width],
  ] as const) {
    const line = createSVGElement('use', ctx.factory);
    setAttrs(line, {
      href: `#${id}`,
      stroke: color,
      'stroke-width': size,
      'pointer-events': 'none',
    });
    band.appendChild(line);
  }
  group.appendChild(band);
}

function renderBorders(parent: SVGElement, layout: GeoMapLayout, ctx: RenderContext): void {
  const group = createSVGElement('g', ctx.factory);
  group.setAttribute('class', 'oc-map-borders');
  const { theme, features, borders } = layout;
  const basemap = features.every((feature) => feature.data == null && !feature.noData);
  const scale = basemap ? 1 : boundaryScale(features);
  const ink = theme.colors.neutral.secondary;
  // At hairline sizes the two inks blend together and obscure the fill.
  // Grow the casing from zero to one pixel over the upper half of the scale.
  const casing =
    scale > 0.5 && features.some((feature) => contrastRatio(ink, feature.fill) < 3)
      ? { color: resolvedSurface(theme), extraWidth: 2 * scale - 1 }
      : undefined;
  if (borders.interiorPath) {
    const preserve = basemap || hasExplicitColor(theme, 'mapInteriorBorder');
    drawBoundary(
      group,
      'interior',
      borders.interiorPath,
      borders.interiorStroke,
      preserve ? borders.interiorWidth : borders.interiorWidth * scale,
      preserve ? undefined : casing,
      ctx,
    );
  }
  if (borders.outlinePath) {
    const preserve = basemap || hasExplicitColor(theme, 'mapOutlineBorder');
    drawBoundary(
      group,
      'outline',
      borders.outlinePath,
      borders.outlineStroke,
      preserve ? borders.outlineWidth : borders.outlineWidth * scale,
      preserve ? undefined : casing,
      ctx,
    );
  }
  parent.appendChild(group);
}

// ---------------------------------------------------------------------------
// Feature rendering
// ---------------------------------------------------------------------------

/**
 * One features group's share of the map's single entrance sweep. A map drawn
 * in views (root plus insets) sweeps once across every view, so each group
 * gets the shared bulk decision, its slice of the shared delays and the index
 * its first feature takes in the sweep.
 */
interface FeatureEntrance {
  animation: ResolvedAnimation;
  /** Fade the whole group as one instead of animating each feature's fill. */
  bulk: boolean;
  /** Shuffled sweep delays for this group's features, in order; empty for no stagger. */
  delays: readonly number[];
  /** Added to each feature's index: the engine numbers every view from 0. */
  indexOffset: number;
}

/** The entrance plan shared by every features and points group in one svg. */
interface MapEntrancePlan {
  animation: ResolvedAnimation;
  bulk: boolean;
  delays: readonly number[];
}

/** Ids a declarative focus keeps at full opacity, or undefined when nothing is focused. */
function focusIdSet(focus: GeoMapFocusLayout | null | undefined): Set<string> | undefined {
  return focus && focus.ids.length > 0 ? new Set(focus.ids.map(String)) : undefined;
}

/**
 * The entrance share of a features group: `count` features starting at
 * `position` in the shared delays, with indexes shifted by `indexOffset`.
 */
function featureEntrance(
  plan: MapEntrancePlan | undefined,
  position: number,
  count: number,
  indexOffset: number,
): FeatureEntrance | undefined {
  if (!plan) return undefined;
  return {
    animation: plan.animation,
    bulk: plan.bulk,
    delays: plan.delays.slice(position, position + count),
    indexOffset,
  };
}

function renderFeatures(
  parent: SVGElement,
  features: GeoMapFeatureMark[],
  entrance: FeatureEntrance | undefined,
  focusIds?: Set<string>,
  patternMap?: Map<string, string>,
  ctx: RenderContext = createRenderContext(),
): void {
  const g = createSVGElement('g', ctx.factory);
  g.setAttribute('class', 'oc-map-features');
  if (features.length) g.setAttribute('role', 'list');

  if (entrance?.bulk) {
    g.setAttribute('data-bulk-animate', '');
  }

  for (let i = 0; i < features.length; i++) {
    const feature = features[i];
    const path = createSVGElement('path', ctx.factory);
    path.setAttribute('class', 'oc-map-feature');
    path.setAttribute('role', 'listitem');
    // No-data features carry a hatch pattern so they never read as a class of
    // the ramp (redBlue's middle class is near the neutral gray).
    const fill =
      feature.pattern && patternMap
        ? resolvePatternFill(feature.pattern, patternMap)
        : feature.fill;
    setAttrs(path, {
      d: feature.path,
      fill,
      stroke: feature.stroke,
      'stroke-width': feature.strokeWidth,
    });
    path.setAttribute('data-feature-id', String(feature.id));
    if (feature.noData) {
      path.setAttribute('data-nodata', 'true');
    }
    path.setAttribute('data-key', String(feature.id));
    // The class this feature's value fell in. Hovering a legend swatch dims
    // every feature whose index does not match (CSS in interaction.css).
    if (feature.binIndex !== undefined) {
      path.setAttribute('data-bin-index', String(feature.binIndex));
    }
    if (feature.name) {
      path.setAttribute('data-feature-name', feature.name);
    }
    if (feature.aria?.label) {
      path.setAttribute('aria-label', feature.aria.label);
    }

    // Under a focus, features outside the set rest at the dim opacity. Set it
    // as the resting inline opacity (correct in every render path) and as the
    // entrance animation's target so they fade straight to dim instead of
    // hitting full opacity and snapping down when the dim lands post-animation.
    const dimmed = focusIds ? !focusIds.has(String(feature.id)) : false;
    const s = (path as SVGElement & ElementCSSInlineStyle).style;
    if (dimmed) {
      s.setProperty('opacity', String(FOCUS_DIM_OPACITY));
    }

    // Per-feature animation props only in non-bulk mode
    if (entrance && !entrance.bulk) {
      const idx = (feature.animationIndex ?? i) + entrance.indexOffset;
      path.setAttribute('data-animation-index', String(idx));
      s.setProperty('--oc-mark-index', String(idx));
      // Non-interpolable for hatched features; see oc-enter-map-fill in
      // packages/core/src/styles/keyframes.css.
      s.setProperty('--oc-feature-fill', fill);
      if (dimmed) {
        s.setProperty('--oc-feature-target-opacity', String(FOCUS_DIM_OPACITY));
      }
      if (entrance.delays.length > 0) {
        s.setProperty('--oc-map-delay', `${entrance.delays[i]}ms`);
      }
    }

    g.appendChild(path);
  }

  parent.appendChild(g);
}

// ---------------------------------------------------------------------------
// Point mark rendering
// ---------------------------------------------------------------------------

function renderPointMarks(
  parent: SVGElement,
  points: GeoMapPointMark[],
  animation?: ResolvedAnimation,
  indexOffset = 0,
  ctx: RenderContext = createRenderContext(),
): void {
  if (points.length === 0) return;

  const g = createSVGElement('g', ctx.factory);
  g.setAttribute('class', 'oc-map-points');
  g.setAttribute('role', 'list');

  for (const pt of points) {
    const shape = pt.shape ?? 'circle';
    const point = createSVGElement(shape === 'circle' ? 'circle' : 'path', ctx.factory);
    point.setAttribute('class', 'oc-map-point');
    point.setAttribute('role', 'listitem');
    const size = pt.height ?? pt.r;
    setAttrs(point, {
      ...(shape === 'circle'
        ? { cx: pt.cx, cy: pt.cy, r: pt.r }
        : {
            d: pt.path ?? pointShapePath(shape, size, pt.cx, pt.cy),
            'data-shape': shape,
            'data-base-size': size,
            'data-cx': pt.cx,
            'data-cy': pt.cy,
          }),
      fill: pt.fill,
      'fill-opacity': pt.fillOpacity,
      stroke: pt.stroke,
      'stroke-width': pt.strokeWidth,
    });
    point.setAttribute('data-point-key', pt.key);
    if (shape === 'circle') point.setAttribute('data-base-r', String(pt.r));
    point.setAttribute('data-base-stroke-width', String(pt.strokeWidth));
    if (pt.aria?.label) {
      point.setAttribute('aria-label', pt.aria.label);
    }
    if (animation?.enter) {
      const s = point.style;
      s.setProperty('--oc-mark-index', String(pt.animationIndex + indexOffset));
      s.setProperty('transform-origin', `${pt.cx}px ${pt.cy}px`);
    }
    g.appendChild(point);
  }

  parent.appendChild(g);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Render a GeoMapLayout to an SVG element.
 */
export function renderMapSVG(
  layout: GeoMapLayout,
  opts?: { animate?: boolean; context?: RenderContext },
): SVGSVGElement {
  return renderMapGraphic(layout, opts).svg;
}

export function renderMapGraphic(
  layout: GeoMapLayout,
  opts?: { animate?: boolean; context?: RenderContext },
): { svg: SVGSVGElement; graphic: SVGElement } {
  return drawMapGraphic(layout, {
    context: opts?.context,
    motion: opts?.animate ? { stampAnimationVars } : undefined,
  });
}

/**
 * Draw a geo map, playing the entrance only when the caller supplies `motion`.
 * Static renders call this directly, so they never reach the entrance timing.
 */
export function drawMapGraphic(
  layout: GeoMapLayout,
  opts?: { motion?: Pick<EntranceMotion, 'stampAnimationVars'>; context?: RenderContext },
): { svg: SVGSVGElement; graphic: SVGElement } {
  const ctx = opts?.context ?? createRenderContext();
  ctx.bodyFamily = layout.theme.fonts.family;
  const { width, height, features, a11y, animation } = layout;
  const motion = opts?.motion;
  const animate = !!motion && !!animation?.enter;
  const animateLines = !!animate;

  const svg = createSVGElement('svg', ctx.factory) as SVGSVGElement;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

  const classes = animate ? 'oc-map oc-animate' : 'oc-map';
  svg.setAttribute('class', classes);
  stampThemeProperties(svg, layout.theme, ctx.interactive ? undefined : 'static');

  // Export must carry the same authored surface as the embedded map.
  const background = createSVGElement('rect', ctx.factory);
  setAttrs(background, {
    width,
    height,
    fill: layout.theme.colors.background,
    'aria-hidden': 'true',
  });
  svg.appendChild(background);

  // One entrance sweep for the whole svg: a map drawn in views (root plus
  // insets) is still one map to a reader, so bulk, timing and delays come from
  // every view's features together.
  const sweptFeatures = layout.views ? layout.views.flatMap((view) => view.features) : features;
  const sweptPointCount = layout.views
    ? layout.views.reduce((count, view) => count + view.pointMarks.length, 0)
    : layout.pointMarks.length;
  let entrancePlan: MapEntrancePlan | undefined;
  if (motion && animation?.enter) {
    const bulk = sweptFeatures.length > BULK_ANIMATION_THRESHOLD;
    const sweep = mapSweepTiming(animation.enter.duration, sweptFeatures.length, bulk);
    motion.stampAnimationVars(svg, {
      duration: sweep.featureDurationMs,
      spring: animation.enter.spring,
      stagger: sweep.staggerMs,
      annotationDelay: animation.annotationDelay,
      ease: animation.enter.ease,
    });
    // Evenly spaced delays, shuffled for an organic pop-in (skipped in bulk
    // mode, where each group fades as one). Seeded by the feature count so a
    // map always pops in the same order.
    const delays =
      !bulk && sweep.budgetMs > 0 && sweptFeatures.length > 1
        ? shuffledSweepDelays(sweptFeatures.length, sweep.budgetMs, sweptFeatures.length)
        : [];
    entrancePlan = { animation, bulk, delays };
    if (animateLines) {
      const count = layout.views
        ? layout.views.reduce((total, view) => total + (view.lineMarks?.length ?? 0), 0)
        : (layout.lineMarks?.length ?? 0);
      if (count > 0) {
        const gap = clampStaggerDelay(animation.enter.staggerDelay, count);
        svg.style.setProperty('--oc-line-stagger', `${gap}ms`);
      }
    }
    // The shared per-point stagger (authored gap, total capped at 300ms) keeps
    // the spread bounded regardless of point count.
    if (sweptPointCount > 1) {
      const perPoint = clampStaggerDelay(animation.enter.staggerDelay, sweptPointCount);
      svg.style.setProperty('--oc-point-stagger', `${perPoint}ms`);
    }
  }
  const pointAnimation = entrancePlan?.animation;

  // Empty defs element (will be filled by gradient legend)
  const defs = createSVGElement('defs', ctx.factory);
  svg.appendChild(defs);

  // One <pattern> per unique hatch, shared by every no-data feature and the
  // legend's no-data swatch (the legend entry carries the same pattern object,
  // so buildPatternDefs dedups them onto a single def).
  const noDataSwatch = layout.continuousLegend?.noData ?? layout.categoricalLegend?.noData;
  const patternMap = buildPatternDefs(
    noDataSwatch ? [...sweptFeatures, noDataSwatch] : sweptFeatures,
    defs,
    ctx,
  );
  // A playback frame writer hatches features that lose their value mid-run with this fill.
  if (noDataSwatch?.pattern) {
    svg.setAttribute(NO_DATA_FILL_ATTRIBUTE, resolvePatternFill(noDataSwatch.pattern, patternMap));
  }

  if (layout.views) {
    renderGeoMapViews(
      svg,
      layout,
      patternMap,
      {
        features: (parent, marks, patterns, { position, indexOffset, focus }) =>
          renderFeatures(
            parent,
            marks,
            featureEntrance(entrancePlan, position, marks.length, indexOffset),
            focusIdSet(focus),
            patterns,
            ctx,
          ),
        borders: (parent, view) => renderBorders(parent, view, ctx),
        lines: (parent, marks, indexOffset) =>
          renderLineMarks(parent, marks, ctx, animateLines, indexOffset),
        points: (parent, marks, indexOffset) =>
          renderPointMarks(parent, marks, pointAnimation, indexOffset, ctx),
      },
      ctx,
    );
  } else {
    // Create map group offset to the drawing area
    const mapGroup = createSVGElement('g', ctx.factory);
    mapGroup.setAttribute('class', 'oc-map-group');
    mapGroup.setAttribute('transform', `translate(${layout.area.x},${layout.area.y})`);
    // Side gutters are outside the camera viewport, including authored focus/zoom.
    const hasSideGutter = [
      layout.continuousLegend,
      layout.categoricalLegend,
      layout.pointContinuousLegend,
      layout.pointCategoricalLegend,
      layout.pointSizeLegend,
      layout.lineContinuousLegend,
      layout.lineCategoricalLegend,
      layout.lineSizeLegend,
    ].some(
      (legend) =>
        legend?.position === 'right' ||
        (legend?.position === 'bottom-right' &&
          legend.bounds.x >= layout.area.x + layout.area.width),
    );
    if (hasSideGutter) {
      const clipId = ctx.ids.next('oc-map-viewport');
      const clip = createSVGElement('clipPath', ctx.factory);
      clip.setAttribute('id', clipId);
      const rect = createSVGElement('rect', ctx.factory);
      setAttrs(rect, { x: 0, y: 0, width: layout.area.width, height: layout.area.height });
      clip.appendChild(rect);
      defs.appendChild(clip);
      mapGroup.setAttribute('clip-path', `url(#${clipId})`);
    }

    // Camera group wraps features + borders only (chrome, legend, watermark stay outside)
    const cameraGroup = createSVGElement('g', ctx.factory);
    cameraGroup.setAttribute('class', 'oc-map-camera');
    cameraGroup.setAttribute('data-oc-map-camera', '');

    // Features outside the focus set rest dimmed; the renderer stamps that so it's
    // correct in every render path and the entrance fades straight to it. This
    // handles *declarative* focus (layout.focus from the spec) only. Imperative
    // focus set via zoomTo()/panTo() never re-renders, so it dims through
    // applyMapCamera + applyFocusDim on the live SVG instead.
    // Render features first (so borders overlay them)
    renderFeatures(
      cameraGroup,
      features,
      featureEntrance(entrancePlan, 0, features.length, 0),
      focusIdSet(layout.focus),
      patternMap,
      ctx,
    );

    // Render borders on top of features
    renderBorders(cameraGroup, layout, ctx);

    // Render flow lines inside camera group (above borders, below points).
    renderLineMarks(cameraGroup, layout.lineMarks ?? [], ctx, animateLines);

    // Render point marks inside camera group (above lines).
    renderPointMarks(cameraGroup, layout.pointMarks, pointAnimation, 0, ctx);

    mapGroup.appendChild(cameraGroup);
    svg.appendChild(mapGroup);
  }

  // The period label sits over the map, outside the camera, so zooming never moves it.
  renderMapOverlays(svg, layout as GeoMapLayout & PlaybackOverlayLayout, ctx);

  // Render chrome AFTER the map group so the title/subtitle paint on top of a
  // focus-zoomed map that overflows up into the chrome band. Earlier SVG
  // children paint underneath later ones, so chrome must come last of the two.
  renderChrome(svg, layout, ctx);

  // Render legend (continuous for quantitative, categorical for nominal)
  if (layout.continuousLegend) {
    // The swatch fill is a string in the layout, so resolve the hatch to its
    // url(#id) here — the map renderer owns the defs the pattern lives in.
    const contNoData = layout.continuousLegend.noData;
    renderLegend(
      svg,
      contNoData?.pattern
        ? {
            ...layout.continuousLegend,
            noData: { ...contNoData, fill: resolvePatternFill(contNoData.pattern, patternMap) },
          }
        : layout.continuousLegend,
      undefined,
      ctx,
    );
  } else if (layout.categoricalLegend) {
    const catNoData = layout.categoricalLegend.noData;
    renderLegend(
      svg,
      catNoData?.pattern
        ? {
            ...layout.categoricalLegend,
            noData: { ...catNoData, fill: resolvePatternFill(catNoData.pattern, patternMap) },
          }
        : layout.categoricalLegend,
      undefined,
      ctx,
    );
  }

  // Render point and line color legends with a semi-transparent background so
  // they read clearly over map geography (e.g. AK/HI insets in Albers USA).
  for (const overlayLegend of [
    layout.pointContinuousLegend,
    layout.pointCategoricalLegend,
    layout.lineContinuousLegend,
    layout.lineCategoricalLegend,
  ]) {
    if (!overlayLegend) continue;
    if (overlayLegend.position === 'top-left') {
      const bg = createSVGElement('rect', ctx.factory);
      setAttrs(bg, {
        x: overlayLegend.bounds.x - 10,
        y: overlayLegend.bounds.y - 8,
        width: overlayLegend.bounds.width + 20,
        height: overlayLegend.bounds.height + 16,
        rx: 4,
        fill: legendBackdrop(layout.theme),
      });
      svg.appendChild(bg);
    }
    renderMapPointLegend(svg, overlayLegend, ctx);
  }

  // Point size key: symbols bottom-right, on the same backdrop treatment
  // as the point color legend so it stays readable over geography.
  if (layout.pointSizeLegend) {
    appendSizeLegendBackdrop(
      svg,
      layout,
      layout.pointSizeLegend.bounds,
      layout.pointSizeLegend.overMarks,
      ctx,
    );
    renderMapPointLegend(svg, layout.pointSizeLegend, ctx);
  }

  // The tapered width key uses the same backdrop as the point size key.
  if (layout.lineSizeLegend) {
    appendSizeLegendBackdrop(
      svg,
      layout,
      layout.lineSizeLegend.bounds,
      layout.lineSizeLegend.overMarks,
      ctx,
    );
    renderLineSizeLegend(svg, layout.lineSizeLegend, resolvedSurface(layout.theme), ctx);
  }

  // Render watermark
  renderAttributionBrand(
    svg,
    layout.chrome,
    layout.chrome.bottomAnchorY ?? layout.area.y + layout.area.height,
    layout.measureText,
    undefined,
    ctx,
  );

  const overlay =
    layout.labels && !layout.views
      ? resolveMapLabelOverlay(layout, cameraForTarget(layout, layout.focus?.target))
      : undefined;
  if (overlay) renderGeoLabelOverlay(svg, layout, overlay, ctx);
  renderStaticGeoColorKeys(svg, layout, ctx);
  const hasNavigableMarks = layout.views
    ? layout.views.some(
        (view) =>
          view.features.length > 0 ||
          view.pointMarks.length > 0 ||
          (view.lineMarks?.length ?? 0) > 0,
      )
    : features.length > 0 || layout.pointMarks.length > 0 || (layout.lineMarks?.length ?? 0) > 0;
  const navigable = isGraphicNavigable(ctx, a11y.hidden) && hasNavigableMarks;
  // Keep the chrome above the camera, including during zoom.
  const graphic = wrapGraphic(svg, ctx, {
    label: a11y.altText,
    hidden: a11y.hidden,
    backdrop: background,
    keepOutside: navigable ? { before: '.oc-map-group, [data-geo-view-id]' } : undefined,
  });
  if (overlay) describeGeoLabelInventory(graphic, overlay, ctx);
  return { svg, graphic };
}
