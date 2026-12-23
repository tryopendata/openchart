# Maps

Choropleth, symbol and flow maps compiled from TopoJSON or GeoJSON boundaries.
This page covers boundary sources, projection inference, the class scale shared
between fills and the legend, continuous ramps, legend anatomy, hover semantics,
point layers and flow lines. If you know the chart grammar, start with
[Overlay channels](#overlay-channels) for points and flows.
For US state tile grids (not geographic projections), see the tilemap
section at the end of this page.

## Quick start

```tsx
import { GeoMap } from "@opendata-ai/openchart-react";

const spec = {
  type: "map",
  geo: { features: usStatesTopology, idField: "id" },
  data: [
    { state: "06", rate: 4.2 },
    { state: "48", rate: 3.9 },
    // ...
  ],
  encoding: {
    key: { field: "state", type: "nominal" },
    color: { field: "rate", type: "quantitative" },
  },
  chrome: { title: "Unemployment rate by state" },
};

<GeoMap spec={spec} />
```

For Vue, import from `@opendata-ai/openchart-vue`. For Svelte, import from
`@opendata-ai/openchart-svelte`. For vanilla JS, use `createGeoMap(container,
spec)` from `@opendata-ai/openchart-vanilla`. See the
[spec reference](reference/geomap-spec.md#geomapspec-1) for every `GeoMapSpec` field.

## Boundary sources

Pass a TopoJSON `Topology` or a GeoJSON `FeatureCollection`, `Feature` or
geometry to `geo.features`. `objectKey` and `fitObjectKey` apply only to TopoJSON.

For GeoJSON, OpenChart uses `feature.id` when present. Otherwise it uses a
string or number from `properties[idField]`, falling back to the feature's
zero-based position as a string. The default `idField` of `'id'` joins rows on
the feature id. A custom `idField` joins on the named property when present and
falls back to the feature id.

OpenChart converts GeoJSON to TopoJSON on the first render and reuses the result
for the same source object and options. To convert once at load time, pass your
loaded GeoJSON to `toMapTopology` and use the returned topology as `geo.features`.

```ts
import { toMapTopology } from '@opendata-ai/openchart-vanilla';

const idField = 'regionCode';
const topology = toMapTopology(geojson, { idField });
const geo = { features: topology, idField };
```

The React, Vue and Svelte packages export `toMapTopology` too, so import it from
the package you render with.

TopoJSON is the smaller file to ship because neighboring features can share arcs.

### Ring winding

Many GIS tools export exterior rings counterclockwise, the opposite of d3-geo's
convention for regions smaller than a hemisphere. By default, OpenChart reverses
rings as needed in geographic coordinates in either format. In dev mode
(`dev: true`), it reports `WINDING_REPAIRED` when it reverses a ring.

Set `geo.rewind: false` for a polygon that really covers more than a hemisphere.
If you convert at load time, pass `rewind: false` to `toMapTopology` as well.

### Finding boundary files

| Need | Source | What you get |
| --- | --- | --- |
| US states, counties or the national outline | The `us-atlas` npm package | US Census Bureau cartographic boundaries as TopoJSON. Start with `states-10m.json` or `counties-10m.json`. |
| World countries or land | The `world-atlas` npm package | Natural Earth TopoJSON at three levels of detail. Start with `countries-110m.json` for the fewest points. Use `50m` or `10m` for more detail. |
| A country's provinces or states | [Natural Earth](https://www.naturalearthdata.com/) or [geoBoundaries](https://www.geoboundaries.org/) | Search for “Admin 1 States, Provinces” at Natural Earth and use the 1:10m layer, or look up the country's `ADM1` GeoJSON at geoBoundaries. |
| US census tracts, places or ZIP code areas | [US Census Bureau](https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html) | Search Cartographic Boundary Files for “Census Tracts” or “Places.” Look under the 2020 tab for “ZIP Code Tabulation Areas,” the Census Bureau's approximations of ZIP code areas. |
| Neighborhoods, wards, districts, police or school zones | The city's own open-data portal | Search for the local layer name, such as “police precincts” on [NYC Open Data](https://data.cityofnewyork.us/). Look for a GeoJSON export. |
| Other boundaries | The agency that defines the areas | Search for the area name and “shapefile,” a set of files that stores shapes and their properties. Convert it to TopoJSON before loading it. |

Save this as `inspect-boundaries.cjs` and run `node inspect-boundaries.cjs us-atlas/states-10m.json` or pass a local path such as `./wards.json`.

```js
const { readFileSync } = require("node:fs");
const file = JSON.parse(readFileSync(require.resolve(process.argv[2]), "utf8"));
const groups = file.objects ?? { features: { geometries: file.features ?? [file] } };

for (const [name, group] of Object.entries(groups)) {
  const sample = (group.geometries ?? [group]).slice(0, 2);
  console.log(name, JSON.stringify(sample.map(({ id, properties }) => ({ id, properties }))));
}
```

Use the TopoJSON object name for `geo.objectKey`. Join on the feature ID by default or set `geo.idField` to a property such as `"name"`.

## Projection

Set `geo.projection` to a name or pass a config object to tune the projection.

| Projection | When to use it |
| ---------- | -------------- |
| `conicEqualArea` | Regional choropleths where regions should keep their relative areas. |
| `conicConformal` | Regional maps where local shape matters. |
| `azimuthalEqualArea` | A continent or hemisphere where relative area matters. |
| `equalEarth` | World choropleths where countries should keep their relative areas. |
| `naturalEarth1` | General-purpose world maps. |
| `mercator` | Maps that need to preserve local angles, mainly at low and middle latitudes. |
| `albersUsa` | US maps that show the lower 48 states alongside Alaska and Hawaii. |
| `identity` | Topologies with coordinates already projected into a flat plane, such as `states-albers-10m.json`. |

Use `equalEarth` to show the US states and territories together.
The `albersUsa` composite drops territory features and reports `NULL_PROJECTION`.
An [inset](#puerto-rico-and-other-us-territories) that draws a territory keeps
it on the map and clears the warning for it.

```ts
geo: {
  features: regionalTopology,
  projection: {
    type: 'conicEqualArea',
    rotate: [-10, 0],
    parallels: [45, 55],
    center: [0, 50],
  },
}
```

`rotate` takes two or three angles in degrees, with the third defaulting to
zero. `parallels` sets two standard latitudes in degrees and applies only to the
conics. `center` takes `[longitude, latitude]` in degrees. The `identity` and
`albersUsa` projections accept only `type`.

Both conics derive omitted `rotate` and `parallels` from the fitted geometry's bounds.
The default rotation brings the middle longitude onto the central meridian.
The default parallels lie one sixth and five sixths of the way from the
southern bound to the northern bound. `azimuthalEqualArea` derives its
rotation from the middle longitude and latitude. An omitted `center` keeps
the projection's own default.

When you omit `geo.projection`, OpenChart reads the boundary source's `bbox`
or measures its coordinates if needed. The first matching rule wins.

1. Bounds outside ±180.5° longitude or ±90.5° latitude are treated as pre-projected and use `identity`.
2. A longitude span over 200° uses `equalEarth`.
3. Bounds entirely within longitude −180.5° to −64.5° and latitude 17.5° to 72° use `albersUsa`.
4. Other measured bounds use `conicEqualArea`.

A source with no measurable bounds defaults to `albersUsa`. In dev mode
(`dev: true`), inferred `identity` and `conicEqualArea` report a
`PROJECTION_INFERRED` warning.

A world topology with its global bounds still infers `equalEarth` when you
filter its features to a region. Set `projection: 'conicEqualArea'` explicitly
for a regional choropleth on that topology.

An inset with no `projection` inherits the main map's projection type and
derives its parameters from the inset's own features.

### Puerto Rico and other US territories

`albersUsa` has no projection for Puerto Rico or the other US territories.
To include Puerto Rico on an `albersUsa` map, use `us-atlas/states-10m.json`
and give feature `72` an inset with its own Mercator projection.

```ts
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import usStates from 'us-atlas/states-10m.json';

const geo: GeoMapSpec['geo'] = {
  features: usStates,
  projection: 'albersUsa',
  insets: [{
    id: 'pr',
    label: 'Puerto Rico',
    featureIds: ['72'],
    placement: 'bottom-right',
    width: 120,
    projection: 'mercator',
  }],
};
```

The same file includes American Samoa (`60`), Guam (`66`), the Commonwealth
of the Northern Mariana Islands (`69`) and the US Virgin Islands (`78`). Use
the same recipe for any of these territories with its own inset id, label and
feature id.

On a chart too short or narrow for its insets at their authored `width`,
the insets shrink together, down to 32px wide, as long as the main map keeps at
least half the map's height. If they still don't fit, the last authored inset
is dropped, then the one before it, until the rest fit.
A dropped inset's features and point rows aren't drawn on the main map either
(unless it sets `removeFromMain: false`). The compile result's `warnings` get a
`GEO_INSET_SCALED` or `GEO_INSET_DROPPED` entry for each inset, and a callout
anchored to a dropped inset gets `GEO_INSET_ANCHOR_DROPPED`. `setCamera` and
`zoomTo` with a dropped inset's `viewId` throw, so check `layout.views` before
targeting an inset.

## Class scale

Fills and the legend swatches share one scale (`buildClassScale`,
`packages/engine/src/legend/continuous.ts`) so a region's fill color and its
legend key always agree — there's no separate legend-side classing that can
drift from the marks.

The default classing is `quantize`: evenly spaced, round-number breaks
computed via d3's `tickStep` (the same 1/2/5-times-a-power-of-ten step an
axis would pick), niced so class boundaries read as round numbers rather
than arbitrary quantile cutoffs. Default class count is 5
(`DEFAULT_BIN_COUNT`). `quantile` and `threshold` classing are available but
only apply when authored explicitly (`scale: { type: 'quantile' }`) — quantile
redistributes colors based on the data's own distribution, which is the
right call for skewed data but not a sensible default, since it moves class
boundaries every time the data changes. A quantitative `points.color` with no
`scale.type` is the exception and classes by `quantile`.

An authored `scale.range` sets the class count: a `quantize` scale draws one
class per color. When the round-number breaks can't give that many classes,
the breaks fall back to equal intervals between the domain's minimum and
maximum, which is what d3's `scaleQuantize` does. A named `scheme` keeps the
round breaks and the class count can differ by one. Set `scale.nice: false`
to always use equal intervals (5 classes without a `range`). `nice` has no
effect when `scale.domainMid` is set, or on a diverging scheme over a domain
that straddles zero.

A diverging color scheme over a domain that straddles zero is classed
symmetrically around zero: bin count is forced odd and centered so the
middle class always represents "near zero," with that middle break labeled
explicitly. This is what a `quantize` scale does when `scale.domainMid` is
not set.

Set `scale.domainMid` on a quantitative color channel to center the scale on a
reference value such as 50 for a two-party vote share measured in percent. You
can also center a rate on the national figure or an index on 100. Use a
diverging `scheme` or supply your own color `range`.

Classed scales put a break at the midpoint with the same number of classes on
each side. Continuous scales put the ramp's center color at the midpoint even
when one side covers a wider range of values. The key labels the midpoint in
both cases. If all data values fall on one side of the midpoint, OpenChart
widens the inferred domain to include it.

```ts
encoding: {
  key: { field: 'state', type: 'nominal' },
  color: {
    field: 'voteShare',
    type: 'quantitative',
    scale: { scheme: 'redBlue', domainMid: 50 },
  },
}
```

## Continuous ramps

Set `scale.type` to `linear`, `log`, `sqrt` or `pow` on quantitative
`encoding.color` or `points.color` to get a continuous ramp and a gradient key.
For `pow`, set `scale.exponent` to control the curve. The default exponent is 1.

Use classes when readers need to look up a value range in the key, or a continuous
ramp when you want to show gradual variation across the map. Use `log` for
positive values that span orders of magnitude.

Set `scale.domain` to `[min, max]` to fix both ends of the ramp. If you omit it,
`scale.domainMin` and `scale.domainMax` can fix either end, and the data supplies
each remaining bound. Values outside the domain take the nearest end color.
Both the values and the domain bounds must be positive for `log`.

On a `quantize` scale, `scale.domainMin` and `scale.domainMax` replace the data
minimum and maximum when the class breaks are calculated, and an authored
`scale.domain` takes precedence. With `scale.domainMid`, only a minimum below
the midpoint and a maximum above it are used. `quantile` and `threshold`
scales ignore both bounds.

The fills and the key read one scale (`resolveMapColorScale`,
`packages/engine/src/geo/color-scale.ts`), as the class scale does.

## Legend anatomy

The continuous/binned legend carries:

- A **title**, from the color encoding's `title` (falling back to the raw
  field name when none is given — so an encoding on `rate` with no title
  shows "rate" as the legend heading; set `title` explicitly to avoid this).
- Binned swatches at 12px with crisp edges, each stamped `data-bin-index` so
  legend-hover can match it against feature fill.
- A **"No data"** swatch, detached to the side of the color bar, shown
  whenever any joined feature lacks a value for the encoded field. Its fill
  is the neutral fill (see below), not part of the color ramp.
- For a continuous ramp, a gradient bar in place of the swatches, labeled at
  both ends of the domain and at round values in between.

On a gradient key, `colorKey.activeValue` marks the hovered or pinned value
when a map reader is enabled. `colorKey.distribution` shows how many values
fall in each part of the ramp.

## Fills and borders

Unfilled ("no data") regions use the derived neutral ramp:
`theme.colors.neutral[100]` on light backgrounds, `neutral[800]` on dark.
Individual features carry no per-feature stroke (`stroke: none`) — border
hierarchy is drawn entirely by the shared mesh: an **interior** border
(state/county lines) at `rgba(0,0,0,0.25)` light / `rgba(255,255,255,0.22)`
dark, 0.6px width, and an **outline** border (the map's outer boundary) at
`rgba(0,0,0,0.55)` light / `rgba(255,255,255,0.45)` dark, 1.1px width. Both
widths are drawn with `vector-effect: non-scaling-stroke` so they hold their
weight through zoom.

## Hover

Feature hover is outline-and-raise only, never a sibling dim: toggling
opacity across 3000 county paths on every `mouseenter` is a repaint storm
and produces a visible pulse across the whole map. The hovered feature gets
`oc-map-feature--hover` (a `var(--oc-text)` stroke at 1.5px) and is raised
to the front of paint order via `appendChild`, with the original DOM order
restored (from a `WeakMap`) on `mouseleave`.

Dim-the-rest is reserved for legend-bin hover, where it carries editorial
meaning ("show me where this range appears"): hovering a legend swatch sets
`data-hover` on the features group, and every feature whose `binIndex`
doesn't match dims to `--oc-map-hover-dim` (0.75 — lighter than the chart
default of 0.3, since dimming thousands of regions at 0.3 reads as a
blackout rather than a highlight).

## Overlay channels

Points and flows take their channels directly on the layer, beside its `data`:
`points.longitude`, `lines.feature2`. They have no `encoding` object. The map's
own `encoding` only describes regions.

### Moving from a chart encoding

On a chart, rows go in `data` and channels go in `encoding`. On a map overlay,
both go in `points` or `lines`.

| You want | On a chart | On a map overlay |
| --- | --- | --- |
| Rows | `data` | `points.data` or `lines.data`, separate from the map's `data` |
| A position | `encoding.x`, `encoding.y` | `longitude` and `latitude`, together |
| A position from a region id | no equivalent | `feature`, matched through `geo.idField`, in place of the pair |
| The other end of a flow | `encoding.x2`, `encoding.y2` | `lines.longitude2` and `lines.latitude2`, or `lines.feature2` |
| Color from a field | `encoding.color` | `color: { field, type }`, with its own scale and key |
| One fixed color | `mark.fill` | `color: { value: '#c0392b' }`, which draws no key |
| Size from a field | `encoding.size` | `size`, which sets symbol area, spike height or flow width and draws a size key |
| No size key | `encoding.size.legend: null` | `legend: null` on the layer's `size` |
| One shape | circles only | `points.shape: 'square'` |
| A shape per category | circles only | `points.shape: { field, type: 'nominal' }` |
| A label on each mark | a text layer | `text`. On points it also needs `key` |

Each end of a flow is placed on its own, so a flow can start at a coordinate and
end in a region. Within one end, use the coordinate pair or the region, never
both. An error for half a pair names the missing channel: `lines.longitude2`
without `lines.latitude2` fails at `/lines/latitude2`.

A point label must belong to the same place after every update, so `points.text`
requires a `points.key` whose values are present and unique. Flows build a key
from their two ends. Set `lines.key` when several rows join the same two places
and you want to follow each one through updates.

This spec is written like a chart, and it is invalid:

```ts
{
  type: 'map',
  geo: { features: usStates, projection: 'albersUsa' },
  data: [],
  encoding: {},
  points: {
    data: cities,
    encoding: {
      longitude: { field: 'lon', type: 'quantitative' },
      latitude: { field: 'lat', type: 'quantitative' },
      size: { field: 'population', type: 'quantitative' },
      text: { field: 'city', type: 'nominal' },
      key: { field: 'id', type: 'nominal' },
    },
  },
}
```

`validateSpec` reports one error at `/points/encoding`. Its suggestion lists the
same channels, ready to paste into `points`. The corrected spec:

```ts
{
  type: 'map',
  geo: { features: usStates, projection: 'albersUsa' },
  data: [],
  encoding: {},
  points: {
    data: cities,
    longitude: { field: 'lon', type: 'quantitative' },
    latitude: { field: 'lat', type: 'quantitative' },
    size: { field: 'population', type: 'quantitative' },
    text: { field: 'city', type: 'nominal' },
    key: { field: 'id', type: 'nominal' },
  },
}
```

`lines.encoding` gets the same report at `/lines/encoding`. Coordinates in the
map's own `encoding` are reported where they sit, such as `/encoding/longitude`,
with the layer they belong on. When a misplaced channel differs from one already
on the layer, the error shows both values and asks you to keep one.

### Why the layers stay flat

We compared the current form with a nested one that puts `longitude`, `latitude`
and `size` in `points.encoding`, and kept the current one.

The nested form can't express anything new. It would need a second accepted
syntax or a migration for every published map, along with rules for a channel
written in both places. Existing error paths, such as `/points/longitude/field`,
would also have to change for anyone who reads them.

The cost of the flat form is that field channels share an object with settings.
This is how they divide:

| Role | `points` | `lines` |
| --- | --- | --- |
| Rows | `data` | `data` |
| Channels: a field from each row | `longitude`, `latitude`, `feature`, `size`, `color`, `shape`, `text`, `textPriority`, `tooltip`, `time` | `longitude`, `latitude`, `feature`, `longitude2`, `latitude2`, `feature2`, `size`, `color`, `text`, `textPriority`, `tooltip` |
| Constants: one value in place of a field | `color: { value }`, `shape: 'square'` | `color: { value }` |
| Appearance: settings for the whole layer | `opacity` | `opacity`, `curve`, `arrow`, `bundle` |
| Identity: matches a mark across updates and events | `key` | `key` |

A map takes one `points` layer and one `lines` layer. Several point layers with
separate encodings would be a reason to look at a nested form again.

## Points

Point (bubble) layers default to 0.85 fill opacity with a background-color
knockout stroke, so overlapping bubbles read as one layer rather than tinted
glass. Points are sorted descending by radius before rendering, so large
bubbles draw underneath small ones and never hide them — animation index is
reassigned after the sort so entrance stagger still reads left-to-right by
draw order. For circles, an optional nested size legend (reusing the scatter
size-legend compute) renders bottom-right with the same backdrop rect the
other legends use.

`points.color` takes either a field channel or one fixed color. A field gets its
own scale and key; `{ value }` paints every point that color and draws no point
color key:

```ts
points: {
  data: cities,
  longitude: { field: 'lon', type: 'quantitative' },
  latitude: { field: 'lat', type: 'quantitative' },
  size: { field: 'population', type: 'quantitative' },
  color: { value: '#c0392b' },
}
```

Give exactly one of `field` or a non-empty `value`; both together, or neither,
is a validation error.

### Point shapes

Set `points.shape` to `circle`, `square`, `diamond`, `triangle` or `spike` to
use that shape for every point. The default is `circle`. Circles, squares,
diamonds and triangles are sized by area, so the same value takes up the same
area in all four shapes.

A spike is a narrow triangle that stands on the point. Its height shows the
size value on a linear scale. By default the scale starts at zero, so a spike
twice as tall shows twice the value. Spikes keep nearby places readable where circles
would merge.

Use a nominal or ordinal channel for `points.shape` to assign shapes by
category. By default, categories take `circle`, `square`, `diamond` and
`triangle` in first-seen order, then the four shapes repeat. Pair `scale.domain`
with `scale.range` to assign your own shapes to categories. The legend shows
the shape for each category.

The size key draws the fixed shape in use. With a shape channel, the size key
uses circles when categories use different shapes. The circles stand for the
area shapes, and the key omits spikes in a mixed layer. When all categories use
one shape, the key draws that shape. A shape channel may map a category to `spike`: its spikes take
their height from the size value while the other shapes take their area.

```ts
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import usStates from 'us-atlas/states-10m.json';

const spec: GeoMapSpec = {
  type: 'map',
  geo: { features: usStates, projection: 'albersUsa', focus: '48' },
  data: [],
  encoding: {},
  points: {
    data: [
      { lon: -96.8, lat: 32.78, visits: 680000 },
      { lon: -97.33, lat: 32.75, visits: 450000 },
    ],
    longitude: { field: 'lon', type: 'quantitative' },
    latitude: { field: 'lat', type: 'quantitative' },
    shape: 'spike',
    size: { field: 'visits', type: 'quantitative', title: 'Library visits' },
  },
};
```

### Place points on regions

Set `points.feature` to the field holding the region id in each point row.
OpenChart matches that value using `geo.idField`, just as it does for a
choropleth join. Each matched row draws a symbol at the same interior point
a centered label uses, inside the largest projected part of a multipart region.
When several regions share an id, the point sits on the region with the largest geographic area.
During playback, a point keeps the position of its last observed row.

`points.feature` replaces `longitude` and `latitude`, which must be omitted
when you set it. OpenChart reports `UNMATCHED_POINT_KEYS` for region ids that
match no feature. If a region is drawn in an inset, its point follows it into
that inset without a `pointIds` entry. Setting `pointIds` on an inset together
with `points.feature` is a validation error.

```ts
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import usStates from 'us-atlas/states-albers-10m.json';

const spec: GeoMapSpec = {
  type: 'map',
  geo: { features: usStates, idField: 'id', projection: 'identity' },
  data: [],
  encoding: {},
  points: {
    data: [
      { state: '06', visits: 7.2 },
      { state: '48', visits: 4.5 },
    ],
    feature: { field: 'state', type: 'nominal' },
    size: { field: 'visits', type: 'quantitative' },
  },
};
```

Source: `packages/engine/src/geo/compile-geo-map.ts`,
`packages/engine/src/geo/projections.ts`,
`packages/engine/src/legend/continuous.ts`,
`packages/vanilla/src/map-renderer.ts`, `packages/vanilla/src/map-mount.ts`.

## Flow lines

Use the `lines` layer to connect places, such as origins and destinations for
migration. The layer has its own rows and scales, and draws between region
fills and points. Set the map's `data: []` and `encoding: {}` for a plain basemap.
See the [flow map examples](https://openchart.steamfield.io/docs/maps/flow-map/).

| Field | What it does |
| --- | --- |
| `lines.data` | One row per origin and destination. |
| `lines.feature`, `lines.feature2` | Region ID channels for the origin and destination. |
| `lines.longitude`, `lines.latitude` | Coordinate channels for the origin. |
| `lines.longitude2`, `lines.latitude2` | Coordinate channels for the destination. |
| `lines.size` | Maps a number to destination width. The default linear scale starts at zero and spans 1–10 px. Without `size`, the destination width is 2 px. |
| `lines.color` | Fixed fill (`{ value: '#3c7594' }`), nominal categories, or a quantitative scale. |
| `lines.curve` | `'arc'` (default) bows left of travel so opposite directions separate. `'straight'` joins the projected endpoints. `'great-circle'` follows the shortest route on the globe. |
| `lines.arrow` | Adds an integrated arrowhead at the destination. Defaults to `false`. |
| `lines.bundle` | Routes arcs from a shared origin through a common trunk when they leave in similar directions. Defaults to `false`. |
| `lines.text`, `lines.textPriority` | Labels the destination. Higher priority gets first placement when labels would collide. Priority defaults to the size value. |
| `lines.key` | Stable ID for mark events and matching flows on update. Without it, OpenChart derives keys from the endpoints and distinguishes duplicates by order. |
| `lines.opacity` | Fill opacity, from 0 to 1. Defaults to 0.85. |
| `lines.tooltip` | One channel or an array of channels for hover and keyboard focus. Defaults to the endpoints and any size or encoded color fields. |

Choose either a region or both coordinates for each endpoint. Region channels
match through `geo.idField` and use the region's interior point. Coordinate
channels use longitude and latitude in degrees on geographic projections.

The filled body starts at `min(width, max(0.75, 0.25 × width))` px and reaches its full
width at the destination. Short routes can omit the head even with
`arrow: true`. A 1 px canvas-colored outline separates crossing flows.
Individual flows keep their screen width and arrowhead size once zoom settles.
Bundled trunks scale with the map.

Varying sizes draw a width key. Nominal colors draw swatches and quantitative
colors draw a binned or continuous key. Each key uses the layer's own scale
and can be hidden with `legend: null` on its channel. A fixed color needs no key.
Flows draw on from the origin on entrance. On `update()`, matched arcs and straight
lines can morph within the same curve type. Great circles and changes between curve
types snap to the new layout. Updates that change more than 60 existing flow outlines
also snap those outlines. Fill colors can still tween, and added and removed flows can still fade.

| Warning | What to check |
| --- | --- |
| `UNPLACED_LINES` | The warning gives the count and example keys of skipped rows. Check the region IDs, coordinates, endpoints that coincide, and missing or invalid size values. |
| `MAP_LINES_VIEWS` | Flows draw only on the primary view. A route is omitted if either endpoint matches or falls inside a region moved out of that view. |
| `LINE_BUNDLE_IGNORED` | Bundling works with arcs. Other curves draw individually. |
| `LINE_CURVE_FALLBACK` | Great circles fall back to arcs with `albersUsa`, or to straight lines with `identity`. |

The map reader does not include flow marks yet. The [GeoMapSpec reference](reference/geomap-spec.md#geomaplineslayer) lists the layer's spec and layout fields.

## TileMap

The US state tile grid (`type: 'tilemap'`) is a separate mark type from
geographic maps — no projection, a fixed per-state grid layout instead.

Tile corner radius is `min(2, round(0.1 × tileSize))`, so small tiles round
less than the fixed 2px ceiling. No-data tiles keep a 1px `--oc-border`
stroke; tiles with data draw no stroke at all. State code label size is
`clamp(round(tileSize × 0.5, 1dp), 7, 12)`; the value label is
`clamp(round(tileSize × 0.42, 1dp), 6.5, 10)`.

Label ink is computed against the tile's **effective** color — the fill
blended onto the surface at its actual opacity
(`interpolateRgb(surface, fill)(fillOpacity)`), not the base fill color —
which is what fixes white text rendering on a near-white low-opacity tile:
the base fill might be a saturated blue, but at 25% opacity on a white
surface the effective color is pale, and the luminance flip needs to run on
that blended result to pick readable ink. No-data tile labels use
`colors.axis`. Fill opacity range is `[0.25, 1]` on light backgrounds,
`[0.3, 1]` on dark. The legend is a square-cornered 10px bar (not a rounded
pill — a 10px pill reads as a UI control, a square-ended bar reads as a
color scale) with a detached "No data" swatch, matching the geographic map
legend's anatomy.

Source: `packages/engine/src/tilemap/compile-tilemap.ts`,
`packages/vanilla/src/tilemap-renderer.ts`,
`packages/vanilla/src/tilemap-mount.ts`.
