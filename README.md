# @opendata-ai/openchart

[![CI](https://github.com/tryopendata/openchart/actions/workflows/ci.yml/badge.svg)](https://github.com/tryopendata/openchart/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@opendata-ai/openchart-core)](https://www.npmjs.com/package/@opendata-ai/openchart-core)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

Publication-quality data graphics from a JSON spec. You describe what the chart should communicate, and the engine handles scales, label placement, accessibility, and responsive layout. The result reads like a polished infographic, not a developer's debug output.

The spec is a plain JSON object that both humans and LLMs can author. The headless engine means the same spec renders in React, Vue, Svelte, or vanilla JS without code changes.

Because a chart is a JSON document, OpenChart works well as a render target for AI agents: the model writes the spec, `validateSpec` returns field-level errors it can fix, and updates animate in place. See [Built for agents](https://openchart.steamfield.io/#agents) for a walkthrough, and [Generating specs](docs/generating-specs.md) for the tool setup.

<img alt="OpenChart example charts" src="https://github.com/user-attachments/assets/a08a9237-8fe0-45ff-8203-898848a142ab" />

### [Interactive Examples](https://openchart.steamfield.io/examples/) · [Built for agents](https://openchart.steamfield.io/#agents)

## Quick start

These examples target the v10 release candidate. [Migrating from v9](docs/migrating-v10.md) covers saved specs, import changes and how to pin `10.0.0-rc.1`.

```bash
npm install @opendata-ai/openchart-react@next
```

```tsx
import { Chart } from "@opendata-ai/openchart-react";

const spec = {
  mark: "bar",
  data: [
    { language: "Python", popularity: 29 },
    { language: "JavaScript", popularity: 24 },
    { language: "TypeScript", popularity: 17 },
    { language: "Java", popularity: 14 },
    { language: "Go", popularity: 10 },
  ],
  encoding: {
    x: { field: "popularity", type: "quantitative" },
    y: { field: "language", type: "nominal" },
  },
  chrome: {
    title: "Python leads in this sample",
    subtitle: "Share of respondents, %",
    source: "Source: Illustrative data",
  },
};

function App() {
  return (
    <div style={{ width: 600, height: 400 }}>
      <Chart spec={spec} />
    </div>
  );
}
```

That's the whole interface. `encoding` maps data fields to visual channels. `chrome` adds editorial framing. The engine figures out the rest.

The fixed-height wrapper is optional. Without one, the chart sizes itself: a 400px budget for the visualization (axes + plot), and titles, legends, and other chrome grow the figure on top of that. Give the wrapper an explicit height and set `chromeLayout: 'subtract'` when the chart must fit an exact slot; otherwise annotation notes can grow the figure.

## Match your publication

Set the theme on a container shared by charts and tables. For example, wrap the chart above in an element with class `report`.

```css
.report {
  --oc-font-family: "Inter Variable", system-ui, sans-serif;
  --oc-text: #1c303e;
  --oc-series-1: #0066a7;
}
```

A theme in the spec overrides these defaults. A theme passed to the mount or component takes priority over the spec. For server rendering, pass the same values as `hostTheme` with lengths in pixels. See the [publisher variables](docs/theme-roles.md) and the [upgrade guide](docs/migrating-v10.md).

## Features

| Category    | What you get                                                                        |
| ----------- | ----------------------------------------------------------------------------------- |
| Charts      | Bar, line, area, point, circle, arc (pie/donut), lollipop, beeswarm, histogram, density, range, waffle, calendar, parliament |
| Tables      | Sort, search, pagination, heatmap cells, sparklines, inline bars, category colors   |
| Graphs      | Force-directed networks, canvas rendering, node interaction, search, zoom           |
| Maps        | Choropleth and symbol maps from TopoJSON, plus US state tile grids                  |
| Flow        | Sankey diagrams for multi-stage flows                                               |
| Layout      | Layered specs, faceting / small multiples, bar lists                                |
| Motion      | Entrance animations, data-update transitions, scrollytelling stories                |
| Chrome      | Title, subtitle, source, byline, footer                                             |
| Annotations | Reference lines, highlighted ranges, text callouts                                  |
| Themes      | Deep-mergeable config for colors, fonts, spacing. Dark mode: auto, force, or off    |
| A11y        | Auto-generated alt text, ARIA labels, keyboard navigation, screen reader tables     |
| Responsive  | Breakpoint-aware layout with adaptive label density, legend position, and placement |
| Rendering   | SVG by default, automatic canvas promotion for dense scatter                        |
| Export      | SVG, PNG, JPG, WebP, CSV, and GIF (via the optional `gifenc` peer)                  |

Tables are a first-class visualization type with heatmaps, sparklines, inline bars, and more.

<img alt="OpenChart data table" src="https://github.com/user-attachments/assets/392db37a-1ee1-4659-8b51-4fab0890e7a9" />

![OpenChart graph and charts](https://github.com/user-attachments/assets/3f20cfab-76fe-4a44-8d8d-2fe624e6b3de)

## Installation

| Use case | Install v10 |
| --- | --- |
| React | `npm install @opendata-ai/openchart-react@next` |
| Vue 3 | `npm install @opendata-ai/openchart-vue@next` |
| Svelte 5 | `npm install @opendata-ai/openchart-svelte@next` |
| Vanilla JS / any framework | `npm install @opendata-ai/openchart-vanilla@next` |
| Types and schema | `npm install @opendata-ai/openchart-core@next` |
| Headless compiler | `npm install @opendata-ai/openchart-engine@next` |

Each package re-exports the types you need, so you typically only install one.

The `next` tag follows release candidates. A plain install still selects stable v9.

## Documentation

For v10, use `ChartInput`, `LayerInput` or `VizInput` to type an authored spec. After `validateSpec(input)` succeeds, read `result.spec`. Call `compileChart` to lay out all the marks in a layer. The [migration checklist](docs/migrating-v10.md#review-charts-that-still-validate) covers charts whose output changes even when they validate.

Read the full documentation at [openchart.steamfield.io/docs](https://openchart.steamfield.io/docs/). Most guides below are also published there.

| Doc | What's in it |
| --- | ------------ |
| [OpenStudio](https://github.com/steamfield/openstudio) | Browser editor built on OpenChart. [OpenStudio site](https://studio.steamfield.io) |
| [Getting started](docs/getting-started.md) | Hands-on tutorial from first chart to custom themes, tables, and graphs |
| [Chart types](docs/chart-types.md) | Catalog of every mark and spec type, with when to reach for each |
| [Spec reference](docs/spec-reference.md) | Field-by-field type reference for ChartSpec, TableSpec, and GraphSpec |
| [Tables](docs/tables.md) | Column config, sparklines, heatmap cells, sorting and pagination |
| [Graphs](docs/graphs.md) | Force-directed network layout, node/link encoding, interaction |
| [Maps](docs/maps.md) | Choropleth and symbol maps, projection inference, hover semantics |
| [Sankey](docs/sankey.md) | Flow diagrams, "Other" bucketing, path hover |
| [Dashboards](docs/dashboards.md) | Tile sizing, KPI cards, chrome economy, watermark rules for product UI |
| [Design system](docs/design-system.md) | Palette, type, spacing, motion, and interaction language behind every default |
| [Ranking and change](docs/ranking-and-change.md) | Patterns for showing movement, deltas, and rank shifts |
| [Custom marks](docs/custom-marks.md) | Draw a mark OpenChart lacks, such as a box plot, by expanding it into built-in layers |
| [Generating specs](docs/generating-specs.md) | Building specs programmatically and from LLM output |
| [Chart sequences](docs/chart-sequences.md) | Play and scrub a line chart, inspect named steps, and export a still |
| [Integration guide](docs/integration-guide.md) | Events, controlled tables, export, responsive behavior, vanilla JS lifecycle |
| [Accessibility](docs/accessibility.md) | What's automatic, what's opt-in (alt text, pattern fills, contrast warnings), WCAG mapping |
| [Agent patterns](docs/agent-patterns.md) | Visualization patterns and cookbook for LLM-generated charts |
| [Architecture](docs/architecture.md) | Compilation pipeline, package boundaries, design decisions |
| [Migrating to v10](docs/migrating-v10.md) | Check saved specs, audit imports and preserve v9 styling |
| [Migrating to v9](docs/migrating-v9.md) | Annotation defaults, transaction editing, theme precedence, and retired APIs |
| [Migrating to v8](docs/migrating-v8.md) | Breaking changes, before/after specs, and jq codemod recipes for the v8 upgrade |
| [Theming tokens](docs/theming-tokens.md) | Design token system, `TokenValue` light/dark pairs, `seriesStrategy`, named presets |
| [Contributing](CONTRIBUTING.md) | Setup, running tests, adding chart types, PR guidelines |

To work on the library, run `bun run dev` at the repository root. It starts [Ladle](https://ladle.dev), the local development harness, with the stories in `examples/`.

## Packages

```
@opendata-ai/openchart-core       Types, theme, colors, a11y, locale (no DOM)
@opendata-ai/openchart-engine     Headless compiler: spec in, layout out (no DOM)
@opendata-ai/openchart-vanilla    DOM rendering: SVG charts, maps, sankey, tilemaps,
                                  HTML tables, bar lists, canvas graphs (+ ./story, ./sequence, ./gif)
@opendata-ai/openchart-react      React wrappers with lifecycle management
@opendata-ai/openchart-vue        Vue 3 wrappers with lifecycle management
@opendata-ai/openchart-svelte     Svelte 5 wrappers with lifecycle management
```

Dependency direction: `core <- engine <- vanilla <- react / vue / svelte`. No lateral imports.

## Claude Code skill

If you use [Claude Code](https://docs.anthropic.com/en/docs/claude-code), the OpenChart skill gives Claude knowledge of the spec grammar, encoding rules, and design best practices so it can generate publication-quality specs from your data.

```shell
/plugin marketplace add tryopendata/skills
/plugin install openchart@openchart
/openchart
```

Or reference it in your Claude Code rules and prompts: `Skill(openchart:openchart)`

## Part of the OpenData ecosystem

OpenChart is the visualization layer for [OpenData](https://tryopendata.ai), an open source platform for discovering, exploring, and visualizing public datasets. If you're looking for data to chart, that's a good place to start.

## License

Apache 2.0

### Static SVG

Render standalone charts, layers, bar lists, tables, tile maps, geo maps and the final period of a race on the server with `renderStaticSVG` from `@opendata-ai/openchart-vanilla/static`. No browser or DOM shim is required. See [static rendering](docs/static-rendering.md) for deterministic IDs, two-theme figures, accessible table cells and aligned temporal charts.
