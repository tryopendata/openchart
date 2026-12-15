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
  compileBarList,
  compileChart,
  compileGeoMap,
  compileLayer,
  compileTileMap,
} from '@opendata-ai/openchart-engine';
import { renderBarListSVG } from './barlist-renderer';
import { applyMapCamera, cameraForTarget } from './map-camera';
import { renderMapSVG } from './map-renderer';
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
import { renderStaticTableParts } from './static-table';
import { renderChartSVG } from './svg-renderer';
import { buildThemeStyleBlock } from './theme-style-block';
import { renderTileMapSVG } from './tilemap-renderer';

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
  return (text, size, weight, family, numeric = defaultNumeric) =>
    measureText(text, size, weight, family, numeric);
}

/** Resolve the viewport, theme and text metrics shared by static charts and sequence stills. */
export function staticCompileOptions(options: StaticRenderOptions): CompileOptions {
  return {
    width: options.width ?? 640,
    height: options.height ?? 420,
    theme: options.theme,
    darkMode: options.darkMode === 'force',
    renderer: options.renderer,
    watermark: options.watermark,
    measureText: staticMeasureText(options.measureText),
    onWarn: () => {},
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
  const svg = renderChartSVG(layout, context.factory.html('div'), {
    animate: false,
    crosshair: false,
    context,
    plotClip,
  });
  finishStaticRoot(svg, layout.theme, options);
  inlineStaticStyles(svg, layout.theme);
  return {
    svg,
    serialize: () => serialize(svg as unknown as StaticElement, { precision: context.precision }),
  };
}

/**
 * Split rendering from serialization for parity and interleaving tests.
 * @throws Error for unsupported spec types, invalid static options or compilation failures.
 */
export function renderStaticParts(
  spec: StaticSpec,
  options: StaticRenderOptions = {},
  factory: ElementFactory = staticFactory,
) {
  const precision = readStaticPrecision(options);
  const type = (spec as { type?: string }).type;
  if (
    type &&
    !['chart', 'layer', 'barlist', 'tilemap', 'map', 'geomap', 'race', 'table'].includes(type)
  )
    throw new Error(
      `renderStaticSVG does not render "${type}"; supported: chart, layer, barlist, tilemap, geomap, race, table`,
    );
  if (isTableSpec(spec)) {
    const measureText = staticMeasureText(options.measureText);
    return renderStaticTableParts(spec, { ...options, measureText }, factory);
  }
  const ctx = staticRenderContext(spec, options, factory, precision);
  if (isRaceSpec(spec)) {
    const measureText = staticMeasureText(options.measureText, 'normal');
    const svg = renderRaceStaticParts(spec, { ...options, measureText }, ctx);
    return { svg, serialize: () => serialize(svg as unknown as StaticElement, { precision }) };
  }
  const compileOpts = staticCompileOptions(options);
  let svg: SVGElement;
  let theme: ResolvedTheme;
  const map = isGeoMapSpec(spec),
    tilemap = isTileMapSpec(spec);
  if (map) {
    const layout = compileGeoMap(spec, compileOpts);
    svg = renderMapSVG(layout, { animate: false, context: ctx });
    if (!layout.views) applyMapCamera(svg, cameraForTarget(layout, layout.focus?.target), layout);
    theme = layout.theme;
  } else if (tilemap) {
    const layout = compileTileMap(spec, compileOpts);
    svg = renderTileMapSVG(layout, { animate: false, context: ctx });
    theme = layout.theme;
  } else if (isBarListSpec(spec)) {
    const layout = compileBarList(
      { ...spec, height: options.height ?? spec.height ?? 'auto' },
      compileOpts,
    );
    svg = renderBarListSVG(layout, { animate: false, context: ctx });
    theme = layout.theme;
  } else {
    const layout = isLayerSpec(spec)
      ? compileLayer(spec, compileOpts)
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
  return { svg, serialize: () => serialize(svg as unknown as StaticElement, { precision }) };
}
