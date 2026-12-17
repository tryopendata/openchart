/** Dispatch standalone SVG renders and serialize settled chart layouts. */
import type {
  BarListSpec,
  ChartLayout,
  ChartSpec,
  CompileOptions,
  GeoMapSpec,
  LayerSpec,
  RaceSpec,
  Rect,
  ResolvedTheme,
  TableSpec,
  TileMapSpec,
} from '@opendata-ai/openchart-core';
import {
  isBarListSpec,
  isGeoMapSpec,
  isLayerSpec,
  isRaceSpec,
  isTableSpec,
  isTileMapSpec,
} from '@opendata-ai/openchart-core';
import {
  compileChart,
  compileGeoMap,
  compileLayer,
  compileTileMap,
} from '@opendata-ai/openchart-engine';
import { compileSizedBarList } from '@opendata-ai/openchart-engine/internal';
import { drawBarListSVG } from './barlist-renderer';
import { applyMapCamera, cameraForTarget } from './map-camera';
import { drawMapGraphic } from './map-renderer';
import { renderRaceStaticParts } from './race/static-svg';
import type { RenderContext } from './render-context';
import type { ElementFactory } from './renderers/svg-dom';
import {
  finishStaticRoot,
  inlineStaticStyles,
  readStaticPrecision,
  type StaticRenderOptions,
  staticRenderContext,
} from './static-common';
import { type StaticElement, serialize, staticFactory } from './static-dom';
import { assertStaticPaintResolved, resolveStaticPaint } from './static-paint';
import { renderStaticTableParts } from './static-table';
import { drawChartSVG } from './svg-renderer';
import { buildThemeStyleBlock } from './theme-style-block';
import { drawTileMapSVG } from './tilemap-renderer';

export type { StaticRenderOptions } from './static-common';
/** Every spec `renderStaticSVG` draws. */
export type StaticSpec =
  | ChartSpec
  | LayerSpec
  | TileMapSpec
  | GeoMapSpec
  | BarListSpec
  | RaceSpec
  | TableSpec;

function staticMeasureText(
  measureText: StaticRenderOptions['measureText'],
  defaultNumeric: 'tabular-nums' | 'normal' = 'tabular-nums',
): StaticRenderOptions['measureText'] {
  // Match the numeric variant inherited from the rendered SVG root.
  if (!measureText) return undefined;
  return (text, size, weight, family, numeric = defaultNumeric, tracking) =>
    tracking === undefined
      ? measureText(text, size, weight, family, numeric)
      : measureText(text, size, weight, family, numeric, tracking);
}

/** Resolve the viewport, theme and text metrics shared by static charts and sequence stills. */
export function staticCompileOptions(options: StaticRenderOptions): CompileOptions {
  return {
    width: options.width ?? 640,
    height: options.height ?? 420,
    theme: options.theme,
    hostTheme: options.hostTheme,
    onDiagnostic: options.onDiagnostic,
    darkMode: options.darkMode === 'force',
    renderer: options.renderer,
    watermark: options.watermark,
    measureText: staticMeasureText(options.measureText),
    onWarn: options.onWarn ?? (() => {}),
    ...(options.t === undefined ? {} : { playbackT: options.t }),
  };
}

/**
 * Render a compiled chart in the caller's isolated SVG tree and ID scope.
 * @throws Error if a renderer cannot paint the layout in the supplied context.
 */
export function renderStaticChartParts(
  layout: ChartLayout,
  options: StaticRenderOptions,
  context: RenderContext,
  plotClip?: Rect,
) {
  const svg = drawChartSVG(layout, context.factory.html('div'), {
    crosshair: false,
    context,
    plotClip,
  });
  finishStaticRoot(svg, layout.theme, options);
  inlineStaticStyles(svg, layout.theme);
  return {
    svg,
    theme: layout.theme,
    serialize: () => serialize(svg as unknown as StaticElement, { precision: context.precision }),
  };
}

/**
 * Split rendering from serialization for parity and interleaving tests.
 * Paint expressions resolve against the render's theme first. A paint only a
 * page could resolve fails after compilation, so authored spec errors surface
 * before it.
 * @throws Error for unsupported spec types, invalid static options, compilation failures, or unresolved paint.
 */
export function renderStaticParts(
  spec: StaticSpec,
  options: StaticRenderOptions = {},
  factory: ElementFactory = staticFactory,
) {
  const paint = resolveStaticPaint(spec, options);
  // IDs hash the authored inputs, so resolving paint never renames them.
  const parts = drawStaticParts(paint.spec, paint.options, factory, { spec, options });
  assertStaticPaintResolved(paint.unresolved);
  return parts;
}

function drawStaticParts(
  spec: StaticSpec,
  options: StaticRenderOptions,
  factory: ElementFactory,
  authored: { spec: StaticSpec; options: StaticRenderOptions },
) {
  const precision = readStaticPrecision(options);
  // Non-object inputs still reach compileChart for the normal root diagnostic.
  const candidate = spec && typeof spec === 'object' ? spec : {};
  const type = (candidate as { type?: unknown }).type;
  if (type === 'graph' || type === 'sankey')
    throw new Error(
      `renderStaticSVG does not render "${type}"; supported: chart, layer, barlist, tilemap, geomap, race, table`,
    );
  if (isTableSpec(candidate)) {
    const measureText = staticMeasureText(options.measureText);
    return renderStaticTableParts(candidate, { ...options, measureText }, factory);
  }
  const ctx = staticRenderContext(authored.spec, authored.options, factory, precision);
  if (isRaceSpec(candidate)) {
    const measureText = staticMeasureText(options.measureText, 'normal');
    const { svg, theme } = renderRaceStaticParts(candidate, { ...options, measureText }, ctx);
    return {
      svg,
      theme,
      serialize: () => serialize(svg as unknown as StaticElement, { precision }),
    };
  }
  const compileOpts = staticCompileOptions(options);
  let svg: SVGElement;
  let theme: ResolvedTheme;
  const map = isGeoMapSpec(candidate),
    tilemap = isTileMapSpec(candidate);
  if (map) {
    const layout = compileGeoMap(candidate, compileOpts);
    svg = drawMapGraphic(layout, { context: ctx }).svg;
    if (!layout.views) applyMapCamera(svg, cameraForTarget(layout, layout.focus?.target), layout);
    theme = layout.theme;
  } else if (tilemap) {
    const layout = compileTileMap(candidate, compileOpts);
    svg = drawTileMapSVG(layout, { context: ctx });
    theme = layout.theme;
  } else if (isBarListSpec(candidate)) {
    const layout = compileSizedBarList(
      candidate,
      compileOpts,
      options.height ?? candidate.height ?? 'auto',
    );
    svg = drawBarListSVG(layout, { context: ctx });
    theme = layout.theme;
  } else {
    const layout = isLayerSpec(candidate)
      ? compileLayer(candidate, compileOpts)
      : compileChart(spec, compileOpts);
    return renderStaticChartParts(layout, options, ctx);
  }
  finishStaticRoot(svg, theme, options);
  if (map || tilemap) {
    let defs = Array.from(svg.children).find((child) => child.tagName === 'defs') as
      | SVGElement
      | undefined;
    if (!defs) {
      defs = factory.svg('defs');
      svg.insertBefore(defs, svg.firstChild);
    }
    const style = factory.svg('style');
    style.textContent = buildThemeStyleBlock(
      theme,
      options.idPrefix ? `${options.idPrefix}-oc-root` : undefined,
    );
    defs.insertBefore(style, defs.firstChild);
  } else inlineStaticStyles(svg, theme);
  return { svg, theme, serialize: () => serialize(svg as unknown as StaticElement, { precision }) };
}
