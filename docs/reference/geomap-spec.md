---
title: "GeoMapSpec"
description: "GeoMapSpec fields for choropleths, symbol maps and flow maps, including geography, encoding and zoom."
section: spec
order: 15
---

# GeoMapSpec

A `GeoMapSpec` (`type: 'map'`) draws TopoJSON or GeoJSON boundaries and fills each feature from a joined data row (a choropleth). A points layer sizes or colors symbols at coordinates or regions. A lines layer draws tapered flows between places.

See the [choropleth](https://openchart.steamfield.io/docs/maps/choropleth/), [symbol map](https://openchart.steamfield.io/docs/maps/symbol-map/), [flow map](https://openchart.steamfield.io/docs/maps/flow-map/) and [geographic labels](https://openchart.steamfield.io/docs/maps/geographic-labels/) examples.

## GeoMapSpec

Input for choropleths, symbol maps and flow maps. Defined in `core/src/types/spec.ts`.

Use `<GeoMap>` in React, Vue or Svelte, or call `createGeoMap` in vanilla JS. Both render maps as SVG.

| Field         | Type              | Default     | Description                                                                          |
| ------------- | ----------------- | ----------- | ------------------------------------------------------------------------------------ |
| `type`        | `'map'`           | (required)  | Discriminant. Always `'map'`.                                                        |
| `geo`         | `GeoMapGeo`          | (required)  | Boundary source and map settings. See below.                                       |
| `data`        | `DataRow[]`       | (required)  | Tabular data to join to geo features. Use `[]` for a plain basemap under points or lines. |
| `encoding`    | `GeoMapEncoding`     | (required)  | Maps data fields to the join key and fill color. See below.                          |
| `points`      | `GeoMapPointsLayer`  | `undefined` | Point/symbol layer rendered above the features. See below.                           |
| `lines`       | `GeoMapLinesLayer`   | `undefined` | [Flow layer](#geomaplineslayer) rendered above regions and below points. |
| `chrome`      | `Chrome`          | `undefined` | Editorial text (title, subtitle, source, byline, footer).                            |
| `chromeLayout`| `'subtract' \| 'grow'` | note-band growth | How chrome height interacts with the height budget. `'subtract'` keeps the figure fixed; `'grow'` adds chrome height on top. |
| `width`, `height` | `number`      | container size | Fixed render size in pixels (must be positive and finite). Overrides container-derived dimensions. `height` sets the compiled SVG height (excluding any playback controls strip). Maps do not read `responsive`. |
| `legend`      | `LegendConfig`    | `undefined` | Legend display configuration. See [Map legends](#map-legends).                       |
| `theme`       | `ThemeConfig`     | `undefined` | Theme overrides.                                                                     |
| `watermark`   | `boolean`         | `true`      | Whether to show the OpenChart watermark.                                        |
| `animation`   | `AnimationSpec`   | on          | Animation configuration. On by default; `false` disables it.                         |
| `a11y` | `A11yDescriptionConfig` | `undefined` | Author-written `description` for assistive technology. |

On a choropleth with partial coverage, the generated description gives both the number of regions drawn and the number with color data. Zero is a value. A region shown on the main map and in an inset counts once.

`a11y?: A11yDescriptionConfig` accepts `{ description?: string }`. A non-empty `a11y.description` replaces the map's generated alt text, including the color-range sentence. Omitted or whitespace-only text keeps the generated description. Maps do not accept the top-level `description` shorthand or the chart-only `a11y.table` and `a11y.hidden` fields.

```ts
a11y: { description: 'County unemployment rates in 2024; darker counties have higher rates.' }
```

### GeoMapGeo

| Field        | Type               | Default       | Description                                                                            |
| ------------ | ------------------ | ------------- | -------------------------------------------------------------------------------------- |
| `features`   | `Topology \| GeoJSON` | (required) | TopoJSON topology or GeoJSON `FeatureCollection`, `Feature` or geometry. See [Boundary sources](../maps.md#boundary-sources). |
| `idField`    | `string`           | `'id'`        | Feature property used to join data rows. `'id'` uses the feature id, which is also the fallback for a missing property. |
| `objectKey`  | `string`           | first object  | TopoJSON only. Name of the object to draw. |
| `fitObjectKey` | `string`         | drawn object  | TopoJSON only. Name of the object whose bounds determine the fit. |
| `rewind`     | `boolean`          | `true`        | Reverse geographic polygon rings that are wound opposite to d3-geo's convention. Set `false` for a polygon that covers more than a hemisphere. |
| `projection` | `GeoMapProjectionSpec` | inferred | Projection name or config object. See [Projection](#projection). |
| `focus`      | `GeoMapFocus \| null` | `undefined`   | Camera focus. See [Focus](#focus). `null` clears focus from a prior story step.        |
| `zoom`       | `boolean \| { maxZoom?, controls? }` | `undefined` (off) | Let readers zoom and pan. See [Reader zoom](#reader-zoom).                   |
| `insets`     | `GeoInset[]`        | `undefined`   | Separate views for selected features. See [Inset projection](#inset-projection). |
| `detailLayers` | `GeoDetailLayer[]` | `undefined`   | Boundary lines drawn over the regions, such as state lines over counties. Each layer takes `id`, `features` (a topology), an optional `objectKey`, `minZoom` (the zoom level where the lines appear; `1` shows them in the starting view) and an optional `maxZoom`. |

To convert GeoJSON at load time, call `toMapTopology(geojson, { idField })` and pass the result as `geo.features`. Import `toMapTopology` and its `MapTopologyOptions` type from the package you render with.

```ts
import { toMapTopology, type MapTopologyOptions } from '@opendata-ai/openchart-vanilla';
```

In dev mode (`dev: true`), `WINDING_REPAIRED` reports the number of features with reversed rings and lists up to five feature ids.

### Projection

`GeoMapProjectionSpec` accepts a `GeoMapProjection` name or a `GeoMapProjectionConfig` object.
See the [projection guide](../maps.md#projection) for the eight names and the inference rules.

| Config field | Type | Description |
| ------------ | ---- | ----------- |
| `type` | `GeoMapProjection` | Required projection name. |
| `rotate` | `[number, number] \| [number, number, number]` | Rotation angles `[lambda, phi, gamma?]` in degrees. The third angle defaults to zero. |
| `parallels` | `[number, number]` | Standard parallels in degrees, each strictly between −90 and 90. Only for `conicEqualArea` and `conicConformal`. |
| `center` | `[number, number]` | Center as `[longitude, latitude]` in degrees. Longitude ranges from −180 to 180 and latitude from −90 to 90. |

`identity` and `albersUsa` accept only `type`. The conics derive omitted `rotate` and `parallels` from the fitted geometry. `azimuthalEqualArea` derives omitted `rotate` from the fitted geometry.

### Inset projection

| `GeoInset` field | Type | Default | Description |
| ---------------- | ---- | ------- | ----------- |
| `projection` | `GeoMapProjectionSpec` | main map's projection type | Inherits the main map's projection type when omitted. Unspecified parameters derive from the inset's own features where applicable. The inset uses the same coordinate space as the main map. |

### GeoMapEncoding

| Channel   | Type                                   | Required | Description                                                                                     |
| --------- | -------------------------------------- | -------- | ----------------------------------------------------------------------------------------------- |
| `key`     | `EncodingChannel`                      | for choropleth | Data field that joins rows to feature ids. Optional in basemap-only mode (empty data plus a points layer). |
| `color`   | `EncodingChannel`                      | for choropleth | Feature fill. Quantitative or nominal (see below). Optional when a points layer is present. |
| `tooltip` | `EncodingChannel \| EncodingChannel[]` | no       | Tooltip field(s) shown on feature hover.                                                        |

**Quantitative color** uses classes or a continuous ramp. These settings apply to both `encoding.color` and `points.color`.

| Field | Accepted values | Default | Description |
| ----- | --------------- | ------- | ----------- |
| `scale.type` | `quantize`, `quantile`, `threshold`, `linear`, `log`, `sqrt`, `pow` | `quantize` for features, `quantile` for points | `linear`, `log`, `sqrt` and `pow` draw a gradient key. |
| `scale.exponent` | finite `number` above zero | `1` | Exponent for `pow`. |
| `scale.domainMid` | finite `number` | `undefined` | Centers a diverging scale on this value, classed or continuous. Needs a diverging `scheme` or an authored `range`. An error on `threshold`, at or outside an authored `domain`, and at or below zero on `log`. |

For a continuous ramp, `scale.range` supplies the color stops when set. Otherwise the ramp uses `scale.scheme` or the theme's default sequential palette. `scale.reverse` reverses the stops. Named schemes include `blue`, `green`, `orange`, `purple`, `teal`, `redBlue` and `brownTeal`. Values outside the domain take the nearest end color. `scale.clamp` has no effect on map color.

A `log` scale requires positive field values and positive domain bounds. Validation reports any zero or negative value or bound at `/encoding/color/scale/type` or `/points/color/scale/type` and names the affected field. On a continuous scale, setting `scale.domainMin` greater than or equal to `scale.domainMax` is a validation error. On a `quantize` scale they replace the data minimum and maximum when the class breaks are calculated. An out-of-order or equal pair is ignored with a `SCALE_BOUND_IGNORED` warning. `quantile` and `threshold` scales ignore these bounds.

**Nominal color** assigns categorical fills. Colors come from `scale.range` (with `scale.domain` for category order), falling back to the theme categorical palette. `scale.scheme` on a categorical map channel fails validation; use `scale.range` instead.

Features with no matching data row render in a neutral fill.

### GeoMapPointsLayer

Symbol overlay projected through the same geo projection as the features. Independent of the choropleth data join.

| Field       | Type                                   | Default     | Description                                                                       |
| ----------- | -------------------------------------- | ----------- | --------------------------------------------------------------------------------- |
| `data`      | `DataRow[]`                            | (required)  | Tabular point data.                                                               |
| `longitude` | `EncodingChannel`                      | required unless `feature` is set | Field holding longitude (x coordinate).                       |
| `latitude`  | `EncodingChannel`                      | required unless `feature` is set | Field holding latitude (y coordinate).                        |
| `feature`   | `EncodingChannel`                      | `undefined` | Field holding a region id matched using `geo.idField`. The point uses the region's interior anchor. When several regions share an id, the point sits on the region with the largest geographic area. |
| `size`      | `EncodingChannel`                      | `undefined` | Quantitative encoding for area or spike height. Circle radii default to a range of 3-20px. Spike heights default to a range of 0-60px. The size key shows how the value maps to symbol size. |
| `color`     | `EncodingChannel`                      | `undefined` | Nominal or quantitative. Uses the color settings above and resolves its own scale independently of feature color. |
| `shape`     | `GeoMapPointShape \| EncodingChannel`  | `'circle'`  | One shape for all points or a shape per category. See [Point shapes](../maps.md#point-shapes). |
| `tooltip`   | `EncodingChannel \| EncodingChannel[]` | `undefined` | Tooltip field(s) for point hover.                                                 |
| `key`       | `EncodingChannel`                      | `undefined` | Stable id for event callbacks and for matching points across updates, so points tween, enter and exit on `.update()`. |
| `opacity`   | `number`                               | `0.85`      | Fill opacity for point symbols (0-1).                                             |

`feature` requires a string `field` and cannot be combined with `longitude` or `latitude`, which are both required when `feature` is omitted.

`shape` accepts `circle`, `square`, `diamond`, `triangle` or `spike`, or a nominal or ordinal channel with a string `field` and only those shape names in any `scale.range`.

### GeoMapLinesLayer

Provide a `feature` channel or a complete coordinate pair for the start, and
a `feature2` channel or a complete coordinate pair for the end. Each region
channel matches the ID selected by `geo.idField` and uses the region's
interior point.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `data` | `DataRow[]` | required | One row per flow. Independent of map `data`. |
| `feature`, `feature2` | `EncodingChannel` | — | Region ID at the origin or destination. |
| `longitude`, `latitude` | `EncodingChannel` | — | Coordinate pair at the origin. |
| `longitude2`, `latitude2` | `EncodingChannel` | — | Coordinate pair at the destination. |
| `size` | quantitative `EncodingChannel` | 2 px at destination | By default, maps a zero-based domain linearly to 1–10 px at the destination. Varying sizes draw a width key. |
| `color` | `EncodingChannel \| { value: string }` | first categorical color | Nominal or quantitative values use their own scale and key. A fixed fill has no key. |
| `key` | `EncodingChannel` | endpoints, with suffixes for duplicates | ID for events and update matching. |
| `curve` | `'arc' \| 'straight' \| 'great-circle'` | `'arc'` | Left-bowing arc, projected straight segment, or shortest route on the globe. |
| `arrow` | `boolean` | `false` | Draws a head as part of the filled shape when the route is long enough. |
| `bundle` | `boolean` | `false` | Shares a trunk among eligible arcs leaving the same place in similar directions. |
| `text` | `EncodingChannel` | — | Direct label near the destination or arrow tip. |
| `textPriority` | quantitative `EncodingChannel` | size value, if present | Places higher-priority labels first. Requires `text`. |
| `opacity` | `number` | `0.85` | Fill opacity from 0 to 1. |
| `tooltip` | `EncodingChannel \| EncodingChannel[]` | endpoints, size and encoded color | Fields shown on hover and keyboard focus. |

Set `legend: null` on `lines.color` or `lines.size` to hide that channel's
key. See [flow placement warnings](https://openchart.steamfield.io/docs/maps/flow-map/#diagnose-missing-flows) for skipped rows,
insets and curve fallbacks.

`GeoMapLayout.lineMarks` contains the resolved flow geometry.

| Field | Description |
| --- | --- |
| `shape` | Closed SVG path for the filled outline. |
| `centerline` | Untrimmed SVG path used for the shape, hit area and draw-on entrance. |
| `length` | Full drawable centerline length in map-local pixels, summed across its subpaths. |
| `startWidth`, `strokeWidth` | Body widths at the origin and destination in pixels before camera scaling. |
| `head` | Base-left, tip and base-right points of the integrated head, when drawn. |
| `arrow` | Whether the layer requests heads, including on routes too short to draw one. |
| `bundled` | Whether a flow shares a trunk and scales with the map. |
| `cubic` | Four control points for arcs and straight lines, used to rebuild the shape on update. Great circles omit it. |

### Focus

`geo.focus` zooms and pans the camera. Features outside the focus set are dimmed. Changing focus via `.update()` (or a scrollytelling story step) animates the camera between states.

| Form                                | Behavior                                                                              |
| ----------------------------------- | ------------------------------------------------------------------------------------- |
| `'06'` or `6` (a feature id)        | Fit the camera to that feature.                                                       |
| `['36', '34', '09']`                | Fit the union of those features.                                                      |
| `{ features, padding? }`            | Same, with extra breathing room in pixels.                                            |
| `{ points: true, padding? }`        | Fit the points layer's cluster instead of any feature. Use when points occupy a small part of a large feature. |
| `{ points: { field, value } }`      | Fit only the points where `row[field] === value`, so a story can pan between sub-clusters. |
| `null`                              | Clear focus (back to the full map).                                                   |

### Reader zoom

`geo.zoom` lets readers zoom into dense areas and pan around. It is off by default, so existing maps don't change.

```ts
geo: { features: txCounties, projection: "mercator", zoom: true }
// or tune it:
geo: { features: txCounties, zoom: { maxZoom: 8, controls: true } }
```

| Field      | Type      | Default | Description                                                                 |
| ---------- | --------- | ------- | --------------------------------------------------------------------------- |
| `maxZoom`  | `number`  | `12`    | Zoom ceiling as a multiple of the full map. Readers can never zoom out past the full map (1). |
| `controls` | `boolean` | `true`  | Show the zoom in / zoom out / reset buttons in the map's top-right corner.  |

The gestures follow the cooperative convention used by embedded web maps, so the map never traps page scroll:

| Input | Behavior |
| ----- | -------- |
| Mouse wheel | Ctrl + wheel (⌘ + wheel on macOS) zooms around the cursor. A plain wheel scrolls the page and briefly shows a hint. |
| Trackpad | Pinch zooms around the cursor. Two-finger scroll scrolls the page. |
| Mouse drag | Pans once zoomed in. A drag never fires `onMarkClick`. |
| Double-click | Zooms in 2x at the cursor; shift + double-click zooms out. |
| Touch | Two-finger pinch zooms and pans. One finger scrolls the page at the full view and pans the map once the reader has zoomed in; the reset button hands one-finger scrolling back to the page. |
| Keyboard | The map is focusable: `+`/`-` zoom, arrow keys pan, `0` resets. |

Panning is clamped so the map can't leave its frame, and the map is clipped to its area while zoomed so it doesn't slide under the chrome or legend. Points keep their screen radius and strokes stay hairline at every zoom level, and tooltips track the zoomed geometry. Button, key, and double-click zooms animate; under `prefers-reduced-motion` they snap.

Reader gestures and the imperative camera API (`zoomTo`, `panTo`, `resetView`, `setCamera`) move the same camera. `onCameraChange` (mount option, or the `onCameraChange` prop on `<GeoMap>`) reports every move as `{ cx, cy, k }`.

### Map legends

A quantitative choropleth shows its color key above the map by default. Set `legend: { position: 'bottom' }` to move it below, or `position: 'right'` for a column beside the map. `legend.orient` is accepted as another name for those three ([details](./chrome.md#legend)).

A points-layer color legend renders above the map by default. `'bottom'` moves it below, and `'right'` and `'bottom-right'` give it a column beside the map. A column that doesn't fit moves above the map with a `MAP_SIDE_LEGEND_FALLBACK` warning. `legend: { position: 'top-left' }` floats it inside the map area's top-left corner on its own backdrop (useful when vertical space is tight). `legend: { show: false }` hides legends.

### Map events and updates

`onMarkClick` and `onMarkHover` (via mount options or component props) receive a `GeoMapMarkEvent` with `kind: 'feature' | 'point' | 'line'`. A line event's `id` is its resolved key. Hover callbacks receive `null` on leave.

Calling `update()` with new data animates feature fills and moves, resizes and recolors points matched by `points.key`. Matched arcs and straight flows can morph within the same curve type using `lines.key`. Great-circle updates and changes in curve type snap those flows to the new layout. When more than 60 existing outlines would change, the outlines snap and fill colors can still tween. Added and removed marks can still fade. These transitions honor `animation.update`.

### Map example

```ts
import { GeoMap } from "@opendata-ai/openchart-react";
import us from "us-atlas/states-albers-10m.json";

const spec: GeoMapSpec = {
  type: "map",
  geo: { features: us, projection: "identity" },
  data: [
    { id: "06", rate: 5.3 },
    { id: "48", rate: 4.3 },
    // ...one row per state, keyed by FIPS id
  ],
  encoding: {
    key: { field: "id", type: "nominal" },
    color: { field: "rate", type: "quantitative", format: ".1f" },
  },
  chrome: {
    title: "Where the Job Market Is Tightest",
    subtitle: "State unemployment rate, seasonally adjusted, %",
    source: "Bureau of Labor Statistics",
  },
  animation: true,
};
```
