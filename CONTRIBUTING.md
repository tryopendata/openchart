# Contributing

How to set up the project, run tests, add chart types, add table cell types, and submit changes.

## Prerequisites

- **Bun** (package manager and script runner)
- **Node.js 24** (development runtime; use the version in `.nvmrc`)

## Setup

```bash
cd openchart
bun install
```

Bun installs all workspace packages and links the internal dependencies.

Type-checking uses TypeScript 7 through the `@typescript/native` alias. The
`typescript` dependency aliases Microsoft's `@typescript/typescript6` compatibility
package because tsup and Svelte tooling still use the JavaScript compiler API.
Keep both aliases when updating dependencies. The Bun patch for Ladle 5.1.1 moves
its existing dialog-prop error suppressions to the locations reported by TypeScript 7;
it only changes bundled type-checking sources, not Ladle's runtime.

## Development

```bash
bun run dev         # Start the examples dev server (Ladle) at localhost:6006
bun run build       # Build all packages in dependency order
bun run test        # Run library and example tests
bun run test:scripts # Test release tooling
bun run typecheck   # Type-check all packages
bun run lint        # Lint all packages
```

The browser authoring app lives in [OpenStudio](https://github.com/tryopendata/openstudio), with its own dependencies, tests and GitHub Pages deployment.

The dev server uses [Ladle](https://ladle.dev) to render stories from `examples/src/`. Each story is a standalone React component that demonstrates a feature. Open it in a browser to see your changes live.

## Project structure

```
openchart/
  packages/
    core/           Types, theme, colors, a11y, locale (no DOM)
    engine/         Headless compiler: spec in, layout out
    vanilla/        DOM rendering: SVG charts, HTML tables
    react/          React components wrapping vanilla
    vue/            Vue 3 components wrapping vanilla
    svelte/         Svelte 5 components wrapping vanilla
  examples/         Ladle stories for visual development
  docs/             Documentation
```

Dependency direction: `core <- engine <- vanilla <- react / vue / svelte`. Never import upstream.

For a deeper look at how the packages fit together, see [docs/architecture.md](docs/architecture.md).

## Adding a chart type

Chart types follow a registry pattern. Each chart registers itself when its module is imported. Use `packages/engine/src/charts/bar/` as a template (it's the simplest one).

### Step 1: Create the directory

```
packages/engine/src/charts/<type>/
  index.ts           # Registry hook + exports
  compute.ts         # Mark computation
  labels.ts          # Label positioning
  __tests__/
    compute.test.ts  # Tests
```

### Step 2: Write the compute function

`compute.ts` exports a function that takes the normalized spec, resolved scales, chart area rect, and layout strategy. It returns an array of marks.

```ts
// packages/engine/src/charts/<type>/compute.ts

import type { Rect } from "@opendata-ai/openchart-core";
import type { LayoutStrategy } from "@opendata-ai/openchart-core";
import type { NormalizedChartSpec } from "../../compiler/types";
import type { ResolvedScales } from "../../layout/scales";

export function computeMyTypeMarks(
  spec: NormalizedChartSpec,
  scales: ResolvedScales,
  chartArea: Rect,
  strategy: LayoutStrategy,
): MyMark[] {
  // Map data rows to positioned marks using the scales
  // Return an array of marks with all positions and colors computed
}
```

Look at `charts/bar/compute.ts` for a concrete example.

### Step 3: Write the label function

`labels.ts` exports a function that computes value labels for the marks.

```ts
// packages/engine/src/charts/<type>/labels.ts

import type { Rect, ResolvedLabel } from "@opendata-ai/openchart-core";

export function computeMyTypeLabels(
  marks: MyMark[],
  chartArea: Rect,
): ResolvedLabel[] {
  // Compute label positions relative to marks
}
```

### Step 4: Register the renderer

`index.ts` composes compute + labels into an exported `ChartRenderer`:

```ts
// packages/engine/src/charts/<type>/index.ts

import type { Mark } from "@opendata-ai/openchart-core";
import type { ChartRenderer } from "../registry";
import { computeMyTypeMarks } from "./compute";
import { computeMyTypeLabels } from "./labels";

export const myTypeRenderer: ChartRenderer = (spec, scales, chartArea, strategy) => {
  const marks = computeMyTypeMarks(spec, scales, chartArea, strategy);
  const labels = computeMyTypeLabels(marks, chartArea);
  for (let i = 0; i < marks.length && i < labels.length; i++) {
    marks[i].label = labels[i];
  }
  return marks as Mark[];
};

export { computeMyTypeMarks } from "./compute";
export { computeMyTypeLabels } from "./labels";
```

### Step 5: Wire it up

1. Import `myTypeRenderer` in `packages/engine/src/charts/builtin.ts` and add `registerChartRenderer("<type>", myTypeRenderer)` inside `registerBuiltinRenderers()`. Keeping registration there also lets tests restore built-ins after clearing the registry.

2. Add the type string to the `MarkType` union in `packages/core/src/types/spec.ts`:

   ```ts
   export type MarkType = 'line' | 'area' | 'bar' | ... | '<type>';
   ```

3. Add encoding rules in `packages/core/src/types/encoding.ts` (which channels are required/optional for this type).

### Step 6: Write tests

Check the mark type, key, accessible label and data for every row in drawing order.
For geometry, work out where each edge should fall from the input values and the plot scales.
A renderer can swap two values and still draw the right number of bars.
See the [bar computation tests](packages/engine/src/charts/bar/__tests__/compute.test.ts)
and the [stacked domain tests](packages/engine/src/layout/__tests__/bar-stack-domain.test.ts)
for examples at the renderer and compiler boundaries.

### Step 7: Add a story

Create `examples/src/charts/<type>.stories.tsx` with at least one basic example.

## Adding a table cell type

Table cells use a discriminated union on the `cellType` field. Each cell type has a type definition in core, a computation step in engine, and a renderer in vanilla.

### Step 1: Define the type

Add the interface to `packages/core/src/types/layout.ts`:

```ts
export interface MyFeatureTableCell extends TableCellBase {
  cellType: "myFeature";
  // Type-specific fields
  computedWidth: number;
}
```

Add the new type to the `TableCell` union in the same file.

### Step 2: Add user-facing config

If there's a user-facing config option, add it to `packages/core/src/types/table.ts`:

```ts
export interface MyFeatureColumnConfig {
  someOption?: string;
  maxValue?: number;
}
```

Then add it as an optional field on `ColumnConfig`:

```ts
export interface ColumnConfig {
  // ...existing fields
  myFeature?: MyFeatureColumnConfig;
}
```

### Step 3: Write computation

Create `packages/engine/src/tables/my-feature.ts` that computes the type-specific data:

```ts
export function computeMyFeature(
  values: unknown[],
  config: MyFeatureColumnConfig,
): Map<number, MyFeatureData> {
  // Compute per-row data for this visual feature
}
```

Wire it into `packages/engine/src/tables/compile-table.ts`, following the existing precedence chain (sparkline > bar > heatmap > image > flag > categoryColors).

### Step 4: Write the renderer

Add a render function to `packages/vanilla/src/renderers/table-cells.ts`:

```ts
export function renderMyFeatureCell(
  cell: MyFeatureTableCell,
  td: HTMLTableCellElement,
): void {
  // Create DOM elements for the visual feature
}
```

### Step 5: Add CSS

Add CSS classes (prefixed `oc-table-myFeature`) to the appropriate CSS partial in `packages/core/src/styles/`. Include both light and dark mode variants (dark mode goes in the `.oc-dark` class in `dark.css`).

## Writing tests

Find the owning suite and its runner in the [test map](docs/test-map.md).
Add a regression beside the behavior it protects. When a test file grows past
800 lines, split it by behavior and share fixtures in a local `*.test-support.ts` file.

Start with a failure you can reproduce. Check the complete result a caller gets.
For example, the [bin tests](packages/engine/src/transforms/__tests__/bin.test.ts)
check each input value and both edges of its bin. A count alone would miss a
value falling on the wrong side of a boundary.

Run the changed case by itself, then the surrounding suite. For a change to an
existing test, temporarily break the behavior, confirm the test fails for the
expected reason and restore the implementation. For build or package tests,
rebuild after each change.

```bash
bun run test -- packages/engine/src/transforms/__tests__/bin.test.ts -t 'explicit step'
bun run test                    # Package and example Vitest projects
bun run build                   # Required by the next two commands
bun run test:static             # Built vanilla packages
bun run test:scripts            # Node tests, including packaging and test layout
```

## Code style

- **TypeScript strict mode**: All packages use strict configuration. No `any` types.
- **Named exports only**: No default exports. Every export goes through the barrel `index.ts`.
- **JSDoc**: Required on all public types and exported functions. Brief description, then `@param` / `@returns` where useful. Skip JSDoc on internal helpers unless the intent isn't obvious.
- **CSS class naming**: Prefix with `oc-`. Use BEM-ish nesting: `oc-table-sort-btn`, `oc-tooltip-value`.
- **CSS custom properties**: Prefix with `--oc-`. Dark mode overrides go in `.oc-dark`.

See [CONVENTIONS.md](CONVENTIONS.md) for the full set of architectural decisions and patterns.

## Releases

Releases are cut with `scripts/release.mjs`. All 6 packages are always released together at the same version:

```bash
node scripts/release.mjs patch          # 8.0.1
node scripts/release.mjs minor          # 8.1.0
node scripts/release.mjs major          # 9.0.0
node scripts/release.mjs 8.1.0-rc.1     # explicit version
node scripts/release.mjs minor --dry-run  # preview, writes nothing
```

The script bumps every `packages/*/package.json`, copies the reviewed version entry from the root changelog (or generates notes from conventional commits when no entry exists), commits as `release: openchart vX.Y.Z`, creates per-package tags (`core-vX.Y.Z`, ...) via the GitHub API, and pushes.

Don't edit `package.json` versions by hand and don't create release tags yourself. The `core-vX.Y.Z` tag triggers the Release workflow, which checks out the tagged release commit, builds, tests, rewrites `workspace:*` dependencies to real versions, and publishes all six packages to npm. Prerelease versions (anything with a `-`) publish under the `next` dist-tag, so they never take `latest`.

See [`.claude/rules/releasing.md`](.claude/rules/releasing.md) for the full process.

The `NPM_TOKEN` secret is a granular npm token scoped to the `@opendata-ai` org. Granular tokens expire every 90 days, so the token needs periodic rotation in the repo's GitHub Actions secrets.

## PR guidelines

1. **One concern per PR**. A new chart type, a bug fix, or a refactor. Not all three at once.
2. **Tests are required** for new features and bug fixes. The engine is particularly well-suited for unit testing since it's pure computation.
3. **Type-check passes**: Run `bun run typecheck` before opening a PR.
4. **Stories help**: If your change has a visual component, add or update a story in `examples/src/`.
5. **Keep the dependency direction**: Core imports nothing. Engine imports core. Vanilla imports engine and core. React imports vanilla, engine, and core. Never the other way.
