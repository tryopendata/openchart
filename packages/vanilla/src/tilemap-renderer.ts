import { isGraphicNavigable, wrapGraphic } from './a11y/graphic-root';
import { createRenderContext, type EntranceMotion, type RenderContext } from './render-context';
import { createSVGElement } from './renderers/svg-dom';
/**
 * TileMap SVG renderer: converts a TileMapLayout into SVG DOM elements.
 *
 * Creates an <svg> with tile rectangles, state code labels, value labels,
 * gradient legend, and chrome. All styling via inline SVG attributes from
 * layout data. Animation is pure CSS, driven by data attributes.
 */

import {
  type ResolvedAnimation,
  type TileMapLayout,
  type TileMapTileMark,
  tilemapTileDelays,
} from '@opendata-ai/openchart-core';
import type { PlaybackOverlayLayout } from '@opendata-ai/openchart-engine';
import { stampAnimationVars } from './animation-vars';
import { MAP_OVERLAY_CLASS, renderMapOverlays } from './playback/map-overlays';
import { renderAttributionBrand } from './renderers/brand';
import { renderChromeElement } from './renderers/chrome';
import { renderLegend } from './renderers/legend';
import { stampThemeProperties } from './theme-tokens';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function setAttrs(el: SVGElement, attrs: Record<string, string | number>): void {
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, String(value));
  }
}

// ---------------------------------------------------------------------------
// Chrome rendering (delegates to the shared helper for text wrapping)
// ---------------------------------------------------------------------------

function renderChrome(
  parent: SVGElement,
  layout: TileMapLayout,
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
// Tiles rendering
// ---------------------------------------------------------------------------

function renderTiles(
  parent: SVGElement,
  tiles: TileMapTileMark[],
  animation?: ResolvedAnimation,
  ctx: RenderContext = createRenderContext(),
): void {
  const g = createSVGElement('g', ctx.factory);
  g.setAttribute('class', 'oc-tilemap-tiles');
  if (tiles.length) g.setAttribute('role', 'list');

  // Per-tile delays with jitter for organic feel (see tilemapTileDelays).
  const tileDelays = animation?.enter
    ? tilemapTileDelays(tiles.map((tile, i) => tile.animationIndex ?? i))
    : [];

  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    const tileGroup = createSVGElement('g', ctx.factory);
    tileGroup.setAttribute('class', 'oc-tilemap-tile');
    tileGroup.setAttribute('data-state', tile.stateCode);
    tileGroup.setAttribute('role', 'listitem');
    if (tile.aria?.label) {
      tileGroup.setAttribute('aria-label', tile.aria.label);
    }

    if (animation?.enter) {
      const idx = tile.animationIndex ?? i;
      tileGroup.setAttribute('data-animation-index', String(idx));
      (tileGroup as SVGElement & ElementCSSInlineStyle).style.setProperty(
        '--oc-mark-index',
        String(idx),
      );
      (tileGroup as SVGElement & ElementCSSInlineStyle).style.setProperty(
        '--oc-tile-delay',
        `${tileDelays[i]}ms`,
      );
    }

    // Tile background rect
    const rect = createSVGElement('rect', ctx.factory);
    setAttrs(rect, {
      x: tile.x,
      y: tile.y,
      width: tile.size,
      height: tile.size,
      rx: tile.cornerRadius,
      fill: tile.fill,
      'fill-opacity': tile.fillOpacity ?? 1,
      stroke: tile.stroke,
      'stroke-width': tile.strokeWidth,
    });
    tileGroup.appendChild(rect);

    // State code label
    const codeLabel = createSVGElement('text', ctx.factory);
    setAttrs(codeLabel, {
      x: tile.label.x,
      y: tile.label.y,
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
      'font-family': tile.label.style.fontFamily,
      'font-size': tile.label.style.fontSize,
      'font-weight': tile.label.style.fontWeight,
      // A hair of tracking is what keeps a two-letter code legible at 8px now
      // that it is set at 600 instead of 700.
      'letter-spacing': '0.02em',
    });
    (codeLabel as SVGElement & ElementCSSInlineStyle).style.setProperty(
      'fill',
      tile.label.style.fill,
    );
    codeLabel.textContent = tile.label.text;
    tileGroup.appendChild(codeLabel);

    // Value label (if visible)
    if (tile.valueLabel.visible && tile.valueLabel.text) {
      const valueLabel = createSVGElement('text', ctx.factory);
      setAttrs(valueLabel, {
        x: tile.valueLabel.x,
        y: tile.valueLabel.y,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        'font-family': tile.valueLabel.style.fontFamily,
        'font-size': tile.valueLabel.style.fontSize,
        'font-weight': tile.valueLabel.style.fontWeight,
      });
      (valueLabel as SVGElement & ElementCSSInlineStyle).style.setProperty(
        'fill',
        tile.valueLabel.style.fill,
      );
      valueLabel.textContent = tile.valueLabel.text;
      tileGroup.appendChild(valueLabel);
    }

    g.appendChild(tileGroup);
  }

  parent.appendChild(g);
}

// ---------------------------------------------------------------------------
// Gradient legend rendering
// ---------------------------------------------------------------------------

function renderGradientLegend(
  parent: SVGElement,
  layout: TileMapLayout,
  ctx: RenderContext = createRenderContext(),
): void {
  if (!layout.gradientLegend) return;

  const { gradientLegend } = layout;
  const g = createSVGElement('g', ctx.factory);
  g.setAttribute('class', 'oc-tilemap-legend');

  // Build linear gradient in defs
  const defs = parent.querySelector('defs') || createSVGElement('defs', ctx.factory);
  const exists = parent.querySelector('defs');
  if (!exists) {
    parent.insertBefore(defs, parent.firstChild);
  }

  const gradientId = ctx.ids.next('oc-tilemap-legend-gradient');
  const grad = createSVGElement('linearGradient', ctx.factory);
  grad.id = gradientId;
  grad.setAttribute('x1', '0%');
  grad.setAttribute('y1', '0%');
  grad.setAttribute('x2', '100%');
  grad.setAttribute('y2', '0%');

  for (const stop of gradientLegend.colorStops) {
    const s = createSVGElement('stop', ctx.factory);
    const attrs: Record<string, string | number> = {
      offset: `${stop.offset * 100}%`,
      'stop-color': stop.color,
    };
    if (stop.opacity !== undefined) {
      attrs['stop-opacity'] = stop.opacity;
    }
    setAttrs(s, attrs);
    grad.appendChild(s);
  }

  (defs as SVGElement).appendChild(grad);

  // Gradient bar: square-cornered, so it reads as a color scale rather than a
  // pill-shaped UI control.
  const barHeight = gradientLegend.bounds.height;
  const bar = createSVGElement('rect', ctx.factory);
  setAttrs(bar, {
    x: gradientLegend.bounds.x,
    y: gradientLegend.bounds.y,
    width: gradientLegend.bounds.width,
    height: barHeight,
    fill: `url(#${gradientId})`,
    'shape-rendering': 'crispEdges',
  });
  g.appendChild(bar);

  // Min label
  const minText = createSVGElement('text', ctx.factory);
  setAttrs(minText, {
    x: gradientLegend.bounds.x,
    y: gradientLegend.bounds.y + gradientLegend.bounds.height + 14,
    'text-anchor': 'start',
    'font-family': gradientLegend.labelStyle.fontFamily,
    'font-size': gradientLegend.labelStyle.fontSize,
    'font-weight': gradientLegend.labelStyle.fontWeight,
  });
  (minText as SVGElement & ElementCSSInlineStyle).style.setProperty(
    'fill',
    gradientLegend.labelStyle.fill,
  );
  minText.textContent = gradientLegend.minLabel;
  g.appendChild(minText);

  // Max label
  const maxText = createSVGElement('text', ctx.factory);
  setAttrs(maxText, {
    x: gradientLegend.bounds.x + gradientLegend.bounds.width,
    y: gradientLegend.bounds.y + gradientLegend.bounds.height + 14,
    'text-anchor': 'end',
    'font-family': gradientLegend.labelStyle.fontFamily,
    'font-size': gradientLegend.labelStyle.fontSize,
    'font-weight': gradientLegend.labelStyle.fontWeight,
  });
  (maxText as SVGElement & ElementCSSInlineStyle).style.setProperty(
    'fill',
    gradientLegend.labelStyle.fill,
  );
  maxText.textContent = gradientLegend.maxLabel;
  g.appendChild(maxText);

  // Detached "no data" swatch, keyed beside the ramp rather than at its low end.
  if (gradientLegend.noData) {
    const nd = gradientLegend.noData;
    const swatch = createSVGElement('rect', ctx.factory);
    swatch.setAttribute('class', 'oc-legend-nodata');
    setAttrs(swatch, {
      x: nd.x,
      y: nd.y,
      width: nd.size,
      height: nd.size,
      fill: nd.fill,
      'shape-rendering': 'crispEdges',
    });
    g.appendChild(swatch);

    const ndLabel = createSVGElement('text', ctx.factory);
    setAttrs(ndLabel, {
      x: nd.labelX,
      y: nd.labelY,
      'text-anchor': 'start',
      'font-family': gradientLegend.labelStyle.fontFamily,
      'font-size': gradientLegend.labelStyle.fontSize,
      'font-weight': gradientLegend.labelStyle.fontWeight,
    });
    (ndLabel as SVGElement & ElementCSSInlineStyle).style.setProperty(
      'fill',
      gradientLegend.labelStyle.fill,
    );
    ndLabel.textContent = nd.label;
    g.appendChild(ndLabel);
  }

  parent.appendChild(g);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Render a TileMapLayout to an SVG element.
 */
export function renderTileMapSVG(
  layout: TileMapLayout,
  opts?: { animate?: boolean; context?: RenderContext },
): SVGSVGElement {
  return drawTileMapSVG(layout, {
    context: opts?.context,
    motion: opts?.animate ? { stampAnimationVars } : undefined,
  });
}

/**
 * Draw a tile map, playing the entrance only when the caller supplies `motion`.
 * Static renders call this directly, so they never reach the entrance timing.
 */
export function drawTileMapSVG(
  layout: TileMapLayout,
  opts?: { motion?: Pick<EntranceMotion, 'stampAnimationVars'>; context?: RenderContext },
): SVGSVGElement {
  const ctx = opts?.context ?? createRenderContext();
  ctx.bodyFamily = layout.theme.fonts.family;
  const { width, height, tiles, a11y, animation } = layout;
  const motion = opts?.motion;
  const animate = !!motion && !!animation?.enter;

  const svg = createSVGElement('svg', ctx.factory) as SVGSVGElement;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

  const classes = animate ? 'oc-tilemap oc-animate' : 'oc-tilemap';
  svg.setAttribute('class', classes);
  stampThemeProperties(svg, layout.theme, ctx.interactive ? undefined : 'static');

  if (motion && animation?.enter) {
    // Target ~1s total: stagger window ~800ms + per-tile pop ~200ms
    const stagger = Math.max(5, Math.round(800 / Math.max(tiles.length, 1)));
    motion.stampAnimationVars(svg, {
      duration: animation.enter.duration,
      spring: animation.enter.spring,
      stagger,
      annotationDelay: animation.annotationDelay,
      ease: animation.enter.ease,
    });
  }

  // Empty defs element (will be filled by gradient legend)
  const defs = createSVGElement('defs', ctx.factory);
  svg.appendChild(defs);

  // Render chrome
  renderChrome(svg, layout, ctx);

  // Render tiles
  renderTiles(svg, tiles, animate ? animation : undefined, ctx);
  renderMapOverlays(svg, layout as TileMapLayout & PlaybackOverlayLayout, ctx);

  // Render legend (gradient for quantitative, categorical for nominal)
  if (layout.categoricalLegend) {
    renderLegend(svg, layout.categoricalLegend, undefined, ctx);
  } else {
    renderGradientLegend(svg, layout, ctx);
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

  const navigable = isGraphicNavigable(ctx, a11y.hidden) && tiles.length > 0;
  if (navigable) {
    // An authored period position can cross the tiles, so leave it above them.
    const period = svg.querySelector<SVGElement>(`.${MAP_OVERLAY_CLASS}`);
    if (period) setAttrs(period, { role: 'img', 'aria-label': 'Playback period' });
  }
  wrapGraphic(svg, ctx, {
    label: a11y.altText,
    hidden: a11y.hidden,
    keepOutside: navigable ? { after: `.oc-tilemap-tiles, .${MAP_OVERLAY_CLASS}` } : undefined,
  });
  return svg;
}
