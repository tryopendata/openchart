---
title: "Bundle size"
description: "Import one OpenChart visualization and ship only that one: what each import costs, which imports pull in everything, and how to check your own bundle."
section: get-started
order: 4
---

# Bundle size

OpenChart tree-shakes by visualization type. Import `Sankey` and your bundle carries the Sankey compiler and renderer, without the bar, line, map or table code. This works with a bare named import from the package root in any bundler that tree-shakes ES modules (Vite, Rollup, esbuild, webpack, Next.js). There are no per-chart subpaths to learn.

```tsx
import { Sankey } from '@opendata-ai/openchart-react';
```

## What each import costs

Sizes are for one named import, bundled and minified with esbuild 0.27.3, then gzipped. They were measured in December 2026 on the code after 10.0.0-rc.3, and 1 kB is 1,024 bytes. They include OpenChart's own dependencies (the d3 modules it uses) and exclude your framework. The React sizes are shown. The vanilla mounts are 9 to 11 kB smaller, except the geo map (37 kB) and the chart (52 kB), and the Vue components match React.

| Import | Vanilla | React | Minified | Gzip |
| --- | --- | --- | --- | --- |
| Table | `createTable` | `DataTable` | 242 kB | 83 kB |
| Bar list | `createBarList` | `BarList` | 255 kB | 89 kB |
| Sankey | `createSankey` | `Sankey` | 262 kB | 92 kB |
| Race | `createRace` | `Race` | 269 kB | 96 kB |
| Graph | `createGraph` | `Graph` | 289 kB | 101 kB |
| Tile map | `createTileMap` | `TileMap` | 318 kB | 112 kB |
| Geo map | `createGeoMap` | `GeoMap` | 634 kB | 225 kB |
| Chart | `createChart` | `Chart` | 1,011 kB | 346 kB |
| Any type | | `Visualization` | 1,663 kB | 569 kB |

About 170 kB of each row is shared: themes, text measurement, chrome, tooltips, the entrance animation system and export. Two types in one bundle cost less than the sum of their rows; `Sankey` and `DataTable` together are 332 kB, where the rows add up to 504 kB.

`Chart` is the large one because a chart's `mark` is data. The spec can say `bar`, `line`, `arc` or any other mark at runtime, so the bundle has to carry every chart mark, its layout and its renderer. There is no way to import only the bar chart.

## Imports that pull in everything

`Visualization` accepts any spec and picks the renderer from `spec.type`, so it depends on all of them. Use it when the spec type really does vary at runtime, such as rendering specs an agent or a CMS produces. When you know the type, import that type's component.

```tsx
// 1,663 kB: every renderer
import { Visualization } from '@opendata-ai/openchart-react';

// 262 kB: the Sankey renderer
import { Sankey } from '@opendata-ai/openchart-react';
```

A namespace import that escapes analysis does the same thing. `import * as oc from '...'` is fine while you only read named members (`oc.createSankey`), and keeps the whole library the moment you pass `oc` somewhere, spread it, or index it with a variable.

`ChartStory` and the `@opendata-ai/openchart-vanilla/story` entry build on `Chart`, so they cost what a chart costs plus the story runtime.

## Load the heavy types on demand

If a page shows a chart or a map only after an interaction, or below the fold, load it with a dynamic import so it stays out of the initial bundle.

```tsx
import { lazy, Suspense } from 'react';

const GeoMap = lazy(() =>
  import('@opendata-ai/openchart-react').then((m) => ({ default: m.GeoMap })),
);

export function Coverage({ spec }) {
  return (
    <Suspense fallback={<div style={{ height: 420 }} />}>
      <GeoMap spec={spec} />
    </Suspense>
  );
}
```

Give the fallback the height of the finished visualization so the page doesn't shift when it arrives.

This keeps the map out of the first load. It doesn't always make the map's own download as small as its row in the table above, as the next section explains.

## Pages that choose a type at runtime

A page that takes any spec can switch on `spec.type` and dynamically import the matching component. Each reader then skips some of the code for other types, but not all of it.

A bundler splits code by file. When two dynamic branches use different functions from the same published file, that file goes into one chunk that both branches download. Your adapter modules end up in separate chunks, while the library code behind them can stay together. Code you import up front, such as `validateSpec`, adds to every branch, because it checks every type.

These are gzip sizes for a small application built with Vite 8.4.4 from the packed vanilla packages. It checks each document with `validateSpec`, repairs older ones with the migrations, and loads a chart, table, map or chart sequence on demand.

| Drawn | That factory alone | In the application | Files |
| --- | --- | --- | --- |
| Chart | 321 kB | 440 kB | 7 |
| Table | 79 kB | 365 kB | 4 |
| Geo map | 209 kB | 408 kB | 8 |
| Chart sequence | 342 kB | 451 kB | 7 |
| One of each on a page | | 492 kB | 12 |

A page with one of each downloads the shared files once, so it costs about 50 kB more than a chart alone. A page that only ever shows a table pays for code it doesn't use. Three things reduce that:

- If you know the type when you build or publish the page, import that one component in its own build. Entries for several types in the same build still share chunks: built as four entries, this application still sends 364 kB for a table.
- Leave out what your documents don't need. Without the migrations each type is about 5 kB smaller, and without sequence playback and its step descriptions 7 to 8 kB.
- Measure the files a page requests, not the size of its adapter chunk.

This is separate from what `Chart` itself carries. Every mark ships with `Chart` because the spec picks the mark at runtime, however you split the page.

## What is already loaded on demand

GIF export loads its encoder the first time you call it, and needs the optional `gifenc` peer only then. The 3D graph renderer lives behind its own entry, `@opendata-ai/openchart-react/graph-3d` (and the same subpath in the other packages), and brings in `three` only if you import it. Neither adds to the sizes above.

## Rendering without shipping the library

A chart that doesn't need interaction can be rendered to an SVG string at build time or on the server, and the reader downloads no OpenChart JavaScript at all. See [static rendering](static-rendering.md).

## Things that break tree shaking

The packages are ES modules with no import-time side effects, so a default bundler setup needs nothing. Three setups undo that.

Re-exporting the library from your own barrel file (`export * from '@opendata-ai/openchart-react'`) is fine in a module with no side effects, but a barrel inside a package that doesn't declare `"sideEffects": false` can keep everything. Import from OpenChart directly where you use it.

Transpiling `node_modules` to CommonJS, which some older Jest-era Babel configs do for the app build too, removes the `import`/`export` syntax bundlers analyze. Leave OpenChart as ES modules.

Development builds don't tree-shake. Measure a production build.

## Check your own bundle

Build for production and look at what landed. With Vite or Rollup, `rollup-plugin-visualizer` draws the bundle by module; with webpack or Next.js, use the bundle analyzer. An app that renders only a Sankey should show OpenChart at roughly the size in the table; if it shows over a megabyte, one of the imports above is in play. For a page with dynamic imports, load it with the network panel open and add up the scripts, since chunk names don't say which types share them.

OpenChart checks these numbers in CI. `bun run check:tree-shaking` bundles single imports, fails if one grows past its budget, and fails if a non-chart bundle contains chart code. `bun run check:mixed-consumer` builds the application above, holds each type's first load under a limit, and draws every type in Chromium.
