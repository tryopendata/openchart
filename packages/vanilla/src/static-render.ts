import type {
  BarListSpec,
  ChartSpec,
  CompileOptions,
  GeoMapSpec,
  LayerSpec,
  RaceSpec,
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
/**
 * Internal to the package: split rendering from serialization for parity and
 * interleaving tests. The public `./static` entry exposes only `renderStaticSVG`.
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
  const race = isRaceSpec(spec);
  const { measureText } = options;
  if (measureText) {
    // Match the numeric variant inherited from the rendered SVG root.
    const defaultNumeric = race ? 'normal' : 'tabular-nums';
    options = {
      ...options,
      measureText: (text, size, weight, family, numeric = defaultNumeric) =>
        measureText(text, size, weight, family, numeric),
    };
  }
  if (isTableSpec(spec)) return renderStaticTableParts(spec, options, factory);
  const ctx = staticRenderContext(spec, options, factory, precision);
  if (race) {
    const svg = renderRaceStaticParts(spec, options, ctx);
    return { svg, serialize: () => serialize(svg as unknown as StaticElement, { precision }) };
  }
  const compileOpts: CompileOptions = {
    width: options.width ?? 640,
    height: options.height ?? 420,
    theme: options.theme,
    darkMode: options.darkMode === 'force',
    renderer: options.renderer,
    watermark: options.watermark,
    measureText: options.measureText,
    onWarn: () => {},
    ...(options.t === undefined ? {} : { playbackT: options.t }),
  };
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
    svg = renderChartSVG(layout, factory.html('div'), {
      animate: false,
      crosshair: false,
      context: ctx,
    });
    theme = layout.theme;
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
